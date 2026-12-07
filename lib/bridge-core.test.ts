import { describe, expect, it, vi } from "vitest";
import { bridgeEdgeRoute, bridgeScore, bridgeThreshold, bridgeTimeoutWinner, normalizeBridgeWord } from "./bridge-core";

describe("bridge scoring and word rules", () => {
  it("normalizes Arabic letters and preserves an internal half-space", () => {
    expect(normalizeBridgeWord(" كتاب ")).toBe("کتاب");
    expect(normalizeBridgeWord("سیب‌زمینی")).toBe("سیب‌زمینی");
    expect(normalizeBridgeWord("یک کلمه")).toBeNull();
    expect(normalizeBridgeWord("!!!")).toBeNull();
    expect(normalizeBridgeWord("ک")).toBeNull();
    expect(normalizeBridgeWord("سلام۱")).toBeNull();
  });
  it("scores symmetrically, clamps negative scores and rejects invalid vectors", () => {
    expect(bridgeScore([1, 0], [1, 1])).toBe(70.71);
    expect(bridgeScore([1, 1], [1, 0])).toBe(70.71);
    expect(bridgeScore([1, 0], [-1, 0])).toBe(0);
    expect(() => bridgeScore([0, 0], [1, 0])).toThrow();
  });
  it("routes doubtful and spelling-overlap edges for review", () => {
    expect(bridgeEdgeRoute("چای", "ماشین", 54.99, 72.75)).toBe("REJECT");
    expect(bridgeEdgeRoute("نان", "گندم", 55, 72.75)).toBe("REVIEW");
    expect(bridgeEdgeRoute("نان", "گندم", 81.99, 72.75)).toBe("REVIEW");
    expect(bridgeEdgeRoute("نان", "گندم", 82, 72.75)).toBe("ACCEPT");
    expect(bridgeEdgeRoute("سنگ", "سنگر", 90, 72.75)).toBe("REVIEW");
  });
  it("uses the current chain end, including after undo", () => {
    const n = (word: string, targetScore: number) => ({ word, targetScore, edgeScore: null });
    const one = [n("الف", 20), n("ب", 90), n("ج", 40)];
    const two = [n("د", 45)];
    expect(bridgeTimeoutWinner("one", "two", one, two)).toBe("two");
    one.pop(); expect(bridgeTimeoutWinner("one", "two", one, two)).toBe("one");
    expect(bridgeTimeoutWinner("one", "two", [n("الف", 45)], two)).toBeNull();
  });
  it("cannot be enabled accidentally without a calibrated threshold", () => {
    vi.stubEnv("BRIDGE_THRESHOLD", ""); expect(() => bridgeThreshold()).toThrow("BRIDGE_NOT_CALIBRATED");
    vi.stubEnv("BRIDGE_THRESHOLD", "101"); expect(() => bridgeThreshold()).toThrow("BRIDGE_NOT_CALIBRATED");
    vi.stubEnv("BRIDGE_THRESHOLD", "71.73"); expect(bridgeThreshold()).toBe(71.73);
    vi.unstubAllEnvs();
  });
});
