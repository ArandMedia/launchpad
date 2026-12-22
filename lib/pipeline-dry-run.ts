import { OUTBOUND_LABELS } from "./approval-gate";
import { buildMatches, type ExaptationMatch } from "./exaptation-engine";
import { BRAND_LABELS, STRUCTURE_LABELS, buildPlan, recordResult, sieve, sieveConfig, suggestDecision, type Plant, type Structure } from "./garden-core";
import { analyzeStructures, defaultProfile, kpisFor, planFactsFor, projectFinances, type SeedProfile } from "./garden-structure";
import { ROLE_LABELS, buildLaunchKit, type LaunchKit, type ProductRelease } from "./business-team";
import { SIMULATED_MARK, auditMarkdown, auditPipeline, type AuditReport } from "./pipeline-audit";

// One seed, run through every stage of the pipeline with no paid calls:
//
//   exaptation find -> sieve -> structure scoring -> garden plan -> tests
//   -> dev team release -> business team launch kit -> pipeline audit
//
// What's real: the seed's evidence (read on Dec 22, 2026), the benchmark data,
// every number, the business team's kit and the audit. What's simulated, and
// marked so the auditor never passes it: the garden plan's words (written by
// Claude in the build session, standing in for the one paid model call), the
// test results, and the dev team's release (no product was built).

export const DRY_RUN_SOURCES = [
  "https://www.eia.gov/todayinenergy/detail.php?id=51979",
  "https://pubmed.ncbi.nlm.nih.gov/26542896/",
  "https://www.ajmc.com/journals/issue/2015/2015-vol21-n11/community-pharmacy-automatic-refill-program-improves-adherence-to-maintenance-therapy-and-reduces-wasted-medication",
];

export function dryRunSeed(): ExaptationMatch {
  return buildMatches({
    matches: [{
      thing: "Pharmacy refill reminders",
      thingKind: "method",
      sourceField: "Retail pharmacy",
      sourceUse: "Remind people before a prescription runs out, so they refill on time",
      targetField: "Household bills for people living paycheck to paycheck",
      proposedUse: "Remind people a few days before a utility or rent bill is due, and point them to bill help before a shutoff",
      buildType: "software",
      origin: "trait",
      traitsUsed: ["timed reminder before the gap", "one tap to act"],
      mechanism: "The same rule as refills: act before the gap, not after it",
      transferType: "adaptation",
      quantitative: "Automated reminder calls raised two-week refill rates from about 25% to about 30%",
      demandSignal: "One in ten US households got an energy disconnection notice in 2020 (EIA)",
      consensus: "Reminders work best when the next step is one tap away",
      risks: ["A reminder can't pay the bill by itself", "People may not trust a new app with their bills"],
      whoItHelps: "People living paycheck to paycheck who get late fees and shutoff notices",
      evidence: [
        { kind: "data", claim: "10% of US households received an energy disconnection notice in 2020", sourceTitle: "EIA Today in Energy: energy insecurity (RECS 2020)", url: DRY_RUN_SOURCES[0] },
        { kind: "study", claim: "Automated reminder calls raised two-week refill rates (30.3% vs 24.9% for statins)", sourceTitle: "Automated outreach for cardiovascular medication refill reminders (PubMed 26542896)", url: DRY_RUN_SOURCES[1] },
        { kind: "deployment", claim: "A chain-wide automatic refill program raised adherence by 3 points across 11 drug classes", sourceTitle: "AJMC 2015: community pharmacy automatic refill program", url: DRY_RUN_SOURCES[2] },
      ],
      scores: { fit: 4, evidence: 4, demand: 4, affordability: 5, ease: 4, reach: 5, software: 5, risk: 2 },
      cheapTest: { hypothesis: "People will sign up for free bill heads-ups", steps: ["One-page sign-up", "Share through two community partners"], costUsd: 0, days: 14, successSignal: "50 free sign-ups in 14 days", stopSignal: "Fewer than 10" },
    }],
  }, DRY_RUN_SOURCES)[0];
}

