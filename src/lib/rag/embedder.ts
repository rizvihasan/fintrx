// Embedding providers. Default is fully local and keyless: a small sentence
// model (all-MiniLM-L6-v2, 384 dims, ~23 MB quantised) running on-device via
// ONNX/WASM. The model file is fetched once from the Hugging Face CDN and
// cached by the browser; no account, key or cost. OpenAI embeddings are an
// opt-in alternative for users who add their own key.

export interface Embedder {
  readonly id: string;
  readonly dim: number;
  embed(texts: string[]): Promise<Float32Array[]>;
}

const LOCAL_MODEL = "Xenova/all-MiniLM-L6-v2";

export class LocalEmbedder implements Embedder {
  readonly id = `local:${LOCAL_MODEL}`;
  readonly dim = 384;
  private extractor: Promise<
    (t: string | string[], o: object) => Promise<{ data: Float32Array; dims: number[] }>
  > | null = null;

  private load() {
    if (!this.extractor) {
      this.extractor = import("@huggingface/transformers").then(async (m) => {
        const pipe = await m.pipeline("feature-extraction", LOCAL_MODEL, { dtype: "q8" });
        return pipe as never;
      });
    }
    return this.extractor;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const extractor = await this.load();
    const out = await extractor(texts, { pooling: "mean", normalize: true });
    const dim = out.dims[out.dims.length - 1];
    return texts.map((_, i) => out.data.slice(i * dim, (i + 1) * dim));
  }
}

export class OpenAIEmbedder implements Embedder {
  readonly id = "openai:text-embedding-3-small";
  readonly dim = 1536;
  constructor(private apiKey: string) {}

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const resp = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: "text-embedding-3-small", input: texts }),
    });
    if (!resp.ok) throw new Error(`OpenAI embeddings failed (${resp.status})`);
    const data = (await resp.json()) as { data: { index: number; embedding: number[] }[] };
    return data.data
      .sort((a, b) => a.index - b.index)
      .map((d) => Float32Array.from(d.embedding));
  }
}

export const OPENAI_KEY_STORAGE = "fintrx_openai_key";

// Local unless the user has stored their own OpenAI key on this device.
export function defaultEmbedder(): Embedder {
  try {
    const key = typeof localStorage !== "undefined" ? localStorage.getItem(OPENAI_KEY_STORAGE) : null;
    if (key) return new OpenAIEmbedder(key);
  } catch {
    // storage unavailable: fall through to local
  }
  return new LocalEmbedder();
}
