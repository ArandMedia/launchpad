import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import Link from "@/app/components/StableLink";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { addLocal, floorLocal, nowInChicago } from "@/lib/lifeos-time";

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900/70 p-4 sm:p-5";
const link = "inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold";
const labels = { DISCOVERY: "Discovery", IN_PROGRESS: "In progress", REVIEW: "In review", BLOCKED: "Blocked", COMPLETE: "Complete" };
const openProject = { archivedAt: null, status: { not: "COMPLETE" as const } };
const showProjectName = { select: { id: true, name: true, client: { select: { name: true, companyName: true } } } };
const displayDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!await lifeOSOwner()) notFound();
  const query = (await searchParams).q;
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  const match = { contains: q, mode: "insensitive" as const };
  const today = floorLocal(nowInChicago(), "DAY");
  const midnight = new Date(`${today.slice(0, 10)}T00:00:00Z`);
  const cutoff = new Date(`${addLocal(today, "day", 7).slice(0, 10)}T00:00:00Z`);
  const [projects, total, blocked, tasks, milestones] = await Promise.all([
    db.project.findMany({
      where: { ...openProject, ...(q ? { OR: [{ name: match }, { client: { name: match } }, { client: { companyName: match } }] } : {}) },
      orderBy: { updatedAt: "desc" }, take: 12,
      select: { id: true, name: true, status: true, targetDate: true, client: { select: { name: true, companyName: true } } },
    }),
    db.project.count({ where: openProject }),
    db.project.count({ where: { archivedAt: null, status: "BLOCKED" } }),
    db.task.findMany({ where: { status: { not: "DONE" }, dueDate: { lt: cutoff }, project: openProject }, orderBy: { dueDate: "asc" }, take: 6, select: { id: true, title: true, dueDate: true, project: showProjectName } }),
    db.milestone.findMany({ where: { completedAt: null, targetDate: { lt: cutoff }, project: openProject }, orderBy: { targetDate: "asc" }, take: 6, select: { id: true, title: true, targetDate: true, project: showProjectName } }),
  ]);
  const due = [
    ...tasks.map((item) => ({ ...item, date: item.dueDate, kind: "Task" })),
    ...milestones.map((item) => ({ ...item, date: item.targetDate, kind: "Milestone" })),
  ].sort((a, b) => a.date!.valueOf() - b.date!.valueOf()).slice(0, 6);

  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-3xl font-bold tracking-tight">Work</h2><p className="mt-1 text-sm text-slate-400">ArandMedia &amp; AM Brands</p></div>
      <div className="flex flex-wrap gap-2">
        <Link className={`${link} border border-slate-700 text-slate-200 hover:bg-slate-800`} href="/clients">Clients</Link>
        <Link className={`${link} bg-violet-200 text-violet-950 hover:bg-violet-100`} href="/projects/new">New project</Link>
      </div>
    </header>
    <section className={card} aria-labelledby="work-due">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id="work-due" className="text-lg font-semibold">Needs attention</h3>
        <Link href="/lifeos/decision-matrix" className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-200">Open Decision Matrix</Link>
      </div>
      {due.length ? <ul className="divide-y divide-slate-800">
        {due.map(({ id, title, project, date, kind }) => <li key={id}>
          <Link href={`/projects/${project.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-md px-1 py-2 hover:bg-slate-800">
            <div className="min-w-0"><p className="break-words font-medium">{title}</p><p className="break-words text-sm text-slate-400">{kind} · {project.name} · {project.client.companyName || project.client.name}</p></div>
            <span className={`text-sm ${date! < midnight ? "text-amber-200" : "text-slate-300"}`}>{date! < midnight ? "Overdue · " : "Due "}{displayDate.format(date!)}</span>
          </Link>
        </li>)}
      </ul> : <p className="mt-1 text-sm text-slate-400">No project tasks or milestones are due in the next seven days.</p>}
    </section>
    <section className={card} aria-labelledby="work-projects">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 id="work-projects" className="text-lg font-semibold">Active projects</h3><p className="mt-1 text-sm text-slate-400">{total} active · {blocked} blocked</p></div>
        <Link className={`${link} text-violet-200`} href="/?view=projects">Full portfolio</Link>
      </div>
      <form action="/lifeos/work" className="mb-3 mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="work-search">Find a project, client or brand</label>
        <input id="work-search" name="q" type="search" defaultValue={q} maxLength={100} placeholder="Search projects, clients or brands" className="min-h-11 min-w-0 flex-1 basis-44 rounded-lg border border-slate-600 bg-slate-950 px-3 text-base" />
        <button className={`${link} border border-slate-700 text-slate-200 hover:bg-slate-800`}>Search</button>
        {q && <Link href="/lifeos/work" className={`${link} text-slate-300`}>Clear</Link>}
      </form>
      {projects.length ? <ul className="divide-y divide-slate-800">
        {projects.map((project) => <li key={project.id}>
          <Link href={`/projects/${project.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-md px-1 py-2 hover:bg-slate-800">
            <div className="min-w-0"><p className="break-words font-medium">{project.name}</p><p className="break-words text-sm text-slate-400">{project.client.companyName || project.client.name}</p></div>
            <p className={`text-sm ${project.status === "BLOCKED" ? "text-amber-200" : "text-slate-300"}`}>{labels[project.status]}{project.targetDate && ` · ${displayDate.format(project.targetDate)}`}</p>
          </Link>
        </li>)}
      </ul> : <p className="mt-2 text-sm text-slate-400">{q ? "No projects match that search." : "No active projects."}</p>}
    </section>
  </div>;
}
