"use client";

import { useState, type FormEvent } from "react";
import Link from "@/app/components/StableLink";

const field = "mt-1.5 min-h-16 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300";

export default function WeeklyReviewForm({ periodStart }: { periodStart: string }) {
  const [decision, setDecision] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!decision.trim() || busy || saved) return;
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/lifeos/core", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "review-cycle", period: "WEEKLY", periodStart, observation: form.get("observation"), recommendation: form.get("recommendation"), decision: decision.trim() }),
      });
      if (!response.ok) throw new Error("Unable to save the review.");
      setSaved(true);
    } catch {
      setError("Unable to save the review. Your answers are still here. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (saved) return <section className="rounded-2xl border border-emerald-700 bg-emerald-950/25 p-4 sm:p-5" role="status">
    <p className="font-semibold text-emerald-200">Weekly review saved</p>
    <p className="mt-1 break-words text-sm leading-6 text-slate-200">Your next move: {decision.trim()}</p>
    <Link href="/lifeos/progress" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-emerald-200 hover:text-white">See it on Progress</Link>
  </section>;

  return <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
    <label className="block text-sm font-semibold text-slate-200">What moved forward? <span className="font-normal text-slate-400">(optional)</span>
      <textarea name="observation" rows={2} maxLength={5000} className={field} />
    </label>
    <label className="block text-sm font-semibold text-slate-200">What got in the way, and what would help? <span className="font-normal text-slate-400">(optional)</span>
      <textarea name="recommendation" rows={2} maxLength={5000} className={field} />
    </label>
    <label className="block text-sm font-semibold text-slate-200">What’s your next move?
      <textarea name="decision" rows={2} required maxLength={5000} value={decision} onChange={(event) => setDecision(event.target.value)} className={field} />
    </label>
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    <button type="submit" disabled={busy || !decision.trim()} className="min-h-11 rounded-lg bg-violet-200 px-4 text-sm font-semibold text-violet-950 hover:bg-violet-100 disabled:opacity-50">{busy ? "Saving…" : "Save weekly review"}</button>
  </form>;
}
