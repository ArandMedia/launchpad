import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { currentDecisionDate } from "@/lib/decision-matrix";

type Placement = {
  ownerId: string;
  date: Date;
  sourceKind: string;
  sourceId: string;
  quadrant: string;
};

type Row = Record<string, any>;
const state = vi.hoisted(() => ({
  ownerId: null as string | null,
  tasks: [] as Row[],
  milestones: [] as Row[],
  actions: [] as Row[],
  placements: [] as Placement[],
}));

function matchesRow(item: Row, where: Row): boolean {
  return Object.entries(where).every(([field, value]) => {
    if (value && typeof value === "object") {
      if ("not" in value) return item[field] !== value.not;
      return matchesRow(item[field], value);
    }
    return item[field] === value;
  });
}

function sourceStore(rows: Row[]) {
  return {
    findMany: vi.fn(async ({ where }) => rows.filter((item) => matchesRow(item, where))),
    findFirst: vi.fn(async ({ where }) => rows.find((item) => matchesRow(item, where)) ?? null),
    updateMany: vi.fn(async ({ where, data }) => {
      const matches = rows.filter((item) => matchesRow(item, where));
      for (const item of matches) Object.assign(item, data);
      return { count: matches.length };
    }),
  };
}

vi.mock("@/lib/lifeos-auth", () => ({ lifeOSOwner: vi.fn(async () => state.ownerId) }));
vi.mock("@/lib/db", () => ({
  db: {
    task: sourceStore(state.tasks),
    milestone: sourceStore(state.milestones),
    lifeOSAction: sourceStore(state.actions),
    lifeOSDecisionPlacement: {
      findMany: vi.fn(async ({ where }) => {
        const ordered = state.placements
          .filter((item) => item.ownerId === where.ownerId && item.date <= where.date.lte)
          .sort((left, right) => right.date.valueOf() - left.date.valueOf());
        return ordered.filter((item, index) => ordered.findIndex((other) => other.sourceKind === item.sourceKind && other.sourceId === item.sourceId) === index);
      }),
      upsert: vi.fn(async ({ where, create, update }) => {
        const { date, ...source } = where.ownerId_date_sourceKind_sourceId;
        const existing = state.placements.find((item) => item.date.valueOf() === date.valueOf() && matchesRow(item, source));
        if (existing) return Object.assign(existing, update);
        state.placements.push(create);
        return create;
      }),
    },
  },
}));

import { GET, PATCH } from "./route";

const project = { id: "project-1", name: "LaunchPAD", status: "ACTIVE", archivedAt: null, client: { id: "client-1", name: "ArandMedia", companyName: null } };
const timestamp = new Date("2026-11-13T18:00:00Z");

function addItems() {
  state.tasks.push({ id: "task-1", title: "Finish matrix", status: "TODO", dueDate: timestamp, createdAt: timestamp, updatedAt: timestamp, project });
  state.milestones.push({ id: "milestone-1", title: "Ship matrix", completedAt: null, targetDate: null, createdAt: timestamp, project });
  state.actions.push({ id: "action-1", ownerId: "owner-1", title: "Review health plan", status: "OPEN", dueAt: null, createdAt: timestamp, updatedAt: timestamp, domainKey: "HEALTH" });
}

function request(method: "GET" | "PATCH", body?: object, query = "") {
  return new NextRequest(`http://launchpad.test/api/lifeos/decision-matrix${query}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("decision matrix API", () => {
  beforeEach(() => {
    state.ownerId = "owner-1";
    state.tasks.length = 0;
    state.milestones.length = 0;
    state.actions.length = 0;
    state.placements.length = 0;
  });

  it("fails closed for anyone except the Calendar owner", async () => {
    state.ownerId = null;
    expect((await GET(request("GET", undefined, "?view=archive"))).status).toBe(404);
    expect((await PATCH(request("PATCH", { sourceKind: "PROJECT_TASK", sourceId: "task-1", completed: true }))).status).toBe(404);
  });

  it("uses the latest placement across dates and keeps pool as an explicit placement", async () => {
    addItems();
    const yesterday = new Date(`${currentDecisionDate()}T12:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const key = { sourceKind: "PROJECT_TASK", sourceId: "task-1" };
    state.placements.push({ ownerId: "owner-1", date: yesterday, ...key, quadrant: "SCHEDULE" });

    const initial = await (await GET(request("GET"))).json();
    expect(initial.items).toHaveLength(3);
    expect(initial.items[0]).toMatchObject({ quadrant: "SCHEDULE", projectId: "project-1", projectName: "LaunchPAD", clientId: "client-1" });
    expect((await PATCH(request("PATCH", { ...key, quadrant: "DO_NOW" }))).status).toBe(200);
    expect((await (await GET(request("GET"))).json()).items[0].quadrant).toBe("DO_NOW");
    expect((await PATCH(request("PATCH", { ...key, quadrant: null }))).status).toBe(200);
    const tomorrow = new Date(`${currentDecisionDate()}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const returned = await (await GET(request("GET", undefined, `?date=${tomorrow.toISOString().slice(0, 10)}`))).json();
    expect(returned.items[0].quadrant).toBeNull();
    expect(state.placements).toHaveLength(2);
    expect(state.tasks[0].status).toBe("TODO");
  });

  it.each([
    ["PROJECT_TASK", "task-1"],
    ["MILESTONE", "milestone-1"],
    ["NEXT_ACTION", "action-1"],
  ])("archives completed %s and reopens it in its last quadrant", async (sourceKind, sourceId) => {
    addItems();
    const key = { sourceKind, sourceId };
    expect((await PATCH(request("PATCH", { ...key, quadrant: "DELEGATE" }))).status).toBe(200);
    expect((await PATCH(request("PATCH", { ...key, completed: true }))).status).toBe(200);
    const active = await (await GET(request("GET"))).json();
    expect(active.items).toHaveLength(2);
    expect(active.items.some((item: Row) => item.sourceId === sourceId)).toBe(false);
    const archive = await (await GET(request("GET", undefined, "?view=archive"))).json();
    expect(archive.items).toEqual([expect.objectContaining({ ...key, quadrant: "DELEGATE" })]);
    expect((await PATCH(request("PATCH", { ...key, completed: false }))).status).toBe(200);
    const reopened = await (await GET(request("GET"))).json();
    expect(reopened.items).toContainEqual(expect.objectContaining({ ...key, quadrant: "DELEGATE" }));
  });

  it("keeps a completed item even if it was never placed", async () => {
    addItems();
    state.tasks[0].status = "DONE";
    const archive = await (await GET(request("GET", undefined, "?view=archive"))).json();
    expect(archive.items).toEqual([expect.objectContaining({ sourceId: "task-1", quadrant: null })]);
  });

  it("excludes stale placements and disallows mutation of another owner's next actions", async () => {
    addItems();
    state.actions[0].ownerId = "another-owner";
    state.placements.push({ ownerId: "owner-1", date: timestamp, sourceKind: "NEXT_ACTION", sourceId: "missing-id", quadrant: "DO_NOW" });
    const active = await (await GET(request("GET"))).json();
    expect(active.items).toHaveLength(2);
    expect((await PATCH(request("PATCH", { sourceKind: "NEXT_ACTION", sourceId: "action-1", completed: true }))).status).toBe(404);
  });
});
