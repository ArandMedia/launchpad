"use client";

import { useEffect, useState } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import { interestRate, type Experiment } from "@/lib/exaptation-experiments";

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";

export default function ExperimentsPanel({ refresh }: { refresh: number }) {
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    clientApi<{ experiments: Experiment[] }>("/api/lifeos/exaptation/experiments").then((doc) => setExperiments(doc.experiments)).catch(() => undefined);
  }, [refresh]);

  async function act(id: string, action: "approve" | "end" | "delete") {
    if (busy) return;
    setBusy(id);
    setError("");
    try {
      const { experiment } = await clientApi<{ experiment: Experiment | null }>("/api/lifeos/exaptation/experiments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      setExperiments((items) => experiment ? items.map((item) => (item.id === id ? experiment : item)) : items.filter((item) => item.id !== id));
    } catch (caught) {
      setError(clientErrorMessage(caught));
    } finally {
      setBusy("");
    }
  }

  return <section className={card} aria-labelledby="experiments-heading">
    <h3 id="experiments-heading" className="text-lg font-semibold">Experiments</h3>
    <p className="mt-1 text-sm text-slate-400">The engine drafts a small page for a result and counts how many visitors press one button. Real people pressing it is better proof than any score. Each draft stays private until you approve it; after that it's public at its own link. Nothing is posted anywhere for you; the post is a draft to copy if you want.</p>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    {experiments.length === 0 && <p className="mt-3 text-sm text-slate-500">No experiments yet. Use “Draft an experiment” on any result.</p>}
    <ul className="mt-3 space-y-3">
      {experiments.map((experiment) => <li key={experiment.id} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-slate-100">{experiment.page.headline}</p>
            <p className="text-xs text-slate-400">{experiment.thing} to {experiment.targetField} · {experiment.status === "draft" ? "draft, private" : experiment.status === "live" ? `live since ${new Date(experiment.approvedAt ?? experiment.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : `ended · ${experiment.outcome}`}</p>
          </div>
          <p className="text-sm text-slate-300">{experiment.views} visits · {experiment.interested} interested ({interestRate(experiment)}%) · bar {experiment.metric.interestRatePct}% of {experiment.metric.visitorsNeeded}</p>
        </div>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-violet-300">Show the page and post</summary>
          <div className="mt-2 space-y-1 text-slate-300">
            <p>{experiment.page.subhead}</p>
            <ul className="list-disc pl-5">{experiment.page.bullets.map((bullet, index) => <li key={index}>{bullet}</li>)}</ul>
            <p><span className="text-slate-400">Question:</span> {experiment.page.question} <span className="text-slate-400">Button:</span> {experiment.page.cta}</p>
            {experiment.postDraft && <p className="whitespace-pre-line rounded-lg bg-slate-900 p-2 text-slate-200">{experiment.postDraft}</p>}
            {experiment.status === "live" && <p><span className="text-slate-400">Public link:</span> <a href={`/e/${experiment.slug}`} target="_blank" rel="noopener noreferrer" className="text-violet-300 underline">/e/{experiment.slug}</a></p>}
          </div>
        </details>
        <div className="mt-2 flex flex-wrap gap-2">
          {experiment.status === "draft" && <button type="button" disabled={Boolean(busy)} onClick={() => act(experiment.id, "approve")} className="min-h-11 rounded-lg bg-violet-500 px-3 text-sm font-semibold text-white hover:bg-violet-400 disabled:opacity-50">Approve and make public</button>}
          {experiment.status === "live" && <button type="button" disabled={Boolean(busy)} onClick={() => act(experiment.id, "end")} className={button}>End and score it</button>}
          {experiment.status !== "live" && <button type="button" disabled={Boolean(busy)} onClick={() => act(experiment.id, "delete")} className={button}>Delete</button>}
        </div>
      </li>)}
    </ul>
    <p className="mt-3 text-xs text-slate-500">Visit counts can include bots and repeat visits, so treat small numbers with care. A passed experiment goes to the hand-off queue and into the engine's lessons; a failed one goes into its lessons too.</p>
  </section>;
}
