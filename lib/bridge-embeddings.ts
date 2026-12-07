import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { BRIDGE_DIMENSIONS, BRIDGE_MODEL, BRIDGE_MODEL_VERSION, bridgeScore } from "./bridge-core";
import { AsyncCapacity } from "./async-capacity";

const pending = new Map<string, Promise<number[]>>();
const capacity = new AsyncCapacity(8, 32, 2000);

export async function bridgeEmbedding(word: string, model = BRIDGE_MODEL, version = BRIDGE_MODEL_VERSION): Promise<number[]> {
  const key = { word, model, dimensions: BRIDGE_DIMENSIONS, version };
  const existing = await prisma.bridgeEmbedding.findUnique({ where: { word_model_dimensions_version: key } });
  if (existing) {
    const vector = existing.vector;
    if (!Array.isArray(vector) || vector.length !== BRIDGE_DIMENSIONS || !vector.every(v => typeof v === "number" && Number.isFinite(v))) throw new Error("BRIDGE_EMBEDDING_INVALID");
    return vector as number[];
  }
  const cacheKey = JSON.stringify(key);
  const inFlight = pending.get(cacheKey);
  if (inFlight) return inFlight;
  const task = (async () => {
    const token = process.env.OPENROUTER_API_KEY || process.env.JEV_API_KEY;
    if (!token) throw new Error("BRIDGE_EMBEDDING_UNAVAILABLE");
    const response = await capacity.run(() => fetch("https://openrouter.ai/api/v1/embeddings", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: [word], dimensions: BRIDGE_DIMENSIONS, encoding_format: "float" }),
      signal: AbortSignal.timeout(12_000),
    }));
    if (!response.ok) throw new Error("BRIDGE_EMBEDDING_UNAVAILABLE");
    const result = await response.json() as { data?: { index?: number; embedding?: number[] }[] };
    const vector = result.data?.find(item => item.index === 0)?.embedding;
    if (!vector || vector.length !== BRIDGE_DIMENSIONS || !vector.every(Number.isFinite)) throw new Error("BRIDGE_EMBEDDING_INVALID");
    // Keep the first stored vector, including when separate server workers race.
    const saved = await prisma.bridgeEmbedding.upsert({ where: { word_model_dimensions_version: key }, create: { ...key, vector: vector as Prisma.InputJsonValue }, update: {} });
    return saved.vector as number[];
  })();
  pending.set(cacheKey, task);
  try { return await task; } finally { pending.delete(cacheKey); }
}

export async function bridgeSimilarity(one: string, two: string, model = BRIDGE_MODEL, version = BRIDGE_MODEL_VERSION) {
  if (one === two) return 100;
  const [a, b] = await Promise.all([bridgeEmbedding(one, model, version), bridgeEmbedding(two, model, version)]);
  return bridgeScore(a, b);
}
