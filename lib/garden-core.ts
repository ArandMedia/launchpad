import type { ExaptationMatch } from "./exaptation-engine";
import type { TrackedTest } from "./exaptation-tracker";

// The Garden: the rest of ArandMedia's idea engine, after the Exaptation
// Engine plants a seed. See docs/garden-system.md for the full picture.
//
// Stages: seed (waiting in the tray) -> sieve (free rule check; weak seeds go
// to the compost) -> planted (garden plan made: structure, brand, the five
// business functions, unit economics, an issue tree of tests) -> growing
// (every must-pass test passed and the owner said grow) -> transplanted
// (scaled up, moved or sold). Killed plants go to the compost too, and every
// outcome is fed back to the Exaptation Engine's learning log.
//
// Everything in this file is pure: no network, no storage, no model.

export const PLANT_STAGES = ["seed", "planted", "growing", "transplanted", "composted"] as const;
export type PlantStage = (typeof PLANT_STAGES)[number];

export const STRUCTURES = ["subscription", "product", "service", "marketplace", "licensing", "data_product", "nonprofit", "hybrid"] as const;
export type Structure = (typeof STRUCTURES)[number];

export const STRUCTURE_LABELS: Record<Structure, string> = {
  subscription: "Subscription",
  product: "One-time product",
  service: "Done-for-you service",
  marketplace: "Marketplace",
  licensing: "Licensing",
  data_product: "Data product",
  nonprofit: "Nonprofit or grant funded",
  hybrid: "Hybrid (free core, paid extras)",
};

// ArandMedia's focus brands, plus Eggsperiment for Operation OMNIS work and a
// way to propose a brand that doesn't exist yet.
export const BRANDS = ["am_consult", "grizzlydrew", "ways_direct", "holdings_club", "pbgearbag", "eggsperiment", "new_brand"] as const;
export type Brand = (typeof BRANDS)[number];

export const BRAND_LABELS: Record<Brand, string> = {
  am_consult: "AM Consult",
  grizzlydrew: "GrizzlyDrew",
  ways_direct: "Ways Direct",
  holdings_club: "Holdings Club",
  pbgearbag: "PBGearbag",
  eggsperiment: "Eggsperiment",
  new_brand: "A new brand",
};

export const BRAND_NOTES: Record<Brand, string> = {
  am_consult: "Consulting and done-for-you services for small and local businesses.",
  grizzlydrew: "Andrew's personal brand: content, challenge courses, building an audience.",
  ways_direct: "Education platform: courses and trade-school style learning.",
  holdings_club: "A paid builder's collective and community.",
  pbgearbag: "Paintball e-commerce.",
  eggsperiment: "Operation OMNIS public project: clean water, food, shelter and education.",
  new_brand: "Nothing above fits; propose a new ArandMedia brand.",
};

export const FUNCTIONS = ["ideation", "marketing", "sales", "operations", "finances"] as const;
export type BusinessFunction = (typeof FUNCTIONS)[number];

export const FUNCTION_LABELS: Record<BusinessFunction, string> = {
  ideation: "Ideation (the offer)",
  marketing: "Marketing",
  sales: "Sales",
  operations: "Operations and fulfillment",
  finances: "Finances",
};

// A failed must-pass test in these functions means the seed itself is weak.
// Anywhere else, the soil may be wrong and the seed can be replanted.
export const ROOT_FUNCTIONS: readonly BusinessFunction[] = ["ideation", "finances"];

export type FunctionPlan = { plan: string; riskiestAssumption: string; firstStep: string };

export type Economics = {
  priceUsd: number;
  pricePer: string;
  unitCostUsd: number;
  monthlyFixedUsd: number;
  affordabilityNote: string;
};

export type GardenPlan = {
  structure: Structure;
  structureWhy: string;
  runnersUp: { structure: Structure; whyNot: string }[];
  brand: Brand;
  brandWhy: string;
  newBrandIdea: string;
  functions: Record<BusinessFunction, FunctionPlan>;
  economics: Economics;
  principle: { whoStrugglesMost: string; howItLowersCost: string; resourcesGiven: string };
  keyQuestion: string;
  killCase: string;
  model: string;
  costUsd: number;
  createdAt: string;
};

