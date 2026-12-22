import type { ExaptationMatch } from "./exaptation-engine";
import { BENCHMARKS, DIGITAL_TAKE_RATE, TARGETS, sourceFor, type Source, type SourceId } from "./garden-benchmarks";
import { FUNCTIONS, STRUCTURES, STRUCTURE_LABELS, type BusinessFunction, type PlanFacts, type Structure } from "./garden-core";

// The data side of the Garden. For each seed, every business structure is run
// through the five parts of a business against public benchmark data, and
// given an estimated chance of success: the five-year survival rate of new
// businesses in its sector (BLS), moved up or down by how well the seed's
// numbers hold up in each part. No model call; it's free and instant, and the
// owner can change any assumption and run it again.
//
// The estimate is a model built from benchmarks, not a promise. Every driver
// shows its number and where it came from.

export const CUSTOMERS = ["consumer", "small_business", "enterprise", "public"] as const;
export type Customer = (typeof CUSTOMERS)[number];
export const NEEDS = ["one_time", "occasional", "ongoing"] as const;
export type Need = (typeof NEEDS)[number];
export const ABILITY = ["low", "medium", "high"] as const;
export type Ability = (typeof ABILITY)[number];

export const CUSTOMER_LABELS: Record<Customer, string> = { consumer: "People (consumers)", small_business: "Small businesses", enterprise: "Large organizations", public: "Public agencies or nonprofits" };
export const NEED_LABELS: Record<Need, string> = { one_time: "Once", occasional: "Now and then", ongoing: "Every month" };
export const ABILITY_LABELS: Record<Ability, string> = { low: "Little or none", medium: "Some", high: "Plenty" };

// What the scorer needs to know about a seed. Every field has a default the
// owner can change.
export type SeedProfile = {
  customer: Customer;
  need: Need;
  // Ability to pay of the people it's for.
  ability: Ability;
  twoSided: boolean;
  digital: boolean;
  // Monthly price for recurring structures; price per sale otherwise.
  priceUsd: number;
  // Estimated cost to win one paying customer.
  acquisitionUsd: number;
  monthlyFixedUsd: number;
  newCustomersPerMonth: number;
};

// ArandMedia's affordability rule, as a price ceiling a month by ability to pay.
export const AFFORDABLE_CEILING: Record<Ability, number> = { low: 15, medium: 60, high: Number.POSITIVE_INFINITY };
// Starting assumptions, marked as assumptions in the output.
const DEFAULT_PRICE: Record<Ability, number> = { low: 9, medium: 29, high: 99 };
const DEFAULT_ACQUISITION: Record<Customer, number> = { consumer: 25, small_business: 250, enterprise: 2500, public: 1000 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const num = (value: unknown, fallback: number, max: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
};
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback);

export function defaultProfile(match: ExaptationMatch): SeedProfile {
  const ability: Ability = match.scores.reach >= 4 ? "low" : match.scores.affordability >= 4 ? "medium" : "high";
  const customer: Customer = /business|shop|compan|contractor|landlord|clinic|store|restaurant/i.test(`${match.targetField} ${match.whoItHelps}`) ? "small_business" : "consumer";
  return {
    customer,
    need: "occasional",
    ability,
    twoSided: /marketplace|match|connect .* with|buyers and sellers/i.test(`${match.proposedUse} ${match.mechanism}`),
    digital: match.buildType !== "physical",
    priceUsd: DEFAULT_PRICE[ability],
    acquisitionUsd: DEFAULT_ACQUISITION[customer],
    monthlyFixedUsd: 300,
    newCustomersPerMonth: 20,
  };
}

