import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ ownerId: null as string | null, configured: true }));
const runAndRecord = vi.hoisted(() => vi.fn());

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/exaptation-blob-store", async () => ({ blobStore: (await import("@/lib/exaptation-store")).memoryStore() }));
vi.mock("@/lib/exaptation-service", () => ({ runAndRecord }));
vi.mock("@/lib/exaptation-engine-model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/exaptation-engine-model")>();
  return {
    ...actual,
    exaptationEngineConfig: () => ({ apiKey: state.configured ? "k" : "", model: "test-model", configured: state.configured }),
  };
});

import { GET, POST } from "./route";
import { ExaptationEngineError } from "@/lib/exaptation-engine-model";

const post = (body: unknown) => new NextRequest("https://launchpad.test/api/lifeos/exaptation", { method: "POST", body: JSON.stringify(body) });

describe("exaptation engine route", () => {
  beforeEach(() => {
    state.ownerId = "owner";
    state.configured = true;
    runAndRecord.mockReset();
  });

  it("hides itself from anyone but the owner", async () => {
    state.ownerId = null;
    expect((await GET()).status).toBe(404);
    expect((await POST(post({ start: "problem", subject: "Keep food cold without power" }))).status).toBe(404);
    expect(runAndRecord).not.toHaveBeenCalled();
  });

  it("reports setup and budget without exposing the key", async () => {
    const body = await (await GET()).json();
    expect(body).toMatchObject({ configured: true, model: "test-model", budget: { spentUsd: 0, allowed: true } });
    expect(JSON.stringify(body)).not.toContain("\"k\"");
    state.configured = false;
    expect(await (await GET()).json()).toMatchObject({ configured: false, budget: null });
  });

  it("rejects an empty subject", async () => {
    const response = await POST(post({ start: "problem", subject: "" }));
    expect(response.status).toBe(400);
    expect(runAndRecord).not.toHaveBeenCalled();
  });

  it("returns the run", async () => {
    runAndRecord.mockResolvedValue({ id: "run", report: { matches: [] }, costUsd: 0.4, handoffAdded: 1 });
    const response = await POST(post({ start: "problem", subject: "Keep food cold without power", mode: "quick" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: "run", handoffAdded: 1 });
    expect(runAndRecord.mock.calls[0][0]).toMatchObject({ start: "problem", subject: "Keep food cold without power", mode: "quick" });
  });

  it("passes engine errors through with their status", async () => {
    runAndRecord.mockRejectedValue(new ExaptationEngineError("Budget used up", 402));
    const response = await POST(post({ start: "problem", subject: "Keep food cold without power" }));
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Budget used up" });
  });
});
