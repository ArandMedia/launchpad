"use client";

import { useRef, useState, type FormEvent } from "react";

const secondary = "min-h-11 rounded-lg border border-slate-600 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-50";
const primary = "min-h-11 rounded-lg bg-violet-200 px-5 text-sm font-semibold text-violet-950 hover:bg-violet-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-50";

export default function CapacityControls({ hoursPerWeek, hasReading }: { hoursPerWeek: number; hasReading: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [hours, setHours] = useState(String(hoursPerWeek));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(method: "PUT" | "POST", body: string) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/lifeos/capacity", { method, headers: { "Content-Type": "application/json" }, body });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Unable to save. Try again.");
      window.location.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save. Try again.");
      setBusy(false);
    }
  }

  async function load(chosen: File | undefined) {
    if (chosen) await send("PUT", await chosen.text());
    if (file.current) file.current.value = "";
  }

  function saveHours(event: FormEvent) {
    event.preventDefault();
    void send("POST", JSON.stringify({ hoursPerWeek: Number(hours) }));
  }

  return <section className="space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-label="Capacity settings">
    <form onSubmit={saveHours} className="flex flex-wrap items-end gap-3">
      <label htmlFor="capacity-hours" className="block text-sm font-semibold text-slate-200">Hours you protect each week
        <input id="capacity-hours" type="number" inputMode="decimal" min={1} max={80} step={0.5} required value={hours} onChange={(event) => setHours(event.target.value)} className="lifeos-editable mt-1.5 block w-28 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300" />
      </label>
      <button type="submit" disabled={busy || Number(hours) === hoursPerWeek} className={secondary}>Save hours</button>
    </form>
    <div>
      <button type="button" disabled={busy} onClick={() => file.current?.click()} className={hasReading ? secondary : primary}>Load a new reading</button>
      <input ref={file} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Capacity reading file" onChange={(event) => void load(event.target.files?.[0])} />
    </div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
  </section>;
}
