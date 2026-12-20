"use client";

import { useEffect, useState } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import type { Digest, Shift, Theme } from "@/lib/exaptation-pulse";

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";

type PulseData = { enabled: boolean; days: { day: string; collected: number; themes: Theme[]; costUsd: number }[]; shifts: Shift[]; digest: Digest | null };

export default function PulsePanel({ enabled }: { enabled: boolean }) {
  const [data, setData] = useState<PulseData | null>(null);
  const [busy, setBusy] = useState<"" | "daily" | "weekly">("");
  const [error, setError] = useState("");

  const load = () => clientApi<PulseData>("/api/lifeos/exaptation/pulse").then(setData).catch(() => undefined);
  useEffect(() => { load(); }, []);

  async function run(job: "daily" | "weekly") {
    if (busy) return;
    setBusy(job);
    setError("");
    try {
      await clientApi("/api/lifeos/exaptation/pulse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ job }) }, 300_000);
      await load();
    } catch (caught) {
      setError(clientErrorMessage(caught));
    } finally {
      setBusy("");
    }
  }

  const latest = data?.days[0];
  return <section className={card} aria-labelledby="pulse-heading">
    <h3 id="pulse-heading" className="text-lg font-semibold">Pulse</h3>
    <p className="mt-1 text-sm text-slate-400">
      A cheap daily listen to what people publicly ask for and complain about, from Hacker News and Stack Exchange (money, parenting, work, home repair, cooking, software requests). Once a week it compares themes with the week before, keeps the real shifts, and pairs each with an exaptation. The schedule is {enabled ? "on" : "off until you switch it on"}; you can run either step by hand.
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={Boolean(busy)} onClick={() => run("daily")} className={button}>{busy === "daily" ? "Listening…" : "Listen now"}</button>
      <button type="button" disabled={Boolean(busy)} onClick={() => run("weekly")} className={button}>{busy === "weekly" ? "Building the digest…" : "Build this week's digest"}</button>
    </div>
    {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}

    {data?.digest && <div className="mt-4">
      <h4 className="text-sm font-semibold text-slate-200">Weekly digest · {data.digest.week}</h4>
      {data.digest.note && <p className="mt-1 text-sm text-slate-400">{data.digest.note}</p>}
      <ul className="mt-2 space-y-2">
        {data.digest.items.map((item) => <li key={item.theme} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm">
          <p className="font-semibold text-slate-100">{item.theme} <span className="font-normal text-slate-400">· {item.lastWeek} to {item.thisWeek} posts</span></p>
          <p className="text-slate-300">{item.need}</p>
          {item.match
            ? <p className="mt-1 text-slate-200"><span className="text-violet-300">Borrowed fix:</span> {item.match.thing} from {item.match.sourceField}: {item.match.proposedUse} <span className="text-slate-400">(priority {item.match.priority}, confidence {item.match.confidence})</span></p>
            : <p className="mt-1 text-slate-500">No match yet; the budget or the engine stopped it.</p>}
          {item.examples.length > 0 && <p className="mt-1 text-xs text-slate-500">For example: {item.examples.slice(0, 2).map((example) => <a key={example.url} href={example.url} target="_blank" rel="noopener noreferrer" className="mr-2 underline">{example.title}</a>)}</p>}
        </li>)}
      </ul>
    </div>}

    {latest && <div className="mt-4">
      <h4 className="text-sm font-semibold text-slate-200">Latest listen · {latest.day} · {latest.collected} posts · about ${latest.costUsd.toFixed(3)}</h4>
      <ul className="mt-1 flex flex-wrap gap-1.5">{latest.themes.map((theme) => <li key={theme.name} className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">{theme.name} · {theme.count}</li>)}</ul>
    </div>}
    {data && data.shifts.length > 0 && <p className="mt-3 text-xs text-slate-400">Rising now: {data.shifts.map((shift) => `${shift.theme} (${shift.lastWeek} to ${shift.thisWeek})`).join(", ")}</p>}
    {data && !latest && <p className="mt-3 text-sm text-slate-500">No listens yet.</p>}
  </section>;
}
