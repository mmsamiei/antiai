import { decideBridgeEdge } from "./bridge-edge-judge";
import { randomInt } from "node:crypto";
import { Prisma, type BridgeGame } from "@prisma/client";
import { prisma } from "./prisma";
import { judgeWord } from "./letter-duel";
import { wordWeaverWords } from "./data/word-weaver-words";
import { publicIdentity } from "./public-identity";
import { rateMatch } from "./competitive-rating";
import { bridgeEmbedding, bridgeSimilarity } from "./bridge-embeddings";
import { BRIDGE_GAME_MS, BRIDGE_MODEL, BRIDGE_MODEL_VERSION, BRIDGE_JUDGE_MODEL, BRIDGE_JUDGE_VERSION, BRIDGE_RECONNECT_MS, BRIDGE_SELECTION_MS, bridgeThreshold, bridgeTimeoutWinner, normalizeBridgeWord, type BridgeNode } from "./bridge-core";

export class BridgeError extends Error { constructor(message: string, public status = 409) { super(message); } }
type Tx = Prisma.TransactionClient;
const chains = (value: Prisma.JsonValue) => value as unknown as BridgeNode[];
const lock = async (tx: Tx, id: string) => { await tx.$queryRaw`SELECT "id" FROM "BridgeGame" WHERE "id" = ${id} FOR UPDATE`; };
const playerWhere = (id: string, userId: string) => ({ id, OR: [{ playerOneId: userId }, { playerTwoId: userId }] });
const serializeChain = (chain: BridgeNode[]) => chain as unknown as Prisma.InputJsonValue;
const invalid = (message: string) => { throw new BridgeError(message); };

async function finish(tx: Tx, room: BridgeGame, winnerUserId: string | null, reason: string, now: Date) {
  if (room.status === "ENDED") return room;
  if (room.mode === "RACE" && room.status === "ACTIVE" && room.playerTwoId) await rateMatch(tx, `bridge:${room.id}`, "BRIDGE", room.playerOneId, room.playerTwoId, winnerUserId);
  return tx.bridgeGame.update({ where: { id: room.id }, data: { status: "ENDED", endedAt: now, winnerUserId, endReason: reason, stateVersion: { increment: 1 } } });
}

export async function advanceBridge(tx: Tx, room: BridgeGame, now: Date) {
  if (room.status === "SELECTING" && room.selectionDeadline && room.selectionDeadline <= now) return finish(tx, room, null, "SELECTION_TIMEOUT", now);
  if (room.status !== "ACTIVE" || room.mode !== "RACE" || !room.playerTwoId) return room;
  const firstGoneAt = +room.playerOneHeartbeat + BRIDGE_RECONNECT_MS;
  const secondGoneAt = +room.playerTwoHeartbeat + BRIDGE_RECONNECT_MS;
  const firstExpiry = Math.min(firstGoneAt, secondGoneAt);
  if (firstExpiry <= +now && (!room.deadline || firstExpiry < +room.deadline)) {
    const winner = firstGoneAt === secondGoneAt ? null : firstGoneAt < secondGoneAt ? room.playerTwoId : room.playerOneId;
    return finish(tx, room, winner, "DISCONNECTED", now);
  }
  if (room.deadline && room.deadline <= now) return finish(tx, room, bridgeTimeoutWinner(room.playerOneId, room.playerTwoId, chains(room.playerOneChain), chains(room.playerTwoChain)), "TIMEOUT", now);
  return room;
}

async function lockedRoom(tx: Tx, id: string, userId: string, now = new Date()) {
  await lock(tx, id);
  const room = await tx.bridgeGame.findFirst({ where: playerWhere(id, userId) });
  if (!room) throw new BridgeError("بازی پیدا نشد", 404);
  return advanceBridge(tx, room, now);
}

const familiarWords = [...new Set(wordWeaverWords.map(normalizeBridgeWord).filter((word): word is string => Boolean(word)))];

