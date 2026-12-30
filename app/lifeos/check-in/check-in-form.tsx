"use client";

import { useState, type FormEvent } from "react";
import Link from "@/app/components/StableLink";
import { DOMAIN_LABELS, LIFEOS_DOMAINS, type LifeOSDomainKey } from "@/lib/lifeos-domains";
import type { loadCheckIn, TopThreeItem } from "@/lib/lifeos-scorecard-data";

type Data = Awaited<ReturnType<typeof loadCheckIn>>;
type Slot = { id: string | null; title: string; domainKey: LifeOSDomainKey };

const panel = "rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const field = "lifeos-editable mt-1.5 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300";
const primary = "min-h-11 rounded-lg bg-violet-200 px-5 text-sm font-semibold text-violet-950 hover:bg-violet-100 disabled:opacity-50";
// One slot each for health, wealth and business to start with. Any slot can change.
const slotAreas: LifeOSDomainKey[] = ["HEALTH", "WEALTH", "ARANDMEDIA"];

// Finished items are done, so only open ones can be edited or carried over.
function slotsFrom(items: TopThreeItem[], size = 3): Slot[] {
  const used = items.filter((item) => !item.done).slice(0, size).map(({ id, title, domainKey }) => ({ id, title, domainKey }));
  const open = slotAreas.filter((area) => !used.some(({ domainKey }) => domainKey === area));
  return [...used, ...Array.from({ length: Math.max(size - used.length, 0) }, (_, index) => ({ id: null, title: "", domainKey: open[index] ?? "SELF" as const }))];
}

async function post(body: object) {
  const response = await fetch("/api/lifeos/check-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Unable to save. Your answers are still here. Try again.");
  return response.json();
}

