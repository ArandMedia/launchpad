"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import {
  IDEA_ENGINE_LIMITS,
  reportToMarkdown,
  transferLabel,
  type ExaptationMatch,
  type IdeaEngineMode,
  type IdeaEngineRun,
  type ScoreKey,
} from "@/lib/idea-engine";

const HISTORY_KEY = "launchpad.ideaEngine.history.v1";
const HISTORY_LIMIT = 20;
const RUN_TIMEOUT_MS = 300_000;

const examples = [
  "Move water uphill to a garden without grid power",
  "Keep food cold for a family without electricity",
  "Give a family clean drinking water for under $5 a month",
  "Build a safe, warm shelter in a weekend for under $500",
];

const scoreLabels: Record<ScoreKey, string> = {
  fit: "Fit",
  evidence: "Evidence",
  affordability: "Affordable",
  ease: "Easy to build",
  reach: "Who it helps",
  risk: "Risk",
};

const field = "min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500";
const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";

function readHistory(): IdeaEngineRun[] {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((run) => run?.id && run?.report && run?.input) : [];
  } catch {
    return [];
  }
}

function saveHistory(runs: IdeaEngineRun[]) {
  try {
    globalThis.localStorage?.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, HISTORY_LIMIT)));
  } catch {
    // Storage can be full or blocked; the current run still shows on screen.
  }
}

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