export async function startBridgePractice(userId: string) {
  const threshold = bridgeThreshold();
  let one = "", two = "", score = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    one = familiarWords[randomInt(familiarWords.length)]; two = familiarWords[randomInt(familiarWords.length)];
    if (one === two) continue;
    score = await bridgeSimilarity(one, two);
    if (score < threshold) break;
  }
  if (one === two || score >= threshold) throw new BridgeError("انتخاب دو واژه انجام نشد؛ دوباره تلاش کن", 503);
  await prisma.bridgeGame.updateMany({ where: { playerOneId: userId, mode: "PRACTICE", status: "ACTIVE" }, data: { status: "ENDED", endedAt: new Date(), endReason: "REPLACED" } });
  return prisma.bridgeGame.create({ data: { mode: "PRACTICE", status: "ACTIVE", playerOneId: userId, playerOneWord: one, playerTwoWord: two, playerOneChain: serializeChain([{ word: one, targetScore: score, edgeScore: null }]), startedAt: new Date(), threshold, model: BRIDGE_MODEL, modelVersion: BRIDGE_MODEL_VERSION, judgeModel: BRIDGE_JUDGE_MODEL, judgeVersion: BRIDGE_JUDGE_VERSION } });
}

export async function startBridgeSelection(tx: Tx, id: string, now: Date) {
  return tx.bridgeGame.update({ where: { id }, data: { status: "SELECTING", selectionDeadline: new Date(+now + BRIDGE_SELECTION_MS), playerOneHeartbeat: now, playerTwoHeartbeat: now, stateVersion: { increment: 1 } } });
}

export async function readBridgeGame(userId: string, id: string) {
  const room = await prisma.$transaction(tx => lockedRoom(tx, id, userId));
  const isOne = room.playerOneId === userId;
  const selection = room.mode === "RACE" && !room.startedAt;
  const ids = [room.playerOneId, room.playerTwoId].filter((id): id is string => Boolean(id));
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, firstName: true, lastName: true, photoUrl: true, showUsername: true } });
  const identity = (id: string | null) => { const user = users.find(u => u.id === id); return user ? publicIdentity(user) : null; };
  return {
    id: room.id, mode: room.mode, status: room.status, version: isOne ? room.playerOneVersion : room.playerTwoVersion, threshold: room.threshold,
    serverNow: new Date(), selectionDeadline: room.selectionDeadline, deadline: room.deadline,
    winnerUserId: room.winnerUserId, endReason: room.endReason,
    me: identity(userId), opponent: room.mode === "RACE" ? identity(isOne ? room.playerTwoId : room.playerOneId) : null,
    ownWord: isOne ? room.playerOneWord : room.playerTwoWord,
    opponentWord: selection ? null : isOne ? room.playerTwoWord : room.playerOneWord,
    opponentSelected: Boolean(isOne ? room.playerTwoWord : room.playerOneWord),
    selectionNotice: selection && room.endReason === "SAME_WORD" ? "دو انتخاب یکسان بودند؛ هر دو واژهٔ دیگری انتخاب کنید." : null,
    chain: selection ? [] : chains(isOne ? room.playerOneChain : room.playerTwoChain),
    opponentChain: selection || room.mode !== "RACE" ? [] : chains(isOne ? room.playerTwoChain : room.playerOneChain),
    invite: room.mode === "RACE" ? await prisma.duelInvite.findFirst({ where: { bridgeGameId: id, status: "ACCEPTED" }, select: { id: true } }) : null,
  };
}

async function validWord(raw: string) {
  const word = normalizeBridgeWord(raw);
  if (!word) return invalid("یک واژهٔ فارسی معتبر بنویس.");
  // The shared dictionary stores half-spaces as spaces. The independent judge can handle compounds.
  const judged = await judgeWord(word);
  if (!judged.accepted) return invalid(judged.reason || "این واژه معتبر نیست.");
  return word;
}