export function parseProfile(raw: unknown, fallback: SeedProfile): SeedProfile {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    customer: pick(input.customer, CUSTOMERS, fallback.customer),
    need: pick(input.need, NEEDS, fallback.need),
    ability: pick(input.ability, ABILITY, fallback.ability),
    twoSided: typeof input.twoSided === "boolean" ? input.twoSided : fallback.twoSided,
    digital: typeof input.digital === "boolean" ? input.digital : fallback.digital,
    priceUsd: Math.round(num(input.priceUsd, fallback.priceUsd, 100_000) * 100) / 100,
    acquisitionUsd: Math.round(num(input.acquisitionUsd, fallback.acquisitionUsd, 1_000_000) * 100) / 100,
    monthlyFixedUsd: Math.round(num(input.monthlyFixedUsd, fallback.monthlyFixedUsd, 10_000_000)),
    newCustomersPerMonth: Math.round(num(input.newCustomersPerMonth, fallback.newCustomersPerMonth, 1_000_000)),
  };
}

export type Driver = { text: string; source?: SourceId; assumption?: boolean };
export type FunctionScore = { score: number; drivers: Driver[] };
export type UnitEconomics = {
  // Revenue ArandMedia keeps per customer per month (or per sale).
  revenueUsd: number;
  grossMargin: number;
  monthlyChurn: number | null;
  // Expected paying months, or sales, per customer over three years.
  lifetimeUnits: number;
  lifetimeValueUsd: number;
  ltvToCac: number | null;
  paybackMonths: number | null;
};
// How well a structure makes money from this seed's own numbers: how soon a
// month turns a profit, and where the first year ends up against what it costs.
export type ProfitScore = {
  score: number;
  breakEvenMonth: number | null;
  yearOneUsd: number;
  yearOneCostsUsd: number;
  drivers: Driver[];
};

export type StructureScore = {
  structure: Structure;
  // Estimated chance it survives (five-year survival in its sector, moved by the five parts).
  probability: number;
  // Survival and profit together; the ranking uses this. Optional only so
  // analyses saved before Dec 22, 2026 still read; every new score has both.
  profit?: ProfitScore;
  combined?: number;
  baseRate: number;
  functions: Record<BusinessFunction, FunctionScore>;
  economics: UnitEconomics;
  breaksAffordability: boolean;
  notes: string[];
};
export type StructureAnalysis = {
  at: string;
  profile: SeedProfile;
  scores: StructureScore[];
  recommended: Structure;
  sources: Source[];
};

const pct = (value: number, digits = 1) => `${(value * 100).toFixed(digits).replace(/\.0$/, "")}%`;
const usd = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

// How well each structure suits the need. These are rules, not data, and are
// shown as such.
function needFit(structure: Structure, profile: SeedProfile): number {
  const business = profile.customer !== "consumer";
  switch (structure) {
    case "subscription": return { ongoing: 1, occasional: 0.45, one_time: 0.15 }[profile.need];
    case "product": return { one_time: 1, occasional: 0.85, ongoing: 0.6 }[profile.need];
    case "service": return { one_time: 0.8, occasional: 0.9, ongoing: 0.8 }[profile.need] * (profile.digital ? 0.85 : 1);
    case "marketplace": return profile.twoSided ? 0.95 : 0.2;
    case "licensing": return business ? 0.7 : 0.25;
    case "data_product": return business ? (profile.need === "ongoing" ? 0.85 : 0.6) : 0.25;
    case "nonprofit": return { low: 0.95, medium: 0.55, high: 0.2 }[profile.ability];
    case "hybrid": return { low: 0.9, medium: 0.75, high: 0.5 }[profile.ability] * { ongoing: 1, occasional: 0.8, one_time: 0.45 }[profile.need];
  }
}

// Months of revenue (or number of sales) a customer brings over three years.
function lifetime(structure: Structure, churn: number | null, profile: SeedProfile) {
  const recurring = churn !== null && (structure === "subscription" || structure === "hybrid" || structure === "data_product" || (structure === "service" && profile.need === "ongoing"));
  if (recurring) return { units: Math.min(36, 1 / churn!), recurring: true };
  return { units: { one_time: 1, occasional: 3, ongoing: 12 }[profile.need], recurring: false };
}

