"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  currentDecisionDate,
  decisionItemKey,
  isDecisionQuadrant,
  type DecisionQuadrant,
  type DecisionSourceKind,
} from "@/lib/decision-matrix";
import { LIFEOS_TIME_ZONE } from "@/lib/lifeos-time";
import ViewSwitch from "../view-switch";

type DecisionItem = {
  sourceKind: DecisionSourceKind;
  sourceId: string;
  title: string;
  context: string;
  dueAt: string | null;
  createdAt: string;
  projectId: string | null;
  projectName: string | null;
  clientId: string | null;
  clientName: string | null;
  quadrant: DecisionQuadrant | null;
  canReopen: boolean;
};

type MatrixData = { date: string; items: DecisionItem[] };
type DueFilter = "ALL" | "OVERDUE" | "TODAY" | "NEXT_7_DAYS" | "NO_DUE_DATE";
type SortMode = "DUE_SOON" | "PROJECT" | "CLIENT" | "TITLE" | "NEWEST";
const views = [["active", "Active work"], ["archive", "Archive"]] as const;

const quadrants: Array<{
  id: DecisionQuadrant;
  number: string;
  title: string;
  axis: string;
  guidance: string;
  tone: string;
}> = [
  { id: "DO_NOW", number: "1", title: "Do now", axis: "Urgent + important", guidance: "Protect time and act today.", tone: "border-rose-500/60 bg-rose-950/20" },
  { id: "SCHEDULE", number: "2", title: "Schedule", axis: "Important + not urgent", guidance: "Decide when this will move.", tone: "border-violet-500/60 bg-violet-950/20" },
  { id: "DELEGATE", number: "3", title: "Delegate", axis: "Urgent + not important", guidance: "Assign, automate, or shorten it.", tone: "border-amber-500/60 bg-amber-950/20" },
  { id: "ELIMINATE", number: "4", title: "Eliminate or defer", axis: "Not urgent + not important", guidance: "Question whether this belongs today.", tone: "border-slate-600 bg-slate-900/70" },
];

function sourceLabel(kind: DecisionSourceKind) {
  if (kind === "PROJECT_TASK") return "Project task";
  if (kind === "MILESTONE") return "Milestone";
  return "Next action";
}

function dueLabel(value: string | null) {
  if (!value) return "No due date";
  return `Due ${new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, month: "short", day: "numeric", year: "numeric" }).format(new Date(value))}`;
}

