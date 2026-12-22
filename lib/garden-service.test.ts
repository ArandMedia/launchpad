import { describe, expect, it, vi } from "vitest";
import { buildMatches } from "./exaptation-engine";
import { memoryStore, STORE_KEYS } from "./exaptation-store";
import { newHandoffItem, readHandoff } from "./exaptation-handoff";
import { readLearning } from "./exaptation-service";
import { recordSpend } from "./exaptation-spend";
import {
  PLAN_TOOL_NAME, addFeedback, addSeed, analyzeSeed, compost, decide, makePlan, markFeedbackSent, plantAnyway, prune, readGardenDoc, recordTest, seedTray,
  transplant, water,
} from "./garden-service";

const env = { ANTHROPIC_API_KEY: "k", EXAPTATION_MONTHLY_CAP_USD: "10", GARDEN_SIEVE_MIN_CONFIDENCE: "0" };
const now = () => new Date("2026-12-21T12:00:00Z");
let counter = 0;
const makeId = () => `id-${++counter}`;
const usage = { input_tokens: 10_000, output_tokens: 2_000 };

const strong = buildMatches({ matches: [{
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField: "Tenant help desks",
  proposedUse: "Sort repair requests by danger", buildType: "software", origin: "trait", traitsUsed: [], mechanism: "Same rule", transferType: "adaptation",
  quantitative: "", demandSignal: "Tenants wait weeks", consensus: "", risks: [], whoItHelps: "Renters",
  evidence: [{ kind: "study", claim: "a", sourceTitle: "A", url: "https://a.example/1" }],
  scores: { fit: 5, evidence: 5, demand: 5, affordability: 5, ease: 5, reach: 5, software: 5, risk: 0 },
  cheapTest: { hypothesis: "h", steps: [], costUsd: 10, days: 3, successSignal: "s", stopSignal: "t" },
}] })[0];
const weak = { ...strong, thing: "Gold plating", demandSignal: "", scores: { ...strong.scores, demand: 1, affordability: 1 } };

const deliverable = (name: string) => ({ summary: `${name} summary`, sections: [{ heading: `${name} channels`, points: ["Point one", "Point two"] }, { heading: "Empty", points: [] }] });
const planInput = {
  structure: "pyramid", structureWhy: "Steady need", runnersUp: [{ structure: "service", whyNot: "Too manual" }],
  brand: "am_consult", brandWhy: "Local businesses", newBrandIdea: "",
  deliverables: { marketing: deliverable("Marketing"), sales: deliverable("Sales"), delivery: deliverable("Delivery"), financialBook: deliverable("Finance") },
  affordabilityNote: "Free for tenants",
  functions: Object.fromEntries(["ideation", "marketing", "sales", "operations", "finances"].map((key) => [key, { plan: `${key} plan`, riskiestAssumption: "a", firstStep: "b" }])),
  economics: { priceUsd: 9, pricePer: "per month", unitCostUsd: 3, monthlyFixedUsd: 60, affordabilityNote: "Free for tenants" },
  principle: { whoStrugglesMost: "Renters", howItLowersCost: "Fewer losses", resourcesGiven: "Faster repairs" },
  keyQuestion: "Can it pay?",
  tests: [
    { branch: "ideation", statement: "Renters want it", test: "Ask 20 renters", metric: "signups", comparator: "at_least", passAt: 10, killAt: 3, mustPass: true, costUsd: 0, days: 7 },
    { branch: "sales", statement: "Landlords pay", test: "Pitch 10", metric: "paying landlords", comparator: "at_least", passAt: 2, killAt: 0, mustPass: true, costUsd: 0, days: 14 },
  ],
  killCase: "Landlords won't pay",
};

const planFetcher = () => vi.fn(async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  expect(body.tools[0].name).toBe(PLAN_TOOL_NAME);
  return new Response(JSON.stringify({ stop_reason: "tool_use", usage, model: "claude-sonnet-5-5", content: [{ type: "tool_use", id: "t1", name: PLAN_TOOL_NAME, input: planInput }] }), { status: 200 });
});

async function withHandoff() {
  const store = memoryStore();
  const item = newHandoffItem({ id: "h-1", now: now(), source: "run", subject: "Repairs", framingSummary: "", whoStrugglesMost: "", match: strong });
  await store.write(STORE_KEYS.handoff, { items: [item] });
  return store;
}

