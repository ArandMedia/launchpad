"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ViewSwitch from "./view-switch";
import {
  CALENDAR_LEVELS,
  LIFEOS_TIME_ZONE,
  calendarTiles,
  chicagoLocalToUtc,
  floorLocal,
  localRangeToUtc,
  nowInChicago,
  periodEnd,
  periodLabel,
  parseLocalInput,
  shiftPeriod,
  utcToChicagoInput,
  type CalendarLevel,
  type CalendarTile,
} from "@/lib/lifeos-time";
import { agendaFor, positionOverlappingBlocks, type BlockStatus, type TimeBlock } from "@/lib/lifeos-blocks";
import type { ExternalCalendarEvent } from "@/lib/calendar-feeds";
import { DOMAIN_LABELS } from "@/lib/lifeos-domains";
import { routineOccurrenceDate, routineOccurrenceKey, routineOccurrences, type RoutineOccurrence, type RoutineOccurrenceRecord, type RoutineOccurrenceStatus, type ScheduledRoutine } from "@/lib/lifeos-routines";

export type CalendarGoal = {
  id: string;
  title: string;
  horizon: string;
  done: boolean;
  startAt: string | null;
  endAt: string | null;
};

type Props = {
  goals: CalendarGoal[];
  blocks: TimeBlock[];
  externalEvents: ExternalCalendarEvent[];
  routines: ScheduledRoutine[];
  routineRecords: RoutineOccurrenceRecord[];
  initialLevel?: CalendarLevel;
  visible?: boolean;
  onEditGoal: (goal: CalendarGoal) => void;
  onCreateBlock: (startLocal: string, endLocal: string) => void;
  onEditBlock: (block: TimeBlock) => void;
  onStatusBlock: (block: TimeBlock, status: BlockStatus) => void;
  onStatusRoutine: (routineId: string, date: string, status: RoutineOccurrenceStatus) => void;
};

function externalOverlapping(events: ExternalCalendarEvent[], tile: CalendarTile) {
  const range = localRangeToUtc(tile.start, tile.end);
  if (!range) return [];
  return events.filter((event) => new Date(event.startAt) < range.end && new Date(event.endAt) > range.start);
}

function routinesOverlapping(occurrences: RoutineOccurrence[], tile: CalendarTile) {
  const range = localRangeToUtc(tile.start, tile.end);
  if (!range) return [];
  return occurrences.filter((occurrence) => new Date(occurrence.startAt) < range.end && new Date(occurrence.endAt) > range.start);
}

function overlapping(goals: CalendarGoal[], tile: CalendarTile) {
  const range = localRangeToUtc(tile.start, tile.end);
  if (!range) return [];
  return goals.filter((goal) => {
    if (!goal.startAt || !goal.endAt) return false;
    return new Date(goal.startAt) < range.end && new Date(goal.endAt) > range.start;
  });
}

function monthDays(tile: CalendarTile) {
  const days: { label: string; start: string }[] = [];
  let cursor = tile.start;
  for (let index = 0; index < 7; index += 1) {
    const value = new Date(chicagoLocalToUtc(cursor)!);
    days.push({
      start: cursor,
      label: new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, weekday: "short", day: "numeric" }).format(value),
    });
    cursor = calendarTiles("WEEK", tile.start)[index]?.end ?? cursor;
  }
  return days;
}

