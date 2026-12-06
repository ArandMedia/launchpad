import { describe, expect, it } from "vitest";
import { findWealthEvidence, progressRange, progressWindow, trackedCounts, workoutBuckets } from "./lifeos-progress";

describe("LaunchPAD Progress", () => {
  it("uses Chicago calendar days through a clock change and counts all selected workout dates", () => {
    const window = progressWindow(7, new Date("2026-11-03T02:00:00Z"));
    expect(window.todayDate).toBe("2026-11-02");
    expect(window.start.toISOString()).toBe("2026-10-27T05:00:00.000Z");
    const dates = ["2026-10-27T04:59:59Z", "2026-10-27T05:00:00Z", "2026-11-03T01:00:00Z"].map((date) => new Date(date));
    expect(trackedCounts(dates, window.start)).toEqual({ current: 2, previous: 1 });
    expect(workoutBuckets(dates, window)).toEqual([1, 0, 0, 0, 0, 0, 1]);
  });

  it("distinguishes available money and asset readings without reusing one measurement for both", () => {
    const observedAt = new Date("2026-11-01");
    const assets = { observedAt, metric: { name: "Net worth", metricKey: "net_worth" }, value: 80 };
    const money = { observedAt, metric: { name: "Cash balance", metricKey: null }, value: 20 };
    expect(findWealthEvidence([assets, money])).toEqual({ assets, money });
    expect(findWealthEvidence([money]).assets).toBeUndefined();
    expect(progressRange("365")).toBe(7);
  });
});