function MatchCard({ match, rank }: { match: ExaptationMatch; rank: number }) {
  const [open, setOpen] = useState(rank === 1);
  const verified = match.evidence.filter((entry) => entry.verified).length;
  return <article className={card} aria-labelledby={`match-${rank}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-sm font-bold text-violet-200">{rank}</span>
        <div className="min-w-0">
          <h4 id={`match-${rank}`} className="text-lg font-semibold">{match.title}</h4>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{match.sourceField} · {transferLabel(match.transferType)}</p>
        </div>
      </div>
      <div className="flex gap-4 text-right">
        <div><p className="text-xs text-slate-400">Priority</p><p className={`text-2xl font-bold ${tone(match.priority)}`}>{match.priority}</p></div>
        <div><p className="text-xs text-slate-400">Confidence</p><p className={`text-2xl font-bold ${tone(match.confidence)}`}>{match.confidence}</p></div>
      </div>
    </div>

    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Used here</p>
        <p className="mt-1 text-sm leading-6 text-slate-200">{match.sourceUse}</p>
      </div>
      <div className="rounded-xl border border-violet-500/50 bg-violet-950/20 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-300">Could work here</p>
        <p className="mt-1 text-sm leading-6 text-slate-100">{match.proposedUse}</p>
      </div>
    </div>
    <p className="mt-3 text-sm leading-6 text-slate-300"><span className="font-semibold text-slate-100">Why it transfers: </span>{match.mechanism}</p>

    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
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
        {match.evidence.length === 0 && <p className="mt-1 text-slate-400">No evidence was given. Treat this one as a hunch.</p>}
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
      </section>
    </div>}
  </article>;
}

function RunView({ run }: { run: IdeaEngineRun }) {
  const [copied, setCopied] = useState(false);
  const { framing } = run.report;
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
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">The job to be done</p>
          <h3 id="framing-heading" className="mt-1 text-xl font-semibold">{framing.restatedNeed || run.input.need}</h3>
          <p className="mt-1 text-xs text-slate-400">
            {new Date(run.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · {run.input.mode === "deep" ? `${run.searches} web searches` : "quick run, sources not checked"}
          </p>
        </div>
        <button type="button" onClick={copy} className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800">
          {copied ? "Copied" : "Copy as Markdown"}
        </button>
      </div>
      {framing.functions.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">
        {framing.functions.map((fn, index) => <li key={index} className="rounded-full border border-slate-700 bg-slate-950/60 px-3 py-1 text-sm text-slate-200">
          <span className="font-semibold">{fn.verb}</span> {fn.object}{fn.conditions ? <span className="text-slate-400"> · {fn.conditions}</span> : null}
        </li>)}
      </ul>}
      <dl className="mt-3 grid gap-3 text-sm md:grid-cols-3">
        {framing.whoStrugglesMost && <div><dt className="font-semibold text-slate-100">Who struggles most</dt><dd className="mt-1 text-slate-300">{framing.whoStrugglesMost}</dd></div>}
        {framing.contradiction && <div><dt className="font-semibold text-slate-100">The contradiction</dt><dd className="mt-1 text-slate-300">{framing.contradiction}</dd></div>}
        {framing.idealResult && <div><dt className="font-semibold text-slate-100">Ideal result</dt><dd className="mt-1 text-slate-300">{framing.idealResult}</dd></div>}
      </dl>
    </section>

    {run.report.matches.length === 0 && <p className="rounded-xl border border-amber-500/60 bg-amber-950/30 p-3 text-sm text-amber-100">No matches came back. Try wording the problem as a job, like “keep food cold without power”.</p>}
    {run.report.matches.map((match, index) => <MatchCard key={`${run.id}-${index}`} match={match} rank={index + 1} />)}

    {(run.report.nearMisses.length > 0 || run.report.openQuestions.length > 0) && <div className="grid gap-4 md:grid-cols-2">
      {run.report.nearMisses.length > 0 && <section className={card}>
        <h4 className="font-semibold">Near misses</h4>
        <ul className="mt-2 space-y-2 text-sm">{run.report.nearMisses.map((miss, index) => <li key={index}><span className="font-semibold text-slate-100">{miss.idea}: </span><span className="text-slate-300">{miss.whyNot}</span></li>)}</ul>
      </section>}
      {run.report.openQuestions.length > 0 && <section className={card}>
        <h4 className="font-semibold">Questions that would change the ranking</h4>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{run.report.openQuestions.map((question, index) => <li key={index}>{question}</li>)}</ul>
      </section>}
    </div>}
    <p className="text-xs leading-5 text-slate-500">Priority weighs fit, evidence, cost, ease and who it helps, with the people struggling most counted heavily. Confidence is how likely the transfer is to work; it stays at 55 or below until at least one claim is found in a live source.</p>
  </div>;
}

export default function IdeaEngineWorkspace() {
  const [need, setNeed] = useState("");
  const [who, setWho] = useState("");
  const [constraints, setConstraints] = useState("");
  const [mode, setMode] = useState<IdeaEngineMode>("deep");
  const [matchCount, setMatchCount] = useState<number>(IDEA_ENGINE_LIMITS.defaultMatches);
  const [status, setStatus] = useState<{ configured: boolean; model: string } | null>(null);
  const [history, setHistory] = useState<IdeaEngineRun[]>([]);
  const [current, setCurrent] = useState<IdeaEngineRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = readHistory();
    setHistory(saved);
    setCurrent(saved[0] ?? null);
    clientApi<{ configured: boolean; model: string }>("/api/lifeos/idea-engine")
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await clientApi<IdeaEngineRun>("/api/lifeos/idea-engine", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ need, who, constraints, mode, matchCount }),
      }, RUN_TIMEOUT_MS);
      const next = [result, ...history.filter((item) => item.id !== result.id)].slice(0, HISTORY_LIMIT);
      setHistory(next);
      saveHistory(next);
      setCurrent(result);
    } catch (caught) {
      setError(clientErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function remove(id: string) {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    saveHistory(next);
    if (current?.id === id) setCurrent(next[0] ?? null);
  }

  return <div className="mt-5 space-y-5">
    {status && !status.configured && <p role="status" className="rounded-xl border border-amber-500/60 bg-amber-950/30 p-3 text-sm text-amber-100">
      The Idea Engine is built but not switched on yet. Add an ANTHROPIC_API_KEY to the LaunchPAD project in Vercel, then redeploy.
    </p>}

    <form onSubmit={run} className={card} aria-labelledby="idea-form-heading" aria-busy={busy}>
      <h3 id="idea-form-heading" className="text-xl font-semibold">What needs solving?</h3>
      <p className="mt-1 text-sm text-slate-400">Say what it has to do, not what it's called. “Lift water 10 feet with no power” finds more than “a pump”.</p>
      <label className="mt-4 block text-sm font-medium text-slate-300">
        The problem
        <textarea value={need} onChange={(event) => setNeed(event.target.value)} maxLength={IDEA_ENGINE_LIMITS.need} rows={3} required className={`${field} mt-1`} placeholder="Keep food cold for a family without electricity" />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {examples.map((example) => <button key={example} type="button" onClick={() => setNeed(example)} className="min-h-9 rounded-full border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800">{example}</button>)}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium text-slate-300">
          Who struggles with it <span className="font-normal text-slate-500">(optional)</span>
          <input value={who} onChange={(event) => setWho(event.target.value)} maxLength={IDEA_ENGINE_LIMITS.who} className={`${field} mt-1`} placeholder="Rural families, renters, small farms…" />
        </label>
        <label className="block text-sm font-medium text-slate-300">
          Limits <span className="font-normal text-slate-500">(optional)</span>
          <input value={constraints} onChange={(event) => setConstraints(event.target.value)} maxLength={IDEA_ENGINE_LIMITS.constraints} className={`${field} mt-1`} placeholder="Under $50, no grid power, local parts" />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-4">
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
          Matches
          <select value={matchCount} onChange={(event) => setMatchCount(Number(event.target.value))} className={`${field} mt-1 w-24`}>
            {Array.from({ length: IDEA_ENGINE_LIMITS.maxMatches - IDEA_ENGINE_LIMITS.minMatches + 1 }, (_, index) => IDEA_ENGINE_LIMITS.minMatches + index).map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy || need.trim().length < 8 || status?.configured === false} className="min-h-11 rounded-lg bg-violet-500 px-4 text-sm font-semibold text-white hover:bg-violet-400 disabled:opacity-50">
          {busy ? "Searching other fields…" : "Find matches"}
        </button>
      </div>
      {busy && <p role="status" className="mt-3 text-sm text-slate-400">{mode === "deep" ? "A deep run reads real sources and can take two or three minutes." : "A quick run usually takes under a minute."} You can leave this tab open while it works.</p>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    </form>

    {current && <RunView run={current} />}

    {history.length > 0 && <section className={card} aria-labelledby="idea-history-heading">
      <h3 id="idea-history-heading" className="text-lg font-semibold">Past runs</h3>
      <p className="mt-1 text-xs text-slate-500">Saved in this browser only.</p>
      <ul className="mt-3 divide-y divide-slate-800">
        {history.map((item) => <li key={item.id} className="flex items-center gap-2 py-1">
          <button type="button" onClick={() => setCurrent(item)} aria-current={current?.id === item.id ? "true" : undefined} className="flex min-h-11 min-w-0 flex-1 flex-col items-start rounded-md px-1.5 text-left hover:bg-slate-800">
            <span className="w-full truncate text-sm font-medium text-slate-200">{item.input.need}</span>
            <span className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {item.report.matches.length} matches</span>
          </button>
          <button type="button" onClick={() => remove(item.id)} aria-label={`Remove run: ${item.input.need}`} className="min-h-11 rounded-md px-2 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200">Remove</button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
