import { describe, expect, it } from "vitest";
import { appleReminderEvents, appleRemindersSyncHours, appleRemindersSyncWait, parseAppleRemindersSnapshot } from "./apple-reminders";

const allDay = { id: "errands", title: "Call the library", list: "Personal", dueAt: "2026-11-01", allDay: true };
const timed = { id: "work", title: "Confirm the booking", list: "Work", dueAt: "2026-11-01T20:30:00.000Z", allDay: false };

describe("Apple Reminders snapshots", () => {
  it("preserves all-day dates across the Central Time clock change and keeps timed reminders at their due time", () => {
    const { lists, fullLists } = parseAppleRemindersSnapshot([allDay, timed])!;
    expect(fullLists).toBe(false);
    const events = appleReminderEvents(lists, new Date("2026-11-01"), new Date("2026-11-03"));
    expect(events).toMatchObject([
      { kind: "reminder", calendarName: "Personal", allDay: true, startAt: "2026-11-01T05:00:00.000Z", endAt: "2026-11-02T06:00:00.000Z" },
      { kind: "reminder", calendarName: "Work", allDay: false, startAt: "2026-11-01T20:30:00.000Z" },
    ]);
    expect(appleReminderEvents(lists, new Date("2026-11-02T06:00:00Z"), new Date("2026-11-03"))).toEqual([]);
  });

  it("allows a source with no remaining reminders and rejects malformed or duplicate items", () => {
    expect(parseAppleRemindersSnapshot([])?.lists).toEqual([]);
    expect(parseAppleRemindersSnapshot([allDay, allDay])).toBeNull();
    expect(parseAppleRemindersSnapshot([{ ...allDay, dueAt: "2026-02-30" }])).toBeNull();
    expect(parseAppleRemindersSnapshot([{ ...timed, dueAt: "2026-11-01T20:30" }])).toBeNull();
    expect(parseAppleRemindersSnapshot([{ ...allDay, title: " " }])).toBeNull();
  });

  it("retains empty lists, completed items, and undated items while keeping Calendar limited to open dated items", () => {
    const items = [
      { id: "dated", title: allDay.title, dueAt: allDay.dueAt, allDay: true, completed: false },
      { id: "undated", title: "Clean the garage", allDay: false, completed: false },
      { id: "completed", title: timed.title, dueAt: timed.dueAt, allDay: false, completed: true },
    ];
    const lists = [{ id: "personal", name: "Personal", items }, { id: "empty", name: "Empty list", items: [] }];
    const snapshot = parseAppleRemindersSnapshot({ lists })!;
    expect(snapshot.fullLists).toBe(true);
    expect(snapshot.lists[0].items[1].dueAt).toBeNull();
    expect(snapshot.lists[0].items[2].completed).toBe(true);
    expect(snapshot.lists[1]).toEqual(lists[1]);
    expect(appleReminderEvents(snapshot.lists, new Date("2026-11-01"), new Date("2026-11-03")).map((event) => event.title)).toEqual([allDay.title]);
    expect(parseAppleRemindersSnapshot({ lists: [...lists, { ...lists[0], id: "duplicate-items" }] })).toBeNull();
  });
});

describe("appleRemindersSyncWait", () => {
  const at = (iso: string) => new Date(iso);
  const hours = [3, 11, 17];
  it("accepts syncs in the first five minutes of 3 AM, 11 AM and 5 PM Chicago time", () => {
    expect(appleRemindersSyncWait(at("2026-12-18T09:00:00Z"), hours)).toBe(0); // 3:00 AM CST
    expect(appleRemindersSyncWait(at("2026-12-18T17:04:59Z"), hours)).toBe(0); // 11:04 AM CST
    expect(appleRemindersSyncWait(at("2026-12-18T23:02:00Z"), hours)).toBe(0); // 5:02 PM CST
    expect(appleRemindersSyncWait(at("2026-07-01T08:01:00Z"), hours)).toBe(0); // 3:01 AM CDT
  });
  it("tells the caller how long to wait otherwise", () => {
    expect(appleRemindersSyncWait(at("2026-12-18T17:05:00Z"), hours)).toBe(6 * 3600 - 300);
    expect(appleRemindersSyncWait(at("2026-12-18T16:59:30Z"), hours)).toBe(30);
    expect(appleRemindersSyncWait(at("2026-12-18T23:10:00Z"), hours)).toBe(9 * 3600 + 50 * 60);
  });
  it("accepts every sync when the schedule is turned off", () => {
    expect(appleRemindersSyncWait(at("2026-12-18T17:30:00Z"), "always")).toBe(0);
  });
  it("reads the hours from the environment value", () => {
    expect(appleRemindersSyncHours(undefined)).toEqual([3, 11, 17]);
    expect(appleRemindersSyncHours("8, 20")).toEqual([8, 20]);
    expect(appleRemindersSyncHours("*")).toBe("always");
    expect(appleRemindersSyncHours("noon")).toEqual([3, 11, 17]);
  });
});
