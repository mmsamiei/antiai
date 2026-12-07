import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ find: vi.fn(), upsert: vi.fn() }));
vi.mock("./prisma", () => ({ prisma: { bridgeEdgeJudgment: { findUnique: mocks.find, upsert: mocks.upsert } } }));
import { decideBridgeEdge, judgeBridgeEdge } from "./bridge-edge-judge";

describe("bridge edge review", () => {
  beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("JEV_API_KEY", "test-key"); });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it("uses a canonical cache key regardless of direction", async () => {
    mocks.find.mockResolvedValue({ accepted: true });
    expect(await judgeBridgeEdge("نان", "گندم", "model", 1)).toBe(true);
    expect(await judgeBridgeEdge("گندم", "نان", "model", 1)).toBe(true);
    expect(mocks.find.mock.calls[0][0]).toEqual(mocks.find.mock.calls[1][0]);
  });
  it("never stores service failures or malformed replies as rejections", async () => {
    mocks.find.mockResolvedValue(null);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ answers: {} }) } as Response);
    await expect(judgeBridgeEdge("نان", "گندم", "model", 1)).rejects.toThrow("BRIDGE_JUDGE_UNAVAILABLE");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("rejects obvious low scores and accepts high non-overlapping scores without a judge request", async () => {
    expect(await decideBridgeEdge("چای", "ماشین", 54.99, 72.75, "model", 1)).toEqual({ accepted: false, reviewed: false });
    expect(await decideBridgeEdge("نان", "گندم", 82, 72.75, "model", 1)).toEqual({ accepted: true, reviewed: false });
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("lets the judge decide a doubtful connection and stores the first verdict", async () => {
    mocks.find.mockResolvedValue(null);
    mocks.upsert.mockResolvedValue({ accepted: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ answers: { verdict: { choice: "ACCEPT" } } }) } as Response);
    expect(await decideBridgeEdge("نان", "گندم", 67, 72.75, "model", 1)).toEqual({ accepted: true, reviewed: true });
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
  });
});
