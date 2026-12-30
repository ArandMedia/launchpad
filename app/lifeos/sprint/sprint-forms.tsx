"use client";

import { useState, type FormEvent } from "react";
import { SPRINT_MEASURES, shiftDay, SPRINT_DAYS, isDay, type SprintDomain } from "@/lib/lifeos-scorecard";

type Draft = { measureKey: string; target: string; purpose: string };
const field = "lifeos-editable mt-1.5 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300";
const primary = "min-h-11 rounded-lg bg-violet-200 px-5 text-sm font-semibold text-violet-950 hover:bg-violet-100 disabled:opacity-50";
const areas: Array<{ domainKey: SprintDomain; label: string; purpose: string }> = [
  { domainKey: "HEALTH", label: "Health", purpose: "Why does this matter to you?" },
  { domainKey: "WEALTH", label: "Wealth", purpose: "Why does this matter to you?" },
  { domainKey: "ARANDMEDIA", label: "Business", purpose: "Who does this help, and does it give them more or cost them less?" },
];
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric" });

function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(body: object) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/lifeos/sprint", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Unable to save. Your answers are still here. Try again.");
      window.location.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save. Try again.");
      setBusy(false);
    }
  }
  return { busy, error, save };
}

export function SprintSetup({ startDay, editing, saved = {} }: { startDay: string; editing?: string; saved?: Partial<Record<SprintDomain, Draft>> }) {
  const { busy, error, save } = useSave();
  const [start, setStart] = useState(startDay);
  const [drafts, setDrafts] = useState(() => Object.fromEntries(areas.map(({ domainKey }) => [domainKey, saved[domainKey] ?? { measureKey: SPRINT_MEASURES.find((measure) => measure.domainKey === domainKey)!.key, target: "", purpose: "" }])) as Record<SprintDomain, Draft>);
  const change = (domainKey: SprintDomain, next: Partial<Draft>) => setDrafts((current) => ({ ...current, [domainKey]: { ...current[domainKey], ...next } }));
  const targets = areas.flatMap(({ domainKey }) => drafts[domainKey].target.trim() ? [drafts[domainKey]] : []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void save({ kind: "sprint", startDay: start, editing, targets });
  }

  return <form onSubmit={submit} className="space-y-4">
    <label className="block max-w-56 text-sm font-semibold text-slate-200">First day
      <input type="date" required value={start} onChange={(event) => setStart(event.target.value)} className={field} />
    </label>
    {isDay(start) && <p className="text-sm text-slate-400">Runs 13 weeks, through {shortDate.format(new Date(`${shiftDay(start, SPRINT_DAYS - 1)}T00:00:00Z`))}. Leave a target blank to leave that area out.</p>}
    {areas.map(({ domainKey, label, purpose }) => {
      const measures = SPRINT_MEASURES.filter((measure) => measure.domainKey === domainKey);
      const draft = drafts[domainKey];
      const measure = measures.find(({ key }) => key === draft.measureKey)!;
      return <fieldset key={domainKey} className="rounded-2xl border border-slate-700 bg-slate-900 p-4">
        <legend className="px-1 text-sm font-semibold text-violet-200">{label}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-200">What to move
            <select value={draft.measureKey} onChange={(event) => change(domainKey, { measureKey: event.target.value })} className={field}>
              {measures.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-200">{measure.kind === "SUM" ? "Total by the last day" : "Where it should be on the last day"}{measure.unit === "USD" ? " ($)" : ""}
            <input type="number" inputMode="decimal" min={0} step="any" value={draft.target} onChange={(event) => change(domainKey, { target: event.target.value })} className={field} />
          </label>
        </div>
        <label className="mt-3 block text-sm font-semibold text-slate-200">{purpose} <span className="font-normal text-slate-400">(optional)</span>
          <textarea rows={2} maxLength={1500} value={draft.purpose} onChange={(event) => change(domainKey, { purpose: event.target.value })} className={field} />
        </label>
      </fieldset>;
    })}
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    <button disabled={busy || !targets.length} className={primary}>{busy ? "Saving…" : editing ? "Save changes" : "Start this sprint"}</button>
  </form>;
}

export function SprintReview({ startDay, saved }: { startDay: string; saved: { observation: string; recommendation: string; decision: string } | null }) {
  const { busy, error, save } = useSave();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save({ kind: "sprint-review", startDay, observation: form.get("observation"), recommendation: form.get("recommendation"), decision: form.get("decision") });
  }
  return <form onSubmit={submit} className="space-y-4">
    <label className="block text-sm font-semibold text-slate-200">What did you accomplish, and where did you come up short?
      <textarea name="observation" rows={3} maxLength={5000} defaultValue={saved?.observation} className={field} />
    </label>
    <label className="block text-sm font-semibold text-slate-200">Why did you come up short, and what will make sure you hit it next time?
      <textarea name="recommendation" rows={3} maxLength={5000} defaultValue={saved?.recommendation} className={field} />
    </label>
    <label className="block text-sm font-semibold text-slate-200">What needs to get done next sprint, and why?
      <textarea name="decision" rows={3} maxLength={5000} defaultValue={saved?.decision} className={field} />
    </label>
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    <button disabled={busy} className={primary}>{busy ? "Saving…" : saved ? "Save changes" : "Save sprint review"}</button>
  </form>;
}
