import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Action = { id: string; ownerId: string; title: string; domainKey: string; status: string; dueAt: Date | null };
const state = vi.hoisted(() => ({
  ownerId: null as string | null,
  actions: [] as Action[],
  review: null as null | Record<string, unknown>,
  health: [] as Array<{ metricId: string; ciphertext?: string; iv?: string; authTag?: string }>,
  workouts: [] as Array<{ occurredAt: Date; ciphertext: string; iv: string; authTag: string }>,
}));

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/db", () => {
  const inRange = (date: Date | null, range: { gte?: Date; lt: Date }) => Boolean(date && date < range.lt && (!range.gte || date >= range.gte));
  const db = {
    $transaction: vi.fn(async (work: Promise<unknown>[]) => Promise.all(work)),
    lifeOSActivity: { create: vi.fn(async () => ({})) },
    lifeOSAction: {
      findFirst: vi.fn(async ({ where }) => state.actions.find((item) => item.ownerId === where.ownerId && item.id === where.id) ?? null),
      findMany: vi.fn(async ({ where }) => state.actions.filter((item) => item.ownerId === where.ownerId && (where.id ? where.id.in.includes(item.id)
        : where.OR.some((part: { status: string; dueAt: { gte?: Date; lt: Date } }) => item.status === part.status && inRange(item.dueAt, part.dueAt))))),
      create: vi.fn(async ({ data }) => { state.actions.push({ id: `new-${state.actions.length}`, status: "OPEN", ...data }); }),
      updateMany: vi.fn(async ({ where, data }) => {
        const matches = state.actions.filter((item) => item.ownerId === where.ownerId && (typeof where.id === "string" ? item.id === where.id
          : item.status === where.status && inRange(item.dueAt, where.dueAt) && !where.id.notIn.includes(item.id)));
        for (const item of matches) Object.assign(item, data);
        return { count: matches.length };
      }),
    },
    lifeOSReview: {
      findUnique: vi.fn(async () => state.review),
      upsert: vi.fn(async ({ create, update }) => { state.review = state.review ? { ...state.review, ...update } : create; }),
    },
    lifeOSMetricDefinition: { upsert: vi.fn(async ({ create }) => ({ id: create.metricKey })) },
    lifeOSHealthMeasurement: {
      findFirst: vi.fn(async ({ where }) => state.health.find((item) => item.metricId === where.metricId) ?? null),
      deleteMany: vi.fn(async ({ where }) => { state.health = state.health.filter((item) => item.metricId !== where.metricId); }),
      create: vi.fn(async ({ data }) => { state.health.push(data); }),
    },
    lifeOSWorkout: {
      count: vi.fn(async ({ where }) => state.workouts.filter((item) => inRange(item.occurredAt, where.occurredAt)).length),
      findFirst: vi.fn(async () => state.workouts.at(-1) ?? null),
      create: vi.fn(async ({ data }) => { state.workouts.push(data); }),
    },
  };
  return { db };
});

import { decryptHealthPayload, decryptWorkoutPayload, encryptHealthPayload } from "@/lib/lifeos-core";
import { POST } from "@/app/api/lifeos/check-in/route";

