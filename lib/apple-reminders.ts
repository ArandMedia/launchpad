import { createHash } from "node:crypto";
import type { ExternalCalendarEvent } from "./calendar-feeds";
import { decryptAppleReminders } from "./lifeos-core";
import { addLocal, localRangeToUtc } from "./lifeos-time";

export type AppleReminderItem = { id: string; title: string; dueAt: string | null; allDay: boolean; completed: boolean };
export type AppleReminderList = { id: string; name: string; items: AppleReminderItem[] };
type Reminder = { id: string; title: string; list: string; dueAt: string; allDay: boolean };
type ReminderSnapshot = { lists: AppleReminderList[]; fullLists: boolean };

export const appleRemindersTokenPattern = /^lpr_[A-Za-z0-9_-]{43}$/;
export const maxAppleRemindersBody = 3_000_000;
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

function parseLegacyAppleReminders(value: unknown): Reminder[] | null {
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

export function parseAppleRemindersSnapshot(value: unknown): ReminderSnapshot | null {
  if (Array.isArray(value)) {
    const reminders = parseLegacyAppleReminders(value);
    if (!reminders) return null;
    const lists = new Map<string, AppleReminderList>();
    for (const { list: name, ...item } of reminders) {
      const list = lists.get(name) ?? { id: name, name, items: [] };
      list.items.push({ ...item, completed: false });
      lists.set(name, list);
    }
    return { lists: [...lists.values()], fullLists: false };
  }

  if (!value || typeof value !== "object" || !("lists" in value) || !Array.isArray(value.lists) || value.lists.length > 1000) return null;
  const lists: AppleReminderList[] = [];
  const listIds = new Set<string>();
  const reminderIds = new Set<string>();
  for (const entry of value.lists) {
    const id = limitedText(entry?.id, 300);
    const name = limitedText(entry?.name, 150);
    if (!id || !name || listIds.has(id) || !Array.isArray(entry.items)) return null;
    listIds.add(id);
    const items: AppleReminderItem[] = [];
    for (const item of entry.items) {
      const id = limitedText(item?.id, 300);
      const title = limitedText(item?.title, 300);
      if (!id || !title || reminderIds.has(id) || reminderIds.size >= 20_000) return null;
      const { allDay, completed } = item;
      const dueAt = item.dueAt ?? null;
      if (typeof allDay !== "boolean" || typeof completed !== "boolean") return null;
      if (dueAt === null ? allDay : typeof dueAt !== "string" || !(allDay ? allDayRange(dueAt) : appleRemindersTimestamp(dueAt))) return null;
      reminderIds.add(id);
      items.push({ id, title, dueAt, allDay, completed });
    }
    lists.push({ id, name, items });
  }
  return { lists, fullLists: true };
}

export const reminderSnapshotFields = { ciphertext: true, iv: true, authTag: true, lastSyncedAt: true } as const;

export function readAppleReminders(record: { ciphertext: string | null; iv: string | null; authTag: string | null } | null) {
  if (!record?.ciphertext || !record.iv || !record.authTag) return null;
  return parseAppleRemindersSnapshot(decryptAppleReminders({ ciphertext: record.ciphertext, iv: record.iv, authTag: record.authTag }));
}

export function appleReminderEvents(lists: AppleReminderList[], rangeStart: Date, rangeEnd: Date): ExternalCalendarEvent[] {
  return lists.flatMap((list) => list.items.flatMap((reminder) => {
    if (!reminder.dueAt || reminder.completed) return [];
    const allDay = reminder.allDay ? allDayRange(reminder.dueAt) : null;
    const start = allDay?.start ?? new Date(reminder.dueAt);
    const end = allDay?.end ?? new Date(start.valueOf() + 60_000);
    if (!(start < rangeEnd && end > rangeStart)) return [];
    return [{
      id: `apple-reminder:${reminder.id}`,
      feedId: "apple-reminders",
      kind: "reminder",
      calendarName: list.name,
      color: "#b45309",
      title: reminder.title,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      allDay: reminder.allDay,
      location: "",
      description: "",
      eventUrl: "",
    }];
  }));
}

// Neon's free plan puts the database to sleep after five idle minutes. The Mac helper posts
// every five minutes, which kept the database awake around the clock and used up the month's
// free compute. Syncs are accepted only in the first five minutes of every second hour (UTC),
// so the database sleeps in between. Set APPLE_REMINDERS_SYNC_EVERY_HOURS to 1 for hourly
// syncs, or to 0 to accept every sync again.
export const appleRemindersSyncWindowMinutes = 5;

export function appleRemindersSyncEveryHours(value = process.env.APPLE_REMINDERS_SYNC_EVERY_HOURS) {
  if (value === undefined || value.trim() === "") return 2;
  const hours = Number(value);
  return Number.isInteger(hours) && hours >= 0 && hours <= 24 ? hours : 2;
}

// Seconds until the next sync window opens, or 0 when a sync is accepted now.
export function appleRemindersSyncWait(now: Date, everyHours = appleRemindersSyncEveryHours()) {
  if (everyHours === 0) return 0;
  const minutesIntoDay = now.getUTCHours() * 60 + now.getUTCMinutes();
  const intoCycle = minutesIntoDay % (everyHours * 60);
  if (intoCycle < appleRemindersSyncWindowMinutes) return 0;
  return (everyHours * 60 - intoCycle) * 60 - now.getUTCSeconds();
}