// Starting assumptions for this seed, the kind Andrew changes in the Garden tab:
// bills come every month; the paid tier is kept low for people with little money;
// community partners keep the cost to win a paying customer down.
export const DRY_RUN_PROFILE: Partial<SeedProfile> = { need: "ongoing", priceUsd: 5, acquisitionUsd: 12, monthlyFixedUsd: 300, newCustomersPerMonth: 30 };

const PRODUCT = "Bill Heads-Up";

// What the garden plan's one model call would return, written by Claude in the
// build session for this seed.
function planInput(structure: Structure) {
  return {
    structure,
    structureWhy: `${STRUCTURE_LABELS[structure]} chosen from the benchmark scoring.`,
    brand: "eggsperiment",
    brandWhy: "Eggsperiment is the public Operation Omnis project; keeping a roof and the lights on is shelter.",
    newBrandIdea: "",
    affordabilityNote: "Free reminders for everyone; the paid tier stays at $5 a month.",
    functions: {
      ideation: { plan: "Free email and push reminders 3 days and 1 day before each bill; a paid tier adds text reminders and a one-tap list of bill help near them.", riskiestAssumption: "People will tell a new app when their bills are due.", firstStep: "A one-page sign-up shared by two community partners." },
      marketing: { plan: "Community partners first (libraries, food banks, 211 lines), then short videos on our own accounts, then refer a friend.", riskiestAssumption: "Partners will share it.", firstStep: "Andrew picks three partners to ask." },
      sales: { plan: "No sales calls. Free sign-up, then a short automated email sequence that shows what the paid tier adds.", riskiestAssumption: "Enough free users upgrade.", firstStep: "Write the four follow-up emails." },
      operations: { plan: "Fully digital: reminders run on a schedule inside the app; text reminders use a texting service only for paid users.", riskiestAssumption: "Reminders go out on time every time.", firstStep: "Build the reminder schedule and test it on 20 bills." },
      finances: { plan: "Free tier paid for by the $5 tier; fixed costs kept to about $300 a month.", riskiestAssumption: "Free-to-paid conversion reaches the benchmark.", firstStep: "Track upgrades weekly from the first sign-up." },
    },
    principle: {
      whoStrugglesMost: "People living paycheck to paycheck who get late fees and shutoff notices",
      howItLowersCost: "Fewer late fees and reconnection fees, and earlier help before a shutoff",
      resourcesGiven: "A free reminder for every bill and a list of bill help programs near them",
    },
    keyQuestion: "Will people trust a free reminder app with their bill dates, and will enough upgrade to pay for everyone?",
    killCase: "Banks and utilities already send reminders for free; people who are behind may avoid anything about bills; texting costs could eat the $5.",
    deliverables: {
      marketing: { summary: "Win trust through the places people already go for help.", sections: [
        { heading: "Channels", points: ["Community partners: libraries, food banks, 211 lines", "Our own short videos", "Refer a friend"] },
        { heading: "Message", points: ["Never miss a bill again, free", "Get help before a shutoff, not after"] },
      ] },
      sales: { summary: "Self-serve: free sign-up, then an automated sequence.", sections: [
        { heading: "Funnel", points: ["Free sign-up", "Day 0, 2, 7, 21 follow-ups", "Upgrade to $5 a month for text reminders"] },
      ] },
      delivery: { summary: "Instant digital access; keep people with real results.", sections: [
        { heading: "Delivery", points: ["Access opens on sign-up", "First reminder set in the first session"] },
        { heading: "Retention", points: ["Day 3, 30 and 90 check-ins", "Customer notes go back to the Exaptation tab"] },
      ] },
      financialBook: { summary: "Small fixed costs, free channels first, profit from the paid tier.", sections: [
        { heading: "Numbers", points: ["$5 a month paid tier", "$12 to win a paying customer", "$300 a month fixed"] },
      ] },
    },
    tests: [
      { branch: "ideation", statement: "People sign up for free bill reminders", test: "One-page sign-up shared by two partners for 14 days", metric: "Free sign-ups in 14 days", comparator: "at_least", passAt: 50, killAt: 10, mustPass: true, costUsd: 0, days: 14 },
      { branch: "finances", statement: "Free users upgrade at the benchmark rate", test: "Offer the $5 tier to everyone who signed up", metric: "Percent of free users who pay", comparator: "at_least", passAt: 5, killAt: 2, mustPass: true, costUsd: 0, days: 30 },
      { branch: "marketing", statement: "Partners bring paying customers for $12 or less each", test: "Count paying customers from partner links", metric: "Cost to win a paying customer (USD)", comparator: "at_most", passAt: 12, killAt: 25, mustPass: false, costUsd: 0, days: 30 },
      { branch: "operations", statement: "Reminders go out on time", test: "Run 20 test bills through the schedule", metric: "Percent sent on time", comparator: "at_least", passAt: 99, killAt: 95, mustPass: true, costUsd: 0, days: 7 },
    ],
  };
}

