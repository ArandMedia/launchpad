"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import {
  EXAPTATION_LIMITS,
  TRAIT_GROUPS,
  TRAIT_LABELS,
  buildTypeLabel,
  emptyTraits,
  originLabel,
  framingLabels,
  reportToMarkdown,
  thingKindLabel,
  transferLabel,
  type BuildType,
  type ExaptationFocus,
  type ExaptationMatch,
  type ExaptationMode,
  type ExaptationRun,
  type ExaptationStart,
  type ScoreKey,
  type TraitSet,
} from "@/lib/exaptation-engine";
import { SEED_CATALOG, catalogEntryFromRun, findCatalogEntry, mergeCatalog, parseCatalog, upsertCatalogEntry, type CatalogEntry } from "@/lib/exaptation-catalog";
import { TEST_OUTCOMES, trackedKey, type TestOutcome, type TrackedTest, type TrackerSummary } from "@/lib/exaptation-tracker";
import { readStored, writeStored } from "@/lib/browser-store";
import AccuracyPanel from "./accuracy-panel";
import ExperimentsPanel from "./experiments-panel";
import HandoffPanel from "./handoff-panel";
import PulsePanel from "./pulse-panel";

const HISTORY_KEY = "launchpad.exaptation.history.v3";
const CATALOG_KEY = "launchpad.exaptation.catalog.v1";

type Status = {
  configured: boolean;
  model: string;
  budget: { month: string; spentUsd: number; monthlyCapUsd: number; runCapUsd: number; remainingUsd: number; allowed: boolean } | null;
  handoff: { minPriority: number; minConfidence: number; feedEnabled: boolean };
  pulseEnabled: boolean;
};
type Learning = { tests: TrackedTest[]; summary: TrackerSummary };
type RunResult = ExaptationRun & { handoffAdded?: number };
const HISTORY_LIMIT = 20;
const RUN_TIMEOUT_MS = 300_000;

const problemExamples = [
  "Help renters find out which landlords fix things fast",
  "Match small farms with buyers before their crops spoil",
  "Help people stretch a tight grocery budget across a month",
  "Get the right local help to someone the moment they ask",
];

const buildTone: Record<BuildType, string> = {
  software: "border-emerald-500/50 text-emerald-200",
  hybrid: "border-amber-500/50 text-amber-200",
  physical: "border-rose-500/50 text-rose-200",
};

const startCopy: Record<ExaptationStart, { label: string; heading: string; hint: string; field: string; placeholder: string; who: string }> = {
  thing: {
    label: "Start from something that exists",
    heading: "What already exists?",
    hint: "Name a technology, material, method, biological trait or business model from any field. The engine breaks it into traits, finds where else it would work, and shows the proof.",
    field: "The existing thing",
    placeholder: "Hydraulic ram pump",
    who: "Who should it help",
  },
  problem: {
    label: "Start from a problem",
    heading: "What job needs doing?",
    hint: "Say what it has to do, not what it's called. The engine finds things already in use in other fields that do that job.",
    field: "The job",
    placeholder: "Keep food cold for a family without electricity",
    who: "Who struggles with it",
  },
};

const scoreLabels: Record<ScoreKey, string> = {
  fit: "Fit",
  evidence: "Evidence",
  affordability: "Affordable",
  ease: "Easy to build",
  reach: "Who it helps",
  demand: "Demand",
  software: "As software",
  risk: "Risk",
};

const field = "min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500";
const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";

function readHistory(): ExaptationRun[] {
  const parsed = readStored(HISTORY_KEY);
  return Array.isArray(parsed) ? parsed.filter((run) => run?.id && run?.report?.matches && run?.input?.subject && run?.report?.framing?.tree) : [];
}

const saveHistory = (runs: ExaptationRun[]) => writeStored(HISTORY_KEY, runs.slice(0, HISTORY_LIMIT));

function tone(value: number) {
  if (value >= 70) return "text-emerald-300";
  if (value >= 45) return "text-amber-300";
  return "text-rose-300";
}