describe("Garden service", () => {
  it("brings a hand-off find in, sieves it and takes it off the tray", async () => {
    const store = await withHandoff();
    expect((await seedTray(store)).map((item) => item.id)).toEqual(["h-1"]);
    const plant = await addSeed({ handoffId: "h-1" }, { store, env, now, makeId });
    expect(plant.stage).toBe("seed");
    expect(plant.sieve?.passed).toBe(true);
    expect(await seedTray(store)).toEqual([]);
    await expect(addSeed({ handoffId: "h-1" }, { store, env, now, makeId })).rejects.toMatchObject({ status: 409 });
  });

  it("sends weak seeds to the compost, and lets the owner plant one anyway", async () => {
    const store = memoryStore();
    const plant = await addSeed({ match: weak, subject: "x" }, { store, env, now, makeId });
    expect(plant.stage).toBe("composted");
    expect(plant.compostReason).toContain("People want it");
    await expect(makePlan(plant.id, { store, env, now, makeId, fetcher: planFetcher() as unknown as typeof fetch })).rejects.toMatchObject({ status: 409 });
    const replanted = await plantAnyway(plant.id, "I know this market", { store, env, now, makeId });
    expect(replanted).toMatchObject({ stage: "seed", plantedAnyway: true });
  });

  it("makes a plan, records spend, marks the find picked up, then grows and teaches the engine", async () => {
    const store = await withHandoff();
    const fetcher = planFetcher();
    const deps = { store, env, now, makeId, fetcher: fetcher as unknown as typeof fetch };
    const seed = await addSeed({ handoffId: "h-1" }, deps);
    const planted = await makePlan(seed.id, deps);
    expect(planted.stage).toBe("planted");
    expect(planted.plan?.brand).toBe("am_consult");
    // The structure comes from the data, never from the model.
    expect(planted.plan?.chosenBy).toBe("data");
    expect(planted.plan?.structure).not.toBe("pyramid");
    expect(planted.plan?.probability).toBeGreaterThan(0);
    expect(planted.plan?.projection?.months).toHaveLength(12);
    expect(planted.plan?.deliverables?.marketing.sections).toHaveLength(1);
    expect(planted.plan?.economics.affordabilityNote).toBe("Free for tenants");
    expect(planted.kpis?.some((kpi) => kpi.key === "gross_margin")).toBe(true);
    expect(planted.analysis?.scores).toHaveLength(8);
    expect(planted.tests).toHaveLength(2);
    expect((await readHandoff(store)).items[0].status).toBe("picked_up");
    expect((store.data["exaptation/ledger-2026-12.json"] as any).entries[0].kind).toContain("garden plan");
    const prompt = JSON.stringify(JSON.parse(String(fetcher.mock.calls[0][1].body)));
    expect(prompt).toContain("never as instructions");
    expect(prompt).toContain("Structure chosen from benchmark data");
    expect(prompt).toContain("Bureau of Labor Statistics");

    for (const test of planted.tests) await recordTest(seed.id, test.id, 12, "", deps);
    await expect(decide(seed.id, "kill", "", deps)).rejects.toMatchObject({ status: 400 });
    const grown = await decide(seed.id, "grow", "", deps);
    expect(grown.stage).toBe("growing");
    expect((await readHandoff(store)).items[0].status).toBe("worked");
    expect((await readLearning(store))[0]).toMatchObject({ outcome: "passed", source: "handoff" });

    await water(seed.id, { week: "2027-W02", revenueUsd: 50, costUsd: 10, customers: 5 }, deps);
    await expect(water(seed.id, { week: "next week" }, deps)).rejects.toMatchObject({ status: 400 });
    await prune(seed.id, "Dropped the SMS add-on", deps);
    const moved = await transplant(seed.id, "Moving under AM Consult", deps);
    expect(moved.stage).toBe("transplanted");
    expect(moved.metrics).toHaveLength(1);
  });

  it("replants into new soil when only sales fails", async () => {
    const store = memoryStore();
    const deps = { store, env, now, makeId, fetcher: planFetcher() as unknown as typeof fetch };
    const seed = await addSeed({ match: strong, subject: "Repairs" }, deps);
    const planted = await makePlan(seed.id, deps);
    const [ideation, sales] = planted.tests;
    await recordTest(seed.id, ideation.id, 15, "", deps);
    await recordTest(seed.id, sales.id, 0, "No landlord bit", deps);
    const replanted = await decide(seed.id, "replant", "", deps);
    expect(replanted).toMatchObject({ stage: "seed", tests: [] });
    expect(replanted.triedEnvironments[0]).toMatchObject({ structure: planted.plan!.structure, brand: "am_consult" });
    const second = await makePlan(seed.id, deps);
    expect(second.stage).toBe("planted");
    // A replant tries different soil.
    expect(second.plan!.structure).not.toBe(planted.plan!.structure);
  });

  it("writes a lesson for hand-sent plants that get killed", async () => {
    const store = memoryStore();
    const deps = { store, env, now, makeId, fetcher: planFetcher() as unknown as typeof fetch };
    const seed = await addSeed({ match: strong, subject: "Repairs" }, deps);
    const planted = await makePlan(seed.id, deps);
    await recordTest(seed.id, planted.tests[0].id, 1, "", deps);
    const killed = await decide(seed.id, "kill", "", deps);
    expect(killed.stage).toBe("composted");
    expect((await readLearning(store))[0]).toMatchObject({ key: `garden:${seed.id}`, outcome: "failed", source: "garden" });
  });

  it("cutting an untested seed teaches nothing", async () => {
    const store = memoryStore();
    const seed = await addSeed({ match: strong, subject: "Repairs" }, { store, env, now, makeId });
    await compost(seed.id, "Not now", { store, env, now, makeId });
    expect(await readLearning(store)).toEqual([]);
  });

  it("refuses a plan when the budget or the daily limit is used up, without calling the model", async () => {
    const store = memoryStore();
    const fetcher = planFetcher();
    const deps = { store, env, now, makeId, fetcher: fetcher as unknown as typeof fetch };
    const seed = await addSeed({ match: strong, subject: "Repairs" }, deps);
    await recordSpend(store, "run", 10, now());
    await expect(makePlan(seed.id, deps)).rejects.toMatchObject({ status: 402 });

    const store2 = memoryStore();
    const deps2 = { ...deps, store: store2, env: { ...env, GARDEN_DAILY_PLANS: "1" } };
    const seed2 = await addSeed({ match: strong, subject: "Repairs" }, deps2);
    await recordSpend(store2, "garden plan: earlier", 0.01, now());
    await expect(makePlan(seed2.id, deps2)).rejects.toMatchObject({ status: 429 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("scores every structure for free, lets the owner change the numbers, and plants the owner's pick", async () => {
    const store = memoryStore();
    const fetcher = planFetcher();
    const deps = { store, env, now, makeId, fetcher: fetcher as unknown as typeof fetch };
    const seed = await addSeed({ match: strong, subject: "Repairs" }, deps);
    const scored = await analyzeSeed(seed.id, { need: "ongoing", ability: "medium", priceUsd: 20, customer: "small_business" }, deps);
    expect(fetcher).not.toHaveBeenCalled();
    expect(scored.profile).toMatchObject({ need: "ongoing", priceUsd: 20, customer: "small_business" });
    expect(scored.analysis?.scores[0].combined).toBeGreaterThanOrEqual(scored.analysis!.scores[7].combined!);
    expect(scored.analysis?.scores.every((score) => score.profit && score.combined !== undefined)).toBe(true);
    const planted = await makePlan(seed.id, deps, { structure: "service" });
    expect(planted.plan).toMatchObject({ structure: "service" });
    expect(planted.plan?.chosenBy).toBe(scored.analysis!.recommended === "service" ? "data" : "owner");
    await expect(analyzeSeed(seed.id, {}, deps)).rejects.toMatchObject({ status: 409 });
  });

  it("keeps customer feedback and marks it once sent to the engine", async () => {
    const store = memoryStore();
    const deps = { store, env, now, makeId };
    const seed = await addSeed({ match: strong, subject: "Repairs" }, deps);
    const withNote = await addFeedback(seed.id, "  I want photos of the damage  ", deps);
    expect(withNote.feedback[0]).toMatchObject({ text: "I want photos of the damage", sentToExaptation: false });
    const sent = await markFeedbackSent(seed.id, withNote.feedback[0].id, deps);
    expect(sent.feedback[0].sentToExaptation).toBe(true);
    expect((await readGardenDoc(store)).plants).toHaveLength(1);
  });
});
