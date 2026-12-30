import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Goal = { id: string; ownerId: string; domainKey: string; title: string; startAt: Date; targetUnit: string; targetValue: number; purpose: string };
const state = vi.hoisted(() => ({
  ownerId: null as string | null,
  goals: [] as Goal[],
  measurements: [] as Array<{ metricId: string; value: number; observedAt: Date; source: string }>,
  reviews: [] as Array<{ id: string; observation: string; periodStart: Date }>,
}));

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn(async (work: Promise<unknown>[]) => Promise.all(work)),
    lifeOSActivity: { create: vi.fn(async () => ({})) },
    lifeOSMetricDefinition: { upsert: vi.fn(async ({ create }) => ({ id: create.metricKey })) },
    lifeOSMeasurement: {
      deleteMany: vi.fn(async ({ where }) => {
        state.measurements = state.measurements.filter((item) => !(item.source === where.source && where.metricId.in.includes(item.metricId) && item.observedAt > where.observedAt.gt));
      }),
      create: vi.fn(async ({ data }) => { state.measurements.push(data); }),
    },
    lifeOSGoal: {
      findMany: vi.fn(async ({ where }) => state.goals.filter((goal) => goal.ownerId === where.ownerId && goal.startAt.valueOf() === where.startAt.valueOf())),
      findFirst: vi.fn(async ({ where }) => state.goals.find((goal) => goal.ownerId === where.ownerId && goal.startAt.valueOf() === where.startAt.valueOf()) ?? null),
      create: vi.fn(async ({ data }) => { state.goals.push({ id: `goal-${state.goals.length}`, ...data }); }),
      deleteMany: vi.fn(async ({ where }) => { state.goals = state.goals.filter(({ id }) => !where.id.in.includes(id)); }),
      updateMany: vi.fn(async ({ where, data }) => { const goal = state.goals.find((item) => item.id === where.id && item.ownerId === where.ownerId); if (goal) Object.assign(goal, data); }),
    },
    lifeOSReviewCycle: {
      findFirst: vi.fn(async ({ where }) => state.reviews.find((item) => item.periodStart.valueOf() === where.periodStart.valueOf()) ?? null),
      create: vi.fn(async ({ data }) => { const record = { id: `review-${state.reviews.length}`, ...data }; state.reviews.push(record); return record; }),
      updateMany: vi.fn(async ({ where, data }) => { for (const item of state.reviews) if (item.periodStart.valueOf() === where.periodStart.valueOf()) Object.assign(item, data); }),
      update: vi.fn(async ({ where, data }) => Object.assign(state.reviews.find(({ id }) => id === where.id)!, data)),
    },
  },
}));

import { POST } from "@/app/api/lifeos/sprint/route";