export async function chooseBridgeWord(userId: string, id: string, raw: string) {
  const snapshot = await prisma.bridgeGame.findFirst({ where: playerWhere(id, userId) });
  if (!snapshot) throw new BridgeError("بازی پیدا نشد", 404);
  if (snapshot.status !== "SELECTING" || !snapshot.selectionDeadline || +snapshot.selectionDeadline <= Date.now()) {
    await readBridgeGame(userId, id);
    return invalid("مهلت انتخاب تمام شده است.");
  }
  const word = await validWord(raw);
  const isOne = snapshot.playerOneId === userId;
  const own = isOne ? snapshot.playerOneWord : snapshot.playerTwoWord;
  const other = isOne ? snapshot.playerTwoWord : snapshot.playerOneWord;
  if (own === word) return readBridgeGame(userId, id);
  if (own) return invalid("واژهٔ خودت را قبلاً انتخاب کرده‌ای.");
  if (other === word) {
    const conflict = await prisma.$transaction(async tx => {
      const now = new Date(), room = await lockedRoom(tx, id, userId, now);
      if (room.status !== "SELECTING" || room.stateVersion !== snapshot.stateVersion) return true;
      await tx.bridgeGame.update({ where: { id }, data: { playerOneWord: null, playerTwoWord: null, endReason: "SAME_WORD", stateVersion: { increment: 1 } } });
      return false;
    });
    if (conflict) return invalid("وضعیت بازی تغییر کرد؛ دوباره تلاش کن.");
    return readBridgeGame(userId, id);
  }
  // Resolve the vector outside the room lock, even for the first choice.
  await bridgeEmbedding(word, snapshot.model, snapshot.modelVersion);
  const score = other ? await bridgeSimilarity(word, other, snapshot.model, snapshot.modelVersion) : null;
  const conflict = await prisma.$transaction(async tx => {
    const now = new Date(), room = await lockedRoom(tx, id, userId, now);
    if (room.status !== "SELECTING" || room.stateVersion !== snapshot.stateVersion) return true;
    if (score === null) await tx.bridgeGame.update({ where: { id }, data: { ...(isOne ? { playerOneWord: word, playerOneHeartbeat: now } : { playerTwoWord: word, playerTwoHeartbeat: now }), stateVersion: { increment: 1 } } });
    else {
      const one = isOne ? word : other!, two = isOne ? other! : word;
      await tx.bridgeGame.update({ where: { id }, data: { status: "ACTIVE", endReason: null, playerOneWord: one, playerTwoWord: two, playerOneChain: serializeChain([{ word: one, targetScore: score, edgeScore: null }]), playerTwoChain: serializeChain([{ word: two, targetScore: score, edgeScore: null }]), startedAt: now, deadline: new Date(+now + BRIDGE_GAME_MS), playerOneHeartbeat: now, playerTwoHeartbeat: now, stateVersion: { increment: 1 } } });
    }
    return false;
  });
  if (conflict) return invalid("وضعیت بازی تغییر کرد؛ دوباره تلاش کن.");
  return readBridgeGame(userId, id);
}