export const COMPARATORS = ["at_least", "at_most"] as const;
export type Comparator = (typeof COMPARATORS)[number];

export type TestStatus = "open" | "passed" | "failed";

export type Hypothesis = {
  id: string;
  branch: BusinessFunction;
  statement: string;
  test: string;
  metric: string;
  comparator: Comparator;
  passAt: number;
  killAt: number;
  mustPass: boolean;
  costUsd: number;
  days: number;
  status: TestStatus;
  result?: number;
  note?: string;
  updatedAt?: string;
};

export type SieveCheck = { key: string; label: string; passed: boolean; detail: string };
export type SieveResult = { passed: boolean; checks: SieveCheck[]; at: string };

export const VERDICTS = ["grow", "replant", "kill", "keep_testing"] as const;
export type Verdict = (typeof VERDICTS)[number];
export type Decision = { verdict: Verdict; reasons: string[] };

export type WeeklyMetrics = { week: string; revenueUsd: number; costUsd: number; customers: number; note: string };
export const CARE_SIGNALS = ["keep_watering", "prune", "transplant", "not_enough_data"] as const;
export type CareSignal = (typeof CARE_SIGNALS)[number];

export type Feedback = { id: string; at: string; text: string; sentToExaptation: boolean };
export type PlantEvent = { at: string; what: string };

export type Plant = {
  id: string;
  createdAt: string;
  updatedAt: string;
  stage: PlantStage;
  source: "handoff" | "manual";
  handoffId?: string;
  subject: string;
  match: ExaptationMatch;
  sieve?: SieveResult;
  plantedAnyway?: boolean;
  plan?: GardenPlan;
  tests: Hypothesis[];
  decision?: Decision & { appliedAt: string; overrideNote?: string };
  metrics: WeeklyMetrics[];
  feedback: Feedback[];
  history: PlantEvent[];
  compostReason?: string;
  // Structures and brands this seed was already planted in, so a replant tries new soil.
  triedEnvironments: { structure: Structure; brand: Brand; why: string }[];
};

export type GardenDoc = { plants: Plant[] };

export const GARDEN_LIMITS = { plants: 200, tests: 10, metrics: 104, feedback: 100, history: 200, text: 1200, short: 300 } as const;

// ---- Small helpers ----------------------------------------------------------

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const text = (value: unknown, max: number = GARDEN_LIMITS.text) => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const money = (value: unknown, max = 1_000_000) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(clamp(parsed, 0, max) * 100) / 100 : 0;
};
const count = (value: unknown, max = 10_000_000) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(clamp(parsed, 0, max)) : 0;
};
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback);
const obj = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const event = (at: Date, what: string): PlantEvent => ({ at: at.toISOString(), what: text(what, GARDEN_LIMITS.short) });

// ---- Stage 2: the sieve -----------------------------------------------------

export function sieveConfig(env: Record<string, string | undefined> = process.env) {
  const score = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return value !== undefined && value !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : fallback;
  };
  return {
    minPriority: score(env.GARDEN_SIEVE_MIN_PRIORITY, 60),
    minConfidence: score(env.GARDEN_SIEVE_MIN_CONFIDENCE, 50),
  };
}

