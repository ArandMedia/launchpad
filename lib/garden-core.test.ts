import { describe, expect, it } from "vitest";
import { buildMatches, type ExaptationMatch } from "./exaptation-engine";
import {
  buildPlan, careSignal, economicsMath, exaptationLink, feedbackSubject, isoWeek, judgeTest, parseMetrics, readGarden, recordResult, sieve,
  suggestDecision, upsertMetrics, type Hypothesis, type WeeklyMetrics,
} from "./garden-core";
import type { TrackedTest } from "./exaptation-tracker";

const now = new Date("2026-12-21T12:00:00Z");
const match = (scores: Record<string, number> = {}, overrides: Record<string, unknown> = {}): ExaptationMatch => buildMatches({ matches: [{
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField: "Tenant help desks",
  proposedUse: "Sort repair requests by danger", buildType: "software", origin: "trait", traitsUsed: [], mechanism: "Same sorting rule",
  transferType: "adaptation", quantitative: "3 categories", demandSignal: "Tenants complain about slow repairs", consensus: "", risks: [], whoItHelps: "Renters",
  evidence: [{ kind: "study", claim: "Triage cuts wait", sourceTitle: "A", url: "https://a.example/1" }],
  scores: { fit: 5, evidence: 4, demand: 5, affordability: 5, ease: 4, reach: 5, software: 5, risk: 1, ...scores },
  cheapTest: { hypothesis: "Sorting cuts wait", steps: [], costUsd: 20, days: 7, successSignal: "yes", stopSignal: "no" },
  ...overrides,
}] })[0];

const test = (overrides: Partial<Hypothesis> = {}): Hypothesis => ({
  id: "t", branch: "ideation", statement: "Renters want it", test: "Ask 20", metric: "signups", comparator: "at_least",
  passAt: 10, killAt: 3, mustPass: true, costUsd: 0, days: 7, status: "open", ...overrides,
});

describe("sieve", () => {
  it("passes a strong seed", () => {
    const result = sieve(match(), [], { minPriority: 60, minConfidence: 0 }, now);
    expect(result.passed).toBe(true);
    expect(result.checks.every((check) => check.passed)).toBe(true);
  });

  it("stops seeds that break the principle, lack demand or evidence", () => {
    const weak = sieve(match({ affordability: 2, demand: 2 }, { evidence: [], demandSignal: "" }), [], { minPriority: 0, minConfidence: 0 }, now);
    expect(weak.passed).toBe(false);
    const stopped = weak.checks.filter((check) => !check.passed).map((check) => check.key);
    expect(stopped).toEqual(expect.arrayContaining(["real", "demand", "principle"]));
  });

  it("stops a repeat of something that already failed", () => {
    const failed: TrackedTest[] = [{ key: "x", runId: "r", thing: "battlefield  TRIAGE", targetField: "Tenant help-desks", confidence: 60, priority: 60, outcome: "failed", note: "Nobody signed up", updatedAt: now.toISOString() }];
    const result = sieve(match(), failed, { minPriority: 0, minConfidence: 0 }, now);
    expect(result.checks.find((check) => check.key === "repeat")).toMatchObject({ passed: false });
  });

  it("applies the score floors", () => {
    const strong = match();
    const result = sieve(strong, [], { minPriority: 101, minConfidence: 0 }, now);
    expect(result.checks.find((check) => check.key === "scores")?.passed).toBe(false);
  });
});

describe("garden plan", () => {
  const raw = {
    structure: "subscription", structureWhy: "Steady need", runnersUp: [{ structure: "subscription", whyNot: "dup" }, { structure: "service", whyNot: "Too manual" }],
    brand: "am_consult", brandWhy: "Local businesses", newBrandIdea: "",
    functions: { ideation: { plan: "Offer", riskiestAssumption: "They care", firstStep: "Ask" }, marketing: { plan: "Posts", riskiestAssumption: "", firstStep: "" } },
    economics: { priceUsd: 9, pricePer: "per month", unitCostUsd: 3, monthlyFixedUsd: 60, affordabilityNote: "Free for tenants" },
    principle: { whoStrugglesMost: "Renters", howItLowersCost: "Fewer losses", resourcesGiven: "Faster repairs" },
    keyQuestion: "Can it pay?",
    tests: [
      { branch: "marketing", statement: "Posts bring visitors", test: "Post", metric: "visits", comparator: "at_least", passAt: 2, killAt: 50, mustPass: false, costUsd: -5, days: 7 },
      { branch: "bogus", statement: "", metric: "x" },
    ],
    killCase: "Landlords won't pay",
  };

  it("checks every field and never trusts the model's numbers", () => {
    let n = 0;
    const { plan, tests } = buildPlan(raw, { model: "m", costUsd: 0.12345, now, makeId: () => `id${n++}` });
    expect(plan.structure).toBe("subscription");
    expect(plan.runnersUp).toEqual([{ structure: "service", whyNot: "Too manual" }]);
    expect(plan.functions.operations).toEqual({ plan: "", riskiestAssumption: "", firstStep: "" });
    expect(tests).toHaveLength(1);
    // Lines swapped so the kill line sits below the pass line.
    expect(tests[0]).toMatchObject({ passAt: 50, killAt: 2, costUsd: 0, branch: "marketing" });
    // With no ideation test, the first test becomes a must-pass.
    expect(tests[0].mustPass).toBe(true);
    expect(plan.costUsd).toBe(0.1235);
  });

  it("falls back safely on bad enums", () => {
    const { plan } = buildPlan({ structure: "pyramid", brand: "evil" }, { model: "m", costUsd: 0, now, makeId: () => "x" });
    expect(plan.structure).toBe("service");
    expect(plan.brand).toBe("new_brand");
  });

  it("works out margin and break-even in code", () => {
    expect(economicsMath({ priceUsd: 9, unitCostUsd: 3, monthlyFixedUsd: 60, pricePer: "", affordabilityNote: "" })).toEqual({ marginUsd: 6, marginPct: 67, breakEvenUnits: 10 });
    expect(economicsMath({ priceUsd: 2, unitCostUsd: 3, monthlyFixedUsd: 60, pricePer: "", affordabilityNote: "" }).breakEvenUnits).toBeNull();
  });
});

