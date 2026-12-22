import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const store = vi.hoisted(() => ({ value: null as any }));
vi.mock("@/lib/exaptation-blob-store", async () => {
  store.value = (await import("@/lib/exaptation-store")).memoryStore();
  return { blobStore: store.value };
});

import { GET, POST } from "./route";
import { STORE_KEYS } from "@/lib/exaptation-store";
import { buildMatches } from "@/lib/exaptation-engine";
import { newHandoffItem, readHandoff, setStatus, type HandoffDoc, type HandoffStatus } from "@/lib/exaptation-handoff";

const now = new Date("2026-12-01T00:00:00Z");
// A complete match, as a real run stores it, so rebuilding the brief works.
const match = (targetField: string) => buildMatches({ matches: [{
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField,
  proposedUse: "Sort repair requests by danger", buildType: "software", origin: "trait", traitsUsed: ["Few clear categories"], mechanism: "Same sorting rule",
  transferType: "adaptation", quantitative: "3 categories", demandSignal: "Tenants complain about slow repairs", evidence: [], consensus: "", risks: [], whoItHelps: "Renters",
  scores: { fit: 5, evidence: 4, demand: 5, affordability: 5, ease: 4, reach: 5, software: 5, risk: 0 },
  cheapTest: { hypothesis: "Sorting cuts wait", steps: [], costUsd: 20, days: 7, successSignal: "yes", stopSignal: "no" },
}] })[0];
const item = (id: string, status: HandoffStatus, targetField: string) => {
  const queued = newHandoffItem({ id, now, source: "run", subject: "Renters", framingSummary: "", whoStrugglesMost: "Renters", match: match(targetField) });
  return status === "queued" ? queued : setStatus({ items: [queued] }, [id], status, now).doc.items[0];
};
const feedPost = (body: string, token = "feed-token-123") => POST(request("https://x.test/api/exaptation/feed", token, { method: "POST", body }));
const request = (url: string, token?: string, init: { method?: string; body?: string } = {}) =>
  new NextRequest(url, { method: init.method, body: init.body, headers: token ? { authorization: `Bearer ${token}` } : undefined });

describe("hand-off feed", () => {
  beforeEach(async () => {
    vi.stubEnv("EXAPTATION_HANDOFF_TOKEN", "feed-token-123");
    await store.value.write(STORE_KEYS.handoff, { items: [item("a", "queued", "Tenant help desks"), item("b", "picked_up", "School nurses")] } satisfies HandoffDoc);
  });

  it("is invisible without the right token", async () => {
    expect((await GET(request("https://x.test/api/exaptation/feed"))).status).toBe(404);
    expect((await GET(request("https://x.test/api/exaptation/feed", "wrong"))).status).toBe(404);
    vi.stubEnv("EXAPTATION_HANDOFF_TOKEN", "");
    expect((await GET(request("https://x.test/api/exaptation/feed", ""))).status).toBe(404);
  });

  it("lists queued briefs as JSON or Markdown and marks them picked up", async () => {
    const json = await (await GET(request("https://x.test/api/exaptation/feed", "feed-token-123"))).json();
    expect(json.items.map((entry: any) => entry.id)).toEqual(["a"]);
    const markdown = await (await GET(request("https://x.test/api/exaptation/feed?format=md", "feed-token-123"))).text();
    expect(markdown).toContain("<!-- id: a -->");
    const marked = await (await POST(request("https://x.test/api/exaptation/feed", "feed-token-123", { method: "POST", body: JSON.stringify({ ids: ["a"], action: "picked_up" }) }))).json();
    expect(marked).toEqual({ picked_up: ["a"] });
    const after = await (await GET(request("https://x.test/api/exaptation/feed", "feed-token-123"))).json();
    expect(after.items).toEqual([]);
    const stored = (await readHandoff(store.value)).items.find((entry) => entry.id === "a");
    expect(stored?.status).toBe("picked_up");
    expect(stored?.brief).toContain("Status: picked_up");
  });

  it("rejects a bad mark-up request with 400 and changes nothing", async () => {
    const before = await readHandoff(store.value);
    for (const body of ["not json", JSON.stringify({ ids: ["a"], action: "worked" }), JSON.stringify({ ids: "a", action: "picked_up" })]) {
      expect((await feedPost(body)).status).toBe(400);
    }
    expect(await readHandoff(store.value)).toEqual(before);
  });

  it("answers 404 to a POST without the right token and changes nothing", async () => {
    const before = await readHandoff(store.value);
    expect((await feedPost(JSON.stringify({ ids: ["a"], action: "picked_up" }), "wrong")).status).toBe(404);
    expect(await readHandoff(store.value)).toEqual(before);
  });

  it("ignores ids that are not in the queue", async () => {
    expect(await (await feedPost(JSON.stringify({ ids: ["missing"], action: "picked_up" }))).json()).toEqual({ picked_up: [] });
    expect((await readHandoff(store.value)).items.find((entry) => entry.id === "a")?.status).toBe("queued");
  });
});
