import { normalizePersian } from "./normalize-persian";

export const BRIDGE_MODEL = "google/gemini-embedding-2";
export const BRIDGE_DIMENSIONS = 768;
export const BRIDGE_MODEL_VERSION = 1;
export const BRIDGE_JUDGE_MODEL = "typesafe/jev-1.13";
export const BRIDGE_JUDGE_VERSION = 1;
// Version 1 uses the 55..82 review band around the 72.75 calibrated baseline.
export const BRIDGE_REVIEW_BELOW = 17.75;
export const BRIDGE_REVIEW_ABOVE = 9.25;
export const BRIDGE_SELECTION_MS = 15_000;
export const BRIDGE_GAME_MS = 150_000;
export const BRIDGE_RECONNECT_MS = 30_000;

export type BridgeNode = { word: string; targetScore: number; edgeScore: number | null; reviewed?: boolean };

export function bridgeEdgeRoute(one: string, two: string, score: number, threshold: number): "REJECT" | "REVIEW" | "ACCEPT" {
  if (!Number.isFinite(score) || !Number.isFinite(threshold) || score < Math.max(0, threshold - BRIDGE_REVIEW_BELOW)) return "REJECT";
  const a = one.replaceAll("\u200c", ""), b = two.replaceAll("\u200c", "");
  const overlap = a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
  return score < Math.min(100, threshold + BRIDGE_REVIEW_ABOVE) || overlap ? "REVIEW" : "ACCEPT";
}

export function normalizeBridgeWord(input: string) {
  const trimmed = input.trim();
  if (/[^\p{L}\p{M}\u200c]/u.test(trimmed)) return null;
  const parts = trimmed.split("\u200c");
  if (parts.some(part => !part)) return null;
  const normalized = parts.map(normalizePersian).join("\u200c");
  const letters = normalized.replaceAll("\u200c", "");
  if (letters.length < 2 || letters.length > 32 || !/^[\u0621-\u063a\u0641-\u064a\u0671-\u06d3]+(?:\u200c[\u0621-\u063a\u0641-\u064a\u0671-\u06d3]+)*$/u.test(normalized)) return null;
  return normalized;
}

export function bridgeScore(a: readonly number[], b: readonly number[]) {
  if (!a.length || a.length !== b.length) throw new Error("BRIDGE_EMBEDDING_INVALID");
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) throw new Error("BRIDGE_EMBEDDING_INVALID");
    dot += a[i] * b[i]; normA += a[i] ** 2; normB += b[i] ** 2;
  }
  if (!normA || !normB) throw new Error("BRIDGE_EMBEDDING_INVALID");
  return Math.round(Math.max(0, Math.min(100, 100 * dot / Math.sqrt(normA * normB))) * 100) / 100;
}

export function bridgeTimeoutWinner(one: string, two: string, oneChain: BridgeNode[], twoChain: BridgeNode[]) {
  const oneScore = oneChain.at(-1)?.targetScore ?? 0;
  const twoScore = twoChain.at(-1)?.targetScore ?? 0;
  return oneScore === twoScore ? null : oneScore > twoScore ? one : two;
}

/** Disabled until a validated threshold is explicitly configured. */
export function bridgeThreshold() {
  const value = process.env.BRIDGE_THRESHOLD;
  if (value === undefined || !value.trim()) throw new Error("BRIDGE_NOT_CALIBRATED");
  const threshold = Number(value);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) throw new Error("BRIDGE_NOT_CALIBRATED");
  return threshold;
}
