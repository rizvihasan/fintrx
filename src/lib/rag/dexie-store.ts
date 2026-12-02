import { db } from "@/lib/db";
import { StoredVector, VectorStore } from "./engine";

export const dexieVectorStore: VectorStore = {
  async all(model) {
    return db.embeddings.where("model").equals(model).toArray();
  },
  async put(rows) {
    await db.embeddings.bulkPut(rows);
  },
  async remove(ids) {
    await db.embeddings.bulkDelete(ids);
  },
};

export type { StoredVector };