export async function stepBridge(userId: string, id: string, raw: string, expectedVersion: number) {
  const snapshot = await prisma.bridgeGame.findFirst({ where: playerWhere(id, userId) });
  if (!snapshot) throw new BridgeError("بازی پیدا نشد", 404);
  const isOne = snapshot.playerOneId === userId;
  if (snapshot.status !== "ACTIVE" || (isOne ? snapshot.playerOneVersion : snapshot.playerTwoVersion) !== expectedVersion) return invalid("وضعیت بازی تغییر کرد؛ دوباره تلاش کن.");
  if (snapshot.deadline && snapshot.deadline <= new Date()) {
    await readBridgeGame(userId, id);
    return invalid("زمان مسابقه تمام شده است.");
  }
  const word = await validWord(raw);
  const chain = chains(isOne ? snapshot.playerOneChain : snapshot.playerTwoChain);
  const target = isOne ? snapshot.playerTwoWord : snapshot.playerOneWord;
  if (!target || !chain.length) return invalid("زنجیره آماده نیست.");
  if (chain.some(node => node.word === word)) return invalid("این کلمه در زنجیره وجود دارد.");
  const [edgeScore, targetScore] = await Promise.all([bridgeSimilarity(chain[chain.length - 1].word, word, snapshot.model, snapshot.modelVersion), bridgeSimilarity(word, target, snapshot.model, snapshot.modelVersion)]);
  const decision = await decideBridgeEdge(chain[chain.length - 1].word, word, edgeScore, snapshot.threshold, snapshot.judgeModel, snapshot.judgeVersion);
  const actionError = await prisma.$transaction(async tx => {
    const now = new Date(), room = await lockedRoom(tx, id, userId, now);
    if (room.status !== "ACTIVE" || (isOne ? room.playerOneVersion : room.playerTwoVersion) !== expectedVersion) return "وضعیت بازی تغییر کرد؛ دوباره تلاش کن.";
    if (!decision.accepted) return `این دو کلمه برای ساختن پل ارتباط کافی ندارند. امتیاز شباهت: ${edgeScore.toLocaleString("fa-IR")}`;
    const next = [...chain, { word, edgeScore, targetScore, reviewed: decision.reviewed }];
    const updated = await tx.bridgeGame.update({ where: { id }, data: { ...(isOne ? { playerOneChain: serializeChain(next), playerOneHeartbeat: now, playerOneVersion: { increment: 1 } } : { playerTwoChain: serializeChain(next), playerTwoHeartbeat: now, playerTwoVersion: { increment: 1 } }), stateVersion: { increment: 1 } } });
    if (word === target) await finish(tx, updated, userId, "FOUND", now);
    return null;
  });
  if (actionError) return invalid(actionError);
  return readBridgeGame(userId, id);
}

export async function rematchBridge(userId: string, id: string) {
  const room = await prisma.bridgeGame.findFirst({ where: { ...playerWhere(id, userId), mode: "RACE", status: "ENDED" } });
  if (!room || !room.playerTwoId) throw new BridgeError("مسابقه پیدا نشد", 404);
  const opponent = userId === room.playerOneId ? room.playerTwoId : room.playerOneId;
  const { sendInvite } = await import("./duel-invites");
  await sendInvite(userId, opponent, "BRIDGE_RACE");
  return readBridgeGame(userId, id);
}

export async function actBridge(userId: string, id: string, action: "heartbeat" | "undo" | "leave", expectedVersion?: number) {
  await prisma.$transaction(async tx => {
    const now = new Date(), room = await lockedRoom(tx, id, userId, now);
    if (room.status === "ENDED") return;
    const isOne = room.playerOneId === userId;
    if (action === "leave") {
      await finish(tx, room, room.mode === "RACE" && room.status === "ACTIVE" ? (isOne ? room.playerTwoId : room.playerOneId) : null, room.status === "ACTIVE" ? "FORFEIT" : "CANCELLED", now);
      return;
    }
    if (action === "heartbeat") {
      await tx.bridgeGame.update({ where: { id }, data: isOne ? { playerOneHeartbeat: now } : { playerTwoHeartbeat: now } });
      return;
    }
    if (room.status !== "ACTIVE" || (isOne ? room.playerOneVersion : room.playerTwoVersion) !== expectedVersion) return invalid("وضعیت بازی تغییر کرد؛ دوباره تلاش کن.");
    const chain = chains(isOne ? room.playerOneChain : room.playerTwoChain);
    if (chain.length <= 1) return invalid("کلمهٔ آغاز حذف نمی‌شود.");
    chain.pop();
    await tx.bridgeGame.update({ where: { id }, data: { ...(isOne ? { playerOneChain: serializeChain(chain), playerOneHeartbeat: now, playerOneVersion: { increment: 1 } } : { playerTwoChain: serializeChain(chain), playerTwoHeartbeat: now, playerTwoVersion: { increment: 1 } }), stateVersion: { increment: 1 } } });
  });
  return readBridgeGame(userId, id);
}
