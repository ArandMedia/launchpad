import { describe, expect, it } from "vitest";
import { buildMatches, type ExaptationMatch } from "./exaptation-engine";
import { memoryStore, STORE_KEYS } from "./exaptation-store";
import { budgetStatus, recordSpend, spendConfig, usageCost } from "./exaptation-spend";
import { lessonsFrom, summarizeTracked, type TrackedTest } from "./exaptation-tracker";
import { briefMarkdown, handoffLessons, mergeIntoQueue, newHandoffItem, qualifies, setStatus, tokenMatches } from "./exaptation-handoff";
import { buildExperiment, evaluateExperiment, experimentLesson, slugify } from "./exaptation-experiments";
import { buildThemes, isoWeek, weeklyShifts, type PulseDay } from "./exaptation-pulse";
import { BACKTEST_CASES, scoreBacktest, summarizeBacktest } from "./exaptation-backtest";
import { SEED_CATALOG, catalogEntryFromRun, findCatalogEntry, mergeCatalog, parseCatalog, upsertCatalogEntry } from "./exaptation-catalog";

const match = (overrides: Record<string, unknown> = {}): ExaptationMatch => buildMatches({ matches: [{
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField: "Tenant help desks",
  proposedUse: "Sort repair requests by danger", buildType: "software", origin: "trait", traitsUsed: ["Few clear categories"], mechanism: "Same sorting rule",
  transferType: "adaptation", quantitative: "3 categories", demandSignal: "Tenants complain about slow repairs", evidence: [], consensus: "", risks: [], whoItHelps: "Renters",
  scores: { fit: 5, evidence: 4, demand: 5, affordability: 5, ease: 4, reach: 5, software: 5, risk: 0 },
  cheapTest: { hypothesis: "Sorting cuts wait", steps: [], costUsd: 20, days: 7, successSignal: "yes", stopSignal: "no" },
  ...overrides,
}] })[0];

const test = (overrides: Partial<TrackedTest>): TrackedTest => ({ key: "k", runId: "r", thing: "T", targetField: "F", confidence: 50, priority: 50, outcome: "passed", note: "", updatedAt: "2026-12-01T00:00:00Z", ...overrides });

