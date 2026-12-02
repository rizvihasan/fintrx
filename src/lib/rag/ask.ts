import { Category, Transaction } from "@/types";
import { answer } from "./answer";
import { dexieVectorStore } from "./dexie-store";
import { defaultEmbedder } from "./embedder";
import { RagEngine } from "./engine";

let engine: RagEngine | null = null;
let engineModel = "";

function getEngine(): RagEngine {
  const embedder = defaultEmbedder();
  if (!engine || engineModel !== embedder.id) {
    engine = new RagEngine(embedder, dexieVectorStore);
    engineModel = embedder.id;
  }
  return engine;
}

// Ask AI over your own spending: embed the question on-device, search the
// local vector index, answer from the retrieved transactions. Keyless by default.
export async function askWithRag(
  question: string,
  transactions: Transaction[],
  categories: Category[]
): Promise<{ text: string; embedMs: number; searchMs: number }> {
  const e = getEngine();
  await e.sync(transactions, categories);
  const r = await e.retrieve(question, 40);
  const text = await answer(question, r, categories);
  return { text, embedMs: r.embedMs, searchMs: r.searchMs };
}