const sameIdea = (left: string, right: string) => left.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === right.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A free, instant check that keeps weak seeds from ever reaching testing.
export function sieve(match: ExaptationMatch, learning: TrackedTest[], config = sieveConfig(), now = new Date()): SieveResult {
  const s = match.scores;
  const repeatFailure = learning.find((test) => test.outcome === "failed" && sameIdea(test.thing, match.thing) && sameIdea(test.targetField, match.targetField));
  const checks: SieveCheck[] = [
    {
      key: "real",
      label: "Real and in use",
      passed: match.evidence.length > 0 && s.evidence >= 2,
      detail: match.evidence.length ? `${match.evidence.length} piece${match.evidence.length === 1 ? "" : "s"} of evidence, evidence ${s.evidence}/5.` : "No evidence that it's in use today.",
    },
    {
      key: "demand",
      label: "People want it",
      passed: s.demand >= 3 && match.demandSignal.trim().length > 0,
      detail: match.demandSignal.trim() ? `Demand ${s.demand}/5: ${match.demandSignal.slice(0, 160)}` : `Demand ${s.demand}/5 with no demand signal written down.`,
    },
    {
      key: "principle",
      label: "Helps the people struggling most, and stays affordable",
      passed: s.affordability >= 3 && s.reach >= 3,
      detail: `Affordable ${s.affordability}/5, reach ${s.reach}/5.`,
    },
    {
      key: "buildable",
      label: "We can build it",
      passed: s.software >= 3 || match.buildType !== "physical",
      detail: `${match.buildType} build, software ${s.software}/5.`,
    },
    { key: "risk", label: "Risk is manageable", passed: s.risk <= 3, detail: `Risk ${s.risk}/5.` },
    {
      key: "scores",
      label: "Clears the priority and confidence floors",
      passed: match.priority >= config.minPriority && match.confidence >= config.minConfidence,
      detail: `Priority ${match.priority} (floor ${config.minPriority}), confidence ${match.confidence} (floor ${config.minConfidence}).`,
    },
    {
      key: "repeat",
      label: "Not a repeat of something that failed",
      passed: !repeatFailure,
      detail: repeatFailure ? `This already failed before${repeatFailure.note ? `: ${repeatFailure.note.slice(0, 160)}` : "."}` : "No earlier failure on record.",
    },
  ];
  return { passed: checks.every((check) => check.passed), checks, at: now.toISOString() };
}

// ---- Stage 3: the garden plan ----------------------------------------------

export function economicsMath(economics: Economics) {
  const marginUsd = Math.round((economics.priceUsd - economics.unitCostUsd) * 100) / 100;
  const marginPct = economics.priceUsd > 0 ? Math.round((marginUsd / economics.priceUsd) * 100) : null;
  const breakEvenUnits = marginUsd > 0 ? Math.ceil(economics.monthlyFixedUsd / marginUsd) : null;
  return { marginUsd, marginPct, breakEvenUnits };
}

const emptyFunction = (): FunctionPlan => ({ plan: "", riskiestAssumption: "", firstStep: "" });