export default function SemanticCalendar({ goals, blocks, externalEvents, routines, routineRecords, initialLevel = "DAY", visible = true, onEditGoal, onCreateBlock, onEditBlock, onStatusBlock, onStatusRoutine }: Props) {
  const [level, setLevel] = useState<CalendarLevel>(initialLevel);
  const [cursor, setCursor] = useState(() => nowInChicago());
  const [clock, setClock] = useState(() => new Date());
  const [dayView, setDayView] = useState<"agenda" | "timeline">("agenda");
  const [selectedExternal, setSelectedExternal] = useState<ExternalCalendarEvent | null>(null);
  const [selectedRoutine, setSelectedRoutine] = useState<RoutineOccurrence | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const nowLocal = nowInChicago(clock);
  const periodStart = floorLocal(cursor, level);
  const end = periodEnd(level, periodStart);
  const tiles = useMemo(() => calendarTiles(level, periodStart), [level, periodStart]);
  const scheduled = goals.filter((goal) => goal.startAt && goal.endAt);
  const unscheduledCount = goals.length - scheduled.length;
  const periodUtc = localRangeToUtc(periodStart, end);
  const visibleRoutines = useMemo(() => {
    const range = localRangeToUtc(periodStart, end);
    return range ? routineOccurrences(routines, range.start, range.end) : [];
  }, [end, periodStart, routines]);
  const visibleGoals = periodUtc
    ? scheduled.filter((goal) => new Date(goal.startAt!) < periodUtc.end && new Date(goal.endAt!) > periodUtc.start)
    : [];
  const isToday = floorLocal(nowLocal, "DAY") === floorLocal(periodStart, "DAY");
  const currentParts = parseLocalInput(nowLocal)!;
  const currentMinutes = currentParts.hour * 60 + currentParts.minute;
  const dayGoals = level === "DAY"
    ? [...visibleGoals].sort((left, right) => new Date(left.startAt!).valueOf() - new Date(right.startAt!).valueOf())
    : [];
  const dayBlocks = level === "DAY" && periodUtc
    ? blocks.filter((block) => new Date(block.startAt) < periodUtc.end && new Date(block.endAt) > periodUtc.start)
    : [];
  const dayExternal = level === "DAY" && periodUtc
    ? externalEvents.filter((event) => new Date(event.startAt) < periodUtc.end && new Date(event.endAt) > periodUtc.start)
    : [];
  const allDayReminders = dayExternal.filter((event) => event.kind === "reminder" && event.allDay);
  const dayRoutines = level === "DAY" ? visibleRoutines : [];
  const routineStatusByKey = new Map(routineRecords.map((record) => [routineOccurrenceKey(record.routineId, record.date.slice(0, 10)), record.status]));
  const routineStatus = (routine: RoutineOccurrence) => routineStatusByKey.get(routineOccurrenceKey(routine.routineId, routineOccurrenceDate(routine))) ?? "PLANNED";
  const { happeningNow, upNext, remaining } = agendaFor(dayBlocks, clock, isToday);
  const externalByBlockId = new Map(dayExternal.map((event) => [`external:${event.id}`, event]));
  const routineByBlockId = new Map(dayRoutines.map((routine) => [routine.id, routine]));
  const positionedItems = positionOverlappingBlocks([
    ...dayBlocks,
    ...dayExternal.filter((event) => event.kind !== "reminder" || !event.allDay).map((event) => ({ id: `external:${event.id}`, title: event.title, note: event.description, category: event.calendarName, status: "PLANNED" as const, startAt: event.startAt, endAt: event.endAt, objectiveId: null })),
    ...dayRoutines.map((routine) => ({ id: routine.id, title: routine.title, note: routine.notes, category: `${DOMAIN_LABELS[routine.domainKey as keyof typeof DOMAIN_LABELS] ?? routine.domainKey} routine`, status: routineStatus(routine), startAt: routine.startAt, endAt: routine.endAt, objectiveId: null })),
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!visible || level !== "DAY" || !isToday || !timeline) return;
    const positionTimeline = () => {
      if (timeline.clientHeight) timeline.scrollTop = Math.max(0, currentMinutes * 0.8 - timeline.clientHeight * 0.32);
    };
    positionTimeline();
    const observer = new ResizeObserver(positionTimeline);
    observer.observe(timeline);
    return () => observer.disconnect();
  }, [currentMinutes, dayView, isToday, level, periodStart, visible]);

  function chooseTile(tile: CalendarTile) {
    setCursor(tile.start);
    if (tile.nextLevel) setLevel(tile.nextLevel);
  }

  const control = "inline-flex min-h-11 min-w-11 touch-manipulation items-center justify-center rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300";

  function timeLabel(value: string) {
    return new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(new Date(value));
  }

  function minutesIntoSelectedDay(value: string, endBoundary = false) {
    const local = utcToChicagoInput(value);
    const selectedDate = periodStart.slice(0, 10);
    const localDate = local.slice(0, 10);
    if (localDate < selectedDate) return 0;
    if (localDate > selectedDate) return 1440;
    const parts = parseLocalInput(local)!;
    const minutes = parts.hour * 60 + parts.minute;
    return endBoundary && minutes === 0 && localDate !== selectedDate ? 1440 : minutes;
  }

  function emptySlot(event: React.MouseEvent<HTMLDivElement>) {
    if (level !== "DAY") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const rawMinutes = Math.max(0, Math.min(1425, (event.clientY - rect.top) / 0.8));
    const minutes = Math.round(rawMinutes / 15) * 15;
    const date = periodStart.slice(0, 10);
    const format = (total: number) => `${date}T${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    onCreateBlock(format(minutes), format(Math.min(1439, minutes + 60)));
  }

  function statusLabel(status: BlockStatus) {
    return status.replace("_", " ").toLowerCase();
  }

  function eventTime(event: ExternalCalendarEvent) {
    if (event.allDay) return "All day";
    if (event.kind === "reminder") return timeLabel(event.startAt);
    return `${timeLabel(event.startAt)}–${timeLabel(event.endAt)}`;
  }

  function projectContext(block: TimeBlock) {
    if (!block.projectName) return null;
    return `${block.clientName ? `${block.clientName} · ` : ""}${block.projectName}`;
  }

  return (
    <section id="timeline" aria-labelledby="calendar-heading" className="lifeos-timeline scroll-mt-24 min-w-0 rounded-2xl border border-violet-800 bg-slate-900 p-4 sm:p-5 xl:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="calendar-heading" className="text-lg font-semibold">{periodLabel(level, periodStart)}</h2>
        <select aria-label="Calendar time scale" value={level} onChange={(event) => setLevel(event.target.value as CalendarLevel)} className="min-h-11 rounded-lg border border-slate-600 bg-slate-950 px-3 text-base font-semibold">
          {CALENDAR_LEVELS.map((item) => <option key={item} value={item}>{item.charAt(0) + item.slice(1).toLowerCase()} view</option>)}
        </select>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={control} onClick={() => setCursor(shiftPeriod(level, periodStart, -1))} aria-label={`Previous ${level.toLowerCase()}`}>‹</button>
        <button type="button" className={control} onClick={() => { setCursor(nowInChicago()); setLevel("DAY"); }}>Today</button>
        <button type="button" className={control} onClick={() => setCursor(shiftPeriod(level, periodStart, 1))} aria-label={`Next ${level.toLowerCase()}`}>›</button>
        {level === "DAY" && <button type="button" className={`${control} ml-auto`} onClick={() => onCreateBlock(`${periodStart.slice(0, 10)}T09:00`, `${periodStart.slice(0, 10)}T10:00`)}>+ Block</button>}
      </div>

      {level === "DAY" && (
        <div className="lifeos-day-container">
        <ViewSwitch label="Day views" views={[["agenda", "Agenda"], ["timeline", "Day Timeline"]]} current={dayView} onChange={setDayView} className="lifeos-day-switch mt-4" />
        <div className="lifeos-day-layout mt-4" data-view={dayView}>
          <aside className="lifeos-agenda rounded-xl border border-slate-700 bg-slate-950/60 p-4" aria-labelledby="agenda-heading">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">{isToday ? `Today at ${timeLabel(clock.toISOString())}` : "Selected day"}</p>
                <h4 id="agenda-heading" className="mt-1 text-lg font-semibold">Agenda & up next</h4>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-800 px-2.5 py-1 text-sm text-slate-300">{dayBlocks.length + dayExternal.length + dayRoutines.length} item{dayBlocks.length + dayExternal.length + dayRoutines.length === 1 ? "" : "s"}</span>
            </div>

            {dayRoutines.length > 0 && <section className="mt-4" aria-labelledby="scheduled-routines-heading">
              <h5 id="scheduled-routines-heading" className="text-sm font-semibold text-slate-300">Routines</h5>
              <div className="mt-2 space-y-2">
                {dayRoutines.map((routine) => {
                  const occurrenceStatus = routineStatus(routine);
                  const complete = occurrenceStatus === "COMPLETED";
                  const skipped = occurrenceStatus === "SKIPPED";
                  const occurrenceDate = routineOccurrenceDate(routine);
                  return <article key={routine.id} className={`flex items-start gap-2 rounded-lg border p-2 ${complete ? "border-emerald-800 bg-emerald-950/20" : skipped ? "border-amber-800 bg-amber-950/20" : "border-cyan-700 bg-cyan-950/30"}`}>
                    <button type="button" onClick={() => onStatusRoutine(routine.routineId, occurrenceDate, complete ? "PLANNED" : "COMPLETED")} aria-label={`${complete ? "Reopen" : "Mark complete"}: ${routine.title}`} aria-pressed={complete} className="mt-1 flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                      <span aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-md border text-sm font-bold ${complete ? "border-emerald-400 bg-emerald-400 text-slate-950" : "border-slate-600 bg-slate-900 text-slate-400"}`}>{complete ? "✓" : ""}</span>
                    </button>
                    <button type="button" onClick={() => setSelectedRoutine(routine)} className="min-h-11 min-w-0 flex-1 rounded-md p-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
                      <span className={`block font-semibold ${complete || skipped ? "text-slate-400 line-through" : ""}`}>{routine.title}</span>
                      <span className="mt-0.5 block text-xs text-cyan-300">{DOMAIN_LABELS[routine.domainKey as keyof typeof DOMAIN_LABELS] ?? routine.domainKey}</span>
                      <span className="mt-1 block text-sm text-slate-300">{timeLabel(routine.startAt)}–{timeLabel(routine.endAt)} · {complete ? "completed" : skipped ? "skipped" : "recurring"}</span>
                      {routine.objectiveTitle && <span className="mt-1 block text-xs leading-5 text-violet-200">Why: {routine.objectiveTitle}</span>}
                    </button>
                    {!complete && <button type="button" onClick={() => onStatusRoutine(routine.routineId, occurrenceDate, skipped ? "PLANNED" : "SKIPPED")} className="min-h-11 shrink-0 rounded-lg border border-slate-700 px-2 text-xs font-semibold hover:bg-slate-800">{skipped ? "Reopen" : "Skip"}</button>}
                  </article>;
                })}
              </div>
            </section>}

            {dayExternal.length > 0 && <section className="mt-4" aria-labelledby="synced-calendars-heading">
              <h5 id="synced-calendars-heading" className="text-sm font-semibold text-slate-300">Synced calendars{dayExternal.some((event) => event.kind === "reminder") ? " & reminders" : ""}</h5>
              <div className="mt-2 space-y-2">
                {dayExternal.map((event) => <button key={event.id} type="button" onClick={() => setSelectedExternal(event)} className="block min-h-11 w-full rounded-lg border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300" style={{ borderColor: event.color, backgroundColor: `${event.color}22` }}>
                  <span className="block font-semibold">{event.title}</span>
                  <span className="mt-0.5 block text-xs" style={{ color: event.kind === "reminder" ? "#fcd34d" : event.color }}>{event.kind === "reminder" ? "Apple Reminders · " : ""}{event.calendarName}</span>
                  <span className="mt-1 block text-sm text-slate-300">{eventTime(event)}{event.location ? ` · ${event.location}` : ""}</span>
                </button>)}
              </div>
            </section>}

            {dayBlocks.length === 0 && dayExternal.length === 0 && dayRoutines.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-600 p-4">
                <p className="font-semibold">Your day is open.</p>
                <p className="mt-1 text-sm leading-6 text-slate-400">Tap an open time on the timeline or use the button below. You can link the block to an objective without changing the objective’s planning span.</p>
                <button type="button" onClick={() => onCreateBlock(`${periodStart.slice(0, 10)}T09:00`, `${periodStart.slice(0, 10)}T10:00`)} className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-violet-400 px-4 py-2 font-semibold text-slate-950 hover:bg-violet-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">Add a time block</button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <section aria-labelledby="now-heading">
                  <h5 id="now-heading" className="text-sm font-semibold text-slate-300">Happening now</h5>
                  {happeningNow.length ? happeningNow.map((block) => (
                    <article key={block.id} className="mt-2 rounded-lg border border-violet-500 bg-violet-950/50 p-2">
                      <button type="button" onClick={() => onEditBlock(block)} className="block min-h-11 w-full rounded-md p-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
                        <span className="block font-semibold">{block.title}</span>
                        <span className="mt-1 block text-sm text-violet-200">{timeLabel(block.startAt)}–{timeLabel(block.endAt)} · {statusLabel(block.status)}</span>
                        {projectContext(block) && <span className="mt-1 block text-xs text-violet-300">{projectContext(block)}</span>}
                      </button>
                      <div className="flex gap-2 pt-1">
                        <button type="button" onClick={() => onStatusBlock(block, "COMPLETED")} className="min-h-11 flex-1 rounded-md border border-emerald-800 px-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/40">Complete</button>
                        <button type="button" onClick={() => onStatusBlock(block, "SKIPPED")} className="min-h-11 flex-1 rounded-md border border-amber-800 px-2 text-xs font-semibold text-amber-200 hover:bg-amber-950/40">Skip</button>
                      </div>
                    </article>
                  )) : <p className="mt-2 text-sm text-slate-500">No active block right now.</p>}
                </section>

                <section aria-labelledby="next-heading">
                  <h5 id="next-heading" className="text-sm font-semibold text-slate-300">Up next</h5>
                  {upNext ? (
                    <article className="mt-2 rounded-lg border border-slate-600 p-2">
                      <button type="button" onClick={() => onEditBlock(upNext)} className="block min-h-11 w-full rounded-md p-1 text-left hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
                        <span className="block font-semibold">{upNext.title}</span>
                        <span className="mt-1 block text-sm text-slate-400">Starts {timeLabel(upNext.startAt)}</span>
                        {projectContext(upNext) && <span className="mt-1 block text-xs text-violet-300">{projectContext(upNext)}</span>}
                      </button>
                      <div className="flex gap-2 pt-1">
                        <button type="button" onClick={() => onStatusBlock(upNext, "COMPLETED")} className="min-h-11 flex-1 rounded-md border border-emerald-800 px-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/40">Complete</button>
                        <button type="button" onClick={() => onStatusBlock(upNext, "SKIPPED")} className="min-h-11 flex-1 rounded-md border border-amber-800 px-2 text-xs font-semibold text-amber-200 hover:bg-amber-950/40">Skip</button>
                      </div>
                    </article>
                  ) : <p className="mt-2 text-sm text-slate-500">No later blocks today.</p>}
                </section>

                <section aria-labelledby="remaining-heading">
                  <h5 id="remaining-heading" className="text-sm font-semibold text-slate-300">Remaining today</h5>
                  <div className="mt-2 space-y-2">
                    {remaining.length ? remaining.map((block) => (
                      <article key={block.id} className="rounded-lg border border-slate-800 p-2">
                        <button type="button" onClick={() => onEditBlock(block)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-1 text-left hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300">
                          <span className={`min-w-0 truncate ${["COMPLETED", "SKIPPED"].includes(block.status) ? "text-slate-500 line-through" : ""}`}>{block.title}</span>
                          <span className="shrink-0 text-sm text-slate-400">{timeLabel(block.startAt)}</span>
                        </button>
                        {!['COMPLETED', 'SKIPPED'].includes(block.status) ? <div className="flex gap-2 pt-1">
                          <button type="button" onClick={() => onStatusBlock(block, "COMPLETED")} className="min-h-11 flex-1 rounded-md border border-slate-700 px-2 text-xs font-semibold hover:bg-slate-800">Complete</button>
                          <button type="button" onClick={() => onStatusBlock(block, "SKIPPED")} className="min-h-11 flex-1 rounded-md border border-slate-700 px-2 text-xs font-semibold hover:bg-slate-800">Skip</button>
                        </div> : <button type="button" onClick={() => onStatusBlock(block, "PLANNED")} className="mt-1 min-h-11 w-full rounded-md border border-slate-700 px-2 text-xs font-semibold hover:bg-slate-800">Reopen</button>}
                      </article>
                    )) : <p className="text-sm text-slate-500">The scheduled day is complete.</p>}
                  </div>
                </section>
              </div>
            )}
          </aside>

          <section className="lifeos-day-timeline rounded-xl border border-slate-700 bg-slate-950/60 p-3" aria-labelledby="day-timeline-heading">
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <h4 id="day-timeline-heading" className="font-semibold">Day timeline</h4>
            </div>
            {allDayReminders.length > 0 && <div className="mb-2 flex flex-wrap gap-2" aria-label="All-day reminders">
              {allDayReminders.map((reminder) => <button key={reminder.id} type="button" onClick={() => setSelectedExternal(reminder)} className="min-h-11 min-w-0 rounded-lg border border-amber-700 bg-amber-950/60 px-3 py-2 text-left text-sm text-amber-100">
                <span className="block break-words font-semibold">{reminder.title}</span>
                <span className="text-xs text-amber-200">All-day reminder</span>
              </button>)}
            </div>}
            <div ref={timelineRef} className="lifeos-day-scroll relative overflow-y-auto overscroll-contain rounded-lg border border-slate-800 bg-slate-950" tabIndex={0} aria-label="Scrollable 24-hour timeline">
              <div className="relative h-[1152px] min-w-0 cursor-crosshair" onClick={emptySlot} aria-label="Tap an open time to create a block">
                {Array.from({ length: 24 }, (_, hour) => (
                  <div key={hour} className="absolute inset-x-0 h-12 border-t border-slate-800" style={{ top: `${hour * 48}px` }}>
                    <span className="absolute left-2 top-1 text-xs text-slate-500">{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric" }).format(new Date(Date.UTC(2020, 0, 1, hour)))}</span>
                  </div>
                ))}
                {isToday && (
                  <div className="pointer-events-none absolute left-14 right-2 z-20 border-t-2 border-rose-400" style={{ top: `${currentMinutes * 0.8}px` }} aria-label={`Current time ${timeLabel(clock.toISOString())}`}>
                    <span className="absolute -left-1 -top-2 h-4 w-4 rounded-full bg-rose-400" />
                  </div>
                )}
                {dayGoals.map((goal) => {
                  const startMinute = minutesIntoSelectedDay(goal.startAt!);
                  const endMinute = minutesIntoSelectedDay(goal.endAt!, true);
                  return (
                    <button key={goal.id} type="button" onClick={(event) => { event.stopPropagation(); onEditGoal(goal); }} className="absolute left-16 right-3 z-[5] min-h-11 overflow-hidden rounded-lg border border-dashed border-slate-500 bg-slate-800/50 px-3 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-300" style={{ top: `${startMinute * 0.8}px`, height: `${Math.max(44, (endMinute - startMinute) * 0.8)}px` }} aria-label={`Edit objective span ${goal.title}, ${timeLabel(goal.startAt!)} to ${timeLabel(goal.endAt!)}`}>
                      <span className="block truncate font-semibold">{goal.title}</span>
                      <span className="block text-xs text-slate-300">Objective span · {timeLabel(goal.startAt!)}–{timeLabel(goal.endAt!)}</span>
                    </button>
                  );
                })}
                {positionedItems.map((block) => {
                  const startMinute = minutesIntoSelectedDay(block.startAt);
                  const endMinute = minutesIntoSelectedDay(block.endAt, true);
                  const laneWidth = 83 / block.columnCount;
                  const width = `${Math.max(12, laneWidth - 0.75)}%`;
                  const left = `${15 + block.column * laneWidth}%`;
                  const external = externalByBlockId.get(block.id);
                  const routine = routineByBlockId.get(block.id);
                  const inactive = ["COMPLETED", "SKIPPED"].includes(block.status);
                  if (routine) return (
                    <button key={block.id} type="button" onClick={(event) => { event.stopPropagation(); setSelectedRoutine(routine); }} className={`absolute z-10 min-h-11 overflow-hidden rounded-lg border px-2 py-1 text-left text-white shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 ${inactive ? "border-slate-500 bg-slate-700/90" : "border-cyan-400 bg-cyan-800/90"}`} style={{ top: `${startMinute * 0.8}px`, height: `${Math.max(routine.objectiveTitle ? 52 : 44, (endMinute - startMinute) * 0.8)}px`, width, left }} aria-label={`View recurring routine ${routine.title}, ${timeLabel(routine.startAt)} to ${timeLabel(routine.endAt)}, ${statusLabel(block.status)}${routine.objectiveTitle ? `, supports ${routine.objectiveTitle}` : ""}`}>
                      <span className={`block truncate text-xs font-semibold leading-4 ${inactive ? "line-through" : ""}`}>{routine.title}</span>
                      <span className="block truncate text-[10px] leading-3 opacity-90">Routine · {timeLabel(routine.startAt)}–{timeLabel(routine.endAt)} · {statusLabel(block.status)}</span>
                      {routine.objectiveTitle && <span className="block truncate text-[10px] leading-3 text-violet-100">Why: {routine.objectiveTitle}</span>}
                    </button>
                  );
                  if (external) return (
                    <button key={block.id} type="button" onClick={(event) => { event.stopPropagation(); setSelectedExternal(external); }} className="absolute z-10 min-h-11 overflow-hidden rounded-lg border px-2 py-1.5 text-left text-xs text-white shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" style={{ top: `${startMinute * 0.8}px`, height: `${Math.max(44, (endMinute - startMinute) * 0.8)}px`, width, left, borderColor: external.color, backgroundColor: `${external.color}dd` }} aria-label={`View synced ${external.kind === "reminder" ? "reminder" : "event"} ${external.title}, ${eventTime(external)}, from ${external.calendarName}`}>
                      <span className="block truncate font-semibold">{external.title}</span>
                      <span className="block truncate opacity-90">{external.kind === "reminder" ? "Reminder · " : ""}{eventTime(external)}</span>
                    </button>
                  );
                  return (
                    <button key={block.id} type="button" onClick={(event) => { event.stopPropagation(); onEditBlock(block); }} className={`absolute z-10 min-h-11 overflow-hidden rounded-lg border px-2 py-1.5 text-left text-xs shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200 ${inactive ? "border-slate-600 bg-slate-700/80 text-slate-300" : "border-violet-400 bg-violet-700/90 text-white"}`} style={{ top: `${startMinute * 0.8}px`, height: `${Math.max(44, (endMinute - startMinute) * 0.8)}px`, width, left }} aria-label={`Edit block ${block.title}, ${timeLabel(block.startAt)} to ${timeLabel(block.endAt)}, ${statusLabel(block.status)}`}>
                      <span className={`block truncate font-semibold ${inactive ? "line-through" : ""}`}>{block.title}</span>
                      <span className="block truncate opacity-90">{projectContext(block) || `${timeLabel(block.startAt)}–${timeLabel(block.endAt)}`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="px-1 pt-2 text-xs text-slate-500">Open grid space is available time. Tap it to create a 60-minute block. Dashed items are objective spans.</p>
          </section>
        </div>
        </div>
      )}

      {(level === "LIFE" || level === "PHASE" || level === "YEAR") && (
        <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/50 p-3" aria-label="Scheduled objective spans">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Goal spans</p>
          {visibleGoals.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No scheduled objectives cross this span yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {visibleGoals.map((goal) => {
                const startMs = periodUtc!.start.valueOf();
                const total = periodUtc!.end.valueOf() - startMs;
                const left = Math.max(0, (new Date(goal.startAt!).valueOf() - startMs) / total * 100);
                const right = Math.min(100, (new Date(goal.endAt!).valueOf() - startMs) / total * 100);
                return (
                  <button key={goal.id} type="button" onClick={() => onEditGoal(goal)} className="relative block min-h-11 w-full overflow-hidden rounded-lg bg-slate-800 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300" aria-label={`Edit schedule for ${goal.title}`}>
                    <span className="absolute inset-y-0 rounded-md bg-violet-500/35" style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }} />
                    <span className="relative z-10 block truncate px-3 py-3 text-sm font-medium">{goal.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {level !== "DAY" && <div className={`lifeos-time-grid lifeos-time-grid--${level.toLowerCase()} mt-4 grid gap-2`} aria-label={`${level.toLowerCase()} time regions`}>
        {tiles.map((tile) => {
          const tileGoals = overlapping(scheduled, tile);
          const tileEvents = externalOverlapping(externalEvents, tile);
          const tileRoutines = routinesOverlapping(visibleRoutines, tile);
          const current = tile.start <= nowLocal && nowLocal < tile.end;
          return (
            <button key={tile.start} type="button" onClick={() => chooseTile(tile)} className={`min-h-16 touch-manipulation rounded-xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 ${current ? "border-violet-300 bg-violet-950/50" : "border-slate-700 bg-slate-950/50 hover:border-slate-500 hover:bg-slate-800"}`} aria-label={`${tile.label}${current ? ", current period" : ""}${tile.nextLevel ? `, drill into ${tile.nextLevel.toLowerCase()}` : ""}`}>
              <span className="flex items-start justify-between gap-2">
                <span className="font-semibold">{tile.label}</span>
                {current && <span className="rounded-full bg-violet-300 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-950">Current</span>}
              </span>
              {level === "MONTH" && <span className="mt-2 grid grid-cols-7 gap-1 text-[10px] text-slate-400">{monthDays(tile).map((day) => <span key={day.start}>{day.label}</span>)}</span>}
              {tileGoals.slice(0, 3).map((goal) => <span key={goal.id} className="mt-2 block truncate rounded bg-violet-400/15 px-2 py-1 text-xs text-violet-100">{goal.title}</span>)}
              {tileRoutines.slice(0, Math.max(0, 3 - tileGoals.length)).map((routine) => <span key={routine.id} className="mt-2 block truncate rounded bg-cyan-700/70 px-2 py-1 text-xs text-white">{routine.title}</span>)}
              {tileEvents.slice(0, Math.max(0, 3 - tileGoals.length - tileRoutines.length)).map((event) => <span key={event.id} className="mt-2 block truncate rounded px-2 py-1 text-xs text-white" style={{ backgroundColor: `${event.color}88` }}>{event.title}</span>)}
              {tileGoals.length + tileRoutines.length + tileEvents.length > 3 && <span className="mt-1 block text-xs text-slate-400">+{tileGoals.length + tileRoutines.length + tileEvents.length - 3} more</span>}
            </button>
          );
        })}
      </div>}

      <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-400">
        <span>{visibleGoals.length} scheduled in view</span>
        <span aria-hidden="true">•</span>
        <span>{unscheduledCount} unscheduled objective{unscheduledCount === 1 ? "" : "s"}</span>
        <span aria-hidden="true">•</span>
        <span>{externalEvents.length} synced item{externalEvents.length === 1 ? "" : "s"}</span>
        <span aria-hidden="true">•</span>
        <span>{visibleRoutines.length} routine occurrence{visibleRoutines.length === 1 ? "" : "s"} in view</span>
      </div>

      {selectedExternal && <div className="lifeos-overlay fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 sm:items-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedExternal(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="synced-event-title" className="w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-slate-900 p-5 shadow-2xl" style={{ borderColor: selectedExternal.color }}>
          <button type="button" onClick={() => setSelectedExternal(null)} className={`${control} mb-4`}>← Close</button>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: selectedExternal.kind === "reminder" ? "#fcd34d" : selectedExternal.color }}><span className="h-3 w-3 rounded-full" style={{ backgroundColor: selectedExternal.color }} /><span>{selectedExternal.kind === "reminder" ? "Apple Reminders · " : ""}{selectedExternal.calendarName}</span><span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-400">Read only</span></div>
          <h3 id="synced-event-title" className="mt-3 text-2xl font-bold">{selectedExternal.title}</h3>
          <dl className="mt-5 space-y-4 text-sm">
            <div><dt className="font-semibold text-slate-400">{selectedExternal.kind === "reminder" ? "Due" : "Time"}</dt><dd className="mt-1 text-base text-slate-100">{selectedExternal.allDay ? "All day" : `${new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, dateStyle: "full", timeStyle: "short" }).format(new Date(selectedExternal.startAt))}${selectedExternal.kind === "reminder" ? "" : ` – ${timeLabel(selectedExternal.endAt)}`}`}</dd></div>
            {selectedExternal.location && <div><dt className="font-semibold text-slate-400">Location</dt><dd className="mt-1 whitespace-pre-wrap text-slate-100">{selectedExternal.location}</dd></div>}
            {selectedExternal.description && <div><dt className="font-semibold text-slate-400">Details</dt><dd className="mt-1 whitespace-pre-wrap leading-6 text-slate-200">{selectedExternal.description}</dd></div>}
          </dl>
          {selectedExternal.eventUrl && <a href={selectedExternal.eventUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-11 items-center rounded-lg border border-slate-600 px-4 py-2 font-semibold hover:bg-slate-800">Open event link ↗</a>}
          <p className="mt-5 text-xs leading-5 text-slate-400">{selectedExternal.kind === "reminder" ? "Edit or complete this item in Apple Reminders." : "Edit this event in the source calendar to update it on the next refresh."}</p>
        </section>
      </div>}
      {selectedRoutine && <div className="lifeos-overlay fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 sm:items-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedRoutine(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="routine-occurrence-title" className="w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-cyan-700 bg-slate-900 p-5 shadow-2xl">
          <button type="button" onClick={() => setSelectedRoutine(null)} className={`${control} mb-4`}>← Close</button>
          <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300"><span className="h-3 w-3 rounded-full bg-cyan-400" /><span>{DOMAIN_LABELS[selectedRoutine.domainKey as keyof typeof DOMAIN_LABELS] ?? selectedRoutine.domainKey}</span><span className="rounded-full border border-cyan-800 px-2 py-0.5 text-xs">Recurring routine</span></div>
          <h3 id="routine-occurrence-title" className="mt-3 text-2xl font-bold">{selectedRoutine.title}</h3>
          <p className="mt-4 text-base text-slate-100">{new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, dateStyle: "full", timeStyle: "short" }).format(new Date(selectedRoutine.startAt))} – {timeLabel(selectedRoutine.endAt)}</p>
          {selectedRoutine.objectiveTitle && <div className="mt-4 rounded-xl border border-violet-800 bg-violet-950/30 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-violet-300">Why this matters</p><p className="mt-1 text-sm text-violet-100">{selectedRoutine.objectiveTitle}</p></div>}
          {selectedRoutine.notes && <p className="mt-4 whitespace-pre-wrap leading-6 text-slate-300">{selectedRoutine.notes}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            {routineStatus(selectedRoutine) !== "COMPLETED" && <button type="button" onClick={() => onStatusRoutine(selectedRoutine.routineId, routineOccurrenceDate(selectedRoutine), "COMPLETED")} className="min-h-11 rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-300">Mark complete</button>}
            {routineStatus(selectedRoutine) !== "SKIPPED" && <button type="button" onClick={() => onStatusRoutine(selectedRoutine.routineId, routineOccurrenceDate(selectedRoutine), "SKIPPED")} className="min-h-11 rounded-lg border border-amber-700 px-4 py-2 font-semibold text-amber-200 hover:bg-amber-950/40">Skip</button>}
            {routineStatus(selectedRoutine) !== "PLANNED" && <button type="button" onClick={() => onStatusRoutine(selectedRoutine.routineId, routineOccurrenceDate(selectedRoutine), "PLANNED")} className="min-h-11 rounded-lg border border-slate-600 px-4 py-2 font-semibold hover:bg-slate-800">Reopen</button>}
          </div>
          <p className="mt-5 text-xs leading-5 text-slate-500">This occurrence comes from an active {selectedRoutine.cadence.toLowerCase()} routine. Edit or pause the routine in Pillars to change future Calendar appearances.</p>
        </section>
      </div>}
    </section>
  );
}
