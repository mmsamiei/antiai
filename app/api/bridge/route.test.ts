import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn(), practice: vi.fn(), choose: vi.fn(), step: vi.fn(), act: vi.fn(), rematch: vi.fn() }));
vi.mock("@/lib/auth", () => ({ currentUserId: mocks.user }));
vi.mock("@/lib/bridge-game", () => ({
  BridgeError: class extends Error { constructor(message: string, public status = 409) { super(message); } },
  readBridgeGame: mocks.read, startBridgePractice: mocks.practice, chooseBridgeWord: mocks.choose,
  stepBridge: mocks.step, actBridge: mocks.act, rematchBridge: mocks.rematch,
}));
import { GET, POST } from "./route";
const post = (body: unknown) => new Request("http://localhost/api/bridge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
describe("bridge API", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.user.mockReturnValue("me"); });
  it("requires an authenticated user", async () => {
    mocks.user.mockReturnValue(null);
    expect((await GET(new Request("http://localhost/api/bridge?id=one"))).status).toBe(401);
    expect((await POST(post({ action: "practice" }))).status).toBe(401);
  });
  it("rejects malformed actions and versions before calling the service", async () => {
    expect((await POST(post({ action: "step", id: "one", word: "باران", version: -1 }))).status).toBe(400);
    expect((await POST(post({ action: "step", id: "one", word: "باران" }))).status).toBe(400);
    expect((await POST(post({ action: "step", id: "../../bad", word: "باران", version: 1 }))).status).toBe(400);
    expect(mocks.step).not.toHaveBeenCalled();
  });
  it("passes the authenticated user and revision to the game service", async () => {
    mocks.step.mockResolvedValue({ id: "one", version: 5 });
    const response = await POST(post({ action: "step", id: "one", word: "باران", version: 4, userId: "someone-else" }));
    expect(response.status).toBe(200); expect(mocks.step).toHaveBeenCalledWith("me", "one", "باران", 4);
  });
  it("does not run two costly word checks for one user concurrently", async () => {
    let resolve!: (value: unknown) => void;
    mocks.step.mockImplementation(() => new Promise(done => { resolve = done; }));
    const first = POST(post({ action: "step", id: "one", word: "باران", version: 4 }));
    await vi.waitFor(() => expect(mocks.step).toHaveBeenCalledTimes(1));
    expect((await POST(post({ action: "step", id: "one", word: "ابر", version: 4 }))).status).toBe(429);
    resolve({ id: "one" }); expect((await first).status).toBe(200);
  });
  it("reports disabled calibration without exposing server errors", async () => {
    mocks.practice.mockRejectedValue(new Error("BRIDGE_NOT_CALIBRATED"));
    const response = await POST(post({ action: "practice" }));
    expect(response.status).toBe(503); expect((await response.json()).error).toContain("آماده");
  });
});
