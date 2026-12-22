import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTeamSession } from "@/lib/require-auth";

const taskStatuses = ["TODO", "IN_PROGRESS", "DONE"] as const;
type TaskStatus = (typeof taskStatuses)[number];
const invalid = (error: string) => NextResponse.json({ error }, { status: 400 });

function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && (taskStatuses as readonly string[]).includes(value);
}

function calendarDate(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toISOString().slice(0, 10) === value ? date : null;
}

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await requireTeamSession();
  if ("error" in auth) return auth.error;

  const data = await req.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) return invalid("Enter valid task details");

  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title || title.length > 200) return invalid("Enter a task title of 200 characters or less");

  const status: unknown = data.status ?? "TODO";
  if (!isTaskStatus(status)) return invalid("Choose a valid task status");

  const dueDate = calendarDate(data.dueDate);
  if (dueDate === null) return invalid("Choose a valid due date");

  let assigneeId: string | undefined;
  if (data.assigneeId !== undefined && data.assigneeId !== null && data.assigneeId !== "") {
    if (typeof data.assigneeId !== "string") return invalid("Choose a valid assignee");
    assigneeId = data.assigneeId;
  }

  const project = await db.project.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  if (assigneeId && !(await db.user.findUnique({ where: { id: assigneeId }, select: { id: true } }))) {
    return invalid("Choose a valid assignee");
  }

  const task = await db.task.create({
    data: {
      title,
      status,
      dueDate,
      projectId: params.id,
      assigneeId,
    },
  });

  return NextResponse.json({ task }, { status: 201 });
}