function releaseFor(plant: Plant): ProductRelease {
  return {
    plantId: plant.id,
    name: PRODUCT,
    summary: "Free reminders before each bill is due, and bill help near you before a shutoff.",
    delivery: "digital",
    priceUsd: plant.plan!.economics.priceUsd,
    per: plant.plan!.economics.pricePer.includes("month") ? "month" : "sale",
    freeTier: true,
    features: ["Bill dates and amounts", "Email and push reminders (free)", "Text reminders (paid)", "Bill help near you"],
    pullRequest: null,
    qaVerdict: "PASS",
    reviewVerdict: "APPROVE",
    ciPassed: true,
    liveUrl: null,
    fulfillmentPartner: "none",
    simulated: true,
  };
}

export type DryRunPass = { structure: Structure; plant: Plant; release: ProductRelease; kit: LaunchKit; audit: AuditReport };
export type DryRunResult = { seed: ExaptationMatch; profile: SeedProfile; first: DryRunPass; final: DryRunPass; replantWhy: string };

export function runDryRun(now = new Date("2026-12-22T12:00:00Z")): DryRunResult {
  let counter = 0;
  const makeId = () => `dry-${++counter}`;
  const seed = dryRunSeed();
  const profile: SeedProfile = { ...defaultProfile(seed), ...DRY_RUN_PROFILE };
  const analysis = analyzeStructures(seed, profile, now);
  const base: Plant = {
    id: "dry-run-plant",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    stage: "seed",
    source: "manual",
    subject: `${seed.thing} -> ${seed.targetField}`,
    match: seed,
    sieve: sieve(seed, [], sieveConfig({}), now),
    tests: [],
    metrics: [],
    feedback: [],
    history: [],
    triedEnvironments: [],
    profile,
    analysis,
  };

  const pass = (structure: Structure, tried: Plant["triedEnvironments"]): DryRunPass => {
    const facts = planFactsFor(analysis, structure, analysis.recommended);
    const { plan, tests } = buildPlan(planInput(structure), { model: "dry run: written by Claude in the build session, no API call", costUsd: 0, now, makeId, facts });
    // Simulated results: each test lands on its pass line, marked so it can't pass for real.
    const recorded = tests.map((test) => recordResult(test, test.passAt, `${SIMULATED_MARK} dry run`, now));
    const plant: Plant = { ...base, stage: "planted", plan, tests: recorded, kpis: kpisFor(structure, profile), triedEnvironments: tried };
    const release = releaseFor(plant);
    const kit = buildLaunchKit(plant, release, { now, makeId });
    return { structure, plant, release, kit, audit: auditPipeline({ plant, release, kit, now }) };
  };

  // Pass 1: the data's top pick, as the Garden would plant it.
  const first = pass(analysis.recommended, []);
  // If the auditor blocks it at finance, replant in the most likely structure
  // that stays affordable and makes a profit within the year, as the Garden's
  // replant step does.
  const profitable = analysis.scores.find((score) => score.structure !== analysis.recommended && !score.breaksAffordability && projectFinances(score.structure, profile).breakEvenMonth !== null);
  if (first.audit.blocks.some((finding) => finding.stage === "finance") && profitable) {
    const replantWhy = `${STRUCTURE_LABELS[first.structure]} has no profitable month in the first year, so it was replanted as ${STRUCTURE_LABELS[profitable.structure]}, the most likely structure that stays affordable and makes a profit.`;
    return { seed, profile, first, final: pass(profitable.structure, [{ structure: first.structure, brand: first.plant.plan!.brand, why: replantWhy }]), replantWhy };
  }
  return { seed, profile, first, final: first, replantWhy: "" };
}

