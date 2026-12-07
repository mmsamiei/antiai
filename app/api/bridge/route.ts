import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth";
import { actBridge, BridgeError, chooseBridgeWord, readBridgeGame, rematchBridge, startBridgePractice, stepBridge } from "@/lib/bridge-game";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const id = z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/);
const word = z.string().min(1).max(64);
const version = z.number().int().nonnegative();
const activeWordActions = new Set<string>();
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("practice") }),
  z.object({ action: z.literal("choose"), id, word }),
  z.object({ action: z.literal("step"), id, word, version }),
  z.object({ action: z.literal("undo"), id, version }),
  z.object({ action: z.literal("rematch"), id }),
  z.object({ action: z.enum(["heartbeat", "leave"]), id }),
]);
function errorResponse(error: unknown) {
  if (error instanceof BridgeError) return reply({ error: error.message }, error.status);
  console.error("bridge operation failed", error instanceof Error ? error.message : "unknown error");
  return reply({ error: error instanceof Error && error.message === "BRIDGE_NOT_CALIBRATED" ? "پل‌جو هنوز آمادهٔ شروع نیست." : "ارتباط برای بررسی واژه برقرار نشد؛ دوباره تلاش کن." }, 503);
}
export async function GET(request: Request) {
  const userId = currentUserId(); if (!userId) return reply({ error: "ابتدا وارد شو" }, 401);
  const parsed = id.safeParse(new URL(request.url).searchParams.get("id"));
  if (!parsed.success) return reply({ error: "درخواست معتبر نیست" }, 400);
  try { return reply(await readBridgeGame(userId, parsed.data)); } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  const userId = currentUserId(); if (!userId) return reply({ error: "ابتدا وارد شو" }, 401);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "درخواست معتبر نیست" }, 400);
  try {
    const body = parsed.data;
    if (body.action === "practice") { const game = await startBridgePractice(userId); return reply(await readBridgeGame(userId, game.id)); }
    if (body.action === "choose" || body.action === "step") {
      if (activeWordActions.has(userId)) return reply({ error: "کلمهٔ قبلی هنوز در حال بررسی است." }, 429);
      activeWordActions.add(userId);
      try {
        return reply(body.action === "choose"
          ? await chooseBridgeWord(userId, body.id, body.word)
          : await stepBridge(userId, body.id, body.word, body.version));
      } finally { activeWordActions.delete(userId); }
    }
    if (body.action === "rematch") return reply(await rematchBridge(userId, body.id));
    return reply(await actBridge(userId, body.id, body.action, body.action === "undo" ? body.version : undefined));
  } catch (error) { return errorResponse(error); }
}
