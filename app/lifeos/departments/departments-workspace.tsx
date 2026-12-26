"use client";

import { useEffect, useState, type FormEvent } from "react";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import {
  CONTENT_AGENTS, DIVISIONS, FORMATS, FORMAT_LABELS, PLATFORMS, PLATFORM_LABELS, STAGE_LABELS, isoWeekOf, postingPack,
  type Brand, type ContentItem, type Decision, type Department, type Division, type Scorecard, type WorkOrder,
} from "@/lib/ops-core";

type DeptInfo = Record<Department, { label: string; division: Division; job: string }>;
type Status =
  | { configured: false; departments: DeptInfo }
  | { configured: true; departments: DeptInfo; brands: Brand[]; brandId: string; week: string; orders: WorkOrder[]; items: ContentItem[]; scorecard: Scorecard | null; weeks: string[] };

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const inner = "rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";
const primary = "min-h-11 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50";
const danger = "min-h-11 rounded-lg border border-red-500/60 px-3 text-sm font-semibold text-red-200 hover:bg-red-950/40 disabled:opacity-50";
const field = "min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500";
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const num = (value: number) => value.toLocaleString("en-US");

const DIVISION_LABELS: Record<Division, string> = {
  hq: "Headquarters", ideation: "Ideation", marketing: "Marketing (content machine)", sales: "Sales", operations: "Operations", finance: "Finance",
};

function shiftWeek(week: string, by: number) {
  const [year, w] = week.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * 86400000 + (w - 1 + by) * 7 * 86400000);
  return isoWeekOf(monday);
}

