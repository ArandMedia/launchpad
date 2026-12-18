"use client";

import { useEffect, useState } from "react";
import Link from "@/app/components/StableLink";
import type { ExternalCalendarEvent } from "@/lib/calendar-feeds";
import { LIFEOS_TIME_ZONE } from "@/lib/lifeos-time";
import { pollWhileVisible } from "@/lib/visible-poll";

type Connections = {
  calendars?: { events: ExternalCalendarEvent[]; feeds: { active: boolean; lastError: string }[] };
  reminders?: { connection: { lastSyncedAt: string | null } | null };
};
const time = new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, hour: "numeric", minute: "2-digit" });
const panel = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900/70 p-4 sm:p-5";
const link = "inline-flex min-h-11 items-center text-sm font-semibold text-violet-200 hover:text-white";

export default function AppleActivity({ start, end }: { start: string; end: string }) {
  const [data, setData] = useState<Connections | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function read(path: string) {
      const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error("Source unavailable");
      return response.json();
    }
    async function refresh() {
      const [calendars, reminders] = await Promise.allSettled([
        read(`/api/lifeos/calendar-feeds?${new URLSearchParams({ start, end })}`),
        read("/api/lifeos/apple-reminders"),
      ]);
      if (!controller.signal.aborted) setData({
        calendars: calendars.status === "fulfilled" ? calendars.value : undefined,
        reminders: reminders.status === "fulfilled" ? reminders.value : undefined,
      });
    }
    void refresh();
    const stop = pollWhileVisible(() => void refresh(), 5 * 60_000);
    return () => { controller.abort(); stop(); };
  }, [start, end]);

  const events = data?.calendars?.events.filter((event) => event.kind !== "reminder") ?? [];
  const activeFeeds = data?.calendars?.feeds.filter((feed) => feed.active) ?? [];
  const reminders = data?.calendars?.events.filter((event) => event.kind === "reminder") ?? [];

  let eventStatus = !data ? "Loading calendar events…" : !data.calendars ? "Calendar events are unavailable." : !activeFeeds.length ? "No calendar subscriptions connected." : "Nothing scheduled in your connected calendars today.";
  if (activeFeeds.some((feed) => feed.lastError)) eventStatus = "One or more calendar feeds couldn’t refresh.";
  const reminderStatus = !data ? "Loading reminders…" : !data.reminders || !data.calendars ? "Reminders are unavailable." : !data.reminders.connection ? "Connect the Apple Reminders app to see reminders here." : !data.reminders.connection.lastSyncedAt ? "Waiting for the first sync from your Mac." : "No open reminders due today.";

  return <div className="grid gap-3 sm:grid-cols-2">
    <section className={panel} aria-labelledby="activity-schedule-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id="activity-schedule-heading" className="text-lg font-semibold">Calendar today</h3>
        <Link href="/lifeos/today" className={link}>Open schedule</Link>
      </div>
      {events.length > 0 ? <ul className="mt-2 divide-y divide-slate-800">
        {events.slice(0, 5).map((event) => <li key={event.id} className="py-2.5">
          <p className="break-words font-medium">{event.title}</p>
          <p className="text-sm text-slate-400">{event.allDay ? "All day" : time.format(new Date(event.startAt))} · {event.calendarName}</p>
        </li>)}
      </ul> : <p className="mt-2 text-sm leading-6 text-slate-400">{eventStatus}</p>}
      {events.length > 0 && activeFeeds.some((feed) => feed.lastError) && <p className="mt-2 text-sm text-amber-200">{eventStatus}</p>}
      {events.length > 5 && <p className="mt-2 text-sm text-slate-400">{events.length - 5} more in Schedule</p>}
    </section>
    <section className={panel} aria-labelledby="activity-reminders-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id="activity-reminders-heading" className="text-lg font-semibold">Reminders due today</h3>
        <Link href="/lifeos/reminders" className={link}>Browse lists</Link>
      </div>
      {reminders.length > 0 ? <ul className="mt-2 divide-y divide-slate-800">
        {reminders.slice(0, 5).map((item) => <li key={item.id} className="py-2.5">
          <p className="break-words font-medium">{item.title}</p>
          <p className="text-sm text-slate-400">{item.allDay ? "All day" : time.format(new Date(item.startAt))} · {item.calendarName}</p>
        </li>)}
      </ul> : <p className="mt-2 text-sm leading-6 text-slate-400">{reminderStatus}</p>}
      {reminders.length > 5 && <p className="mt-2 text-sm text-slate-400">{reminders.length - 5} more in Reminders</p>}
    </section>
  </div>;
}