// Turns the model's raw tool input into a checked plan and a set of tests.
// Every field is cut to length and every number clamped; anything missing is
// left blank rather than invented.
export function buildPlan(raw: unknown, meta: { model: string; costUsd: number; now: Date; makeId: () => string }): { plan: GardenPlan; tests: Hypothesis[] } {
  const input = obj(raw);
  const functionsRaw = obj(input.functions);
  const functions = Object.fromEntries(FUNCTIONS.map((key) => {
    const entry = obj(functionsRaw[key]);
    return [key, entry && Object.keys(entry).length
      ? { plan: text(entry.plan), riskiestAssumption: text(entry.riskiestAssumption, GARDEN_LIMITS.short), firstStep: text(entry.firstStep, GARDEN_LIMITS.short) }
      : emptyFunction()];
  })) as Record<BusinessFunction, FunctionPlan>;
  const economicsRaw = obj(input.economics);
  const principleRaw = obj(input.principle);
  const structure = pick(input.structure, STRUCTURES, "service");
  const plan: GardenPlan = {
    structure,
    structureWhy: text(input.structureWhy),
    runnersUp: list(input.runnersUp)
      .map((entry) => obj(entry))
      .map((entry) => ({ structure: pick(entry.structure, STRUCTURES, "hybrid"), whyNot: text(entry.whyNot, GARDEN_LIMITS.short) }))
      .filter((entry) => entry.structure !== structure && entry.whyNot)
      .slice(0, 3),
    brand: pick(input.brand, BRANDS, "new_brand"),
    brandWhy: text(input.brandWhy),
    newBrandIdea: text(input.newBrandIdea, GARDEN_LIMITS.short),
    functions,
    economics: {
      priceUsd: money(economicsRaw.priceUsd),
      pricePer: text(economicsRaw.pricePer, 60) || "each",
      unitCostUsd: money(economicsRaw.unitCostUsd),
      monthlyFixedUsd: money(economicsRaw.monthlyFixedUsd),
      affordabilityNote: text(economicsRaw.affordabilityNote, GARDEN_LIMITS.short),
    },
    principle: {
      whoStrugglesMost: text(principleRaw.whoStrugglesMost, GARDEN_LIMITS.short),
      howItLowersCost: text(principleRaw.howItLowersCost, GARDEN_LIMITS.short),
      resourcesGiven: text(principleRaw.resourcesGiven, GARDEN_LIMITS.short),
    },
    keyQuestion: text(input.keyQuestion, GARDEN_LIMITS.short),
    killCase: text(input.killCase),
    model: text(meta.model, 80),
    costUsd: Math.round(meta.costUsd * 10000) / 10000,
    createdAt: meta.now.toISOString(),
  };
  const tests = list(input.tests).map((entry) => obj(entry)).map((entry): Hypothesis => {
    const comparator = pick(entry.comparator, COMPARATORS, "at_least");
    let passAt = money(entry.passAt);
    let killAt = money(entry.killAt);
    // Keep the kill line on the losing side of the pass line.
    if (comparator === "at_least" && killAt > passAt) [passAt, killAt] = [killAt, passAt];
    if (comparator === "at_most" && killAt < passAt) [passAt, killAt] = [killAt, passAt];
    return {
      id: meta.makeId(),
      branch: pick(entry.branch, FUNCTIONS, "ideation"),
      statement: text(entry.statement, GARDEN_LIMITS.short),
      test: text(entry.test, GARDEN_LIMITS.text),
      metric: text(entry.metric, 120),
      comparator,
      passAt,
      killAt,
      mustPass: entry.mustPass === true,
      costUsd: money(entry.costUsd, 10_000),
      days: count(entry.days, 365),
      status: "open",
    };
  }).filter((test) => test.statement && test.metric).slice(0, GARDEN_LIMITS.tests);
  // Every plan needs at least one must-pass test on whether anyone wants it.
  if (tests.length && !tests.some((test) => test.mustPass && test.branch === "ideation")) {
    const first = tests.find((test) => test.branch === "ideation") ?? tests[0];
    first.mustPass = true;
  }
  return { plan, tests };
}

// ---- Stage 4: test and decide ----------------------------------------------

// Scores one recorded result against the lines set before the test ran.
// Between the pass line and the kill line the test stays open.
export function judgeTest(test: Hypothesis, result: number): TestStatus {
  if (test.comparator === "at_least") {
    if (result >= test.passAt) return "passed";
    if (result <= test.killAt) return "failed";
    return "open";
  }
  if (result <= test.passAt) return "passed";
  if (result >= test.killAt) return "failed";
  return "open";
}

export function recordResult(test: Hypothesis, result: number, note: string, now: Date): Hypothesis {
  const value = Number.isFinite(result) ? Math.round(result * 100) / 100 : 0;
  return { ...test, result: value, status: judgeTest(test, value), note: text(note, GARDEN_LIMITS.short), updatedAt: now.toISOString() };
}

export function suggestDecision(tests: Hypothesis[]): Decision {
  if (!tests.length) return { verdict: "keep_testing", reasons: ["No tests yet. Make the garden plan first."] };
  const mustPass = tests.filter((test) => test.mustPass);
  const rootFailures = mustPass.filter((test) => test.status === "failed" && ROOT_FUNCTIONS.includes(test.branch));
  if (rootFailures.length) {
    return { verdict: "kill", reasons: rootFailures.map((test) => `${FUNCTION_LABELS[test.branch]} failed: ${test.statement}`) };
  }
  const soilFailures = mustPass.filter((test) => test.status === "failed");
  if (soilFailures.length) {
    return {
      verdict: "replant",
      reasons: [
        ...soilFailures.map((test) => `${FUNCTION_LABELS[test.branch]} failed: ${test.statement}`),
        "People may still want it. Try another structure or brand before killing it.",
      ],
    };
  }
  if (mustPass.length && mustPass.every((test) => test.status === "passed")) {
    return { verdict: "grow", reasons: mustPass.map((test) => `${FUNCTION_LABELS[test.branch]} passed: ${test.statement}`) };
  }
  const open = mustPass.filter((test) => test.status === "open").length;
  return { verdict: "keep_testing", reasons: [`${open} must-pass test${open === 1 ? "" : "s"} still open.`] };
}