export default function DepartmentsWorkspace() {
  const [status, setStatus] = useState<Status | null>(null);
  const [brand, setBrand] = useState("");
  const [week, setWeek] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");

  const load = (nextBrand = brand, nextWeek = week) => {
    const query = new URLSearchParams();
    if (nextBrand) query.set("brand", nextBrand);
    if (nextWeek) query.set("week", nextWeek);
    return clientApi<Status>(`/api/lifeos/departments?${query}`).then((data) => {
      setStatus(data);
      if (data.configured) { setBrand(data.brandId); setWeek(data.week); }
    }).catch((caught) => setError(clientErrorMessage(caught)));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(key: string, payload: Record<string, unknown>) {
    if (busy) return false;
    setBusy(key);
    setError("");
    try {
      await clientApi("/api/lifeos/departments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand, week, ...payload }) });
      await load();
      return true;
    } catch (caught) {
      setError(clientErrorMessage(caught));
      return false;
    } finally {
      setBusy("");
    }
  }

  async function decideOn(item: ContentItem, decision: Decision) {
    const note = (notes[item.id] ?? "").trim() || (decision === "approved" ? "Yes" : "");
    if (await act(`${decision}-${item.id}`, { action: "decide", id: item.id, decision, note, seenHash: item.contentHash })) {
      setNotes((current) => ({ ...current, [item.id]: "" }));
    }
  }

  async function copy(key: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 2000); } catch { setError("Couldn't copy. Select the text instead."); }
  }

  async function recordPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const payload = Object.fromEntries(new FormData(element).entries());
    if (await act("record-post", { action: "record_post", ...payload })) element.reset();
  }

  if (!status) return <section className={card}><p className="text-sm text-slate-300">{error || "Loading..."}</p></section>;

  const departments = status.departments;
  const ordersFor = (dept: Department) => (status.configured ? status.orders.filter((order) => order.toDept === dept) : []);

  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}

    {!status.configured && <section className={card}>
      <h3 className="text-lg font-semibold">Connect the shared database</h3>
      <p className="mt-1 text-sm text-slate-300">Add <code>OPS_DATABASE_URL</code> (the Neon project arandmedia-ops) to this Vercel project, then redeploy. Everything below fills in from there.</p>
    </section>}

    {status.configured && <section className={card} aria-labelledby="dept-week">
      <h3 id="dept-week" className="text-lg font-semibold">Brand and week</h3>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-40 text-sm text-slate-300">Brand
          <select className={field} value={brand} onChange={(event) => { setBrand(event.target.value); load(event.target.value, week); }}>
            {status.brands.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <button className={button} onClick={() => load(brand, shiftWeek(week, -1))} disabled={!!busy}>Earlier week</button>
        <span className="min-h-11 rounded-lg border border-slate-700 px-3 py-2.5 text-sm font-semibold">{week}</span>
        <button className={button} onClick={() => load(brand, shiftWeek(week, 1))} disabled={!!busy}>Later week</button>
        {status.weeks.length > 0 && <span className="text-xs text-slate-400">Weeks with content: {status.weeks.join(", ")}</span>}
      </div>
      {status.orders.length === 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-300">No work orders for this week yet.</p>
        <button className={primary} disabled={!!busy} onClick={() => act("open", { action: "open_week" })}>Open this week's work orders</button>
      </div>}
    </section>}

    <section className={card} aria-labelledby="dept-map">
      <h3 id="dept-map" className="text-lg font-semibold">How the departments fit</h3>
      <p className="mt-1 text-sm text-slate-300">Departments never call each other. Each hand-off is a work order through the orchestrator, and anything that goes out waits for your yes.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {DIVISIONS.map((division) => <div key={division} className={inner}>
          <p className="font-semibold">{DIVISION_LABELS[division]}</p>
          {division === "ideation" && <p className="mt-1 text-xs text-slate-400">Exaptation Engine, Garden and the dev team, in their own tabs.</p>}
          <ul className="mt-2 space-y-2">
            {(Object.keys(departments) as Department[]).filter((dept) => departments[dept].division === division).map((dept) => {
              const open = ordersFor(dept).filter((order) => order.status !== "done").length;
              const agents = (CONTENT_AGENTS as Record<string, { label: string }[]>)[dept];
              return <li key={dept}>
                <p className="font-medium">{departments[dept].label}{open > 0 && <span className="ml-2 rounded-full bg-violet-900/60 px-2 py-0.5 text-xs text-violet-200">{open} open</span>}</p>
                <p className="text-xs text-slate-400">{departments[dept].job}</p>
                {agents && <p className="text-xs text-slate-500">{agents.map((agent) => agent.label).join(", ")}</p>}
              </li>;
            })}
          </ul>
        </div>)}
      </div>
    </section>

    {status.configured && status.orders.length > 0 && <section className={card} aria-labelledby="dept-orders">
      <h3 id="dept-orders" className="text-lg font-semibold">This week's work orders</h3>
      <ol className="mt-3 space-y-2">
        {status.orders.map((order) => <li key={order.id} className={`${inner} flex flex-wrap items-center justify-between gap-2`}>
          <div className="min-w-0">
            <p className="font-medium">{departments[order.toDept]?.label ?? order.toDept}: {order.title}</p>
          </div>
          <select aria-label={`Status of ${order.title}`} className="min-h-11 rounded-lg border border-slate-600 bg-slate-800 px-2 text-sm" value={order.status} disabled={!!busy}
            onChange={(event) => act(`order-${order.id}`, { action: "order_status", id: order.id, status: event.target.value })}>
            <option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option><option value="blocked">Blocked</option>
          </select>
        </li>)}
      </ol>
    </section>}

    {status.configured && <ContentSections status={status} busy={busy} notes={notes} setNotes={setNotes} decideOn={decideOn} copy={copy} copied={copied} />}

    {status.configured && <section className={card} aria-labelledby="dept-score">
      <h3 id="dept-score" className="text-lg font-semibold">Scorecard</h3>
      {status.scorecard ? <div className="mt-2 space-y-2 text-sm">
        <p>Week {status.scorecard.week}: {status.scorecard.posts} posts, {num(status.scorecard.views)} views, {pct(status.scorecard.engagementRate)} engagement, {num(status.scorecard.followersGained)} new followers.</p>
        <p>Longevity: {status.scorecard.commentsPerPost ?? 0} comments per post, {status.scorecard.savesSharesPer1k ?? 0} saves and shares per 1,000 views.</p>
        {status.scorecard.best && <p>Working best: {FORMAT_LABELS[status.scorecard.best]}. Weakest: {status.scorecard.worst ? FORMAT_LABELS[status.scorecard.worst] : "none yet"}. Next week's mix shifts one slot toward the best.</p>}
        {status.scorecard.notes.map((note) => <p key={note} className="text-slate-400">{note}</p>)}
      </div> : <p className="mt-1 text-sm text-slate-300">No scorecard yet. Record each post's numbers below, then build the scorecard for that week.</p>}
      <form onSubmit={recordPost} className="mt-3 grid gap-2 sm:grid-cols-4">
        <label className="text-xs text-slate-300">Platform<select name="platform" className={field}>{PLATFORMS.map((entry) => <option key={entry} value={entry}>{PLATFORM_LABELS[entry]}</option>)}</select></label>
        <label className="text-xs text-slate-300">Format<select name="format" className={field}>{FORMATS.map((entry) => <option key={entry} value={entry}>{FORMAT_LABELS[entry]}</option>)}</select></label>
        <label className="text-xs text-slate-300">Posted on<input name="postedAt" type="date" className={field} /></label>
        <label className="text-xs text-slate-300">Link<input name="url" className={field} placeholder="https://" /></label>
        {["views", "likes", "comments", "shares", "saves", "clicks", "followersGained"].map((key) => <label key={key} className="text-xs text-slate-300">{key === "followersGained" ? "New followers" : key[0].toUpperCase() + key.slice(1)}
          <input name={key} type="number" min="0" inputMode="numeric" className={field} /></label>)}
        <div className="flex items-end gap-2 sm:col-span-4">
          <button className={button} disabled={!!busy}>Save post numbers</button>
          <button type="button" className={button} disabled={!!busy} onClick={() => act("score", { action: "scorecard", week: shiftWeek(week, -1) })}>Build last week's scorecard</button>
        </div>
      </form>
    </section>}
  </div>;
}

function ContentSections(props: {
  status: Extract<Status, { configured: true }>;
  busy: string;
  notes: Record<string, string>;
  setNotes: (update: (current: Record<string, string>) => Record<string, string>) => void;
  decideOn: (item: ContentItem, decision: Decision) => void;
  copy: (key: string, text: string) => void;
  copied: string;
}) {
  const { status, busy, notes, setNotes, decideOn, copy, copied } = props;
  const waiting = status.items.filter((item) => item.stage === "ready");
  const approved = status.items.filter((item) => item.stage === "approved" || item.stage === "scheduled");
  const rest = status.items.filter((item) => !["ready", "approved", "scheduled"].includes(item.stage));

  return <>
    <section className={card} aria-labelledby="dept-waiting">
      <h3 id="dept-waiting" className="text-lg font-semibold">Waiting for your yes ({waiting.length})</h3>
      {waiting.length === 0 && <p className="mt-1 text-sm text-slate-300">Nothing waiting this week.</p>}
      <div className="mt-3 space-y-3">
        {waiting.map((item) => <article key={item.id} className={inner}>
          <p className="text-xs uppercase tracking-wide text-slate-400">{FORMAT_LABELS[item.format]} · {item.platforms.map((entry) => PLATFORM_LABELS[entry]).join(", ")}{item.slot && ` · ${item.slot}`}</p>
          <h4 className="mt-1 text-base font-semibold">{item.title}</h4>
          {item.hook && <p className="mt-2"><span className="font-semibold">Hook: </span>{item.hook}</p>}
          {item.script && <div className="mt-2"><p className="font-semibold">{item.format === "email" ? "Email" : "Script"}</p><p className="whitespace-pre-wrap text-slate-200">{item.script}</p></div>}
          {item.shotList.length > 0 && <div className="mt-2"><p className="font-semibold">Shot list</p>
            <ol className="list-decimal pl-5 text-slate-300">{item.shotList.map((shot, index) => <li key={index}>{shot.shot} ({shot.seconds}s)</li>)}</ol></div>}
          {item.caption && <div className="mt-2"><p className="font-semibold">Caption</p><p className="whitespace-pre-wrap text-slate-200">{item.caption}</p>
            {item.hashtags.length > 0 && <p className="text-slate-400">{item.hashtags.map((tag) => `#${tag}`).join(" ")}</p>}</div>}
          {item.notes && <p className="mt-2 text-xs text-slate-400">{item.notes}</p>}
          <label className="mt-3 block text-xs text-slate-300">Your note (what to change, or a word with your yes)
            <textarea className={field} rows={2} value={notes[item.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={primary} disabled={!!busy} onClick={() => decideOn(item, "approved")}>Approve</button>
            <button className={button} disabled={!!busy || !(notes[item.id] ?? "").trim()} onClick={() => decideOn(item, "changes")}>Ask for changes</button>
            <button className={danger} disabled={!!busy || !(notes[item.id] ?? "").trim()} onClick={() => decideOn(item, "rejected")}>Reject</button>
          </div>
        </article>)}
      </div>
    </section>

    {approved.length > 0 && <section className={card} aria-labelledby="dept-approved">
      <h3 id="dept-approved" className="text-lg font-semibold">Approved, ready to post ({approved.length})</h3>
      <p className="mt-1 text-sm text-slate-300">Posting by hand for now. Copy each caption when you post it.</p>
      <div className="mt-3 space-y-3">
        {approved.map((item) => <article key={item.id} className={inner}>
          <h4 className="font-semibold">{item.title}</h4>
          {postingPack(item).map((pack) => <div key={pack.platform} className="mt-2">
            <p className="text-xs text-slate-400">{pack.platform}{pack.slot && ` · ${pack.slot}`}</p>
            <p className="whitespace-pre-wrap text-slate-200">{pack.caption}</p>
            <button className={`${button} mt-1`} onClick={() => copy(`${item.id}-${pack.platform}`, pack.caption)}>{copied === `${item.id}-${pack.platform}` ? "Copied" : "Copy"}</button>
          </div>)}
        </article>)}
      </div>
    </section>}

    {rest.length > 0 && <section className={card} aria-labelledby="dept-rest">
      <h3 id="dept-rest" className="text-lg font-semibold">Everything else this week</h3>
      <ul className="mt-2 space-y-1 text-sm">{rest.map((item) => <li key={item.id}>{item.title} · {STAGE_LABELS[item.stage]}</li>)}</ul>
    </section>}
  </>;
}
