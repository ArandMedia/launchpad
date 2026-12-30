import { describe, expect, it } from "vitest";
import { isDomainKey } from "./lifeos-domains";
import { findWealthEvidence } from "./lifeos-progress";
import {
  SPRINT_MEASURES, dayStart, formatAmount, isDay, parseTopThree, parseWeeklyNumbers, sprintMeasureFor, sprintWindow, targetProgress,
} from "./lifeos-scorecard";

const sum = { kind: "SUM", direction: "HIGHER", reported: "DAILY" } as const;
const higher = { kind: "LATEST", direction: "HIGHER", reported: "WEEKLY" } as const;
const lower = { kind: "LATEST", direction: "LOWER", reported: "WEEKLY" } as const;

describe("13-week sprint window", () => {
  it("covers exactly 13 weeks and counts the first and last day", () => {
    expect(sprintWindow("2030-01-02", "2030-01-02")).toMatchObject({ endDay: "2030-04-02", week: 1, daysLeft: 90, state: "ACTIVE" });
    expect(sprintWindow("2030-01-02", "2030-01-09").week).toBe(2);
    expect(sprintWindow("2030-01-02", "2030-04-02")).toMatchObject({ week: 13, daysLeft: 0, share: 1, state: "ACTIVE" });
    expect(sprintWindow("2030-01-02", "2030-04-03")).toMatchObject({ week: 13, daysLeft: 0, state: "ENDED" });
    expect(sprintWindow("2030-01-02", "2030-01-01")).toMatchObject({ share: 0, state: "UPCOMING" });
  });

  it("starts days at Chicago midnight on both sides of a clock change", () => {
    expect(dayStart("2030-01-02").toISOString()).toBe("2030-01-02T06:00:00.000Z");
    expect(dayStart("2030-04-02").toISOString()).toBe("2030-04-02T05:00:00.000Z");
  });
});

describe("target progress", () => {
  const today = "2030-02-16"; // Day 46 of 91, just past halfway.
  const window = sprintWindow("2030-01-02", today);

  it("adds up counted measures and only counts readings inside the sprint", () => {
    const readings = ["2029-12-30", "2030-01-03", "2030-02-05", "2030-02-10", "2030-02-16", "2030-02-17"].map((day) => ({ day, value: 1 }));
    expect(targetProgress(sum, 8, readings, window, today)).toMatchObject({ current: 4, recent: 2, previous: 1, status: "ON_PACE" });
    expect(targetProgress(sum, 40, readings, window, today).status).toBe("BEHIND");
    expect(targetProgress(sum, 4, readings, window, today).status).toBe("REACHED");
  });

  it("measures from the last reading before the sprint", () => {
    const readings = [{ day: "2029-12-28", value: 1000 }, { day: "2030-02-15", value: 1600 }];
    expect(targetProgress(higher, 2000, readings, window, today)).toMatchObject({ current: 1600, share: 0.6, previous: 1000, status: "ON_PACE" });
  });

  it("treats a falling number as progress when lower is better", () => {
    const readings = [{ day: "2030-01-04", value: 5000 }, { day: "2030-02-15", value: 4800 }];
    expect(targetProgress(lower, 3000, readings, window, today)).toMatchObject({ share: 0.1, status: "BEHIND" });
    expect(targetProgress(lower, 4800, readings, window, today)).toMatchObject({ share: 1, status: "REACHED" });
    expect(targetProgress(lower, 3000, [{ day: "2030-01-04", value: 5000 }, { day: "2030-02-15", value: 6000 }], window, today).share).toBe(0);
  });

  it("calls it behind when a number starts past the target and slips back", () => {
    const slide = (from: number, to: number) => [{ day: "2030-01-04", value: from }, { day: "2030-02-15", value: to }];
    expect(targetProgress(higher, 10, slide(12, 8), window, today)).toMatchObject({ share: 0, status: "BEHIND" });
    expect(targetProgress(lower, 5000, slide(4000, 6000), window, today)).toMatchObject({ share: 0, status: "BEHIND" });
  });

  it("judges weekly numbers as of the last one", () => {
    const weekly = { ...sum, reported: "WEEKLY" } as const;
    expect(targetProgress(weekly, 13, [], window, today).status).toBe("NO_DATA");
    expect(targetProgress(sum, 13, [], window, today).status).toBe("BEHIND");
    expect(targetProgress(weekly, 13, [{ day: "2030-01-09", value: 1 }], window, today).status).toBe("ON_PACE");
  });

  it("does not call one reading behind", () => {
    expect(targetProgress(higher, 10, [], window, today).status).toBe("NO_DATA");
    expect(targetProgress(higher, 10, [{ day: "2030-02-15", value: 0 }], window, today).status).toBe("BASELINE");
  });
});

describe("check-in input", () => {
  it("keeps blank apart from zero and rejects bad numbers", () => {
    expect(parseWeeklyNumbers({ cash_on_hand: "", debt_owed: "0", paying_customers: 3 })).toEqual({ debt_owed: 0, paying_customers: 3 });
    for (const bad of [{ cash_on_hand: "-1" }, { cash_on_hand: "abc" }, { cash_on_hand: [] }, { cash_on_hand: true }, null, []]) expect(parseWeeklyNumbers(bad)).toBeNull();
  });

  it("takes at most three items and drops empty slots", () => {
    const item = (title: string, id: string | null = null) => ({ id, title, domainKey: "HEALTH" });
    expect(parseTopThree([item(" Walk "), item("  ")], isDomainKey)).toEqual([{ id: null, title: "Walk", domainKey: "HEALTH" }]);
    expect(parseTopThree([item("a"), item("b"), item("c"), item("d")], isDomainKey)).toBeNull();
    expect(parseTopThree([item("a", "1"), item("b", "1")], isDomainKey)).toBeNull();
    expect(parseTopThree([{ id: null, title: "a", domainKey: "NOPE" }], isDomainKey)).toBeNull();
    expect(parseTopThree("a", isDomainKey)).toBeNull();
  });

  it("only accepts real calendar days", () => {
    expect(isDay("2030-02-28")).toBe(true);
    expect(isDay("2030-02-30")).toBe(false);
    expect(isDay("0202-01-06")).toBe(false);
    expect(isDay(20300228)).toBe(false);
  });

  it("finds each measure again from the outcome it was saved on", () => {
    for (const measure of SPRINT_MEASURES) expect(sprintMeasureFor(measure.domainKey, measure.name)?.key).toBe(measure.key);
    expect(sprintMeasureFor("HEALTH", "Cash on hand")).toBeUndefined();
    expect(formatAmount(1250, "USD")).toBe("$1,250");
  });

  it("shows cash on hand as the money reading on Progress", () => {
    const observedAt = new Date("2030-01-02");
    const revenue = { observedAt, metric: { name: "Monthly recurring revenue", metricKey: "monthly_recurring_revenue" } };
    const cash = { observedAt, metric: { name: "Cash on hand", metricKey: "cash_on_hand" } };
    expect(findWealthEvidence([revenue, cash]).money).toBe(cash);
    expect(findWealthEvidence([revenue]).money).toBe(revenue);
  });
});
