import { describe, expect, it } from "vitest";
import { appleReminderEvents, parseAppleReminders } from "./apple-reminders";

const allDay = { id: "errands", title: "Call the library", list: "Personal", dueAt: "2026-11-01", allDay: true };
const timed = { id: "work", title: "Confirm the booking", list: "Work", dueAt: "2026-11-01T20:30:00.000Z", allDay: false };

describe("Apple Reminders snapshots", () => {
  it("preserves all-day dates across the Central Time clock change and keeps timed reminders at their due time", () => {
    const reminders = parseAppleReminders([allDay, timed])!;
    const events = appleReminderEvents(reminders, new Date("2026-11-01"), new Date("2026-11-03"));
    expect(events).toMatchObject([
      { kind: "reminder", calendarName: "Personal", allDay: true, startAt: "2026-11-01T05:00:00.000Z", endAt: "2026-11-02T06:00:00.000Z" },
      { kind: "reminder", calendarName: "Work", allDay: false, startAt: "2026-11-01T20:30:00.000Z" },
    ]);
    expect(appleReminderEvents(reminders, new Date("2026-11-02T06:00:00Z"), new Date("2026-11-03"))).toEqual([]);
  });

  it("allows a source with no remaining reminders and rejects malformed or duplicate items", () => {
    expect(parseAppleReminders([])).toEqual([]);
    expect(parseAppleReminders([allDay, allDay])).toBeNull();
    expect(parseAppleReminders([{ ...allDay, dueAt: "2026-02-30" }])).toBeNull();
    expect(parseAppleReminders([{ ...timed, dueAt: "2026-11-01T20:30" }])).toBeNull();
    expect(parseAppleReminders([{ ...allDay, title: " " }])).toBeNull();
  });
});
