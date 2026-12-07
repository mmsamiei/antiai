import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { actBridge, stepBridge } from "../lib/bridge-game";
import { BRIDGE_DIMENSIONS, BRIDGE_JUDGE_MODEL, BRIDGE_JUDGE_VERSION, BRIDGE_MODEL, BRIDGE_MODEL_VERSION } from "../lib/bridge-core";
if (!new URL(process.env.DATABASE_URL || "").pathname.includes("test")) throw new Error("A disposable test database is required");
const userId = `bridge-live-test-${Date.now()}`;
async function main() {
  await prisma.user.create({ data: { id: userId } });
  for (const [word, a, b] of [["کوه", 1, 0], ["قله", .7, Math.sqrt(.51)], ["دریا", 0, 1]] as const) {
    const key = { word, model: BRIDGE_MODEL, dimensions: BRIDGE_DIMENSIONS, version: BRIDGE_MODEL_VERSION };
    await prisma.bridgeEmbedding.upsert({ where: { word_model_dimensions_version: key }, create: { ...key, vector: [a,b,...Array(BRIDGE_DIMENSIONS-2).fill(0)] }, update: {} });
    await prisma.letterDuelWordJudgment.upsert({ where: { word }, create: { word, accepted: true }, update: { accepted: true } });
  }
  const room = await prisma.bridgeGame.create({ data: { mode: "PRACTICE", status: "ACTIVE", playerOneId: userId, playerOneWord: "کوه", playerTwoWord: "دریا", playerOneChain: [{ word: "کوه", targetScore: 0, edgeScore: null }], startedAt: new Date(), threshold: 72.75, model: BRIDGE_MODEL, modelVersion: BRIDGE_MODEL_VERSION, judgeModel: BRIDGE_JUDGE_MODEL, judgeVersion: BRIDGE_JUDGE_VERSION } });
  const nativeFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = ((...args: Parameters<typeof fetch>) => { calls++; return nativeFetch(...args); }) as typeof fetch;
  const started = Date.now();
  try {
    let state = await stepBridge(userId, room.id, "قله", 0);
    assert.equal(state.chain.length, 2); assert.equal(state.chain.at(-1)?.reviewed, true); assert.equal(calls, 1);
    const firstMs = Date.now() - started;
    state = await actBridge(userId, room.id, "undo", state.version);
    state = await stepBridge(userId, room.id, "قله", state.version);
    assert.equal(state.chain.length, 2); assert.equal(calls, 1);
    console.log(JSON.stringify({ review: "accepted", firstRequestMs: firstMs, judgeRequestsAcrossRepeat: calls }));
  } finally { globalThis.fetch = nativeFetch; }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