function TopThreeFields({ label, slots, onChange }: { label: string; slots: Slot[]; onChange: (slots: Slot[]) => void }) {
  const change = (index: number, next: Partial<Slot>) => onChange(slots.map((slot, i) => i === index ? { ...slot, ...next } : slot));
  return <fieldset className="space-y-3">
    <legend className="text-sm font-semibold text-slate-200">{label}</legend>
    {slots.map((slot, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
      <input aria-label={`${label} ${index + 1}`} maxLength={180} value={slot.title} onChange={(event) => change(index, { title: event.target.value })} placeholder={`${index + 1}.`} className={field} />
      <select aria-label={`Area for ${index + 1}`} value={slot.domainKey} onChange={(event) => change(index, { domainKey: event.target.value as LifeOSDomainKey })} className={`${field} px-2 text-sm`}>
        {LIFEOS_DOMAINS.map((key) => <option key={key} value={key}>{DOMAIN_LABELS[key]}</option>)}
      </select>
    </div>)}
  </fieldset>;
}

export default function CheckInForm({ data }: { data: Data }) {
  const [items, setItems] = useState(data.topThree.today);
  const [editing, setEditing] = useState(!data.topThree.today.length);
  const [todaySlots, setTodaySlots] = useState(() => slotsFrom(data.topThree.today));
  // Set once he touches tomorrow; until then it follows whatever is still open today.
  const [tomorrowSlots, setTomorrowSlots] = useState<Slot[] | null>(data.topThree.tomorrow.length ? slotsFrom(data.topThree.tomorrow) : null);
  const [sleep, setSleep] = useState(data.sleep === null ? "" : String(data.sleep));
  const [energy, setEnergy] = useState<number | null>(data.energy);
  const [trained, setTrained] = useState(data.trained);
  const [weight, setWeight] = useState("");
  const [actual, setActual] = useState(data.review.actual);
  const [next, setNext] = useState(data.review.next);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ where: "today" | "evening"; text: string } | null>(null);
  const [saved, setSaved] = useState(false);

  const done = items.filter((item) => item.done).length;
  const tomorrow = tomorrowSlots ?? slotsFrom(items.filter((item) => !item.done));

  const editToday = () => { setTodaySlots(slotsFrom(items, 3 - done)); setEditing(true); };

  async function run(where: "today" | "evening", work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await work(); } catch (caught) { setError({ where, text: caught instanceof Error ? caught.message : "Unable to save. Try again." }); }
    finally { setBusy(false); }
  }

  const toggle = (item: TopThreeItem) => run("today", async () => {
    await post({ kind: "tick", day: data.today, id: item.id, done: !item.done });
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry));
  });

  const saveToday = (event: FormEvent) => {
    event.preventDefault();
    void run("today", async () => {
      const result = await post({ kind: "top-three", day: data.today, items: todaySlots });
      setItems(result.items);
      setEditing(false);
    });
  };

  const saveEvening = (event: FormEvent) => {
    event.preventDefault();
    void run("evening", async () => {
      await post({ kind: "evening", day: data.today, sleep, energy, trained: trained && !data.trained, weight, actual, next, tomorrow });
      setSaved(true);
      window.scrollTo({ top: 0 });
    });
  };

  if (saved) {
    const planned = tomorrow.filter(({ title }) => title.trim());
    return <section role="status" className="rounded-2xl border border-emerald-700 bg-emerald-950/25 p-5">
      <p className="text-lg font-semibold text-emerald-200">Today is closed out</p>
      {planned.length ? <>
        <p className="mt-3 text-sm text-slate-300">Tomorrow:</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 text-slate-100">{planned.map(({ title }, index) => <li key={index} className="break-words">{title.trim()}</li>)}</ol>
        <p className="mt-3 text-sm leading-6 text-slate-400">Anything unfinished that you left out is back on your next-action list.</p>
      </> : <p className="mt-2 text-sm leading-6 text-slate-300">You can pick tomorrow’s three in the morning.</p>}
      <div className="mt-3 flex flex-wrap gap-x-5">
        <Link href="/lifeos/progress" className="inline-flex min-h-11 items-center text-sm font-semibold text-emerald-200 hover:text-white">See Progress</Link>
        <Link href="/lifeos/check-in" className="inline-flex min-h-11 items-center text-sm font-semibold text-emerald-200 hover:text-white">Change something</Link>
      </div>
    </section>;
  }

  const alert = (where: "today" | "evening") => error?.where === where && <p role="alert" className="mt-3 rounded-lg border border-rose-700 bg-rose-950/30 p-3 text-sm text-rose-200">{error.text}</p>;

  return <>
    <section className={panel} aria-labelledby="check-in-today">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="check-in-today" className="text-lg font-semibold">What has to happen today</h3>
        {items.length > 0 && !editing && <span className="text-sm text-slate-400">{done} of {items.length} done</span>}
      </div>
      {editing ? <form onSubmit={saveToday} className="mt-3 space-y-4">
        <TopThreeFields label="Today’s top three" slots={todaySlots} onChange={setTodaySlots} />
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !todaySlots.some(({ title }) => title.trim())} className={primary}>{busy ? "Saving…" : "Set today’s three"}</button>
          {items.length > 0 && <button type="button" onClick={() => setEditing(false)} className="min-h-11 px-3 text-sm font-semibold text-slate-300">Cancel</button>}
        </div>
      </form> : <>
        <ul className="mt-3 space-y-2">
          {items.map((item) => <li key={item.id}>
            <button type="button" disabled={busy} aria-pressed={item.done} onClick={() => toggle(item)} className={`flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 ${item.done ? "border-emerald-700/70 bg-emerald-950/20" : "border-slate-700 hover:bg-slate-800"}`}>
              <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${item.done ? "bg-emerald-300 text-slate-950" : "border-2 border-slate-500"}`}>{item.done ? "✓" : ""}</span>
              <span className="min-w-0">
                <span className={`block break-words font-medium ${item.done ? "text-slate-400 line-through" : "text-slate-100"}`}>{item.title}</span>
                <span className="block text-sm text-slate-400">{DOMAIN_LABELS[item.domainKey]}{item.late ? " · from an earlier day" : ""}</span>
              </span>
            </button>
          </li>)}
        </ul>
        {done < 3 && <button type="button" onClick={editToday} className="mt-1 min-h-11 text-sm font-semibold text-violet-200">Change today’s three</button>}
      </>}
      {alert("today")}
    </section>

    <form onSubmit={saveEvening} className={`${panel} space-y-5`} aria-labelledby="check-in-evening">
      <div>
        <h3 id="check-in-evening" className="text-lg font-semibold">Close out the day</h3>
        <p className="mt-1 text-sm text-slate-400">{data.checkedIn ? "Saved already. Change anything and save again." : "About two minutes. Leave anything blank."}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-200">Hours slept last night
          <input type="number" inputMode="decimal" min={0} max={24} step={0.1} value={sleep} onChange={(event) => setSleep(event.target.value)} className={field} />
        </label>
        <fieldset>
          <legend className="text-sm font-semibold text-slate-200">Energy today, 1 low to 5 high</legend>
          <div className="mt-1.5 grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((level) => <button key={level} type="button" aria-pressed={energy === level} onClick={() => setEnergy(energy === level ? null : level)} className={`min-h-11 rounded-lg border text-base font-semibold ${energy === level ? "border-emerald-300 bg-emerald-300 text-slate-950" : "border-slate-600 text-slate-200"}`}>{level}</button>)}
          </div>
        </fieldset>
      </div>

      <div>
        {data.trained ? <p className="flex min-h-11 items-center text-sm font-semibold text-emerald-200">✓ Today’s workout is logged</p>
          : <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-200"><input type="checkbox" checked={trained} onChange={(event) => setTrained(event.target.checked)} className="h-6 w-6 shrink-0 accent-emerald-300" />I did today’s workout</label>}
        {trained && !data.trained && !data.weightKnown && <label className="mt-2 block text-sm font-semibold text-slate-200">Body weight in pounds
          <input type="number" inputMode="decimal" required min={40} max={1000} step={0.1} value={weight} onChange={(event) => setWeight(event.target.value)} className={`${field} max-w-48`} />
          <span className="mt-1 block text-sm font-normal text-slate-400">Asked once. The workout log needs it for its calorie estimate.</span>
        </label>}
      </div>

      <label className="block text-sm font-semibold text-slate-200">What happened today, and why?
        <textarea rows={3} maxLength={4000} value={actual} onChange={(event) => setActual(event.target.value)} className={field} />
      </label>
      <label className="block text-sm font-semibold text-slate-200">What will you keep or change tomorrow?
        <textarea rows={2} maxLength={4000} value={next} onChange={(event) => setNext(event.target.value)} className={field} />
      </label>

      <TopThreeFields label="Tomorrow’s top three" slots={tomorrow} onChange={setTomorrowSlots} />

      <button disabled={busy} className={`${primary} w-full sm:w-auto`}>{busy ? "Saving…" : "Save check-in"}</button>
      {alert("evening")}
    </form>

    <p className="text-sm text-slate-400">Want the full version? Open the <Link href="/lifeos/reviews" className="font-semibold text-violet-200">Daily Review</Link>, <Link href="/lifeos/health-log" className="font-semibold text-violet-200">Health Log</Link> or <Link href="/lifeos/workouts" className="font-semibold text-violet-200">Workouts</Link>.</p>
  </>;
}