function ScoreBar({ label, value, invert = false }: { label: string; value: number; invert?: boolean }) {
  const good = invert ? 5 - value : value;
  const color = good >= 4 ? "bg-emerald-400" : good >= 2 ? "bg-amber-400" : "bg-rose-400";
  return <div className="min-w-0">
    <div className="flex justify-between gap-2 text-xs text-slate-400"><span>{label}</span><span>{value}/5</span></div>
    <div className="mt-1 h-1.5 rounded-full bg-slate-800" aria-hidden="true">
      <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${(value / 5) * 100}%` }} />
    </div>
  </div>;
}

function TrackControl({ tracked, onChange }: { tracked: TrackedTest | undefined; onChange: (outcome: TestOutcome | null, note: string) => void }) {
  const [note, setNote] = useState(tracked?.note ?? "");
  const labels: Record<TestOutcome, string> = { planned: "Planned", running: "Running", passed: "Passed", failed: "Failed" };
  return <div className="mt-3 flex flex-wrap items-end gap-2">
    <label className="text-sm font-medium text-slate-300">
      Track this test
      <select value={tracked?.outcome ?? ""} onChange={(event) => onChange((event.target.value || null) as TestOutcome | null, note)} className={`${field} mt-1 w-36`}>
        <option value="">Not tracked</option>
        {TEST_OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{labels[outcome]}</option>)}
      </select>
    </label>
    {tracked && <label className="min-w-0 flex-1 basis-48 text-sm font-medium text-slate-300">
      What happened
      <input value={note} onChange={(event) => setNote(event.target.value)} onBlur={() => onChange(tracked.outcome, note)} maxLength={300} className={`${field} mt-1`} placeholder="Result, numbers, what you learned" />
    </label>}
  </div>;
}

function MatchCard({ match, rank, tracked, onTrack, onAction }: {
  match: ExaptationMatch;
  rank: number;
  tracked: TrackedTest | undefined;
  onTrack: (outcome: TestOutcome | null, note: string) => void;
  onAction: (action: "experiment" | "handoff") => Promise<string>;
}) {
  const [open, setOpen] = useState(rank === 1);
  const [actionNote, setActionNote] = useState("");
  const [acting, setActing] = useState(false);
  async function act(action: "experiment" | "handoff") {
    if (acting) return;
    setActing(true);
    setActionNote(await onAction(action));
    setActing(false);
  }
  const verified = match.evidence.filter((entry) => entry.verified).length;
  return <article className={card} aria-labelledby={`match-${rank}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-sm font-bold text-violet-200">{rank}</span>
        <div className="min-w-0">
          <h4 id={`match-${rank}`} className="text-lg font-semibold">{match.thing}</h4>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{thingKindLabel(match.thingKind)} · {match.sourceField} to {match.targetField} · {transferLabel(match.transferType)}</p>
          <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${buildTone[match.buildType]}`}>{buildTypeLabel(match.buildType)}</span>
          <span className="ml-1.5 mt-1 inline-block rounded-full border border-slate-600 px-2 py-0.5 text-xs text-slate-300">{originLabel(match.origin)}</span>
        </div>
      </div>
      <div className="flex gap-4 text-right">
        <div><p className="text-xs text-slate-400">Priority</p><p className={`text-2xl font-bold ${tone(match.priority)}`}>{match.priority}</p></div>
        <div><p className="text-xs text-slate-400">Confidence</p><p className={`text-2xl font-bold ${tone(match.confidence)}`}>{match.confidence}</p></div>
      </div>
    </div>

    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Used here · {match.sourceField}</p>
        <p className="mt-1 text-sm leading-6 text-slate-200">{match.sourceUse}</p>
      </div>
      <div className="rounded-xl border border-violet-500/50 bg-violet-950/20 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-300">Would work here · {match.targetField}</p>
        <p className="mt-1 text-sm leading-6 text-slate-100">{match.proposedUse}</p>
      </div>
    </div>
    <p className="mt-3 text-sm leading-6 text-slate-300"><span className="font-semibold text-slate-100">Why it transfers: </span>{match.mechanism}</p>
    {match.traitsUsed.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Traits it relies on">
      {match.traitsUsed.map((trait, index) => <li key={index} className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">{trait}</li>)}
    </ul>}

    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
      {(Object.keys(scoreLabels) as ScoreKey[]).map((key) => <ScoreBar key={key} label={scoreLabels[key]} value={match.scores[key]} invert={key === "risk"} />)}
    </div>

    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-4 min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800">
      {open ? "Hide the math, evidence and test" : "Show the math, evidence and test"}
    </button>

    {open && <div className="mt-4 space-y-4 text-sm leading-6">
      {match.quantitative && <section>
        <h5 className="font-semibold text-slate-100">The math</h5>
        <p className="mt-1 whitespace-pre-line text-slate-300">{match.quantitative}</p>
      </section>}
      <section>
        <h5 className="font-semibold text-slate-100">Evidence <span className="font-normal text-slate-400">({verified} of {match.evidence.length} found in live search)</span></h5>
        {match.evidence.length === 0 && <p className="mt-1 text-slate-400">No evidence was given. Treat this transfer as unproven.</p>}
        <ul className="mt-1 space-y-2">
          {match.evidence.map((entry, index) => <li key={index} className="rounded-lg border border-slate-800 bg-slate-950/50 p-2">
            <p className="text-slate-200">{entry.claim}</p>
            <p className="mt-1 text-xs text-slate-400">
              {entry.kind.replace("_", " ")} · {entry.url
                ? <a href={entry.url} target="_blank" rel="noopener noreferrer" className="text-violet-300 underline underline-offset-2">{entry.sourceTitle || new URL(entry.url).hostname}</a>
                : <span>{entry.sourceTitle || "general knowledge"}</span>}
              {entry.verified ? <span className="ml-1 text-emerald-300">· found in live search</span> : <span className="ml-1 text-amber-300">· not checked</span>}
            </p>
          </li>)}
        </ul>
      </section>
      {match.demandSignal && <section>
        <h5 className="font-semibold text-slate-100">Demand</h5>
        <p className="mt-1 text-slate-300">{match.demandSignal}</p>
      </section>}
      {match.consensus && <section>
        <h5 className="font-semibold text-slate-100">Consensus</h5>
        <p className="mt-1 text-slate-300">{match.consensus}</p>
      </section>}
      {match.whoItHelps && <section>
        <h5 className="font-semibold text-slate-100">Who it helps</h5>
        <p className="mt-1 text-slate-300">{match.whoItHelps}</p>
      </section>}
      {match.risks.length > 0 && <section>
        <h5 className="font-semibold text-slate-100">Risks</h5>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-300">{match.risks.map((risk, index) => <li key={index}>{risk}</li>)}</ul>
      </section>}
      <section className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3">
        <h5 className="font-semibold text-emerald-200">Cheap test · about ${match.cheapTest.costUsd.toLocaleString("en-US")} · {match.cheapTest.days} days</h5>
        <p className="mt-1 text-slate-200">{match.cheapTest.hypothesis}</p>
        {match.cheapTest.steps.length > 0 && <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-300">{match.cheapTest.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>}
        <p className="mt-2 text-slate-300"><span className="font-semibold text-emerald-200">Keep going if: </span>{match.cheapTest.successSignal}</p>
        <p className="mt-1 text-slate-300"><span className="font-semibold text-rose-200">Stop if: </span>{match.cheapTest.stopSignal}</p>
        <TrackControl tracked={tracked} onChange={onTrack} />
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={acting} onClick={() => act("experiment")} className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50">Draft an experiment</button>
        <button type="button" disabled={acting} onClick={() => act("handoff")} className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50">Send to the hand-off queue</button>
        {acting && <span role="status" className="text-sm text-slate-400">Working…</span>}
        {actionNote && !acting && <span role="status" className="text-sm text-slate-300">{actionNote}</span>}
      </div>
    </div>}
  </article>;
}

function RunView({ run, tracked, onTrack, onAction }: {
  run: RunResult;
  tracked: TrackedTest[];
  onTrack: (match: ExaptationMatch, index: number, outcome: TestOutcome | null, note: string) => void;
  onAction: (match: ExaptationMatch, action: "experiment" | "handoff") => Promise<string>;
}) {
  const [copied, setCopied] = useState(false);
  const [hidePhysical, setHidePhysical] = useState(false);
  const shown = run.report.matches.map((match, index) => ({ match, index })).filter(({ match }) => !hidePhysical || match.buildType !== "physical");
  const physicalCount = run.report.matches.filter((match) => match.buildType === "physical").length;
  const hasTraits = TRAIT_GROUPS.some((group) => run.report.framing.traits[group].length > 0);
  const { framing } = run.report;
  const labels = framingLabels(run.input.start);
  async function copy() {
    try {
      await navigator.clipboard.writeText(reportToMarkdown(run));
      setCopied(true);
      globalThis.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return <div className="space-y-4">
    <section className={card} aria-labelledby="framing-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">{run.input.start === "thing" ? "New uses for" : "Existing things for"} · {run.input.subject}</p>
          <h3 id="framing-heading" className="mt-1 text-xl font-semibold">{framing.summary || run.input.subject}</h3>
          <p className="mt-1 text-xs text-slate-400">
            {new Date(run.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · {run.input.focus === "software" ? "software focus" : "any build type"} · {run.input.mode === "deep" ? `${run.searches} web searches` : "quick run, sources not checked"}
            {typeof run.costUsd === "number" ? ` · cost about $${run.costUsd.toFixed(2)}` : ""}
            {run.capped ? " · spend cap skipped some web search" : ""}
            {run.input.lessons?.length ? ` · learned from ${run.input.lessons.length} past results` : ""}
            {run.handoffAdded ? ` · ${run.handoffAdded} sent to the hand-off queue` : ""}
          </p>
        </div>
        <button type="button" onClick={copy} className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800">
          {copied ? "Copied" : "Copy as Markdown"}
        </button>
      </div>
      {hasTraits && <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TRAIT_GROUPS.map((group) => framing.traits[group].length > 0 && <div key={group} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{TRAIT_LABELS[group]}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-slate-300">{framing.traits[group].map((trait, index) => <li key={index}>{trait}</li>)}</ul>
        </div>)}
      </div>}
      {framing.tree.length > 0 && <div className="mt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{labels.tree}</p>
        <ul className="mt-1 grid gap-2 sm:grid-cols-2">
          {framing.tree.map((node, index) => <li key={index} className="rounded-xl border border-slate-800 bg-slate-950/50 p-2 text-sm">
            <span className="font-semibold text-slate-100">{node.node}</span>
            {node.children.length > 0 && <span className="text-slate-400"> · {node.children.join(" · ")}</span>}
          </li>)}
        </ul>
      </div>}
      {framing.functions.length > 0 && <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{labels.functions}</p>}
      {framing.functions.length > 0 && <ul className="mt-1 flex flex-wrap gap-2">
        {framing.functions.map((fn, index) => <li key={index} className="rounded-full border border-slate-700 bg-slate-950/60 px-3 py-1 text-sm text-slate-200">
          <span className="font-semibold">{fn.verb}</span> {fn.object}{fn.conditions ? <span className="text-slate-400"> · {fn.conditions}</span> : null}
        </li>)}
      </ul>}
      <dl className="mt-3 grid gap-3 text-sm md:grid-cols-3">
        {framing.whoStrugglesMost && <div><dt className="font-semibold text-slate-100">Who struggles most</dt><dd className="mt-1 text-slate-300">{framing.whoStrugglesMost}</dd></div>}
        {framing.tension && <div><dt className="font-semibold text-slate-100">{labels.tension}</dt><dd className="mt-1 text-slate-300">{framing.tension}</dd></div>}
        {framing.idealResult && <div><dt className="font-semibold text-slate-100">{labels.idealResult}</dt><dd className="mt-1 text-slate-300">{framing.idealResult}</dd></div>}
      </dl>
    </section>

    {run.report.matches.length === 0 && <p className="rounded-xl border border-amber-500/60 bg-amber-950/30 p-3 text-sm text-amber-100">No proven transfers came back. Try naming the thing more specifically, or wording the problem as a job, like “keep food cold without power”.</p>}
    {physicalCount > 0 && <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
      <input type="checkbox" checked={hidePhysical} onChange={(event) => setHidePhysical(event.target.checked)} className="h-4 w-4 accent-violet-400" />
      Hide the {physicalCount} {physicalCount === 1 ? "result that needs" : "results that need"} a physical build
    </label>}
    {shown.map(({ match, index }) => <MatchCard
      key={`${run.id}-${index}`}
      match={match}
      rank={index + 1}
      tracked={tracked.find((test) => test.key === trackedKey(run.id, index))}
      onTrack={(outcome, note) => onTrack(match, index, outcome, note)}
      onAction={(action) => onAction(match, action)}
    />)}

    {(run.report.rejected.length > 0 || run.report.openQuestions.length > 0) && <div className="grid gap-4 md:grid-cols-2">
      {run.report.rejected.length > 0 && <section className={card}>
        <h4 className="font-semibold">Considered and rejected</h4>
        <ul className="mt-2 space-y-2 text-sm">{run.report.rejected.map((miss, index) => <li key={index}><span className="font-semibold text-slate-100">{miss.thing}: </span><span className="text-slate-300">{miss.whyNot}</span></li>)}</ul>
      </section>}
      {run.report.openQuestions.length > 0 && <section className={card}>
        <h4 className="font-semibold">Questions that would change the ranking</h4>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{run.report.openQuestions.map((question, index) => <li key={index}>{question}</li>)}</ul>
      </section>}
    </div>}
    <p className="text-xs leading-5 text-slate-500">Priority weighs fit, evidence, cost, ease and who it helps, with the people struggling most counted heavily; with the software focus it also weighs how buildable it is as software, and physical builds rank a little lower. Confidence is how likely the transfer is to work; it stays at 55 or below until at least one claim is found in a live source. These scores are the model's honest estimates, not guarantees; your test results are what sharpen them.</p>
  </div>;
}

export default function ExaptationWorkspace() {
  const [start, setStart] = useState<ExaptationStart>("thing");
  const [subject, setSubject] = useState("");
  const [who, setWho] = useState("");
  const [constraints, setConstraints] = useState("");
  const [mode, setMode] = useState<ExaptationMode>("deep");
  const [focus, setFocus] = useState<ExaptationFocus>("software");
  const [knownTraits, setKnownTraits] = useState<TraitSet>(emptyTraits());
  const [myCatalog, setMyCatalog] = useState<CatalogEntry[]>([]);
  const [learning, setLearning] = useState<Learning>({ tests: [], summary: { tracked: 0, finished: 0, passed: 0, failed: 0, hitRate: null, avgConfidencePassed: null, avgConfidenceFailed: null } });
  const tracked = learning.tests;
  const [matchCount, setMatchCount] = useState<number>(EXAPTATION_LIMITS.defaultMatches);
  const [status, setStatus] = useState<Status | null>(null);
  const [history, setHistory] = useState<RunResult[]>([]);
  const [current, setCurrent] = useState<RunResult | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = readHistory();
    setHistory(saved);
    setCurrent(saved[0] ?? null);
    setMyCatalog(parseCatalog(readStored(CATALOG_KEY)));
    clientApi<Learning>("/api/lifeos/exaptation/learning").then(setLearning).catch(() => undefined);
    // The Garden sends customer feedback here as a new problem-first seed.
    const problem = new URLSearchParams(window.location.search).get("problem")?.trim().slice(0, EXAPTATION_LIMITS.subject);
    if (problem) {
      setStart("problem");
      setSubject(problem);
    }
  }, []);

  useEffect(() => {
    clientApi<Status>("/api/lifeos/exaptation").then(setStatus).catch(() => setStatus(null));
  }, [refresh]);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await clientApi<RunResult>("/api/lifeos/exaptation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start, subject, who, constraints, mode, focus, matchCount, knownTraits: start === "thing" ? traitsFor(subject) : undefined }),
      }, RUN_TIMEOUT_MS);
      const next = [result, ...history.filter((item) => item.id !== result.id)].slice(0, HISTORY_LIMIT);
      setHistory(next);
      saveHistory(next);
      setCurrent(result);
      const entry = catalogEntryFromRun(result);
      if (entry) {
        const nextCatalog = upsertCatalogEntry(myCatalog, entry);
        setMyCatalog(nextCatalog);
        writeStored(CATALOG_KEY, nextCatalog);
      }
      setRefresh((value) => value + 1);
    } catch (caught) {
      setError(clientErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const catalog = mergeCatalog(SEED_CATALOG, myCatalog);

  // Known traits for the thing: the ones picked from the catalog, or a catalog
  // entry whose name matches what was typed.
  function traitsFor(name: string) {
    if (TRAIT_GROUPS.some((group) => knownTraits[group].length)) return knownTraits;
    return findCatalogEntry(name, catalog)?.traits ?? emptyTraits();
  }

  function pick(entry: CatalogEntry) {
    setSubject(entry.name);
    setKnownTraits(entry.traits);
  }

  async function track(runId: string, match: ExaptationMatch, index: number, outcome: TestOutcome | null, note: string) {
    const key = trackedKey(runId, index);
    try {
      const next = await clientApi<Learning>("/api/lifeos/exaptation/learning", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(outcome
          ? { key, runId, thing: match.thing, targetField: match.targetField, confidence: match.confidence, priority: match.priority, outcome, note }
          : { key, remove: true }),
      });
      setLearning(next);
    } catch (caught) {
      setError(clientErrorMessage(caught));
    }
  }

  async function matchAction(match: ExaptationMatch, action: "experiment" | "handoff") {
    try {
      if (action === "experiment") {
        await clientApi("/api/lifeos/exaptation/experiments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "draft", subject: current?.input.subject ?? "", match }) }, 120_000);
        setRefresh((value) => value + 1);
        return "Draft ready in Experiments below. Nothing is public until you approve it.";
      }
      const result = await clientApi<{ added: number }>("/api/lifeos/exaptation/handoff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "queue", subject: current?.input.subject ?? "", match }) }, 120_000);
      setRefresh((value) => value + 1);
      return result.added ? "Added to the hand-off queue below." : "It's already in the hand-off queue.";
    } catch (caught) {
      return clientErrorMessage(caught);
    }
  }

  const summary = learning.summary;

  function remove(id: string) {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    saveHistory(next);
    if (current?.id === id) setCurrent(next[0] ?? null);
  }

  return <div className="mt-5 space-y-5">
    {status && !status.configured && <p role="status" className="rounded-xl border border-amber-500/60 bg-amber-950/30 p-3 text-sm text-amber-100">
      The Exaptation Engine is built but not switched on yet. Add an ANTHROPIC_API_KEY to the LaunchPAD project in Vercel, then redeploy.
    </p>}
    {status?.budget && <p className={`rounded-xl border p-3 text-sm ${status.budget.allowed ? "border-slate-700 bg-slate-900 text-slate-300" : "border-amber-500/60 bg-amber-950/30 text-amber-100"}`}>
      Spent ${status.budget.spentUsd.toFixed(2)} of this month's ${status.budget.monthlyCapUsd} cap · up to ${status.budget.runCapUsd} per run before web search is cut back.
      {!status.budget.allowed && " The cap is reached, so new runs wait until next month."}
    </p>}

    <form onSubmit={run} className={card} aria-labelledby="exaptation-form-heading" aria-busy={busy}>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Where to start">
        {(Object.keys(startCopy) as ExaptationStart[]).map((value) => <button key={value} type="button" role="radio" aria-checked={start === value} onClick={() => { setStart(value); setSubject(""); setKnownTraits(emptyTraits()); }} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${start === value ? "border-violet-400 bg-violet-950/30 text-violet-100" : "border-slate-600 text-slate-300 hover:bg-slate-800"}`}>
          {startCopy[value].label}
        </button>)}
      </div>
      <h3 id="exaptation-form-heading" className="mt-4 text-xl font-semibold">{startCopy[start].heading}</h3>
      <p className="mt-1 text-sm text-slate-400">{startCopy[start].hint}</p>
      <label className="mt-4 block text-sm font-medium text-slate-300">
        {startCopy[start].field}
        <textarea value={subject} onChange={(event) => { setSubject(event.target.value); setKnownTraits(emptyTraits()); }} maxLength={EXAPTATION_LIMITS.subject} rows={start === "thing" ? 2 : 3} required className={`${field} mt-1`} placeholder={startCopy[start].placeholder} />
      </label>
      {start === "thing" && <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">From the trait catalog{myCatalog.length ? ` · ${myCatalog.length} added by your runs` : ""}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {start === "thing"
          ? catalog.slice(0, 18).map((entry) => <button key={entry.name} type="button" onClick={() => pick(entry)} title={`${entry.field} · ${thingKindLabel(entry.kind)}`} className={`min-h-9 rounded-full border px-3 text-xs hover:bg-slate-800 ${subject === entry.name ? "border-violet-400 text-violet-100" : entry.source === "mine" ? "border-violet-700 text-slate-200" : "border-slate-700 text-slate-300"}`}>{entry.name}</button>)
          : problemExamples.map((example) => <button key={example} type="button" onClick={() => setSubject(example)} className="min-h-9 rounded-full border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">{example}</button>)}
      </div>
      {start === "thing" && TRAIT_GROUPS.some((group) => knownTraits[group].length) && <p className="mt-2 text-xs text-slate-400">
        Known traits go in as a head start: {TRAIT_GROUPS.map((group) => `${knownTraits[group].length} ${TRAIT_LABELS[group].toLowerCase()}`).join(", ")}.
      </p>}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium text-slate-300">
          {startCopy[start].who} <span className="font-normal text-slate-500">(optional)</span>
          <input value={who} onChange={(event) => setWho(event.target.value)} maxLength={EXAPTATION_LIMITS.who} className={`${field} mt-1`} placeholder="Rural families, renters, small farms…" />
        </label>
        <label className="block text-sm font-medium text-slate-300">
          Limits <span className="font-normal text-slate-500">(optional)</span>
          <input value={constraints} onChange={(event) => setConstraints(event.target.value)} maxLength={EXAPTATION_LIMITS.constraints} className={`${field} mt-1`} placeholder="Under $50, no grid power, local parts" />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <fieldset className="text-sm">
          <legend className="font-medium text-slate-300">Focus</legend>
          <div className="mt-1 flex gap-2">
            {([["software", "Software I can build"], ["any", "Any build"]] as const).map(([value, label]) => <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${focus === value ? "border-violet-400 bg-violet-950/30" : "border-slate-600"}`}>
              <input type="radio" name="focus" value={value} checked={focus === value} onChange={() => setFocus(value)} className="accent-violet-400" />
              {label}
            </label>)}
          </div>
        </fieldset>
        <fieldset className="text-sm">
          <legend className="font-medium text-slate-300">Depth</legend>
          <div className="mt-1 flex gap-2">
            {([["deep", "Deep: check sources on the web"], ["quick", "Quick: no web search"]] as const).map(([value, label]) => <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ${mode === value ? "border-violet-400 bg-violet-950/30" : "border-slate-600"}`}>
              <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="accent-violet-400" />
              {label}
            </label>)}
          </div>
        </fieldset>
        <label className="text-sm font-medium text-slate-300">
          Results
          <select value={matchCount} onChange={(event) => setMatchCount(Number(event.target.value))} className={`${field} mt-1 w-24`}>
            {Array.from({ length: EXAPTATION_LIMITS.maxMatches - EXAPTATION_LIMITS.minMatches + 1 }, (_, index) => EXAPTATION_LIMITS.minMatches + index).map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy || subject.trim().length < (start === "thing" ? 3 : 8) || status?.configured === false || status?.budget?.allowed === false} className="min-h-11 rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 disabled:opacity-50">
          {busy ? "Searching other fields…" : start === "thing" ? "Find new uses" : "Find existing things"}
        </button>
      </div>
      {busy && <p role="status" className="mt-3 text-sm text-slate-400">{mode === "deep" ? "A deep run breaks the subject down, searches each level, then critiques itself, reading real sources along the way. It can take three or four minutes." : "A quick run makes the same three passes without web search, usually in one to two minutes."} You can leave this tab open while it works.</p>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    </form>

    {current && <RunView run={current} tracked={tracked} onTrack={(match, index, outcome, note) => track(current.id, match, index, outcome, note)} onAction={matchAction} />}

    <section className={card} aria-labelledby="tracker-heading">
      <h3 id="tracker-heading" className="text-lg font-semibold">Cheap-test hit rate</h3>
      <p className="mt-1 text-sm text-slate-400">Track a cheap test from any result, then mark it passed or failed. Finished results, along with experiment and hand-off outcomes, go into every future run as lessons, so the engine leans toward what has worked for you.</p>
      {summary.tracked === 0
        ? <p className="mt-3 text-sm text-slate-500">No tests tracked yet.</p>
        : <>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-400">Tracked</dt><dd className="text-2xl font-bold">{summary.tracked}</dd></div>
            <div><dt className="text-slate-400">Finished</dt><dd className="text-2xl font-bold">{summary.finished}</dd></div>
            <div><dt className="text-slate-400">Hit rate</dt><dd className="text-2xl font-bold">{summary.hitRate === null ? "–" : `${summary.hitRate}%`}</dd></div>
            <div><dt className="text-slate-400">Avg confidence, passed vs failed</dt><dd className="text-lg font-semibold">{summary.avgConfidencePassed ?? "–"} vs {summary.avgConfidenceFailed ?? "–"}</dd></div>
          </dl>
          <ul className="mt-3 divide-y divide-slate-800 text-sm">
            {tracked.slice(0, 10).map((test) => <li key={test.key} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="min-w-0 text-slate-200">{test.thing} <span className="text-slate-500">to {test.targetField}{test.source && test.source !== "test" ? ` · ${test.source}` : ""}</span></span>
              <span className={test.outcome === "passed" ? "text-emerald-300" : test.outcome === "failed" ? "text-rose-300" : "text-slate-400"}>{test.outcome} · confidence {test.confidence}</span>
            </li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-500">If passed tests don't carry higher confidence than failed ones, the confidence score needs retuning.</p>
        </>}
    </section>

    <ExperimentsPanel refresh={refresh} />
    <PulsePanel enabled={status?.pulseEnabled ?? false} />
    <HandoffPanel refresh={refresh} thresholds={status?.handoff ?? null} onChanged={() => clientApi<Learning>("/api/lifeos/exaptation/learning").then(setLearning).catch(() => undefined)} />
    <AccuracyPanel />

    {history.length > 0 && <section className={card} aria-labelledby="exaptation-history-heading">
      <h3 id="exaptation-history-heading" className="text-lg font-semibold">Past runs</h3>
      <p className="mt-1 text-xs text-slate-500">Saved in this browser only.</p>
      <ul className="mt-3 divide-y divide-slate-800">
        {history.map((item) => <li key={item.id} className="flex items-center gap-2 py-1">
          <button type="button" onClick={() => setCurrent(item)} aria-current={current?.id === item.id ? "true" : undefined} className="flex min-h-11 min-w-0 flex-1 flex-col items-start rounded-md px-1.5 text-left hover:bg-slate-800">
            <span className="w-full truncate text-sm font-medium text-slate-200">{item.input.subject}</span>
            <span className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {item.input.start === "thing" ? "new uses" : "existing things"} · {item.report.matches.length} results</span>
          </button>
          <button type="button" onClick={() => remove(item.id)} aria-label={`Remove run: ${item.input.subject}`} className="min-h-11 rounded-md px-2 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200">Remove</button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