const post = (body: unknown) => POST(new NextRequest("http://launchpad.test/api/lifeos/check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const noon = (day: string) => new Date(`${day}T18:00:00.000Z`);
const action = (id: string, dueAt: Date | null, more: Partial<Action> = {}): Action => ({ id, ownerId: "owner-1", title: id, domainKey: "HEALTH", status: "OPEN", dueAt, ...more });
const slot = (title: string, id: string | null = null) => ({ id, title, domainKey: "HEALTH" });
const today = "2030-01-09"; // A Wednesday, so the program has a lifting day.

describe("check-in route", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-10T02:00:00Z")); // Evening of Jan 9 in Chicago.
    vi.stubEnv("LIFEOS_HEALTH_ENCRYPTION_KEY", "test-only-key-that-is-long-enough");
    Object.assign(state, { ownerId: "owner-1", actions: [], review: null, health: [], workouts: [] });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("is closed to anyone but the owner", async () => {
    state.ownerId = null;
    expect((await post({ kind: "top-three", day: today, items: [slot("x")] })).status).toBe(404);
    expect(state.actions).toHaveLength(0);
  });

  it("rejects bad days, empty lists and more than three items", async () => {
    for (const day of ["2030-01-07", "2030-01-10", "nope", undefined]) expect((await post({ kind: "top-three", day, items: [slot("x")] })).status).toBe(400);
    expect((await post({ kind: "top-three", day: today, items: [slot(" ")] })).status).toBe(400);
    expect((await post({ kind: "top-three", day: today, items: ["a", "b", "c", "d"].map((title) => slot(title)) })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
  });

  it("refuses to move an item that belongs to someone else", async () => {
    state.actions = [action("theirs", null, { ownerId: "owner-2" })];
    expect((await post({ kind: "top-three", day: today, items: [slot("x", "theirs")] })).status).toBe(404);
    expect(state.actions[0]).toMatchObject({ title: "theirs", dueAt: null });
  });

  it("sets today without touching tomorrow and frees what was left out", async () => {
    state.actions = [action("old", noon("2030-01-05")), action("keep", noon(today)), action("next", noon("2030-01-10"))];
    expect((await post({ kind: "top-three", day: today, items: [slot("keep", "keep"), slot("Fresh")] })).status).toBe(200);
    expect(state.actions.map(({ title, dueAt }) => [title, dueAt?.toISOString().slice(0, 10) ?? null])).toEqual([
      ["old", null], ["keep", today], ["next", "2030-01-10"], ["Fresh", today],
    ]);
  });

  it("treats a typed-over slot as a new item and never reopens or moves a finished one", async () => {
    state.actions = [action("invoice", noon(today)), action("done", noon(today), { status: "DONE" })];
    await post({ kind: "evening", day: today, actual: "", next: "", tomorrow: [slot("plumber", "invoice"), slot("done", "done")] });
    expect(state.actions.map(({ title, status, dueAt }) => [title, status, dueAt?.toISOString().slice(0, 10) ?? null])).toEqual([
      ["invoice", "OPEN", null], ["done", "DONE", today], ["plumber", "OPEN", "2030-01-10"],
    ]);
  });

  it("counts a late item for the day it gets done and keeps it in the record", async () => {
    state.actions = [action("late", noon("2030-01-08")), action("later", noon("2030-01-08")), action("theirs", noon(today), { ownerId: "owner-2" })];
    expect((await post({ kind: "tick", day: today, id: "late", done: true })).status).toBe(200);
    expect((await post({ kind: "tick", day: today, id: "theirs", done: true })).status).toBe(404);
    expect(state.actions[0]).toMatchObject({ status: "DONE", dueAt: noon(today) });
    await post({ kind: "evening", day: today, actual: "x", next: "" });
    expect(state.review).toMatchObject({ intended: "Done: late\nNot done: later" });
  });

  it("keeps the Health Log note on a reading it updates and leaves an unchanged one alone", async () => {
    const sleep = { metricId: "sleep_duration_hours", ...encryptHealthPayload({ value: 7, note: "late meal" }) };
    const energy = { metricId: "subjective_energy", ...encryptHealthPayload({ value: 3, note: "late meal" }) };
    state.health = [sleep, energy];
    await post({ kind: "evening", day: today, sleep: "8", energy: 3, actual: "", next: "" });
    expect(state.health[0]).toBe(energy);
    expect(decryptHealthPayload(state.health[1] as typeof sleep)).toEqual({ value: 8, note: "late meal" });
  });

  it("closes the day: review, readings, workout and tomorrow in one save", async () => {
    state.actions = [action("done", noon(today), { status: "DONE" }), action("carry", noon(today)), action("drop", noon(today))];
    state.health = [{ metricId: "hrv_ms" }, { metricId: "sleep_duration_hours" }];
    const response = await post({ kind: "evening", day: today, sleep: "7.5", energy: 4, trained: true, weight: "180", actual: "Shipped it", next: "Start earlier", tomorrow: [slot("carry", "carry"), slot("")] });
    expect(response.status).toBe(200);
    expect(state.review).toMatchObject({ intended: "Done: done\nNot done: carry\nNot done: drop", actual: "Shipped it", next: "Start earlier" });
    expect(state.health.map(({ metricId }) => metricId)).toEqual(["hrv_ms", "sleep_duration_hours", "subjective_energy"]);
    expect(JSON.stringify(state.health)).not.toContain("7.5");
    expect(decryptWorkoutPayload(state.workouts[0])).toMatchObject({ activityKey: "STRENGTH", bodyWeightLbs: 180 });
    expect(state.actions.find(({ id }) => id === "carry")?.dueAt?.toISOString()).toBe("2030-01-10T18:00:00.000Z");
    expect(state.actions.find(({ id }) => id === "drop")).toMatchObject({ status: "OPEN", dueAt: null });
    expect(state.actions.find(({ id }) => id === "done")?.status).toBe("DONE");
  });

  it("takes everything off tomorrow when every slot is cleared", async () => {
    state.actions = [action("today", noon(today)), action("planned", noon("2030-01-10")), action("done", noon(today), { status: "DONE" })];
    await post({ kind: "evening", day: today, actual: "x", next: "", tomorrow: [slot(""), slot(""), slot("")] });
    expect(state.actions.map(({ title, dueAt }) => [title, dueAt?.toISOString().slice(0, 10) ?? null])).toEqual([["today", null], ["planned", null], ["done", today]]);
    expect(state.review).toMatchObject({ intended: "Not done: today\nDone: done" });
  });

  it("logs one workout a day and keeps the first record of the plan when saved twice", async () => {
    state.actions = [action("a", noon(today))];
    const body = { kind: "evening", day: today, trained: true, weight: 180, actual: "x", next: "" };
    await post(body);
    state.actions[0].status = "DONE";
    await post({ ...body, weight: "", actual: "y" });
    expect(state.workouts).toHaveLength(1);
    expect(state.review).toMatchObject({ intended: "Not done: a", actual: "y" });
    expect(state.actions[0].dueAt).not.toBeNull();
  });

  it("asks for a body weight once and writes nothing until it has one", async () => {
    const response = await post({ kind: "evening", day: today, trained: true, actual: "x", next: "" });
    expect(response.status).toBe(400);
    expect(state.review).toBeNull();
    expect((await post({ kind: "evening", day: today, energy: 9, actual: "x", next: "" })).status).toBe(400);
    expect(state.review).toBeNull();
  });
});