describe("test and decide", () => {
  it("judges results against the lines set beforehand", () => {
    expect(judgeTest(test(), 12)).toBe("passed");
    expect(judgeTest(test(), 3)).toBe("failed");
    expect(judgeTest(test(), 6)).toBe("open");
    const cost = test({ comparator: "at_most", passAt: 5, killAt: 20 });
    expect(judgeTest(cost, 4)).toBe("passed");
    expect(judgeTest(cost, 25)).toBe("failed");
    expect(recordResult(test(), 11.456, "good", now)).toMatchObject({ result: 11.46, status: "passed", note: "good" });
  });

  it("kills when a root test fails", () => {
    expect(suggestDecision([test({ status: "failed" })]).verdict).toBe("kill");
    expect(suggestDecision([test({ branch: "finances", status: "failed" }), test({ status: "passed" })]).verdict).toBe("kill");
  });

  it("replants when only the soil failed", () => {
    expect(suggestDecision([test({ status: "passed" }), test({ branch: "sales", status: "failed" })]).verdict).toBe("replant");
  });

  it("grows when every must-pass test passed, and waits otherwise", () => {
    expect(suggestDecision([test({ status: "passed" }), test({ branch: "sales", mustPass: false, status: "failed" })]).verdict).toBe("grow");
    expect(suggestDecision([test({ status: "passed" }), test({ branch: "sales" })]).verdict).toBe("keep_testing");
    expect(suggestDecision([]).verdict).toBe("keep_testing");
  });
});

describe("nurture", () => {
  const week = (n: number, revenueUsd: number, costUsd: number, customers: number): WeeklyMetrics => ({ week: `2027-W${String(n).padStart(2, "0")}`, revenueUsd, costUsd, customers, note: "" });

  it("needs three weeks before it reads a trend", () => {
    expect(careSignal([week(1, 10, 5, 3)]).signal).toBe("not_enough_data");
  });

  it("says prune after three losing weeks or three weeks of falling customers", () => {
    expect(careSignal([week(1, 1, 5, 3), week(2, 1, 5, 4), week(3, 1, 5, 5)]).signal).toBe("prune");
    expect(careSignal([week(1, 9, 5, 9), week(2, 9, 5, 8), week(3, 9, 5, 7), week(4, 9, 5, 6)]).signal).toBe("prune");
  });

  it("says transplant when profitable and growing four weeks running", () => {
    expect(careSignal([week(1, 5, 9, 1), week(2, 9, 5, 2), week(3, 9, 5, 3), week(4, 9, 5, 4), week(5, 9, 5, 5)]).signal).toBe("transplant");
    expect(careSignal([week(1, 9, 5, 2), week(2, 9, 5, 2), week(3, 9, 5, 3)]).signal).toBe("keep_watering");
  });

  it("checks weekly numbers and keeps one entry per week", () => {
    expect(parseMetrics({ week: "bad" }, now)).toBeNull();
    const parsed = parseMetrics({ revenueUsd: -4, costUsd: "12.345", customers: 3.6 }, now)!;
    expect(parsed).toMatchObject({ week: isoWeek(now), revenueUsd: 0, costUsd: 12.35, customers: 4 });
    const merged = upsertMetrics([week(2, 1, 1, 1), week(1, 1, 1, 1)], week(2, 5, 1, 1));
    expect(merged.map((entry) => entry.week)).toEqual(["2027-W01", "2027-W02"]);
    expect(merged[1].revenueUsd).toBe(5);
  });

  it("numbers ISO weeks", () => {
    expect(isoWeek(new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
    expect(isoWeek(new Date("2027-01-04T12:00:00Z"))).toBe("2027-W01");
  });
});

describe("feedback loop and storage", () => {
  it("sends customer notes to the Exaptation tab as a problem", () => {
    const subject = feedbackSubject({ match: match() }, { text: "I can't tell which repair is urgent" });
    expect(subject).toContain("I can't tell which repair is urgent");
    const link = exaptationLink(subject);
    expect(link.startsWith("/lifeos/exaptation?problem=")).toBe(true);
    expect(decodeURIComponent(link.split("=")[1])).toBe(subject);
  });

  it("drops broken plants when reading the store", () => {
    const doc = readGarden({ plants: [{ id: "a", stage: "seed", match: match() }, { id: "b", stage: "weird", match: match() }, "x"] });
    expect(doc.plants.map((plant) => plant.id)).toEqual(["a"]);
    expect(doc.plants[0]).toMatchObject({ tests: [], metrics: [], feedback: [], history: [], triedEnvironments: [] });
  });
});