const usd = (value: number) => `$${(Math.round(value * 100) / 100).toLocaleString("en-US")}`;
const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

export function dryRunMarkdown(result: DryRunResult) {
  const { seed, profile, first, final } = result;
  const { plant, kit, audit } = final;
  const plan = plant.plan!;
  const analysis = plant.analysis!;
  const chosen = analysis.scores.find((score) => score.structure === plan.structure)!;
  const realBlocks = audit.blocks.filter((finding) => !/simulated|dry-run stand-in/i.test(finding.check));
  const lines = [
    "# Pipeline dry run: one seed from exaptation to profit",
    "",
    "Generated by `runDryRun()` in `lib/pipeline-dry-run.ts`. No model calls and no money spent. The seed's evidence, the benchmark data, every number, the business team's kit and the audit are real. The garden plan's words, the test results and the product release are stand-ins, marked so the auditor can never pass them as real.",
    "",
    "## 1. Exaptation: the seed",
    `- **Find:** ${seed.thing} (${seed.sourceField}) moved to ${seed.targetField.toLowerCase()}.`,
    `- **Use:** ${seed.proposedUse}.`,
    `- **Evidence:** ${seed.evidence.length} sources, ${seed.evidence.filter((item) => item.verified).length} confirmed in a live search. ${seed.demandSignal}.`,
    `- **Scores:** priority ${seed.priority}, confidence ${seed.confidence}.`,
    "",
    "## 2. Garden: sieve, structure and plan",
    `- **Sieve:** ${plant.sieve!.passed ? "passed every check" : `stopped by ${plant.sieve!.checks.filter((check) => !check.passed).map((check) => check.label).join(", ")}`}.`,
    `- **Profile (starting assumptions):** ${profile.customer.replace("_", " ")}, need every month, little money to spend, ${usd(profile.priceUsd)} a month, ${usd(profile.acquisitionUsd)} to win a paying customer, ${usd(profile.monthlyFixedUsd)} fixed a month, ${profile.newCustomersPerMonth} new paying customers a month.`,
    `- **Structure scoring (survival and profit together):** ${analysis.scores.slice(0, 4).map((score) => `${STRUCTURE_LABELS[score.structure]} ${pct(score.combined ?? score.probability)} (survival ${pct(score.probability)}, profit ${pct(score.profit?.score ?? 0)})`).join("; ")}. Data's pick: ${STRUCTURE_LABELS[analysis.recommended]}.`,
  ];
  if (first !== final) {
    lines.push(
      `- **First pass, ${STRUCTURE_LABELS[first.structure]}:** the auditor blocked it at finance: ${first.audit.blocks.filter((finding) => finding.stage === "finance").map((finding) => finding.detail).join(" ")}`,
      `- **Replanted:** ${result.replantWhy}`,
    );
  }
  lines.push(
    `- **Plan:** ${STRUCTURE_LABELS[plan.structure]} at ${BRAND_LABELS[plan.brand]}, ${pct(chosen.combined ?? chosen.probability)} on survival and profit together (${pct(chosen.probability)} estimated chance of surviving), ${plan.chosenBy === "data" ? "the data's pick" : "picked over the data's top pick (in this dry run the lead stood in for Andrew's pick)"}. All four plans written (stand-in words).`,
    `- **Tests:** ${plant.tests.length} (${plant.tests.filter((test) => test.mustPass).length} must-pass), results simulated at their pass lines, so the Garden suggests: ${suggestDecision(plant.tests).verdict.replace("_", " ")}.`,
    "",
    "## 3. Dev team: the product",
    `- **Release (stand-in, nothing was built):** ${kit.release.name}: ${kit.release.summary} ${usd(kit.release.priceUsd)} a ${kit.release.per}, free tier ${kit.release.freeTier ? "yes" : "no"}.`,
    "",
    "## 4. Business team: the launch kit",
    `- **${ROLE_LABELS.marketing}:** ${kit.marketing.targetNewCustomers} paying customers a month at ${usd(kit.marketing.acquisitionUsd)} each = ${usd(kit.marketing.monthlyBudgetUsd)} a month, ${usd(kit.marketing.paidBudgetUsd)} of it paid ads. ${kit.marketing.visitorsNeeded ?? "n/a"} free sign-ups a month needed at the ${kit.marketing.conversion !== null ? pct(kit.marketing.conversion) : "n/a"} benchmark conversion. Channels: ${kit.marketing.channels.map((channel) => `${channel.name} (${pct(channel.share)})`).join("; ")}.`,
    `- **${ROLE_LABELS.sales}:** ${usd(kit.sales.offer.priceUsd)} a ${kit.sales.offer.per}, free tier; ${kit.sales.sequence.length}-step automated follow-up (days ${kit.sales.sequence.map((step) => step.day).join(", ")}), every message a draft.`,
    `- **${ROLE_LABELS.fulfillment}:** ${kit.fulfillment.mode.replace(/_/g, " ")}, ${usd(kit.fulfillment.unitCostUsd)} to serve each paying customer a month; ${kit.fulfillment.serviceLevel.toLowerCase()}.`,
    `- **${ROLE_LABELS.customer_success}:** keep monthly churn at or under ${kit.customerSuccess.churnTarget !== null ? pct(kit.customerSuccess.churnTarget) : "n/a"}; check-ins on days ${kit.customerSuccess.checkIns.map((check) => check.day).join(", ")}; notes go back to the Exaptation Engine.`,
    `- **${ROLE_LABELS.finance}:** first profitable month ${kit.finance.breakEvenMonth ?? "none in year one"}; ${usd(kit.finance.cashNeededUsd)} of cash needed at the low point; month 12: ${kit.finance.months.at(-1)!.customers} paying customers, ${usd(kit.finance.months.at(-1)!.revenueUsd)} revenue, ${usd(kit.finance.months.at(-1)!.netUsd)} profit; year-one total ${usd(kit.finance.months.at(-1)!.cumulativeUsd)}. A customer is worth ${kit.finance.ltvToCac}x their cost and pays it back in ${kit.finance.paybackMonths} months.`,
    `- **Hand-offs:** ${kit.handoffs.map((handoff) => `${ROLE_LABELS[handoff.from]} to ${ROLE_LABELS[handoff.to]}`).join("; ")}.`,
    `- **Waiting for Andrew's yes (${kit.actions.length} drafts, nothing sent):** ${kit.actions.map((action) => `${OUTBOUND_LABELS[action.kind]}: ${action.title}${action.amountUsd !== null ? ` (${usd(action.amountUsd)})` : ""}`).join("; ")}.`,
    "",
    "## 5. What the auditor found",
    `- **Expected blocks (the stand-ins):** ${audit.blocks.filter((finding) => /simulated|dry-run stand-in/i.test(finding.check)).map((finding) => finding.check.toLowerCase()).join("; ")}.`,
    `- **Real blocks:** ${realBlocks.length ? realBlocks.map((finding) => `${finding.check}: ${finding.detail}`).join(" ") : "none."}`,
    `- **Warnings:** ${audit.warnings.length ? audit.warnings.map((finding) => `${finding.check}: ${finding.detail}`).join(" ") : "none."}`,
    "",
    auditMarkdown(audit),
  );
  return lines.join("\n");
}
