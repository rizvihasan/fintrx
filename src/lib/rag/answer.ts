import { Category, Transaction } from "@/types";
import { OPENAI_KEY_STORAGE } from "./embedder";
import { Retrieval } from "./engine";

export const OLLAMA_MODEL_STORAGE = "fintrx_ollama_model";

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

// "this month" / "last month" narrow the retrieved set by date.
export function monthFilter(question: string, today = new Date()): string | null {
  const q = question.toLowerCase();
  if (q.includes("last month")) return ym(new Date(today.getFullYear(), today.getMonth() - 1, 1));
  if (q.includes("this month")) return ym(today);
  return null;
}

// Keyless default: build the answer directly from the retrieved transactions.
// No model call, nothing leaves the device.
export function composeLocalAnswer(
  question: string,
  r: Retrieval,
  categories: Category[],
  today = new Date()
): string {
  const month = monthFilter(question, today);
  let rows = r.hits.map((h) => h.tx);
  if (month) rows = rows.filter((t) => t.date.startsWith(month));
  if (rows.length === 0) {
    return "I couldn't find transactions that match that question in your data.";
  }
  const spent = rows.filter((t) => t.type === "expense");
  const earned = rows.filter((t) => t.type === "income");
  const sum = (xs: Transaction[]) => xs.reduce((a, t) => a + t.amount, 0);
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

  const lines: string[] = [];
  lines.push(
    `Found ${rows.length} matching transaction${rows.length === 1 ? "" : "s"}` +
      (month ? ` in ${month}` : "") +
      ":"
  );
  if (spent.length) lines.push(`- Spent ${inr(sum(spent))} across ${spent.length}`);
  if (earned.length) lines.push(`- Received ${inr(sum(earned))} across ${earned.length}`);
  const byCat = new Map<string, number>();
  spent.forEach((t) => byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount));
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (top.length > 1) lines.push(`- Top categories: ${top.map(([c, v]) => `${name(c)} ${inr(v)}`).join(", ")}`);
  lines.push("", "Closest matches:");
  rows
    .slice(0, 5)
    .forEach((t) =>
      lines.push(`- ${t.date} · ${t.description} · ${name(t.category)} · ${t.type === "income" ? "+" : "-"}${inr(t.amount)}`)
    );
  return lines.join("\n");
}

function contextBlock(r: Retrieval): string {
  return r.hits
    .map((h) => `${h.tx.date} | ${h.tx.description} | ${h.tx.category} | ${h.tx.type} | ${h.tx.amount} INR`)
    .join("\n");
}

const SYSTEM =
  "You are FinTRX, a personal finance assistant for a user in India. Answer using ONLY the transactions provided (amounts in INR). Be concise. If the data cannot answer the question, say so.";

async function ollamaAnswer(model: string, question: string, r: Retrieval): Promise<string> {
  const resp = await fetch("http://localhost:11434/api/chat", {
    method: "POST",
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: `Transactions:\n${contextBlock(r)}\n\nQuestion: ${question}` },
      ],
    }),
  });
  if (!resp.ok) throw new Error(`Ollama failed (${resp.status})`);
  const data = (await resp.json()) as { message?: { content?: string } };
  return data.message?.content?.trim() ?? "";
}

async function openaiAnswer(key: string, question: string, r: Retrieval): Promise<string> {
  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: `Transactions:\n${contextBlock(r)}\n\nQuestion: ${question}` },
      ],
    }),
  });
  if (!resp.ok) throw new Error(`OpenAI failed (${resp.status})`);
  const data = (await resp.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content?.trim() ?? "";
}

// Local composer unless the user opted in to Ollama (local) or their own OpenAI key.
export async function answer(
  question: string,
  r: Retrieval,
  categories: Category[]
): Promise<string> {
  try {
    const ollama = localStorage.getItem(OLLAMA_MODEL_STORAGE);
    if (ollama) return await ollamaAnswer(ollama, question, r);
    const key = localStorage.getItem(OPENAI_KEY_STORAGE);
    if (key) return await openaiAnswer(key, question, r);
  } catch {
    // opted-in provider unreachable: fall back to the on-device answer
  }
  return composeLocalAnswer(question, r, categories);
}