function localDateForInstant(value: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LIFEOS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addCalendarDays(value: string, days: number) {
  const date = new Date(`${value}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function TaskCard({ item, archived, disabled, busy, onMove, onComplete, onDragStart, onDragEnd }: {
  item: DecisionItem;
  archived?: boolean;
  disabled: boolean;
  busy: boolean;
  onMove: (item: DecisionItem, quadrant: DecisionQuadrant | null) => void;
  onComplete: (item: DecisionItem, completed: boolean) => void;
  onDragStart: (event: DragEvent<HTMLElement>, item: DecisionItem) => void;
  onDragEnd: () => void;
}) {
  const placementLabel = quadrants.find(({ id }) => id === item.quadrant)?.title ?? "Task pool";
  return <article aria-busy={busy} className="min-w-0 rounded-xl border border-slate-700 bg-slate-950/75 p-3">
    <div className="flex items-start gap-3">
      {!archived && <span
        draggable={!disabled}
        onDragStart={(event) => onDragStart(event, item)}
        onDragEnd={onDragEnd}
        aria-hidden="true"
        title="Drag to a quadrant"
        className="hidden shrink-0 cursor-grab select-none rounded-lg border border-slate-600 px-2 py-1 text-lg text-violet-300 [@media(hover:hover)_and_(pointer:fine)]:block"
      >⠿</span>}
      <div className="min-w-0 flex-1 break-words">
        <p className="font-semibold text-slate-100">{item.title}</p>
        <p className="mt-1 text-sm text-slate-400">{item.context}</p>
        <p className="mt-1 text-xs text-slate-400">{sourceLabel(item.sourceKind)} · {dueLabel(item.dueAt)}</p>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-end gap-2">
      {archived
        ? <p className="mr-auto text-sm text-emerald-300">Completed · {placementLabel}</p>
        : <label className="min-w-0 flex-1 basis-36 text-sm font-medium text-slate-300">
            Placement
            <span className="relative mt-1 block">
              <select
                aria-label={`Placement for ${item.title}`}
                disabled={disabled}
                value={item.quadrant ?? ""}
                onChange={(event) => onMove(item, isDecisionQuadrant(event.target.value) ? event.target.value : null)}
                className="min-h-11 w-full min-w-0 appearance-none truncate rounded-lg border border-slate-600 bg-slate-800 py-2 pl-3 pr-9 text-base text-slate-100 disabled:opacity-60"
              >
                <option value="">Task pool</option>
                {quadrants.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-2 w-2 -translate-y-2/3 rotate-45 border-b-2 border-r-2 border-violet-300" />
            </span>
          </label>}
      {(!archived || item.canReopen) && <button
        type="button"
        disabled={disabled}
        aria-label={`${archived ? "Reopen" : "Complete"} ${item.title}`}
        onClick={() => onComplete(item, !archived)}
        className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-60"
      >{archived ? "Reopen" : "Complete"}</button>}
    </div>
  </article>;
}

export default function DecisionMatrixWorkspace() {
  const [data, setData] = useState<MatrixData | null>(null);
  const [archive, setArchive] = useState<DecisionItem[] | null>(null);
  const [view, setView] = useState<"active" | "archive">("active");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [hoverQuadrant, setHoverQuadrant] = useState<DecisionQuadrant | null>(null);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | DecisionSourceKind>("ALL");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [dueFilter, setDueFilter] = useState<DueFilter>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("DUE_SOON");
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const dragKeyRef = useRef("");
  const mutationPending = useRef(false);

  async function load() {
    setError("");
    const response = await fetch("/api/lifeos/decision-matrix", { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load today’s decision matrix");
    const next: MatrixData = await response.json();
    if (!mutationPending.current) setData(next);
  }

  useEffect(() => {
    load().catch((caught) => setError(caught instanceof Error ? caught.message : "Unable to load today’s decision matrix"));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!mutationPending.current && data && data.date !== currentDecisionDate()) {
        load().catch(() => setError("Unable to refresh the matrix for today."));
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [data]);

  useEffect(() => {
    if (view !== "archive" || busyKey) return;
    const controller = new AbortController();
    fetch("/api/lifeos/decision-matrix?view=archive", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load the archive");
        const result: MatrixData = await response.json();
        if (!controller.signal.aborted) setArchive(result.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Unable to load the archive. Switch back and reopen Archive to retry.");
      });
    return () => controller.abort();
  }, [view, busyKey]);
  const unplacedItems = useMemo(() => (data?.items ?? []).filter((item) => !item.quadrant), [data]);
  const projectOptions = useMemo(() => {
    const projects = new Map<string, { id: string; name: string; clientName: string; count: number }>();
    for (const item of data?.items ?? []) {
      if (!item.projectId || !item.projectName) continue;
      const existing = projects.get(item.projectId);
      projects.set(item.projectId, {
        id: item.projectId,
        name: item.projectName,
        clientName: item.clientName ?? "",
        count: (existing?.count ?? 0) + (item.quadrant ? 0 : 1),
      });
    }
    return [...projects.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [data]);
  const clientOptions = useMemo(() => {
    const clients = new Map<string, { id: string; name: string; count: number }>();
    for (const item of data?.items ?? []) {
      if (!item.clientId || !item.clientName) continue;
      const existing = clients.get(item.clientId);
      clients.set(item.clientId, { id: item.clientId, name: item.clientName, count: (existing?.count ?? 0) + (item.quadrant ? 0 : 1) });
    }
    return [...clients.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [data]);
  const pool = useMemo(() => {
    const query = search.trim().toLowerCase();
    const today = data?.date ?? currentDecisionDate();
    const nextWeek = addCalendarDays(today, 7);
    const filtered = unplacedItems.filter((item) => {
      if (sourceFilter !== "ALL" && item.sourceKind !== sourceFilter) return false;
      if (projectFilter !== "ALL" && item.projectId !== projectFilter) return false;
      if (clientFilter !== "ALL" && item.clientId !== clientFilter) return false;
      const dueDate = item.dueAt ? localDateForInstant(item.dueAt) : null;
      if (dueFilter === "OVERDUE" && (!dueDate || dueDate >= today)) return false;
      if (dueFilter === "TODAY" && dueDate !== today) return false;
      if (dueFilter === "NEXT_7_DAYS" && (!dueDate || dueDate < today || dueDate > nextWeek)) return false;
      if (dueFilter === "NO_DUE_DATE" && dueDate) return false;
      return !query || item.title.toLowerCase().includes(query) || item.context.toLowerCase().includes(query);
    });
    return filtered.sort((left, right) => {
      if (sortMode === "TITLE") return left.title.localeCompare(right.title);
      if (sortMode === "PROJECT") return (left.projectName ?? "zzzz").localeCompare(right.projectName ?? "zzzz") || left.title.localeCompare(right.title);
      if (sortMode === "CLIENT") return (left.clientName ?? "zzzz").localeCompare(right.clientName ?? "zzzz") || left.title.localeCompare(right.title);
      if (sortMode === "NEWEST") return new Date(right.createdAt).valueOf() - new Date(left.createdAt).valueOf();
      if (left.dueAt && right.dueAt) return new Date(left.dueAt).valueOf() - new Date(right.dueAt).valueOf();
      if (left.dueAt) return -1;
      if (right.dueAt) return 1;
      return left.title.localeCompare(right.title);
    });
  }, [clientFilter, data?.date, dueFilter, projectFilter, search, sortMode, sourceFilter, unplacedItems]);
  const activeFilterCount = [sourceFilter !== "ALL", projectFilter !== "ALL", clientFilter !== "ALL", dueFilter !== "ALL"].filter(Boolean).length;

  function clearFilters() {
    setSearch("");
    setSourceFilter("ALL");
    setProjectFilter("ALL");
    setClientFilter("ALL");
    setDueFilter("ALL");
    setSortMode("DUE_SOON");
  }

  async function updateItem(item: DecisionItem, change: { quadrant: DecisionQuadrant | null } | { completed: boolean }) {
    if (mutationPending.current) return;
    mutationPending.current = true;
    const key = decisionItemKey(item.sourceKind, item.sourceId);
    const matches = (candidate: DecisionItem) => decisionItemKey(candidate.sourceKind, candidate.sourceId) === key;
    setBusyKey(key);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/lifeos/decision-matrix", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKind: item.sourceKind, sourceId: item.sourceId, ...change }),
      });
      if (!response.ok) throw new Error("Unable to update that item. Refresh if its status changed elsewhere.");
      if ("quadrant" in change) {
        setData((current) => current && {
          ...current,
          items: current.items.map((candidate) => matches(candidate) ? { ...candidate, quadrant: change.quadrant } : candidate),
        });
        const destination = quadrants.find(({ id }) => id === change.quadrant)?.title ?? "Task pool";
        setNotice(`${item.title} moved to ${destination}.`);
      } else {
        setData((current) => ({
          date: current?.date ?? currentDecisionDate(),
          items: change.completed
            ? (current?.items ?? []).filter((candidate) => !matches(candidate))
            : [...(current?.items ?? []).filter((candidate) => !matches(candidate)), item],
        }));
        setArchive((current) => change.completed ? null : current?.filter((candidate) => !matches(candidate)) ?? null);
        setNotice(change.completed ? `${item.title} moved to Archive.` : `${item.title} reopened.`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update that item");
    } finally {
      mutationPending.current = false;
      setBusyKey("");
    }
  }

  function beginNativeDrag(event: DragEvent<HTMLElement>, item: DecisionItem) {
    const key = decisionItemKey(item.sourceKind, item.sourceId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", key);
    dragKeyRef.current = key;
  }

  function endDrag() {
    dragKeyRef.current = "";
    setHoverQuadrant(null);
  }

  function nativeDrop(event: DragEvent<HTMLElement>, quadrant: DecisionQuadrant) {
    if (!dragKeyRef.current) return;
    event.preventDefault();
    const key = dragKeyRef.current;
    const item = data?.items.find((candidate) => decisionItemKey(candidate.sourceKind, candidate.sourceId) === key);
    endDrag();
    if (item && item.quadrant !== quadrant) void updateItem(item, { quadrant });
  }

  function renderCard(item: DecisionItem, archived = false) {
    const key = decisionItemKey(item.sourceKind, item.sourceId);
    return <TaskCard key={key} item={item} archived={archived} busy={busyKey === key}
      disabled={Boolean(busyKey)}
      onMove={(candidate, quadrant) => void updateItem(candidate, { quadrant })}
      onComplete={(candidate, completed) => void updateItem(candidate, { completed })}
      onDragStart={beginNativeDrag} onDragEnd={endDrag}
    />;
  }

  return <div className="mt-5 space-y-5">
    <ViewSwitch label="Decision Matrix views" views={views} current={view} onChange={(next) => { setError(""); setView(next); }} />
    <p role="status" className="sr-only">{notice}</p>
    {error && <p role="alert" className="rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}

    {view === "archive" ? (
      <section className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-labelledby="decision-archive-heading">
        <h3 id="decision-archive-heading" className="text-xl font-semibold">Completed work</h3>
        {archive === null && !error && <p className="mt-3 text-sm text-slate-400">Loading the archive…</p>}
        {archive?.length === 0 && <p className="mt-3 text-sm text-slate-400">No completed items yet.</p>}
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {archive?.map((item) => renderCard(item, true))}
        </div>
      </section>
    ) : <>
    <section className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-labelledby="matrix-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">Today · {data?.date ?? currentDecisionDate()}</p>
          <h3 id="matrix-heading" className="mt-1 text-xl font-semibold">What deserves attention today?</h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">Use Placement on any task to move it. Complete sends it to Archive.</p>
        </div>
        <a href="#task-pool-heading" className="lifeos-view-link border border-slate-700">Go to task pool</a>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {quadrants.map((quadrant) => {
          const items = data?.items.filter((item) => item.quadrant === quadrant.id) ?? [];
          const active = hoverQuadrant === quadrant.id;
          return <section
            key={quadrant.id}
            data-quadrant={quadrant.id}
            onDragOver={(event) => {
              if (!dragKeyRef.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setHoverQuadrant(quadrant.id);
            }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHoverQuadrant(null); }}
            onDrop={(event) => nativeDrop(event, quadrant.id)}
            className={`min-w-0 rounded-2xl border p-4 transition md:min-h-52 ${quadrant.tone} ${active ? "border-violet-300 ring-2 ring-violet-300/40" : ""}`}
            aria-labelledby={`quadrant-${quadrant.id}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold">{quadrant.number}</span>
                <div><h4 id={`quadrant-${quadrant.id}`} className="font-semibold">{quadrant.title}</h4><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{quadrant.axis}</p></div>
              </div>
              <span className="text-sm text-slate-400">{items.length}</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">{quadrant.guidance}</p>
            <div className="mt-3 grid gap-2">
              {items.map((item) => renderCard(item))}
              {!items.length && <p className="text-sm text-slate-500">No tasks placed</p>}
            </div>
          </section>;
        })}
      </div>
    </section>

    <section className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-labelledby="task-pool-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h3 id="task-pool-heading" className="mt-1 text-xl font-semibold">Task pool</h3><p className="mt-1 text-sm text-slate-400">Open project tasks, milestones, and Pillars next actions without a placement.</p></div>
        <span className="text-sm font-semibold text-slate-300">{pool.length} of {unplacedItems.length} showing</span>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(13rem,18rem)_12rem]">
        <label className="text-sm font-medium text-slate-300">Search tasks<input value={search} onChange={(event) => setSearch(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100 focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-300/30" placeholder="Task, project, client…" /></label>
        <label className="text-sm font-medium text-slate-300">Project<select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100"><option value="ALL">All projects</option>{projectOptions.map((project) => <option key={project.id} value={project.id}>{project.name}{project.clientName ? ` · ${project.clientName}` : ""} ({project.count})</option>)}</select></label>
        <label className="text-sm font-medium text-slate-300">Source<select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100"><option value="ALL">All open work</option><option value="PROJECT_TASK">Project tasks</option><option value="MILESTONE">Milestones</option><option value="NEXT_ACTION">Next actions</option></select></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={moreFiltersOpen} onClick={() => setMoreFiltersOpen((open) => !open)} className="min-h-11 rounded-lg border border-slate-600 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-800">{moreFiltersOpen ? "Hide" : "More"} filters{activeFilterCount ? ` · ${activeFilterCount} active` : ""}</button>
        {(activeFilterCount > 0 || search || sortMode !== "DUE_SOON") && <button type="button" onClick={clearFilters} className="min-h-11 rounded-lg px-4 text-sm font-semibold text-violet-300 hover:bg-violet-950/40">Clear filters</button>}
      </div>
      {moreFiltersOpen && <div className="mt-3 grid gap-3 rounded-xl border border-slate-700 bg-slate-950/45 p-3 sm:grid-cols-3">
        <label className="text-sm font-medium text-slate-300">Client<select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100"><option value="ALL">All clients</option>{clientOptions.map((client) => <option key={client.id} value={client.id}>{client.name} ({client.count})</option>)}</select></label>
        <label className="text-sm font-medium text-slate-300">Due date<select value={dueFilter} onChange={(event) => setDueFilter(event.target.value as DueFilter)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100"><option value="ALL">Any due date</option><option value="OVERDUE">Overdue</option><option value="TODAY">Due today</option><option value="NEXT_7_DAYS">Due in 7 days</option><option value="NO_DUE_DATE">No due date</option></select></label>
        <label className="text-sm font-medium text-slate-300">Sort by<select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-base text-slate-100"><option value="DUE_SOON">Due soon</option><option value="PROJECT">Project</option><option value="CLIENT">Client</option><option value="TITLE">A–Z</option><option value="NEWEST">Newest added</option></select></label>
      </div>}
      <div className="mt-4 grid max-h-[42rem] gap-3 overflow-y-auto overscroll-contain pr-1 lg:grid-cols-2">
        {pool.map((item) => renderCard(item))}
        {!pool.length && <p className="rounded-xl border border-dashed border-slate-700 p-5 text-center text-sm text-slate-400 lg:col-span-2">{data ? "No unplaced tasks match this view." : error ? "Tasks are unavailable." : "Loading tasks…"}</p>}
      </div>
    </section>

    </>}
  </div>;
}
