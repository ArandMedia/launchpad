import { describe, expect, it } from "vitest";
import { buildMatches, type ExaptationMatch } from "./exaptation-engine";
import { BENCHMARKS, SOURCES } from "./garden-benchmarks";
import { STRUCTURES, kpiStatus, type WeeklyMetrics } from "./garden-core";
import { analyzeStructures, combineScores, defaultProfile, economicsFor, kpisFor, parseProfile, profitFor, projectFinances, scoreStructure, type SeedProfile } from "./garden-structure";

const now = new Date("2026-12-21T12:00:00Z");
const match: ExaptationMatch = buildMatches({ matches: [{
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField: "Tenant help desks",
  proposedUse: "Sort repair requests by danger", buildType: "software", origin: "trait", traitsUsed: [], mechanism: "Same rule", transferType: "adaptation",
  quantitative: "", demandSignal: "Tenants wait weeks", consensus: "", risks: [], whoItHelps: "Renters",
  evidence: [{ kind: "study", claim: "a", sourceTitle: "A", url: "https://a.example/1" }],
  scores: { fit: 5, evidence: 4, demand: 4, affordability: 4, ease: 4, reach: 4, software: 5, risk: 1 },
  cheapTest: { hypothesis: "h", steps: [], costUsd: 10, days: 3, successSignal: "s", stopSignal: "t" },
}] })[0];
const profile = (overrides: Partial<SeedProfile> = {}): SeedProfile => ({ ...defaultProfile(match), ...overrides });

describe("benchmarks", () => {
  it("cover every structure and cite a real source for every number", () => {
    for (const structure of STRUCTURES) {
      const bench = BENCHMARKS[structure];
      for (const figure of [bench.survival5y, bench.survival1y, bench.grossMargin, bench.conversion, bench.monthlyChurn, bench.takeRate]) {
        if (!figure) continue;
        expect(figure.value > 0 && figure.value < 1).toBe(true);
        expect(SOURCES[figure.source].url.startsWith("https://")).toBe(true);
      }
    }
  });
});

describe("structure scoring", () => {
  it("ranks every structure, best first, on survival and profit together", () => {
    const analysis = analyzeStructures(match, profile(), now);
    expect(analysis.scores).toHaveLength(STRUCTURES.length);
    for (let index = 1; index < analysis.scores.length; index += 1) expect(analysis.scores[index - 1].combined! >= analysis.scores[index].combined!).toBe(true);
    expect(analysis.sources.length).toBeGreaterThan(5);
    const subscription = analysis.scores.find((score) => score.structure === "subscription")!;
    expect(subscription.baseRate).toBe(0.456);
  });

  it("gives a subscription a better survival chance for an ongoing need, and a product for a one-time need", () => {
    const ongoing = analyzeStructures(match, profile({ need: "ongoing", ability: "medium", priceUsd: 29, customer: "small_business", acquisitionUsd: 100 }), now);
    const once = analyzeStructures(match, profile({ need: "one_time", ability: "medium", priceUsd: 29, customer: "small_business", acquisitionUsd: 100 }), now);
    // The survival side carries the need fit; the combined ranking also weighs profit.
    const rank = (analysis: typeof ongoing, structure: string) => [...analysis.scores].sort((left, right) => right.probability - left.probability).findIndex((score) => score.structure === structure);
    expect(rank(ongoing, "subscription")).toBeLessThan(rank(once, "subscription"));
    expect(rank(once, "product")).toBeLessThan(rank(ongoing, "product"));
  });

  it("flags prices that break the affordability rule and won't recommend them", () => {
    const expensive = profile({ ability: "low", priceUsd: 49 });
    const analysis = analyzeStructures(match, expensive, now);
    expect(analysis.scores.find((score) => score.structure === "subscription")?.breaksAffordability).toBe(true);
    expect(analysis.scores.find((score) => score.structure === "nonprofit")?.breaksAffordability).toBe(false);
    expect(analysis.scores.find((score) => score.structure === analysis.recommended)?.breaksAffordability).toBe(false);
  });

  it("works out unit economics from the benchmarks", () => {
    const econ = economicsFor("subscription", profile({ priceUsd: 10, acquisitionUsd: 50 }));
    expect(econ.grossMargin).toBe(0.7172);
    expect(econ.lifetimeUnits).toBeCloseTo(31.06, 1);
    expect(econ.lifetimeValueUsd).toBeCloseTo(10 * 0.7172 * 31.06, 0);
    expect(econ.paybackMonths).toBeCloseTo(50 / 7.172, 1);
    // A digital marketplace keeps about 30% of each sale.
    expect(economicsFor("marketplace", profile({ priceUsd: 100, digital: true })).revenueUsd).toBe(30);
  });

  it("shows every part of the business with its drivers and keeps the chance believable", () => {
    const score = scoreStructure("service", match, profile());
    expect(Object.keys(score.functions)).toEqual(["ideation", "marketing", "sales", "operations", "finances"]);
    expect(score.functions.operations.drivers[0].source).toBe("damodaranMargins");
    expect(score.probability).toBeGreaterThan(0.02);
    expect(score.probability).toBeLessThan(0.95);
  });

  it("checks the owner's numbers", () => {
    const fallback = profile();
    expect(parseProfile({ need: "weekly", priceUsd: -5, acquisitionUsd: "40", twoSided: "yes" }, fallback)).toMatchObject({ need: fallback.need, priceUsd: fallback.priceUsd, acquisitionUsd: 40, twoSided: fallback.twoSided });
  });
});

