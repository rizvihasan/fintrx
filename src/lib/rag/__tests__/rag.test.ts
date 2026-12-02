import { describe, expect, it } from "vitest";
import { Transaction, DEFAULT_CATEGORIES } from "@/types";
import { LocalEmbedder } from "../embedder";
import { RagEngine, StoredVector, VectorStore } from "../engine";
import { composeLocalAnswer } from "../answer";
import { VectorIndex } from "../vector-index";

const memStore = (): VectorStore & { rows: Map<string, StoredVector> } => {
  const rows = new Map<string, StoredVector>();
  return {
    rows,
    async all(model) { return [...rows.values()].filter((r) => r.model === model); },
    async put(rs) { rs.forEach((r) => rows.set(r.id, r)); },
    async remove(ids) { ids.forEach((i) => rows.delete(i)); },
  };
};

const SAMPLE: [string, string, "income" | "expense", number][] = [
  ["Big Bazaar vegetables and milk", "groceries", "expense", 850],
  ["Zepto fruits delivery", "groceries", "expense", 420],
  ["Uber ride to airport", "transport", "expense", 640],
  ["Ola cab home", "transport", "expense", 310],
  ["Netflix subscription", "entertainment", "expense", 649],
  ["Spotify premium", "entertainment", "expense", 119],
  ["BESCOM electricity bill", "utilities", "expense", 2300],
  ["Jio recharge", "utilities", "expense", 299],
  ["Apollo pharmacy medicines", "healthcare", "expense", 560],
  ["Monthly salary", "salary", "income", 85000],
  ["House rent", "rent", "expense", 22000],
  ["Udemy course", "education", "expense", 499],
];

function ledger(n: number): Transaction[] {
  const out: Transaction[] = [];
  for (let i = 0; i < n; i++) {
    const [d, c, t, a] = SAMPLE[i % SAMPLE.length];
    const day = String((i % 27) + 1).padStart(2, "0");
    out.push({ id: `t${i}`, description: `${d} #${i}`, category: c, type: t, amount: a, date: `2026-11-${day}` });
  }
  return out;
}

describe("VectorIndex", () => {
  it("ranks by cosine, supports upsert and remove", () => {
    const ix = new VectorIndex(3);
    ix.upsert("a", [1, 0, 0]);
    ix.upsert("b", [0, 1, 0]);
    ix.upsert("c", [0.9, 0.1, 0]);
    expect(ix.search([1, 0, 0], 2).map((h) => h.id)).toEqual(["a", "c"]);
    ix.remove("a");
    expect(ix.size).toBe(2);
    expect(ix.search([1, 0, 0], 1)[0].id).toBe("c");
  });
});

describe("RAG with the local embedding model", () => {
  it("retrieves relevant transactions and meets the latency budget", async () => {
    const embedder = new LocalEmbedder();
    const store = memStore();
    const engine = new RagEngine(embedder, store);
    const txs = ledger(600);
    const t0 = performance.now();
    const { embedded } = await engine.sync(txs, DEFAULT_CATEGORIES);
    const syncMs = performance.now() - t0;
    expect(embedded).toBe(600);
    expect(store.rows.size).toBe(600);

    // second sync embeds nothing
    expect((await engine.sync(txs, DEFAULT_CATEGORIES)).embedded).toBe(0);

    const queries: [string, string[]][] = [
      ["how much did I spend on cabs and rides", ["transport"]],
      ["streaming and music subscriptions", ["entertainment"]],
      ["electricity and phone bills", ["utilities"]],
      ["vegetables and fruit", ["groceries"]],
      ["doctor and medicine", ["healthcare"]],
    ];
    await engine.retrieve("warm up", 5);
    const embed: number[] = [];
    const search: number[] = [];
    const total: number[] = [];
    let correct = 0;
    for (let rep = 0; rep < 20; rep++) {
      for (const [q, cats] of queries) {
        const t = performance.now();
        const r = await engine.retrieve(q, 10);
        total.push(performance.now() - t);
        embed.push(r.embedMs);
        search.push(r.searchMs);
        if (rep === 0) {
          const top5 = r.hits.slice(0, 5);
          if (top5.filter((h) => cats.includes(h.tx.category)).length >= 4) correct++;
        }
      }
    }
    const p = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * q)];
    // eslint-disable-next-line no-console
    console.log(
      `BENCH 600 txns: sync ${syncMs.toFixed(0)}ms | vector search p50 ${p(search, 0.5).toFixed(2)} p95 ${p(search, 0.95).toFixed(2)}ms | query embed p50 ${p(embed, 0.5).toFixed(1)} p95 ${p(embed, 0.95).toFixed(1)}ms | end-to-end retrieve p50 ${p(total, 0.5).toFixed(1)} p95 ${p(total, 0.95).toFixed(1)}ms | top-5 relevant ${correct}/5 queries`
    );
    expect(correct).toBeGreaterThanOrEqual(4);
    expect(p(search, 0.95)).toBeLessThan(50);
    expect(p(total, 0.95)).toBeLessThan(50);

    const r = await engine.retrieve("cab rides", 10);
    const text = composeLocalAnswer("cab rides", r, DEFAULT_CATEGORIES, new Date("2026-12-02"));
    expect(text).toContain("Closest matches");
  }, 180_000);
});
