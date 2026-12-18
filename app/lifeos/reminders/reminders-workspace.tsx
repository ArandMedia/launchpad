"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/app/components/StableLink";
import type { AppleReminderItem, AppleReminderList } from "@/lib/apple-reminders";
import { LIFEOS_TIME_ZONE } from "@/lib/lifeos-time";
import { pollWhileVisible } from "@/lib/visible-poll";

type Snapshot = { connected: boolean; lastSyncedAt: string | null; fullLists: boolean; lists: AppleReminderList[] };
type Status = "open" | "completed" | "all";
const pageSize = 60;
const dateOnly = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
const dateAndTime = new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
const field = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 text-base text-slate-100";

function dueLabel(item: AppleReminderItem) {
  if (!item.dueAt) return "No due date";
  return item.allDay ? `${dateOnly.format(new Date(item.dueAt))} · All day` : dateAndTime.format(new Date(item.dueAt));
}

export default function RemindersWorkspace() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [listId, setListId] = useState("");
  const [status, setStatus] = useState<Status>("open");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [error, setError] = useState("");

  useEffect(() => {
    let controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch("/api/lifeos/apple-reminders/lists", { cache: "no-store", signal: current.signal });
        if (!response.ok) throw new Error("Unable to load reminders.");
        const snapshot: Snapshot = await response.json();
        if (current.signal.aborted) return;
        setData(snapshot);
        setListId((previous) => snapshot.lists.some((list) => list.id === previous) ? previous : "");
        setError("");
      } catch {
        if (!current.signal.aborted) setError("Unable to refresh reminders. LaunchPAD will try again shortly.");
      }
    }
    void refresh();
    const stop = pollWhileVisible(() => void refresh(), 60_000);
    return () => { controller?.abort(); stop(); };
  }, []);

  const lists = useMemo(() => [...(data?.lists ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [data]);
  const selected = lists.find((list) => list.id === listId);
  const term = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => (selected ? [selected] : lists).flatMap((list) => {
    const items = list.items.filter((item) => (
      (status === "all" || item.completed === (status === "completed")) &&
      (!term || item.title.toLocaleLowerCase().includes(term) || list.name.toLocaleLowerCase().includes(term))
    ));
    return items.length ? [{ ...list, items }] : [];
  }), [lists, selected, status, term]);
  const total = matches.reduce((count, list) => count + list.items.length, 0);
  let shown = 0;

  return <>
    {error && <p role="alert" className="rounded-lg border border-rose-800 p-3 text-sm text-rose-200">{error}</p>}
    {!data && !error && <p role="status" className="text-sm text-slate-400">Loading reminders…</p>}
    {data && !data.lastSyncedAt && <section className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
      <h3 className="font-semibold">{data.connected ? "Waiting for the first sync" : "Connect Apple Reminders"}</h3>
      <p className="mt-2 text-sm leading-6 text-slate-300">{data.connected ? "Open LaunchPAD Reminders on your Mac, choose the lists to sync, and select Sync Now." : "Set up the Mac connection in Integrations to see your lists here."}</p>
      <Link href="/settings?tab=integrations" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-slate-600 px-3 text-sm font-semibold hover:bg-slate-800">Open Integrations</Link>
    </section>}
    {data?.lastSyncedAt && <section className="min-w-0 space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-label="Apple Reminders">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem]">
        <label className="min-w-0 text-sm font-medium text-slate-200">List
          <select className={field} value={listId} onChange={(event) => { setListId(event.target.value); setLimit(pageSize); }}>
            <option value="">All lists</option>
            {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200">Search
          <input type="search" className={field} placeholder="Find a reminder" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }} />
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200">Status
          <select className={field} value={status} onChange={(event) => { setStatus(event.target.value as Status); setLimit(pageSize); }}>
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="all">All statuses</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-slate-400" role="status">{total} reminder{total === 1 ? "" : "s"} · Last synced {dateAndTime.format(new Date(data.lastSyncedAt))}</p>
      {!data.fullLists && <p className="text-sm leading-6 text-amber-200">Update LaunchPAD Reminders on your Mac and sync again to see undated items, completed reminders, and empty lists.</p>}
      {total === 0 && <p className="rounded-lg border border-dashed border-slate-600 px-3 py-4 text-sm text-slate-300">{term ? "No reminders match your search." : status === "open" ? "No open reminders in this view." : "No reminders in this view."}</p>}
      {matches.map((list) => {
        const visible = list.items.slice(0, Math.max(0, limit - shown));
        shown += visible.length;
        if (!visible.length) return null;
        return <section key={list.id} className="min-w-0 rounded-xl border border-slate-700 bg-slate-950/50" aria-label={list.name}>
          <h3 className="break-words px-3 py-2.5 font-semibold text-slate-100 sm:px-4">{list.name}</h3>
          <ul className="divide-y divide-slate-800 border-t border-slate-800">
            {visible.map((item) => <li key={item.id} className="flex items-start gap-3 px-3 py-3 sm:px-4">
              <span aria-hidden="true" className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] ${item.completed ? "border-emerald-400 text-emerald-300" : "border-slate-500"}`}>{item.completed ? "✓" : ""}</span>
              <div className="min-w-0">
                <p className={`whitespace-pre-wrap break-words font-medium ${item.completed ? "text-slate-400" : "text-slate-100"}`}>{item.title}</p>
                <p className="mt-0.5 text-sm text-slate-400">{item.completed ? "Completed · " : ""}{dueLabel(item)}</p>
              </div>
            </li>)}
          </ul>
        </section>;
      })}
      {total > limit && <button type="button" className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold hover:bg-slate-800" onClick={() => setLimit((count) => count + pageSize)}>Show more reminders</button>}
    </section>}
  </>;
}