describe("the financial book and the plan's targets", () => {
  it("projects 12 months and finds the break-even month", () => {
    const projection = projectFinances("subscription", profile({ priceUsd: 20, acquisitionUsd: 20, monthlyFixedUsd: 300, newCustomersPerMonth: 30 }));
    expect(projection.months).toHaveLength(12);
    expect(projection.months[0].customers).toBe(30);
    expect(projection.months[1].customers).toBe(Math.round(30 * (1 - 0.0322) + 30));
    expect(projection.breakEvenMonth).not.toBeNull();
    expect(projection.lowestCashUsd).toBeLessThan(0);
    expect(projection.customersToBreakEven).toBe(Math.ceil(300 / (20 * 0.7172)));
  });

  it("projects one-time sales from new and repeat buyers", () => {
    const projection = projectFinances("product", profile({ need: "occasional", priceUsd: 40, newCustomersPerMonth: 10 }));
    expect(projection.months[0].revenueUsd).toBe(400);
    expect(projection.months[1].revenueUsd).toBeGreaterThan(400);
  });

  it("sets targets from the chosen structure and reads real weeks against them", () => {
    const kpis = kpisFor("subscription", profile({ acquisitionUsd: 50 }));
    expect(kpis.map((kpi) => kpi.key)).toEqual(["churn", "acquisition", "ltv_to_cac", "conversion", "gross_margin", "net"]);
    const weeks: WeeklyMetrics[] = [1, 2, 3, 4].map((n) => ({ week: `2027-W0${n}`, revenueUsd: 500, costUsd: 100, customers: 50, note: "", marketingUsd: 200, newCustomers: 5, lostCustomers: 1, leads: 100 }));
    const status = Object.fromEntries(kpiStatus(kpis, weeks).map((entry) => [entry.kpi.key, entry]));
    expect(status.acquisition).toMatchObject({ actual: 40, status: "on_track" });
    expect(status.conversion).toMatchObject({ actual: 0.05, status: "off_track" });
    expect(status.gross_margin).toMatchObject({ actual: 0.8, status: "on_track" });
    // 4 of about 50 customers lost in four weeks is about 8.7% a month, above the 3.22% target.
    expect(status.churn.status).toBe("off_track");
    expect(status.churn.actual).toBeCloseTo(4 / 50 / (4 / (52 / 12)), 3);
    expect(status.net.actual).toBeCloseTo((500 - 100 - 200) * 52 / 12, 0);
    expect(kpiStatus(kpis, [])[0].status).toBe("no_data");
  });
});

describe("survival and profit together", () => {
  it("gives every structure a profit score from the same projection as the financial book", () => {
    const analysis = analyzeStructures(match, profile({ need: "ongoing", priceUsd: 5, acquisitionUsd: 12, newCustomersPerMonth: 30 }), now);
    for (const score of analysis.scores) {
      const projection = projectFinances(score.structure, analysis.profile);
      expect(score.profit!.breakEvenMonth).toBe(projection.breakEvenMonth);
      expect(score.profit!.yearOneUsd).toBeCloseTo(projection.months.at(-1)!.cumulativeUsd, 1);
      expect(score.profit!.score >= 0 && score.profit!.score <= 1).toBe(true);
      expect(score.combined).toBeCloseTo(Math.sqrt(score.probability * score.profit!.score), 2);
      expect(score.profit!.drivers.some((driver) => driver.source)).toBe(true);
    }
  });

  it("won't pick a structure that never makes money just because it survives", () => {
    const analysis = analyzeStructures(match, profile({ need: "ongoing", ability: "low", priceUsd: 5, acquisitionUsd: 12, newCustomersPerMonth: 30 }), now);
    const nonprofit = analysis.scores.find((score) => score.structure === "nonprofit")!;
    const best = analysis.scores.find((score) => score.structure === analysis.recommended)!;
    expect(nonprofit.profit!.breakEvenMonth).toBeNull();
    expect(nonprofit.combined!).toBeLessThan(best.combined!);
    expect(nonprofit.probability).toBeGreaterThan(best.probability);
    expect(best.profit!.breakEvenMonth).not.toBeNull();
    expect(analysis.recommended).not.toBe("nonprofit");
  });

  it("rewards profit that comes sooner", () => {
    const slow = profitFor("subscription", profile({ need: "ongoing", priceUsd: 5, acquisitionUsd: 12, newCustomersPerMonth: 30 }));
    const fast = profitFor("subscription", profile({ need: "ongoing", priceUsd: 12, acquisitionUsd: 12, newCustomersPerMonth: 30 }));
    expect(fast.breakEvenMonth!).toBeLessThan(slow.breakEvenMonth!);
    expect(fast.score).toBeGreaterThan(slow.score);
    expect(combineScores(0.6, 0)).toBe(0);
  });
});
