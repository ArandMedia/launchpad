import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  currentDecisionDate,
  decisionItemKey,
  isDecisionQuadrant,
  isDecisionSourceKind,
  parseDecisionDate,
  type DecisionQuadrant,
  type DecisionSourceKind,
} from "@/lib/decision-matrix";
import { lifeOSOwner } from "@/lib/lifeos-auth";

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const invalid = (message = "Invalid request") => NextResponse.json({ error: message }, { status: 400 });

type MatrixResponseItem = {
  sourceKind: DecisionSourceKind;
  sourceId: string;
  title: string;
  context: string;
  dueAt: Date | null;
  createdAt: Date;
  projectId: string | null;
  projectName: string | null;
  clientId: string | null;
  clientName: string | null;
  quadrant: DecisionQuadrant | null;
  canReopen: boolean;
};

const activeProject = { archivedAt: null, status: { not: "COMPLETE" as const } };
const inPool = "POOL";

function contextForProject(project: { name: string; client: { companyName: string | null; name: string } }) {
  return `${project.client.companyName || project.client.name} · ${project.name}`;
}

function contextForAction(domainKey: string) {
  return `${domainKey.toLowerCase().replaceAll("_", " ")} · next action`;
}

function isActiveProject(project: { archivedAt: Date | null; status: string }) {
  return !project.archivedAt && project.status !== "COMPLETE";
}

export async function GET(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  const dateValue = req.nextUrl.searchParams.get("date") || currentDecisionDate();
  const date = parseDecisionDate(dateValue);
  if (!date) return invalid("Invalid date");
  const archive = req.nextUrl.searchParams.get("view") === "archive";

  const [tasks, milestones, actions, placements] = await Promise.all([
    db.task.findMany({
      where: archive ? { status: "DONE" } : { status: { not: "DONE" }, project: activeProject },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: { project: { include: { client: true } } },
    }),
    db.milestone.findMany({
      where: archive ? { completedAt: { not: null } } : { completedAt: null, project: activeProject },
      orderBy: [{ targetDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: { project: { include: { client: true } } },
    }),
    db.lifeOSAction.findMany({
      where: { ownerId, status: archive ? "DONE" : "OPEN" },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    db.lifeOSDecisionPlacement.findMany({
      where: { ownerId, date: { lte: date } },
      distinct: ["sourceKind", "sourceId"],
      orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
      select: { sourceKind: true, sourceId: true, quadrant: true },
    }),
  ]);

  const placementBySource = new Map(placements.map((item) => [decisionItemKey(item.sourceKind as DecisionSourceKind, item.sourceId), item]));
  const items: MatrixResponseItem[] = [
    ...tasks.map((item) => ({
      sourceKind: "PROJECT_TASK" as const,
      sourceId: item.id,
      title: item.title,
      context: contextForProject(item.project),
      dueAt: item.dueDate,
      createdAt: item.createdAt,
      projectId: item.project.id,
      projectName: item.project.name,
      clientId: item.project.client.id,
      clientName: item.project.client.companyName || item.project.client.name,
      canReopen: isActiveProject(item.project),
      completionOrder: item.updatedAt,
    })),
    ...milestones.map((item) => ({
      sourceKind: "MILESTONE" as const,
      sourceId: item.id,
      title: item.title,
      context: `${contextForProject(item.project)} · milestone`,
      dueAt: item.targetDate,
      createdAt: item.createdAt,
      projectId: item.project.id,
      projectName: item.project.name,
      clientId: item.project.client.id,
      clientName: item.project.client.companyName || item.project.client.name,
      canReopen: isActiveProject(item.project),
      completionOrder: item.completedAt ?? item.createdAt,
    })),
    ...actions.map((item) => ({
      sourceKind: "NEXT_ACTION" as const,
      sourceId: item.id,
      title: item.title,
      context: contextForAction(item.domainKey),
      dueAt: item.dueAt,
      createdAt: item.createdAt,
      projectId: null,
      projectName: null,
      clientId: null,
      clientName: null,
      canReopen: true,
      completionOrder: item.updatedAt,
    })),
  ].sort((left, right) => archive ? right.completionOrder.getTime() - left.completionOrder.getTime() : 0)
    .map(({ completionOrder: _completionOrder, ...item }) => {
      const quadrant = placementBySource.get(decisionItemKey(item.sourceKind, item.sourceId))?.quadrant;
      return { ...item, quadrant: isDecisionQuadrant(quadrant) ? quadrant : null };
    });

  return NextResponse.json({ date: dateValue, items });
}

export async function PATCH(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  const body = await req.json().catch(() => null);
  if (!body || !isDecisionSourceKind(body.sourceKind) || typeof body.sourceId !== "string" || !body.sourceId) return invalid();
  const { sourceKind, sourceId } = body as { sourceKind: DecisionSourceKind; sourceId: string };
  if (typeof body.completed === "boolean") return changeCompletion(ownerId, sourceKind, sourceId, body.completed);
  if (body.quadrant !== null && !isDecisionQuadrant(body.quadrant)) return invalid();

  const source = await openSource(ownerId, sourceKind, sourceId);
  if (!source) return fail();
  const date = parseDecisionDate(currentDecisionDate())!;
  const key = { ownerId, date, sourceKind, sourceId };
  const placement = {
    titleSnapshot: source.title,
    contextSnapshot: source.context,
    dueAtSnapshot: source.dueAt,
    quadrant: body.quadrant ?? inPool,
  };
  await db.lifeOSDecisionPlacement.upsert({
    where: { ownerId_date_sourceKind_sourceId: key },
    create: { ...key, ...placement },
    update: placement,
  });
  return NextResponse.json({ ok: true });
}

async function openSource(ownerId: string, kind: DecisionSourceKind, id: string) {
  if (kind === "PROJECT_TASK") {
    const item = await db.task.findFirst({
      where: { id, status: { not: "DONE" }, project: activeProject },
      include: { project: { include: { client: true } } },
    });
    return item && { title: item.title, context: contextForProject(item.project), dueAt: item.dueDate };
  }
  if (kind === "MILESTONE") {
    const item = await db.milestone.findFirst({
      where: { id, completedAt: null, project: activeProject },
      include: { project: { include: { client: true } } },
    });
    return item && { title: item.title, context: `${contextForProject(item.project)} · milestone`, dueAt: item.targetDate };
  }
  const item = await db.lifeOSAction.findFirst({ where: { id, ownerId, status: "OPEN" } });
  return item && { title: item.title, context: contextForAction(item.domainKey), dueAt: item.dueAt };
}

async function changeCompletion(ownerId: string, kind: DecisionSourceKind, id: string, completed: boolean) {
  let result: { count: number };
  if (kind === "PROJECT_TASK") {
    result = await db.task.updateMany({
      where: { id, project: activeProject, status: completed ? { not: "DONE" } : "DONE" },
      data: { status: completed ? "DONE" : "TODO" },
    });
  } else if (kind === "MILESTONE") {
    result = await db.milestone.updateMany({
      where: { id, project: activeProject, completedAt: completed ? null : { not: null } },
      data: { completedAt: completed ? new Date() : null },
    });
  } else {
    result = await db.lifeOSAction.updateMany({
      where: { id, ownerId, status: completed ? "OPEN" : "DONE" },
      data: { status: completed ? "DONE" : "OPEN" },
    });
  }
  return result.count ? NextResponse.json({ ok: true }) : fail();
}
