// Flat in-memory vector index. Vectors are L2-normalised on insert, so
// cosine similarity is a plain dot product. A personal ledger is thousands of
// rows at most, so an exact scan over one contiguous Float32Array beats any
// approximate index: no build step, no recall loss, well under a millisecond.

export interface Hit {
  id: string;
  score: number;
}

export class VectorIndex {
  private ids: string[] = [];
  private data = new Float32Array(0);
  private pos = new Map<string, number>();

  constructor(readonly dim: number) {}

  get size(): number {
    return this.ids.length;
  }

  has(id: string): boolean {
    return this.pos.has(id);
  }

  upsert(id: string, vector: ArrayLike<number>): void {
    if (vector.length !== this.dim) {
      throw new Error(`vector has ${vector.length} dims, index expects ${this.dim}`);
    }
    let slot = this.pos.get(id);
    if (slot === undefined) {
      slot = this.ids.length;
      if ((slot + 1) * this.dim > this.data.length) {
        const grown = new Float32Array(Math.max(64, slot * 2) * this.dim);
        grown.set(this.data);
        this.data = grown;
      }
      this.ids.push(id);
      this.pos.set(id, slot);
    }
    let norm = 0;
    for (let i = 0; i < this.dim; i++) norm += vector[i] * vector[i];
    norm = Math.sqrt(norm) || 1;
    const off = slot * this.dim;
    for (let i = 0; i < this.dim; i++) this.data[off + i] = vector[i] / norm;
  }

  remove(id: string): void {
    const slot = this.pos.get(id);
    if (slot === undefined) return;
    const last = this.ids.length - 1;
    if (slot !== last) {
      const lastId = this.ids[last];
      this.data.copyWithin(slot * this.dim, last * this.dim, (last + 1) * this.dim);
      this.ids[slot] = lastId;
      this.pos.set(lastId, slot);
    }
    this.ids.pop();
    this.pos.delete(id);
  }

  search(query: ArrayLike<number>, k: number): Hit[] {
    if (query.length !== this.dim) {
      throw new Error(`query has ${query.length} dims, index expects ${this.dim}`);
    }
    let norm = 0;
    for (let i = 0; i < this.dim; i++) norm += query[i] * query[i];
    norm = Math.sqrt(norm) || 1;
    const q = new Float32Array(this.dim);
    for (let i = 0; i < this.dim; i++) q[i] = query[i] / norm;

    const top: Hit[] = [];
    const n = this.ids.length;
    for (let s = 0; s < n; s++) {
      const off = s * this.dim;
      let dot = 0;
      for (let i = 0; i < this.dim; i++) dot += this.data[off + i] * q[i];
      if (top.length < k) {
        top.push({ id: this.ids[s], score: dot });
        if (top.length === k) top.sort((a, b) => b.score - a.score);
      } else if (dot > top[k - 1].score) {
        top[k - 1] = { id: this.ids[s], score: dot };
        top.sort((a, b) => b.score - a.score);
      }
    }
    return top.sort((a, b) => b.score - a.score);
  }
}
