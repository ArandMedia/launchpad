import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ ownerId: null as string | null }));
const service = vi.hoisted(() => ({
  makePlan: vi.fn(),
  addSeed: vi.fn(),
  decide: vi.fn(),
}));

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/exaptation-blob-store", async () => ({ blobStore: (await import("@/lib/exaptation-store")).memoryStore() }));
vi.mock("@/lib/exaptation-engine-model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/exaptation-engine-model")>();
  return { ...actual, exaptationEngineConfig: () => ({ apiKey: "k", model: "test-model", configured: true }) };
});
vi.mock("@/lib/garden-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/garden-service")>();
  return { ...actual, makePlan: service.makePlan, addSeed: service.addSeed, decide: service.decide };
});

import { GET, POST } from "./route";
import { GardenError } from "@/lib/garden-service";

const post = (body: unknown) => new NextRequest("https://launchpad.test/api/lifeos/garden", { method: "POST", body: JSON.stringify(body) });

describe("garden route", () => {
  beforeEach(() => {
    state.ownerId = "owner";
    Object.values(service).forEach((fn) => fn.mockReset());
  });

  it("hides itself from anyone but the owner", async () => {
    state.ownerId = null;
    expect((await GET()).status).toBe(404);
    expect((await POST(post({ action: "plan", id: "a" }))).status).toBe(404);
    expect(service.makePlan).not.toHaveBeenCalled();
  });

  it("lists plants, the tray and the budget without exposing the key", async () => {
    const body = await (await GET()).json();
    expect(body).toMatchObject({ plants: [], tray: [], configured: true, budget: { allowed: true }, dailyPlans: 20 });
    expect(JSON.stringify(body)).not.toContain("\"k\"");
  });

  it("rejects unknown actions, bad ids and bad decisions", async () => {
    expect((await POST(post({ action: "nope" }))).status).toBe(400);
    expect((await POST(post({ action: "add", handoffId: "../../etc" }))).status).toBe(400);
    expect((await POST(post({ action: "decide", id: "a", verdict: "explode" }))).status).toBe(400);
    expect(service.addSeed).not.toHaveBeenCalled();
    expect(service.decide).not.toHaveBeenCalled();
  });

  it("passes Garden errors through with their status", async () => {
    service.makePlan.mockRejectedValue(new GardenError("Budget used up", 402));
    const response = await POST(post({ action: "plan", id: "a" }));
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Budget used up" });
  });

  it("allows one plan at a time", async () => {
    let release: () => void = () => undefined;
    service.makePlan.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ id: "a" }); }));
    const first = POST(post({ action: "plan", id: "a" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await POST(post({ action: "plan", id: "b" }))).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
  });

  it("hides unexpected errors", async () => {
    service.decide.mockRejectedValue(new Error("secret internals"));
    const response = await POST(post({ action: "decide", id: "a", verdict: "grow" }));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("secret");
  });
});