const post = (body: unknown) => POST(new NextRequest("http://launchpad.test/api/lifeos/sprint", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const training = { measureKey: "training_days", target: "39", purpose: "" };
const customers = { measureKey: "paying_customers", target: 12, purpose: "Small shops" };

describe("sprint route", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-09T18:00:00Z"));
    Object.assign(state, { ownerId: "owner-1", goals: [], measurements: [], reviews: [] });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("is closed to anyone but the owner", async () => {
    state.ownerId = null;
    for (const body of [{ kind: "weekly-numbers", numbers: { cash_on_hand: 5 } }, { kind: "sprint", startDay: "2030-01-09", targets: [training] }, { kind: "sprint-review", startDay: "2030-01-09", decision: "x" }]) {
      expect((await post(body)).status).toBe(404);
    }
    expect([state.goals, state.measurements, state.reviews]).toEqual([[], [], []]);
  });

  it("records the numbers entered and corrects them within three days", async () => {
    await post({ kind: "weekly-numbers", numbers: { cash_on_hand: "500", sales_conversations: "4", debt_owed: "" } });
    vi.setSystemTime(new Date("2030-01-11T18:00:00Z"));
    await post({ kind: "weekly-numbers", numbers: { sales_conversations: "5" } });
    expect(state.measurements.map(({ metricId, value }) => [metricId, value])).toEqual([["cash_on_hand", 500], ["sales_conversations", 5]]);
    vi.setSystemTime(new Date("2030-01-16T18:00:00Z"));
    await post({ kind: "weekly-numbers", numbers: { sales_conversations: "2" } });
    expect(state.measurements).toHaveLength(3);
    expect((await post({ kind: "weekly-numbers", numbers: { cash_on_hand: "-1" } })).status).toBe(400);
  });

  it("creates one outcome per area, then edits the same ones", async () => {
    expect((await post({ kind: "sprint", startDay: "2030-01-09", targets: [training, customers] })).status).toBe(200);
    expect(state.goals.map(({ title }) => title)).toEqual(["Training days: 39 by Apr 9", "Paying customers: 12 by Apr 9"]);
    expect((await post({ kind: "sprint", startDay: "2030-01-14", editing: "2030-01-09", targets: [training, { ...customers, measureKey: "sales_conversations", target: 40 }] })).status).toBe(200);
    expect(state.goals).toHaveLength(2);
    expect(state.goals[1]).toMatchObject({ title: "Sales conversations: 40 by Apr 14", targetUnit: "Sales conversations", startAt: new Date("2030-01-14T06:00:00Z") });
  });

  it("drops an area that is cleared, even when the start moves too", async () => {
    await post({ kind: "sprint", startDay: "2030-01-09", targets: [training, customers] });
    await post({ kind: "sprint", startDay: "2030-01-07", editing: "2030-01-09", targets: [customers] });
    expect(state.goals.map(({ domainKey }) => domainKey)).toEqual(["ARANDMEDIA"]);
  });

  it("rejects targets that can't be tracked", async () => {
    const sprint = (targets: unknown, startDay = "2030-01-09") => post({ kind: "sprint", startDay, targets });
    for (const targets of [[], "x", [null], [{ measureKey: "nope", target: 1 }], [{ ...training, target: "" }], [{ ...training, target: 0 }], [customers, { measureKey: "sales_conversations", target: 3 }]]) {
      expect((await sprint(targets)).status).toBe(400);
    }
    expect((await sprint([training], "2031-01-09")).status).toBe(400);
    expect(state.goals).toHaveLength(0);
  });

  it("keeps one sprint review and only for a sprint that exists", async () => {
    expect((await post({ kind: "sprint-review", startDay: "2030-01-09", decision: "x" })).status).toBe(404);
    await post({ kind: "sprint", startDay: "2030-01-09", targets: [training] });
    expect((await post({ kind: "sprint-review", startDay: "2030-01-09" })).status).toBe(400);
    await post({ kind: "sprint-review", startDay: "2030-01-09", observation: "first" });
    await post({ kind: "sprint-review", startDay: "2030-01-09", observation: "second" });
    expect(state.reviews.map(({ observation }) => observation)).toEqual(["second"]);
  });

  it("moves the review with the sprint but never onto another sprint's review", async () => {
    const days = () => state.reviews.map(({ observation, periodStart }) => [observation, periodStart.toISOString().slice(0, 10)]);
    await post({ kind: "sprint", startDay: "2030-01-09", targets: [training] });
    await post({ kind: "sprint-review", startDay: "2030-01-09", observation: "mine" });
    await post({ kind: "sprint", startDay: "2030-01-14", editing: "2030-01-09", targets: [training] });
    expect(days()).toEqual([["mine", "2030-01-14"]]);
    state.reviews.push({ id: "other", observation: "other", periodStart: new Date("2030-01-07T12:00:00Z") });
    await post({ kind: "sprint", startDay: "2030-01-07", editing: "2030-01-14", targets: [training] });
    expect(days()).toEqual([["mine", "2030-01-14"], ["other", "2030-01-07"]]);
  });
});