// ---- Stage 5: nurture -------------------------------------------------------

export function parseMetrics(raw: unknown, now: Date): WeeklyMetrics | null {
  const input = obj(raw);
  const week = text(input.week, 10) || isoWeek(now);
  if (!/^\d{4}-W\d{2}$/.test(week)) return null;
  return { week, revenueUsd: money(input.revenueUsd), costUsd: money(input.costUsd), customers: count(input.customers), note: text(input.note, GARDEN_LIMITS.short) };
}

export function upsertMetrics(metrics: WeeklyMetrics[], next: WeeklyMetrics) {
  return [...metrics.filter((entry) => entry.week !== next.week), next].sort((left, right) => left.week.localeCompare(right.week)).slice(-GARDEN_LIMITS.metrics);
}

// Reads the last weeks of watering and says what the plant needs.
export function careSignal(metrics: WeeklyMetrics[]): { signal: CareSignal; reason: string } {
  const weeks = [...metrics].sort((left, right) => left.week.localeCompare(right.week));
  if (weeks.length < 3) return { signal: "not_enough_data", reason: "Log at least three weeks to see a trend." };
  const last3 = weeks.slice(-3);
  if (last3.every((week) => week.revenueUsd - week.costUsd < 0)) {
    return { signal: "prune", reason: "It has lost money three weeks running. Cut the part that isn't working." };
  }
  const last4 = weeks.slice(-4);
  if (last4.length === 4 && last4.every((week, index) => index === 0 || week.customers < last4[index - 1].customers)) {
    return { signal: "prune", reason: "Customers fell three weeks running. Find what pushed them away and cut it." };
  }
  const last5 = weeks.slice(-5);
  const growing = last5.length === 5 && last5.every((week, index) => index === 0 || week.customers > last5[index - 1].customers);
  if (growing && last5.slice(-4).every((week) => week.revenueUsd - week.costUsd > 0)) {
    return { signal: "transplant", reason: "Profitable and growing four weeks running. It may be ready to scale up, move to a bigger brand, or sell." };
  }
  return { signal: "keep_watering", reason: "No clear trend yet. Keep logging each week." };
}

export function isoWeek(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

// ---- Feedback loop ----------------------------------------------------------

// A customer note becomes a problem-first subject for the Exaptation Engine.
export function feedbackSubject(plant: Pick<Plant, "match">, feedback: Pick<Feedback, "text">) {
  return text(`${feedback.text} (heard from people using ${plant.match.proposedUse.slice(0, 200)})`, 1200);
}

export function exaptationLink(subject: string) {
  return `/lifeos/exaptation?problem=${encodeURIComponent(subject.slice(0, 1200))}`;
}

// What the learning log should hear when a plant is decided.
export function outcomeFor(stage: PlantStage): "passed" | "failed" | null {
  if (stage === "growing" || stage === "transplanted") return "passed";
  if (stage === "composted") return "failed";
  return null;
}

export const VERDICT_LABELS: Record<Verdict, string> = { grow: "Grow it", replant: "Replant it", kill: "Kill it", keep_testing: "Keep testing" };
export const CARE_LABELS: Record<CareSignal, string> = { keep_watering: "Keep watering", prune: "Prune", transplant: "Ready to transplant", not_enough_data: "Not enough data yet" };
export const STAGE_LABELS: Record<PlantStage, string> = { seed: "Seed", planted: "Planted, testing", growing: "Growing", transplanted: "Transplanted", composted: "Composted" };

export function readGarden(raw: unknown): GardenDoc {
  const plants = list(obj(raw).plants).filter((plant): plant is Plant => {
    const entry = obj(plant);
    return typeof entry.id === "string" && PLANT_STAGES.includes(entry.stage as PlantStage) && Boolean(entry.match);
  });
  return { plants: plants.map((plant) => ({ ...plant, tests: plant.tests ?? [], metrics: plant.metrics ?? [], feedback: plant.feedback ?? [], history: plant.history ?? [], triedEnvironments: plant.triedEnvironments ?? [] })) };
}
