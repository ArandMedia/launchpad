import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ ownerId: null as string | null, configured: true }));
const runIdeaEngine = vi.hoisted(() => vi.fn());

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/idea-engine-model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/idea-engine-model")>();
  return {
    ...actual,
    ideaEngineConfig: () => ({ apiKey: state.configured ? "k" : "", model: "test-model", configured: state.configured }),
    runIdeaEngine,
  };
});

import { GET, POST } from "./route";
import { IdeaEngineError } from "@/lib/idea-engine-model";

const post = (body: unknown) => new NextRequest("https://launchpad.test/api/lifeos/idea-engine", { method: "POST", body: JSON.stringify(body) });

describe("idea engine route", () => {
  beforeEach(() => {
    state.ownerId = "owner";
    state.configured = true;
    runIdeaEngine.mockReset();
  });

  it("hides itself from anyone but the owner", async () => {
    state.ownerId = null;
    expect((await GET()).status).toBe(404);
    expect((await POST(post({ need: "Keep food cold without power" }))).status).toBe(404);
    expect(runIdeaEngine).not.toHaveBeenCalled();
  });

  it("reports whether a key is set without exposing it", async () => {
    state.configured = false;
    expect(await (await GET()).json()).toEqual({ configured: false, model: "test-model" });
  });

  it("rejects an empty problem", async () => {
    const response = await POST(post({ need: "" }));
    expect(response.status).toBe(400);
    expect(runIdeaEngine).not.toHaveBeenCalled();
  });

  it("returns a run with its input", async () => {
    runIdeaEngine.mockResolvedValue({ report: { framing: {}, matches: [], nearMisses: [], openQuestions: [] }, model: "test-model", searches: 2 });
    const response = await POST(post({ need: "Keep food cold without power", mode: "quick" }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ model: "test-model", searches: 2, input: { need: "Keep food cold without power", mode: "quick" } });
    expect(body.id).toBeTruthy();
  });

  it("passes engine errors through with their status", async () => {
    runIdeaEngine.mockRejectedValue(new IdeaEngineError("No key", 503));
    const response = await POST(post({ need: "Keep food cold without power" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "No key" });
  });
});
