import { Category, Transaction } from "@/types";

// One transaction becomes one retrievable text chunk.
export function txToDoc(t: Transaction, categories: Category[]): string {
  const cat = categories.find((c) => c.id === t.category)?.name ?? t.category;
  const kind = t.type === "income" ? "income" : "expense";
  return `${t.description} | ${cat} | ${kind} | ${t.amount} INR | ${t.date}`;
}

// Cheap content hash so we only re-embed rows whose text changed.
export function hashText(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}
