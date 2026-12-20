import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const store = vi.hoisted(() => ({ value: null as any }));
vi.mock("@/lib/exaptation-blob-store", async () => {
  store.value = (await import("@/lib/exaptation-store")).memoryStore();
  return { blobStore: store.value };
});

import { GET, POST } from "./route";
import { STORE_KEYS } from "@/lib/exaptation-store";

const item = (id: string, status: string) => ({ id, status, brief: `# Brief ${id}\n`, match: { thing: "T", targetField: id, confidence: 50, priority: 50 }, updatedAt: "", createdAt: "" });
const request = (url: string, token?: string, init: { method?: string; body?: string } = {}) =>
  new NextRequest(url, { method: init.method, body: init.body, headers: token ? { authorization: `Bearer ${token}` } : undefined });

describe("hand-off feed", () => {
  beforeEach(async () => {
    vi.stubEnv("EXAPTATION_HANDOFF_TOKEN", "feed-token-123");
    await store.value.write(STORE_KEYS.handoff, { items: [item("a", "queued"), item("b", "picked_up")] });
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
  });
});