describe("spend", () => {
  it("prices tokens and searches, with a careful default for unknown models", () => {
    expect(usageCost("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 100_000, server_tool_use: { web_search_requests: 3 } })).toBeCloseTo(2 + 1 + 0.03);
    expect(usageCost("mystery", { input_tokens: 1_000_000 })).toBe(5);
    expect(usageCost("claude-sonnet-5-5", null)).toBe(0);
  });

  it("keeps a monthly total and stops at the cap", async () => {
    const store = memoryStore();
    const now = new Date("2026-12-20T12:00:00Z");
    const env = { EXAPTATION_MONTHLY_CAP_USD: "1" };
    await recordSpend(store, "run", 0.6, now);
    expect((await budgetStatus(store, env, now)).allowed).toBe(true);
    await recordSpend(store, "run", 0.5, now);
    expect(await budgetStatus(store, env, now)).toMatchObject({ allowed: false, remainingUsd: 0, spentUsd: 1.1 });
    expect((await budgetStatus(store, env, new Date("2027-01-02T00:00:00Z"))).allowed).toBe(true);
    expect(spendConfig({})).toEqual({ runCapUsd: 1.5, monthlyCapUsd: 40 });
  });
});

describe("learning", () => {
  it("feeds back the newest passes and fails, balanced", () => {
    const tests = [
      ...Array.from({ length: 6 }, (_, index) => test({ key: `p${index}`, thing: `Pass ${index}`, outcome: "passed", updatedAt: `2026-12-0${index + 1}T00:00:00Z` })),
      test({ key: "f1", thing: "Fail", outcome: "failed", source: "experiment", note: "2% interested" }),
      test({ key: "open", outcome: "running" }),
    ];
    const lessons = lessonsFrom(tests);
    expect(lessons).toHaveLength(5);
    expect(lessons[0].thing).toBe("Pass 5");
    expect(lessons.at(-1)).toEqual({ thing: "Fail", targetField: "F", outcome: "failed", note: "from an experiment: 2% interested" });
  });

  it("summarizes hit rate and confidence for passes against fails", () => {
    expect(summarizeTracked([test({ confidence: 80 }), test({ outcome: "failed", confidence: 40 }), test({ outcome: "planned" })]))
      .toEqual({ tracked: 3, finished: 2, passed: 1, failed: 1, hitRate: 50, avgConfidencePassed: 80, avgConfidenceFailed: 40 });
  });
});

describe("hand-off", () => {
  const now = new Date("2026-12-20T12:00:00Z");

  it("promotes only finds above both thresholds", () => {
    expect(qualifies(match(), { minPriority: 70, minConfidence: 50 })).toBe(true);
    expect(qualifies(match(), { minPriority: 70, minConfidence: 60 })).toBe(false);
  });

  it("writes a self-contained brief and skips duplicates", () => {
    const item = newHandoffItem({ id: "a", now, source: "run", subject: "Renters", framingSummary: "", whoStrugglesMost: "Renters", match: match(), extras: { targetUsers: "Tenant unions", principleFit: "Free for tenants", businessModel: "Landlord subscription", softwareScope: ["Intake form", "Sorting rules"], firstMilestone: "One building" } });
    expect(item.brief).toContain("**Used here:** Military medicine: Sort the wounded");
    expect(item.brief).toContain("## Suggested business model\nLandlord subscription");
    expect(item.brief).toContain("- Sorting rules");
    expect(item.brief).toContain("Nothing should be published");
    const first = mergeIntoQueue({ items: [] }, [item]);
    const second = mergeIntoQueue(first.doc, [{ ...item, id: "b" }]);
    expect(second.added).toHaveLength(0);
  });

  it("turns worked and flopped into lessons, and checks the feed token in constant time", () => {
    const item = newHandoffItem({ id: "a", now, source: "run", subject: "", framingSummary: "", whoStrugglesMost: "", match: match() });
    const { changed } = setStatus({ items: [item] }, ["a"], "worked", now, "Launched");
    expect(changed[0].brief).toContain("Status: worked");
    expect(handoffLessons([], changed)[0]).toMatchObject({ source: "handoff", outcome: "passed", note: "Launched" });
    expect(handoffLessons([], setStatus({ items: [item] }, ["a"], "dropped", now).changed)).toEqual([]);
    expect(tokenMatches("Bearer secret-1", "secret-1")).toBe(true);
    expect(tokenMatches("Bearer secret-2", "secret-1")).toBe(false);
    expect(tokenMatches("Bearer ", "")).toBe(false);
    expect(briefMarkdown({ ...item })).toContain("No experiment run yet.");
  });
});

describe("experiments", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const draft = buildExperiment({ headline: "Repairs sorted by danger", bullets: ["a", "b", "c", "d"], cta: "I'd use this", visitorsNeeded: 100, interestRatePct: 10, days: 14 }, { id: "abcdef123", now, subject: "s", match: match() });

  it("starts as a private draft with a safe slug", () => {
    expect(draft.status).toBe("draft");
    expect(draft.page.bullets).toHaveLength(3);
    expect(draft.slug).toBe("tenant-help-desks-abcdef");
    expect(slugify("!!!", "x")).toBe("test-x");
  });

  it("scores passed, failed and too-early results, and only finished ones teach", () => {
    expect(evaluateExperiment({ ...draft, views: 50, interested: 20 })).toBe("inconclusive");
    expect(evaluateExperiment({ ...draft, views: 120, interested: 15 })).toBe("passed");
    expect(evaluateExperiment({ ...draft, views: 120, interested: 5 })).toBe("failed");
    expect(experimentLesson([], { ...draft, outcome: "inconclusive" })).toEqual([]);
    expect(experimentLesson([], { ...draft, views: 120, interested: 5, outcome: "failed", endedAt: now.toISOString() })[0]).toMatchObject({ source: "experiment", outcome: "failed" });
  });
});

describe("pulse", () => {
  it("builds themes only from real post numbers", () => {
    const signals = [{ source: "HN", title: "Is there an app to split rent?", url: "https://news.ycombinator.com/item?id=1" }];
    const themes = buildThemes({ themes: [{ name: "Shared housing costs", need: "Split rent fairly", postNumbers: [1, 1, 9] }, { name: "", postNumbers: [1] }] }, signals);
    expect(themes).toEqual([{ name: "Shared housing costs", need: "Split rent fairly", count: 1, examples: [{ title: signals[0].title, url: signals[0].url }] }]);
  });

  it("finds themes that clearly grew week over week", () => {
    const day = (date: string, themes: [string, number][]): PulseDay => ({ day: date, collected: 10, costUsd: 0, themes: themes.map(([name, count]) => ({ name, need: `${name} need`, count, examples: [] })) });
    const days = [
      day("2026-12-19", [["Rent", 4], ["Childcare", 2], ["Brand new", 4]]),
      day("2026-12-17", [["Rent", 2], ["Steady", 3]]),
      day("2026-12-10", [["Rent", 2], ["Childcare", 2], ["Steady", 3]]),
    ];
    const shifts = weeklyShifts(days, new Date("2026-12-20T12:00:00Z"));
    expect(shifts.map((shift) => [shift.theme, shift.lastWeek, shift.thisWeek])).toEqual([["Rent", 2, 6], ["Brand new", 0, 4]]);
    expect(isoWeek(new Date("2026-12-20T00:00:00Z"))).toBe("2026-W51");
  });
});

describe("accuracy check", () => {
  it("keeps tuning and held-out cases, and scores the rank of the real transfer", () => {
    expect(BACKTEST_CASES.some((item) => item.split === "holdout")).toBe(true);
    expect(new Set(BACKTEST_CASES.map((item) => item.id)).size).toBe(BACKTEST_CASES.length);
    const velcro = BACKTEST_CASES.find((item) => item.id === "velcro")!;
    const results = [
      scoreBacktest(velcro, [match({ thing: "Zippers" }), match({ thing: "Burdock seed heads", sourceUse: "Burrs hook onto fur" })]),
      scoreBacktest(velcro, [match({ thing: "Buttons" })]),
    ];
    expect(results.map((result) => result.rank)).toEqual([2, null]);
    expect(summarizeBacktest(results)).toEqual({ cases: 2, top1: 0, top3: 50, anywhere: 50 });
    const thingCase = BACKTEST_CASES.find((item) => item.id === "burrs-thing")!;
    expect(scoreBacktest(thingCase, [match({ targetField: "Clothing", proposedUse: "A hook-and-loop fastener" })]).rank).toBe(1);
  });
});

describe("trait catalog", () => {
  it("lets your own entries replace seed entries and keeps run traits", () => {
    const mine = parseCatalog([{ name: "Battlefield triage", kind: "method", field: "x", traits: { uses: ["Mine"] } }, { name: "" }]);
    const merged = mergeCatalog(SEED_CATALOG, mine);
    expect(findCatalogEntry("battlefield triage", merged)?.traits.uses).toEqual(["Mine"]);
    expect(merged.length).toBe(SEED_CATALOG.length);
    const entry = catalogEntryFromRun({
      createdAt: "2026-12-20T00:00:00Z",
      input: { start: "thing", subject: "Zeolite", who: "", constraints: "", mode: "quick", focus: "software", matchCount: 3, knownTraits: { uses: [], positives: [], negatives: [], attributes: [] }, lessons: [] },
      report: { framing: { summary: "", traits: { uses: ["Absorbs odor"], positives: [], negatives: [], attributes: [] }, tree: [], functions: [], tension: "", idealResult: "", whoStrugglesMost: "" }, matches: [], rejected: [], openQuestions: [] },
    });
    expect(entry).toMatchObject({ name: "Zeolite", source: "mine" });
    expect(upsertCatalogEntry(mine, entry!)).toHaveLength(2);
    expect(STORE_KEYS.ledger("2026-12")).toBe("exaptation/ledger-2026-12.json");
  });
});
