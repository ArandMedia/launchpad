import { createHash } from "node:crypto";
import type { ExternalCalendarEvent } from "./calendar-feeds";
import { addLocal, localRangeToUtc } from "./lifeos-time";

type Reminder = { id: string; title: string; list: string; dueAt: string; allDay: boolean };

export const appleRemindersTokenPattern = /^lpr_[A-Za-z0-9_-]{43}$/;
export const maxAppleRemindersBody = 1_000_000;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export function appleRemindersTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function appleRemindersTimestamp(value: unknown) {
  if (typeof value !== "string" || !timestampPattern.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 19) !== value.slice(0, 19)) return null;
  return date;
}

function allDayRange(day: string) {
  if (!dayPattern.test(day) || !appleRemindersTimestamp(`${day}T00:00:00Z`)) return null;
  const start = `${day}T00:00`;
  return localRangeToUtc(start, addLocal(start, "day", 1));
}

function limitedText(value: unknown, maxLength: number) {
  return typeof value === "string" && value.trim() && value.length <= maxLength ? value.trim() : null;
}

export function parseAppleReminders(value: unknown): Reminder[] | null {
  if (!Array.isArray(value) || value.length > 2500) return null;
  const reminders = new Map<string, Reminder>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const { dueAt, allDay } = entry;
    const id = limitedText(entry.id, 300);
    const title = limitedText(entry.title, 300);
    const list = limitedText(entry.list, 150);
    if (!id || !title || !list || reminders.has(id) || typeof allDay !== "boolean" || typeof dueAt !== "string") return null;
    if (!(allDay ? allDayRange(dueAt) : appleRemindersTimestamp(dueAt))) return null;
    reminders.set(id, { id, title, list, dueAt, allDay });
  }
  return [...reminders.values()];
}

export function appleReminderEvents(reminders: Reminder[], rangeStart: Date, rangeEnd: Date): ExternalCalendarEvent[] {
  return reminders.flatMap((reminder) => {
    const allDay = reminder.allDay ? allDayRange(reminder.dueAt) : null;
    const start = allDay?.start ?? new Date(reminder.dueAt);
    const end = allDay?.end ?? new Date(start.valueOf() + 60_000);
    if (!(start < rangeEnd && end > rangeStart)) return [];
    return [{
      id: `apple-reminder:${reminder.id}`,
      feedId: "apple-reminders",
      kind: "reminder",
      calendarName: reminder.list,
      color: "#b45309",
      title: reminder.title,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      allDay: reminder.allDay,
      location: "",
      description: "",
      eventUrl: "",
    }];
  });
}
