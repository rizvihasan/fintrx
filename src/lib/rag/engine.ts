import { Category, Transaction } from "@/types";
import { Embedder } from "./embedder";
import { hashText, txToDoc } from "./documents";
import { Hit, VectorIndex } from "./vector-index";

export interface StoredVector {
  id: string; // transaction id
  model: string;
  hash: string;
  vector: Float32Array;
}

// Persistence is injected so the engine runs the same in the app (Dexie) and
// in tests (memory).
export interface VectorStore {
  all(model: string): Promise<StoredVector[]>;
  put(rows: StoredVector[]): Promise<void>;
  remove(ids: string[]): Promise<void>;
}

export interface Retrieval {
  hits: { tx: Transaction; score: number }[];
  embedMs: number;
  searchMs: number;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export class RagEngine {
  private index: VectorIndex;
  private hashes = new Map<string, string>();
  private txById = new Map<string, Transaction>();

  constructor(private embedder: Embedder, private store: VectorStore) {
    this.index = new VectorIndex(embedder.dim);
  }

  get size(): number {
    return this.index.size;
  }

  // Bring the index in line with the ledger: load persisted vectors, embed only
  // new or edited transactions, drop deleted ones.
  async sync(transactions: Transaction[], categories: Category[]): Promise<{ embedded: number }> {
    if (this.hashes.size === 0) {
      for (const row of await this.store.all(this.embedder.id)) {
        this.index.upsert(row.id, row.vector);
        this.hashes.set(row.id, row.hash);
      }
    }
    this.txById = new Map(transactions.map((t) => [t.id, t]));

    const stale: { tx: Transaction; doc: string; hash: string }[] = [];
    for (const tx of transactions) {
      const doc = txToDoc(tx, categories);
      const hash = hashText(doc);
      if (this.hashes.get(tx.id) !== hash) stale.push({ tx, doc, hash });
    }

    const gone = [...this.hashes.keys()].filter((id) => !this.txById.has(id));
    for (const id of gone) {
      this.index.remove(id);
      this.hashes.delete(id);
    }
    if (gone.length) await this.store.remove(gone);

    const BATCH = 32;
    for (let i = 0; i < stale.length; i += BATCH) {
      const chunk = stale.slice(i, i + BATCH);
      const vectors = await this.embedder.embed(chunk.map((c) => c.doc));
      const rows: StoredVector[] = chunk.map((c, j) => ({
        id: c.tx.id,
        model: this.embedder.id,
        hash: c.hash,
        vector: vectors[j],
      }));
      rows.forEach((r) => {
        this.index.upsert(r.id, r.vector);
        this.hashes.set(r.id, r.hash);
      });
      await this.store.put(rows);
    }
    return { embedded: stale.length };
  }

  async retrieve(query: string, k = 12): Promise<Retrieval> {
    const t0 = now();
    const [qv] = await this.embedder.embed([query]);
    const t1 = now();
    const hits: Hit[] = this.index.search(qv, k);
    const t2 = now();
    return {
      hits: hits
        .map((h) => ({ tx: this.txById.get(h.id)!, score: h.score }))
        .filter((h) => h.tx),
      embedMs: t1 - t0,
      searchMs: t2 - t1,
    };
  }
}
