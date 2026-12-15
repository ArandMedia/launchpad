import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Row = Record<string, unknown> & { ownerId: string };
const state = vi.hoisted(() => ({
  ownerId: null as string | null,
  libraries: [] as Row[],
  entries: [] as Row[],
  activities: [] as Row[],
}));

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/db", () => ({
  db: {
    omnisLibrary: {
      findUnique: vi.fn(async ({ where }) => state.libraries.find((row) => row.ownerId === where.ownerId) ?? null),
      upsert: vi.fn(async ({ where, create, update }) => {
        const existing = state.libraries.find((row) => row.ownerId === where.ownerId);
        if (existing) Object.assign(existing, update); else state.libraries.push(create);
        return existing ?? create;
      }),
      deleteMany: vi.fn(async ({ where }) => { state.libraries = state.libraries.filter((row) => row.ownerId !== where.ownerId); return { count: 1 }; }),
    },
    omnisLibraryEntry: {
      findMany: vi.fn(async ({ where }) => state.entries.filter((row) => row.ownerId === where.ownerId)),
      deleteMany: vi.fn(async ({ where }) => { state.entries = state.entries.filter((row) => row.ownerId !== where.ownerId); return { count: 1 }; }),
      createMany: vi.fn(async ({ data }) => { state.entries.push(...data); return { count: data.length }; }),
    },
    lifeOSActivity: { create: vi.fn(async ({ data }) => { state.activities.push(data); return data; }) },
    $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
  },
}));

import { DELETE, GET, PUT } from "@/app/api/lifeos/omnis-library/route";

const pack = {
  format: "launchpad.omnis-library/v1",
  title: "Sample Binder",
  version: "1.0",
  adoptedOn: "2026-12-14",
  sections: [
    { code: "VIII", title: "Finance", status: "Adopted", classification: "Confidential", startPage: 55, entries: [
      { heading: "8.3 Capital Allocation Order", level: 1, anchor: "8-3", page: 57, text: "Existing obligations come first, then the emergency reserve." },
    ] },
  ],
};

function request(method: string, body?: string, query = "", headers: Record<string, string> = {}) {
  return new NextRequest(`http://launchpad.test/api/lifeos/omnis-library${query}`, { method, body, headers });
}

describe("Operation OMNIS binder library API", () => {
  beforeEach(() => { state.ownerId = null; state.libraries = []; state.entries = []; state.activities = []; });

  it("fails closed for anyone but the owner", async () => {
    expect((await GET(request("GET"))).status).toBe(404);
    expect((await PUT(request("PUT", JSON.stringify(pack), "", { "Content-Type": "application/json" }))).status).toBe(404);
    expect((await DELETE()).status).toBe(404);
    expect(state.entries).toHaveLength(0);
  });

  it("stores an uploaded pack privately and searches it", async () => {
    state.ownerId = "owner";
    expect(await (await GET(request("GET"))).json()).toEqual({ library: null });
    const upload = await PUT(request("PUT", JSON.stringify(pack), "", { "Content-Type": "application/json", "X-File-Name": "binder.json" }));
    expect(upload.status).toBe(200);
    expect(await upload.json()).toMatchObject({ sections: 1, entries: 1 });
    expect(state.entries[0]).toMatchObject({ ownerId: "owner", sectionCode: "VIII", sectionOrder: 0, order: 0, page: 57 });
    expect(state.activities.at(-1)).toMatchObject({ domainKey: "OMNIS", action: "UPLOADED" });

    const found = await (await GET(request("GET", undefined, "?q=reserve"))).json();
    expect(found.total).toBe(1);
    expect(found.results[0]).toMatchObject({ sectionCode: "VIII", anchor: "8-3", page: 57 });

    const directory = await (await GET(request("GET"))).json();
    expect(directory.library.sections).toEqual([{ code: "VIII", title: "Finance", status: "Adopted", classification: "Confidential", startPage: 55 }]);
  });

  it("replaces the old library instead of adding to it", async () => {
    state.ownerId = "owner";
    await PUT(request("PUT", JSON.stringify(pack), "", { "Content-Type": "application/json" }));
    await PUT(request("PUT", "# IX. Legal\n## 9.1 Advisors\nName the CPA.", "", { "Content-Type": "text/markdown", "X-File-Name": "legal.md" }));
    expect(state.entries.map((entry) => entry.sectionCode)).toEqual(["IX", "IX"]);
    expect(state.libraries).toHaveLength(1);
  });

  it("rejects empty, unreadable and oversized files", async () => {
    state.ownerId = "owner";
    expect((await PUT(request("PUT", "  "))).status).toBe(400);
    expect((await PUT(request("PUT", "{not json", "", { "Content-Type": "application/json" }))).status).toBe(400);
    expect((await PUT(request("PUT", JSON.stringify({ format: "other" }), "", { "Content-Type": "application/json" }))).status).toBe(400);
    expect((await PUT(request("PUT", "x".repeat(5 * 1024 * 1024 + 1)))).status).toBe(413);
    expect(state.entries).toHaveLength(0);
  });

  it("removes the library", async () => {
    state.ownerId = "owner";
    await PUT(request("PUT", JSON.stringify(pack), "", { "Content-Type": "application/json" }));
    expect((await DELETE()).status).toBe(200);
    expect(state.entries).toHaveLength(0);
    expect(state.libraries).toHaveLength(0);
  });
});
