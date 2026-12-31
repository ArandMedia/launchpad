import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { CAPACITY_FORMAT, MAX_CAPACITY_BYTES, type CapacityDoc } from "@/lib/capacity";

const state = vi.hoisted(() => ({ ownerId: null as string | null, saved: null as string | null, broken: false }));
vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@vercel/blob", () => ({
  get: vi.fn(async () => {
    if (state.broken) throw new Error("offline");
    return state.saved === null ? null : { statusCode: 200, stream: new Response(state.saved).body };
  }),
  put: vi.fn(async (_key: string, body: string) => { state.saved = body; }),
}));

import { POST, PUT } from "./route";

const url = "http://launchpad.test/api/lifeos/capacity";
const put = (body: string) => PUT(new NextRequest(url, { method: "PUT", body }));
const post = (body: string) => POST(new NextRequest(url, { method: "POST", body }));
const file = (readOn = "2030-01-09") => JSON.stringify({ format: CAPACITY_FORMAT, readOn, groups: [{ name: "Project one", steps: [{ title: "Step", kind: "REAL", minutes: 60 }] }] });
const saved = () => JSON.parse(state.saved ?? "null") as CapacityDoc | null;

describe("capacity route", () => {
  beforeEach(() => { Object.assign(state, { ownerId: "owner-1", saved: null, broken: false }); });

  it("is closed to anyone but the owner", async () => {
    state.ownerId = null;
    expect((await put(file())).status).toBe(404);
    expect((await post(JSON.stringify({ hoursPerWeek: 10 }))).status).toBe(404);
    expect(state.saved).toBeNull();
  });

  it("saves readings and keeps them when the hours change", async () => {
    expect((await put(file("2030-01-16"))).status).toBe(200);
    expect((await put(file("2030-01-09"))).status).toBe(200);
    expect((await post(JSON.stringify({ hoursPerWeek: 12 }))).status).toBe(200);
    expect(saved()?.hoursPerWeek).toBe(12);
    expect(saved()?.readings.map(({ readOn }) => readOn)).toEqual(["2030-01-09", "2030-01-16"]);
  });

  it("rejects bad input without saving", async () => {
    for (const body of ["", "{", "[]", JSON.stringify({ format: "other" })]) expect((await put(body)).status).toBe(400);
    expect((await put("x".repeat(MAX_CAPACITY_BYTES + 1))).status).toBe(413);
    for (const body of ["", "null", "{}", JSON.stringify({ hoursPerWeek: 0 })]) expect((await post(body)).status).toBe(400);
    expect(state.saved).toBeNull();
  });

  it("never overwrites the history when it can't be read", async () => {
    await put(file());
    const before = state.saved;
    state.broken = true;
    expect((await put(file("2030-01-16"))).status).toBe(503);
    expect((await post(JSON.stringify({ hoursPerWeek: 12 }))).status).toBe(503);
    expect(state.saved).toBe(before);
  });
});
