import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  authorized: true,
  projectExists: true,
  knownUsers: new Set<string>(["user-2"]),
}));

const mocks = vi.hoisted(() => ({
  projectFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  taskCreate: vi.fn(),
}));

vi.mock("@/lib/require-auth", () => ({
  requireTeamSession: vi.fn(async () => state.authorized
    ? { session: { kind: "team", userId: "user-1", email: "owner@example.com", role: "ADMIN" } }
    : { error: new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401 }) }),
}));
vi.mock("@/lib/db", () => ({
  db: {
    project: { findUnique: mocks.projectFindUnique },
    user: { findUnique: mocks.userFindUnique },
    task: { create: mocks.taskCreate },
  },
}));

import { POST } from "./route";

const props = { params: Promise.resolve({ id: "project-1" }) };

function rawRequest(body: string) {
  return new NextRequest("http://launchpad.test/api/projects/project-1/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

function request(body: unknown) {
  return rawRequest(JSON.stringify(body));
}

function createdData() {
  expect(mocks.taskCreate).toHaveBeenCalledTimes(1);
  return mocks.taskCreate.mock.calls[0][0].data;
}

async function expectRejected(body: unknown, status = 400) {
  mocks.taskCreate.mockClear();
  const response = await POST(typeof body === "string" && body.startsWith("RAW:") ? rawRequest(body.slice(4)) : request(body), props);
  expect(response.status).toBe(status);
  const json = await response.json();
  expect(typeof json.error).toBe("string");
  expect(mocks.taskCreate).not.toHaveBeenCalled();
  return json;
}

describe("project task create API", () => {
  beforeEach(() => {
    state.authorized = true;
    state.projectExists = true;
    mocks.projectFindUnique.mockReset().mockImplementation(async ({ where }) =>
      state.projectExists ? { id: where.id } : null);
    mocks.userFindUnique.mockReset().mockImplementation(async ({ where }) =>
      state.knownUsers.has(where.id) ? { id: where.id } : null);
    mocks.taskCreate.mockReset().mockImplementation(async ({ data }) => ({ id: "task-1", ...data }));
  });

  // Criterion 1
  it("returns 401 without a team session and never touches the database", async () => {
    state.authorized = false;
    const response = await POST(request({ title: "Draft brief", assigneeId: "user-2" }), props);
    expect(response.status).toBe(401);
    expect(mocks.projectFindUnique).not.toHaveBeenCalled();
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
    expect(mocks.taskCreate).not.toHaveBeenCalled();
  });

  // Criterion 2
  it("rejects a body that is not valid JSON", async () => {
    await expectRejected("RAW:{bad");
    expect(mocks.projectFindUnique).not.toHaveBeenCalled();
  });

  it("rejects JSON that is not an object (null, array, string)", async () => {
    await expectRejected(null);
    await expectRejected([]);
    await expectRejected("text");
    expect(mocks.projectFindUnique).not.toHaveBeenCalled();
  });

  // Criterion 3
  it("rejects a missing, non-string or blank title", async () => {
    await expectRejected({});
    await expectRejected({ title: 5 });
    await expectRejected({ title: "   " });
    expect(mocks.projectFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a title longer than 200 characters after trimming", async () => {
    await expectRejected({ title: `  ${"a".repeat(201)}  ` });
  });

  it("accepts a 200-character title with surrounding spaces and saves it trimmed", async () => {
    const title = "a".repeat(200);
    const response = await POST(request({ title: `   ${title}   ` }), props);
    expect(response.status).toBe(201);
    expect(createdData().title).toBe(title);
  });

  // Criterion 4
  it("rejects an unknown or non-string status", async () => {
    await expectRejected({ title: "Task", status: "BLOCKED" });
    await expectRejected({ title: "Task", status: 1 });
  });

  it("saves a valid status", async () => {
    const response = await POST(request({ title: "Task", status: "IN_PROGRESS" }), props);
    expect(response.status).toBe(201);
    expect(createdData().status).toBe("IN_PROGRESS");
  });

  it("defaults a missing status to TODO", async () => {
    const response = await POST(request({ title: "Task" }), props);
    expect(response.status).toBe(201);
    expect(createdData().status).toBe("TODO");
  });

  it("treats status null like a missing status (TODO)", async () => {
    const response = await POST(request({ title: "Task", status: null }), props);
    expect(response.status).toBe(201);
    expect(createdData().status).toBe("TODO");
  });

  // Criterion 5
  it("rejects due dates that are not real YYYY-MM-DD calendar dates", async () => {
    for (const dueDate of ["2026-02-30", "tomorrow", "2026-2-3", "2026-12-22T10:00:00Z", 20261222]) {
      await expectRejected({ title: "Task", dueDate });
    }
  });

  it("saves a valid due date as midnight UTC", async () => {
    const response = await POST(request({ title: "Task", dueDate: "2026-12-22" }), props);
    expect(response.status).toBe(201);
    expect(createdData().dueDate).toEqual(new Date("2026-12-22T00:00:00.000Z"));
  });

  it("saves no due date for null or empty string", async () => {
    for (const dueDate of [null, ""]) {
      mocks.taskCreate.mockClear();
      const response = await POST(request({ title: "Task", dueDate }), props);
      expect(response.status).toBe(201);
      expect(createdData().dueDate).toBeUndefined();
    }
  });

  // Criterion 6
  it("rejects a non-string assignee without a database lookup", async () => {
    await expectRejected({ title: "Task", assigneeId: 42 });
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
    expect(mocks.projectFindUnique).not.toHaveBeenCalled();
  });

  it("rejects an assignee id that is not an existing user", async () => {
    await expectRejected({ title: "Task", assigneeId: "ghost" });
    expect(mocks.userFindUnique).toHaveBeenCalledWith({ where: { id: "ghost" }, select: { id: true } });
  });

  it("saves a known assignee", async () => {
    const response = await POST(request({ title: "Task", assigneeId: "user-2" }), props);
    expect(response.status).toBe(201);
    expect(createdData().assigneeId).toBe("user-2");
  });

  it("leaves the task unassigned for null or empty assignee without a user lookup", async () => {
    for (const assigneeId of [null, ""]) {
      mocks.taskCreate.mockClear();
      const response = await POST(request({ title: "Task", assigneeId }), props);
      expect(response.status).toBe(201);
      expect(createdData().assigneeId).toBeUndefined();
    }
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  // Criterion 7
  it("returns 404 when the project does not exist", async () => {
    state.projectExists = false;
    const json = await expectRejected({ title: "Task" }, 404);
    expect(json).toEqual({ error: "Project not found" });
    expect(mocks.projectFindUnique).toHaveBeenCalledWith({ where: { id: "project-1" }, select: { id: true } });
  });

  it("checks the project before the assignee", async () => {
    state.projectExists = false;
    await expectRejected({ title: "Task", assigneeId: "user-2" }, 404);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  // Extra keys / projectId from URL only
  it("takes projectId only from the URL and ignores extra keys", async () => {
    const response = await POST(request({ title: "Task", projectId: "other", id: "x" }), props);
    expect(response.status).toBe(201);
    const data = createdData();
    expect(data.projectId).toBe("project-1");
    expect(Object.keys(data).sort()).toEqual(["assigneeId", "dueDate", "projectId", "status", "title"]);
    expect(data).not.toHaveProperty("id");
  });

  // Criterion 8
  it("handles the current UI call from ProjectPanels", async () => {
    const response = await POST(request({ title: "  Draft brief  " }), props);
    expect(response.status).toBe(201);
    const json = await response.json();
    expect(json.task).toMatchObject({ id: "task-1", title: "Draft brief", status: "TODO" });
    expect(mocks.taskCreate).toHaveBeenCalledWith({
      data: {
        title: "Draft brief",
        status: "TODO",
        dueDate: undefined,
        projectId: "project-1",
        assigneeId: undefined,
      },
    });
  });
});
