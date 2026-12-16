"use client";

import { useEffect, useState } from "react";
import {
  PROGRAM_DAILY_HABITS,
  PROGRAM_DAYS,
  PROGRAM_PROGRESSION,
  PROGRAM_SAFETY,
  PROGRAM_STARTING_WEIGHTS,
  programDayForDate,
  programMove,
  type ProgramDayKey,
  type ProgramItem,
} from "@/lib/lifeos-program";

const kindStyles = {
  LIFT: "border-sky-500 bg-sky-950/30",
  MOBILITY: "border-emerald-500/70 bg-emerald-950/20",
  REST: "border-slate-600 bg-slate-900/60",
} as const;

function MoveCard({ item, index }: { item: ProgramItem; index: number }) {
  const move = programMove(item.moveId);
  if (!move) return null;
  return <li className="rounded-xl border border-slate-700 bg-slate-950/70">
    <div className="flex items-start gap-3 p-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-slate-200">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <h5 className="text-lg font-semibold leading-6 text-slate-50">{move.name}</h5>
        <p className="mt-1 text-xl font-bold text-sky-300">{item.prescription}</p>
        {item.rest && <p className="text-sm text-slate-400">{item.rest}</p>}
      </div>
    </div>
    <details className="border-t border-slate-800 px-3">
      <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-sky-200">How to do it</summary>
      <div className="space-y-3 pb-4 text-base leading-6 text-slate-300">
        <p><span className="font-semibold text-slate-100">Setup: </span>{move.setup}</p>
        <ol className="space-y-2">
          {move.steps.map((step, stepIndex) => <li key={step} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-400 text-sm font-semibold text-slate-950">{stepIndex + 1}</span><span>{step}</span></li>)}
        </ol>
        <p className="rounded-lg border border-amber-800/70 bg-amber-950/20 p-3"><span className="font-semibold text-amber-200">Common mistake: </span>{move.mistake}</p>
        <p className="rounded-lg border border-emerald-800/70 bg-emerald-950/20 p-3"><span className="font-semibold text-emerald-200">Easier version: </span>{move.easier}</p>
        <a href={move.demo.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-sky-600 px-4 text-sm font-semibold text-sky-200 hover:bg-sky-950/50">Watch demo: {move.demo.label} ↗</a>
      </div>
    </details>
  </li>;
}

export default function MyProgram() {
  const [dayKey, setDayKey] = useState<ProgramDayKey>("MON");
  const [todayKey, setTodayKey] = useState<ProgramDayKey | null>(null);

  // Pick today's session after mount so the server render and the phone's local day never disagree.
  useEffect(() => {
    const today = programDayForDate(new Date()).key;
    setTodayKey(today);
    setDayKey(today);
  }, []);

  const day = PROGRAM_DAYS.find((entry) => entry.key === dayKey) ?? PROGRAM_DAYS[0];

  return <section className="rounded-2xl border border-sky-700/60 bg-sky-950/15 p-4 sm:p-5" aria-labelledby="my-program-heading">
    <h3 id="my-program-heading" className="text-xl font-semibold">My full-body program</h3>
    <p className="mt-1 text-sm leading-6 text-slate-400">Lift Mon/Wed/Fri, mobility and easy cardio Tue/Thu/Sat, rest Sunday. Tap a day, then tap any exercise for how to do it.</p>

    <div role="group" aria-label="Program day" className="mt-4 grid grid-cols-7 gap-1">
      {PROGRAM_DAYS.map((entry) => <button key={entry.key} type="button" aria-pressed={entry.key === dayKey} onClick={() => setDayKey(entry.key)}
        className={`min-h-12 rounded-lg border px-1 text-sm font-semibold ${entry.key === dayKey ? "border-sky-400 bg-sky-400 text-slate-950" : "border-slate-600 text-slate-200"}`}>
        {entry.short}{entry.key === todayKey && <span className="block text-[10px] font-medium uppercase tracking-wide">Today</span>}
      </button>)}
    </div>

    <article className={`mt-4 rounded-xl border p-4 ${kindStyles[day.kind]}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{day.label}{day.key === todayKey ? " · Today" : ""}</p>
      <h4 className="mt-1 text-2xl font-semibold text-slate-50">{day.title}</h4>
      <p className="mt-1 text-base text-slate-300">{day.duration} · {day.summary}</p>
    </article>

    {day.blocks.map((block) => <div key={block.title} className="mt-5">
      <h4 className="text-lg font-semibold text-slate-100">{block.title}</h4>
      {block.note && <p className="mt-1 text-sm leading-5 text-slate-400">{block.note}</p>}
      <ol className="mt-3 space-y-3">{block.items.map((item, index) => <MoveCard key={item.moveId} item={item} index={index} />)}</ol>
    </div>)}

    {day.kind === "REST" && <ul className="mt-4 space-y-2 text-base leading-6 text-slate-300">{PROGRAM_DAILY_HABITS.map((line) => <li key={line}>• {line}</li>)}</ul>}

    <details className="mt-6 rounded-xl border border-slate-700 px-4">
      <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-slate-200">Starting weights and how to progress</summary>
      <table className="mb-3 w-full text-left text-sm text-slate-300">
        <thead><tr className="text-slate-400"><th className="py-1 pr-2 font-semibold">Lift</th><th className="py-1 font-semibold">Week 1</th></tr></thead>
        <tbody>{PROGRAM_STARTING_WEIGHTS.map((row) => <tr key={row.lift} className="border-t border-slate-800"><td className="py-2 pr-2">{row.lift}</td><td className="py-2">{row.start}</td></tr>)}</tbody>
      </table>
      <ul className="space-y-2 pb-4 text-base leading-6 text-slate-300">{PROGRAM_PROGRESSION.map((line) => <li key={line}>• {line}</li>)}</ul>
    </details>

    <details className="mt-3 rounded-xl border border-amber-800/70 bg-amber-950/10 px-4">
      <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-amber-200">Safety and daily habits</summary>
      <ul className="space-y-2 pb-4 text-base leading-6 text-slate-300">{[...PROGRAM_SAFETY, ...PROGRAM_DAILY_HABITS].map((line) => <li key={line}>• {line}</li>)}</ul>
    </details>
  </section>;
}