export function economicsFor(structure: Structure, profile: SeedProfile): UnitEconomics {
  const bench = BENCHMARKS[structure];
  const takeRate = structure === "marketplace" ? (profile.digital ? DIGITAL_TAKE_RATE : bench.takeRate?.value ?? 0.15) : 1;
  const revenueUsd = profile.priceUsd * takeRate;
  const churn = bench.monthlyChurn?.value ?? null;
  const life = lifetime(structure, churn, profile);
  const gross = revenueUsd * bench.grossMargin.value;
  const lifetimeValueUsd = gross * life.units;
  const acquisition = profile.acquisitionUsd;
  const monthlyGross = life.recurring ? gross : (gross * life.units) / 36;
  return {
    revenueUsd: round2(revenueUsd),
    grossMargin: bench.grossMargin.value,
    monthlyChurn: life.recurring ? churn : null,
    lifetimeUnits: round2(life.units),
    lifetimeValueUsd: round2(lifetimeValueUsd),
    ltvToCac: acquisition > 0 ? round2(lifetimeValueUsd / acquisition) : null,
    paybackMonths: acquisition > 0 && monthlyGross > 0 ? round2(acquisition / monthlyGross) : acquisition > 0 ? null : 0,
  };
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function scoreStructure(structure: Structure, match: ExaptationMatch, profile: SeedProfile): StructureScore {
  const bench = BENCHMARKS[structure];
  const econ = economicsFor(structure, profile);
  const notes: string[] = [];
  const nonprofit = structure === "nonprofit";

  // Ideation: does this structure fit the need, and do people want it?
  const fit = needFit(structure, profile);
  const demand = 0.5 + match.scores.demand * 0.1;
  const ideation: FunctionScore = {
    score: clamp(fit * demand, 0, 1),
    drivers: [
      { text: `Fit with a need that comes up ${NEED_LABELS[profile.need].toLowerCase()} for ${CUSTOMER_LABELS[profile.customer].toLowerCase()}: ${pct(fit, 0)} (rule of thumb)`, assumption: true },
      { text: `Demand from the Exaptation Engine: ${match.scores.demand}/5` },
    ],
  };

  // Marketing: can customers be won for less than they're worth?
  let marketing: FunctionScore;
  if (nonprofit) {
    marketing = { score: clamp(match.scores.reach / 5, 0, 1), drivers: [{ text: `Funded by grants and donations, which follow reach: ${match.scores.reach}/5` }] };
  } else if (econ.ltvToCac === null) {
    marketing = { score: 0.5, drivers: [{ text: "No acquisition cost set", assumption: true }] };
  } else {
    marketing = {
      score: clamp((econ.ltvToCac / TARGETS.ltvToCac.value) * 0.8, 0, 1),
      drivers: [
        { text: `A customer is worth about ${usd(econ.lifetimeValueUsd)} in gross profit over ${econ.lifetimeUnits} ${lifetime(structure, bench.monthlyChurn?.value ?? null, profile).recurring ? "months" : "sales"} and costs ${usd(profile.acquisitionUsd)} to win (estimate)`, assumption: true },
        { text: `Lifetime value to cost: ${econ.ltvToCac}x against a 3x target`, source: TARGETS.ltvToCac.source },
      ],
    };
  }

  // Sales: will they actually pay?
  const payFactor = { low: 0.55, medium: 0.8, high: 1 }[profile.ability];
  let sales: FunctionScore;
  if (nonprofit) {
    sales = { score: 0.7, drivers: [{ text: "Free or low cost to the people served, so the sale is to funders" }] };
  } else if (bench.conversion) {
    const relative = clamp(bench.conversion.value / 0.08, 0.2, 1.2);
    sales = {
      score: clamp(relative * payFactor, 0, 1),
      drivers: [
        { text: bench.conversion.label, source: bench.conversion.source },
        { text: `Ability to pay: ${ABILITY_LABELS[profile.ability].toLowerCase()}`, assumption: true },
      ],
    };
  } else {
    sales = { score: 0.55 * payFactor + 0.2, drivers: [{ text: "No public conversion benchmark fits this structure, so it scores neutral" }, { text: `Ability to pay: ${ABILITY_LABELS[profile.ability].toLowerCase()}`, assumption: true }] };
  }

  // Operations: can it be delivered at a healthy margin, at scale?
  const scale = structure === "service" ? 0.85 : !profile.digital && structure !== "product" && structure !== "nonprofit" ? 0.75 : 1;
  const operations: FunctionScore = {
    score: clamp((bench.grossMargin.value / 0.72) * scale, 0, 1),
    drivers: [
      { text: bench.grossMargin.label, source: bench.grossMargin.source },
      ...(scale < 1 ? [{ text: structure === "service" ? "Each customer needs people's time, so it scales slower" : "Physical delivery in a digital structure adds cost" }] : []),
    ],
  };

  // Finances: does it pay back fast, and stay affordable?
  const ceiling = AFFORDABLE_CEILING[profile.ability];
  const breaksAffordability = !nonprofit && profile.priceUsd > ceiling;
  let financeScore: number;
  const financeDrivers: Driver[] = [];
  if (nonprofit) {
    financeScore = 0.5;
    financeDrivers.push({ text: "Depends on grants and donations, which are less predictable than sales" });
  } else if (econ.paybackMonths === null) {
    financeScore = 0.1;
    financeDrivers.push({ text: "Each customer loses money at this price" });
  } else {
    const months = econ.paybackMonths;
    financeScore = months <= 12 ? 1 : months <= 24 ? 1 - ((months - 12) / 12) * 0.5 : 0.3;
    financeDrivers.push({ text: `Wins back a customer's cost in ${months} months against a 12-month target`, source: TARGETS.paybackMonths.source });
  }
  if (breaksAffordability) {
    financeScore *= 0.5;
    financeDrivers.push({ text: `${usd(profile.priceUsd)} is above the ${usd(ceiling)} a month that keeps it affordable for people with ${ABILITY_LABELS[profile.ability].toLowerCase()} money to spend` });
    notes.push("Breaks ArandMedia's affordability rule at this price.");
  }
  const finances: FunctionScore = { score: clamp(financeScore, 0, 1), drivers: financeDrivers };

  const functions = { ideation, marketing, sales, operations, finances };
  const values = FUNCTIONS.map((key) => functions[key].score);
  const blended = 0.7 * (values.reduce((sum, value) => sum + value, 0) / values.length) + 0.3 * Math.min(...values);
  const baseRate = bench.survival5y.value;
  const probability = clamp(sigmoid(logit(baseRate) + 3 * (blended - 0.6)), 0.02, 0.95);
  const survival = Math.round(probability * 1000) / 1000;
  const profit = profitFor(structure, profile);
  if (profit.breakEvenMonth === null) notes.push("No profitable month in the first year at these numbers.");
  return { structure, probability: survival, profit, combined: combineScores(survival, profit.score), baseRate, functions, economics: econ, breaksAffordability, notes };
}

// ---- Profit, and survival and profit together ---------------------------------

// The profit side, from the same 12-month projection the financial book uses:
// 60% how soon a month turns a profit (month 1 scores 1, month 12 scores 1/12,
// never scores 0) and 40% where year one ends against everything it cost
// (break even = 0.5, earning back twice the costs = 1, losing all of them = 0).
export function profitFor(structure: Structure, profile: SeedProfile): ProfitScore {
  const projection = projectFinances(structure, profile);
  const bench = BENCHMARKS[structure];
  const costs = projection.months.reduce((sum, row) => sum + (row.revenueUsd - row.grossProfitUsd) + row.acquisitionUsd + row.fixedUsd, 0);
  const yearOne = projection.months.at(-1)?.cumulativeUsd ?? 0;
  const soon = projection.breakEvenMonth === null ? 0 : (13 - projection.breakEvenMonth) / 12;
  const year = clamp(0.5 + yearOne / (2 * Math.max(costs, 1)), 0, 1);
  const drivers: Driver[] = [
    { text: projection.breakEvenMonth === null ? "No month turns a profit in the first year" : `First profitable month: ${projection.breakEvenMonth} of 12` },
    { text: `Year one ends ${yearOne >= 0 ? "up" : "down"} ${usd(Math.abs(yearOne))} on ${usd(costs)} of costs, from your numbers` , assumption: true },
    { text: `Kept per sale after delivery: ${bench.grossMargin.label}`, source: bench.grossMargin.source },
  ];
  if (bench.monthlyChurn) drivers.push({ text: `Customers kept month to month: ${bench.monthlyChurn.label}`, source: bench.monthlyChurn.source });
  if (structure === "nonprofit") drivers.push({ text: "Counts sales only; grants and donations aren't modelled" });
  return { score: Math.round((0.6 * soon + 0.4 * year) * 1000) / 1000, breakEvenMonth: projection.breakEvenMonth, yearOneUsd: round2(yearOne), yearOneCostsUsd: round2(costs), drivers };
}

// Survival and profit together, as a geometric mean: both have to be good for
// the combined score to be good, and a structure that never makes money can't
// rank on survival alone.
export function combineScores(survival: number, profit: number) {
  return Math.round(Math.sqrt(Math.max(0, survival) * Math.max(0, profit)) * 1000) / 1000;
}

export const combinedOf = (score: StructureScore) => score.combined ?? score.probability;

export function analyzeStructures(match: ExaptationMatch, profile: SeedProfile, now: Date): StructureAnalysis {
  const scores = STRUCTURES.map((structure) => scoreStructure(structure, match, profile)).sort((left, right) => combinedOf(right) - combinedOf(left) || right.probability - left.probability);
  const recommended = (scores.find((score) => !score.breaksAffordability) ?? scores[0]).structure;
  const used = new Set<SourceId>();
  for (const structure of STRUCTURES) {
    const bench = BENCHMARKS[structure];
    [bench.survival5y, bench.grossMargin, bench.conversion, bench.monthlyChurn, bench.takeRate].forEach((figure) => figure && used.add(figure.source));
  }
  used.add(TARGETS.ltvToCac.source);
  return { at: now.toISOString(), profile, scores, recommended, sources: [...used].map(sourceFor) };
}

export function baseRateText(structure: Structure) {
  return BENCHMARKS[structure].survival5y.label;
}

// ---- Execution targets ------------------------------------------------------

// The numbers the grow and nurture stages track, one or more per part of the
// business, taken from the chosen structure's benchmarks and the plan.
export type Kpi = {
  key: "churn" | "ltv_to_cac" | "acquisition" | "conversion" | "gross_margin" | "net";
  branch: BusinessFunction;
  label: string;
  target: number;
  unit: "percent" | "usd" | "ratio";
  better: "higher" | "lower";
  source?: SourceId;
};

export function kpisFor(structure: Structure, profile: SeedProfile): Kpi[] {
  const bench = BENCHMARKS[structure];
  const econ = economicsFor(structure, profile);
  const kpis: Kpi[] = [];
  if (econ.monthlyChurn !== null) kpis.push({ key: "churn", branch: "ideation", label: "Customers lost each month", target: econ.monthlyChurn, unit: "percent", better: "lower", source: bench.monthlyChurn?.source });
  if (structure !== "nonprofit") {
    kpis.push({ key: "acquisition", branch: "marketing", label: "Cost to win a customer", target: profile.acquisitionUsd, unit: "usd", better: "lower" });
    kpis.push({ key: "ltv_to_cac", branch: "marketing", label: "Lifetime value to acquisition cost", target: TARGETS.ltvToCac.value, unit: "ratio", better: "higher", source: TARGETS.ltvToCac.source });
  }
  if (bench.conversion) kpis.push({ key: "conversion", branch: "sales", label: "Visitors or sign-ups who pay", target: bench.conversion.value, unit: "percent", better: "higher", source: bench.conversion.source });
  kpis.push({ key: "gross_margin", branch: "operations", label: "Gross margin", target: bench.grossMargin.value, unit: "percent", better: "higher", source: bench.grossMargin.source });
  kpis.push({ key: "net", branch: "finances", label: "Monthly profit after all costs", target: 0, unit: "usd", better: "higher" });
  return kpis;
}

// ---- The financial book ------------------------------------------------------

export type ProjectionMonth = { month: number; customers: number; revenueUsd: number; grossProfitUsd: number; acquisitionUsd: number; fixedUsd: number; netUsd: number; cumulativeUsd: number };
export type Projection = { months: ProjectionMonth[]; breakEvenMonth: number | null; customersToBreakEven: number | null; lowestCashUsd: number };

// A 12-month projection from the plan's assumptions and the structure's
// benchmarks. Recurring structures keep customers and lose the benchmark churn
// each month; one-time structures earn from each month's new customers.
export function projectFinances(structure: Structure, profile: SeedProfile, months = 12): Projection {
  const econ = economicsFor(structure, profile);
  const recurring = econ.monthlyChurn !== null;
  const rows: ProjectionMonth[] = [];
  let customers = 0;
  let buyers = 0;
  const repeatPerMonth = Math.max(0, econ.lifetimeUnits - 1) / 36;
  let cumulative = 0;
  let lowest = 0;
  let breakEvenMonth: number | null = null;
  for (let month = 1; month <= months; month += 1) {
    let units: number;
    if (recurring) {
      customers = customers * (1 - econ.monthlyChurn!) + profile.newCustomersPerMonth;
      units = customers;
    } else {
      // New buyers this month, plus repeat sales from earlier buyers.
      units = profile.newCustomersPerMonth + buyers * repeatPerMonth;
      buyers += profile.newCustomersPerMonth;
      customers = buyers;
    }
    const revenue = econ.revenueUsd * units;
    const gross = revenue * econ.grossMargin;
    const acquisition = structure === "nonprofit" ? 0 : profile.newCustomersPerMonth * profile.acquisitionUsd;
    const net = gross - acquisition - profile.monthlyFixedUsd;
    cumulative += net;
    lowest = Math.min(lowest, cumulative);
    if (breakEvenMonth === null && net >= 0) breakEvenMonth = month;
    rows.push({ month, customers: Math.round(customers), revenueUsd: round2(revenue), grossProfitUsd: round2(gross), acquisitionUsd: round2(acquisition), fixedUsd: profile.monthlyFixedUsd, netUsd: round2(net), cumulativeUsd: round2(cumulative) });
  }
  const perCustomerGross = econ.revenueUsd * econ.grossMargin;
  return {
    months: rows,
    breakEvenMonth,
    customersToBreakEven: perCustomerGross > 0 ? Math.ceil(profile.monthlyFixedUsd / perCustomerGross) : null,
    lowestCashUsd: round2(lowest),
  };
}

// What the data side decided, handed to the plan so the model can never change
// the structure or the numbers. Used by the Garden and the pipeline dry run.
export function planFactsFor(analysis: StructureAnalysis, structure: Structure, pick = analysis.recommended): PlanFacts {
  const profile = analysis.profile;
  const chosen = analysis.scores.find((score) => score.structure === structure)!;
  const bench = BENCHMARKS[structure];
  return {
    structure,
    chosenBy: structure === pick ? "data" : "owner",
    probability: chosen.probability,
    runnersUp: analysis.scores
      .filter((score) => score.structure !== structure)
      .slice(0, 3)
      .map((score) => ({ structure: score.structure, whyNot: `${pct(combinedOf(score), 0)} on survival and profit together against ${pct(combinedOf(chosen), 0)} (survival ${pct(score.probability, 0)}, profit ${pct(score.profit?.score ?? 0, 0)})${score.breaksAffordability ? "; breaks the affordability rule" : ""}.` })),
    economics: {
      priceUsd: profile.priceUsd,
      pricePer: chosen.economics.monthlyChurn !== null ? "per month" : "per sale",
      unitCostUsd: Math.round(chosen.economics.revenueUsd * (1 - bench.grossMargin.value) * 100) / 100,
      monthlyFixedUsd: profile.monthlyFixedUsd,
      affordabilityNote: Number.isFinite(AFFORDABLE_CEILING[profile.ability]) ? `Kept at or under $${AFFORDABLE_CEILING[profile.ability]} a month for people with ${profile.ability} ability to pay.` : "",
    },
    projection: projectFinances(structure, profile),
  };
}

export const structureName = (structure: Structure) => STRUCTURE_LABELS[structure];
export { pct as formatPercent };
