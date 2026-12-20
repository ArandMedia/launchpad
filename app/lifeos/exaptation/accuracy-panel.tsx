"use client";

import { useEffect, useState } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import { readStored, writeStored } from "@/lib/browser-store";
import { summarizeBacktest, type BacktestResult } from "@/lib/exaptation-backtest";

const ACCURACY_KEY = "launchpad.exaptation.accuracy.v1";
const CASE_TIMEOUT_MS = 300_000;

type CaseInfo = { id: string; split: "tune" | "holdout"; start: "thing" | "problem"; year: string };
type CaseRun = BacktestResult & { answer: string; error?: string };
type AccuracyRun = { version: string; model: string; finishedAt: string; results: CaseRun[] };

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";

function readRuns(): AccuracyRun[] {
  const parsed = readStored(ACCURACY_KEY);
  return Array.isArray(parsed) ? parsed.filter((run) => run?.version && Array.isArray(run?.results)) : [];
}

function Summary({ results }: { results: BacktestResult[] }) {
  const rows = [["All cases", summarizeBacktest(results)], ["Tuning cases", summarizeBacktest(results, "tune")], ["Held-out cases", summarizeBacktest(results, "holdout")]] as const;
  return <table className="mt-3 w-full text-left text-sm">
    <thead className="text-xs text-slate-400"><tr><th className="py-1 font-medium">Set</th><th className="font-medium">Cases</th><th className="font-medium">Top 1</th><th className="font-medium">Top 3</th><th className="font-medium">Anywhere</th></tr></thead>
    <tbody>{rows.map(([label, row]) => <tr key={label} className="border-t border-slate-800"><td className="py-1.5 text-slate-200">{label}</td><td>{row.cases}</td><td>{row.top1}%</td><td>{row.top3}%</td><td>{row.anywhere}%</td></tr>)}</tbody>
  </table>;
}

export default function AccuracyPanel() {
  const [info, setInfo] = useState<{ version: string; configured: boolean; model: string; cases: CaseInfo[] } | null>(null);
  const [runs, setRuns] = useState<AccuracyRun[]>([]);
  const [live, setLive] = useState<CaseRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setRuns(readRuns());
    clientApi<{ version: string; configured: boolean; model: string; cases: CaseInfo[] }>("/api/lifeos/exaptation/backtest").then(setInfo).catch(() => setInfo(null));
  }, []);

  async function runCheck() {
    if (!info || busy) return;
    setBusy(true);
    setError("");
    const results: CaseRun[] = [];
    setLive([]);
    let model = info.model;
    for (const testCase of info.cases) {
      try {
        const response = await clientApi<{ model: string; answer: string; result: BacktestResult }>("/api/lifeos/exaptation/backtest", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ caseId: testCase.id }),
        }, CASE_TIMEOUT_MS);
        model = response.model;
        results.push({ ...response.result, answer: response.answer });
      } catch (caught) {
        results.push({ id: testCase.id, split: testCase.split, rank: null, returned: 0, topThings: [], answer: "", error: clientErrorMessage(caught) });
      }
      setLive([...results]);
    }
    const scored = results.filter((result) => !result.error);
    if (scored.length) {
      const next = [{ version: info.version, model, finishedAt: new Date().toISOString(), results }, ...runs].slice(0, 10);
      setRuns(next);
      writeStored(ACCURACY_KEY, next);
    }
    if (scored.length < results.length) setError(`${results.length - scored.length} of ${results.length} cases didn't run. Their errors are listed below.`);
    setBusy(false);
  }

  const shown = live.length ? live : runs[0]?.results ?? [];
  return <section className={card} aria-labelledby="accuracy-heading">
    <h3 id="accuracy-heading" className="text-lg font-semibold">Accuracy check on past exaptations</h3>
    <p className="mt-1 text-sm text-slate-400">
      Runs the engine on {info?.cases.length ?? "a set of"} well-documented jumps, like burrs to Velcro and citation counts to web search, described as they looked before the jump, without the answer. It scores whether the real transfer lands in the top results. Held-out cases are kept apart so the engine isn't tuned to the test. Each case is a quick run, about one engine call.
    </p>
    <p className="mt-1 text-xs text-slate-500">These jumps are famous, so a model may remember them. A good score shows it surfaces and ranks known transfers well; the cheap-test hit rate above is the measure of new ones.</p>
    <button type="button" onClick={runCheck} disabled={busy || !info?.configured} className="mt-3 min-h-11 rounded-lg border border-violet-400 px-4 text-sm font-semibold text-violet-100 hover:bg-violet-950/40 disabled:opacity-50">
      {busy ? `Checking ${live.length + 1} of ${info?.cases.length ?? 0}…` : "Run the accuracy check"}
    </button>
    {info && !info.configured && <p className="mt-2 text-xs text-amber-200">Needs the ANTHROPIC_API_KEY before it can run.</p>}
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {shown.length > 0 && <>
      <Summary results={shown.filter((result) => !result.error)} />
      <ul className="mt-3 divide-y divide-slate-800 text-sm">
        {shown.map((result) => <li key={result.id} className="py-2">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-slate-200">{result.answer || result.id} <span className="text-xs text-slate-500">({result.split === "tune" ? "tuning" : "held out"})</span></span>
            <span className={result.error ? "text-amber-300" : result.rank === 1 ? "text-emerald-300" : result.rank ? "text-amber-300" : "text-rose-300"}>
              {result.error ? "didn't run" : result.rank ? `found at #${result.rank}` : "missed"}
            </span>
          </div>
          {result.error ? <p className="text-xs text-slate-500">{result.error}</p> : result.rank !== 1 && result.topThings.length > 0 && <p className="text-xs text-slate-500">Top picks instead: {result.topThings.join("; ")}</p>}
        </li>)}
      </ul>
    </>}
    {runs.length > 1 && <div className="mt-4">
      <h4 className="text-sm font-semibold text-slate-200">Earlier checks</h4>
      <ul className="mt-1 space-y-1 text-xs text-slate-400">
        {runs.slice(1).map((run) => {
          const all = summarizeBacktest(run.results.filter((result) => !result.error));
          const held = summarizeBacktest(run.results.filter((result) => !result.error), "holdout");
          return <li key={run.finishedAt}>{new Date(run.finishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · check {run.version} · {run.model} · top 3: {all.top3}% overall, {held.top3}% held out</li>;
        })}
      </ul>
    </div>}
  </section>;
}
