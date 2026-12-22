import { MONEY_KINDS, gateCheck, hashContent } from "./approval-gate";
import { BENCHMARKS, TARGETS } from "./garden-benchmarks";
import { DELIVERABLES, DELIVERABLE_LABELS, STRUCTURE_LABELS, suggestDecision, type Plant } from "./garden-core";
import { AFFORDABLE_CEILING, combineScores, economicsFor, kpisFor, profitFor, projectFinances } from "./garden-structure";
import { BUSINESS_ROLES, type LaunchKit, type ProductRelease } from "./business-team";

// The pipeline auditor: one quality check for the whole chain, from the first
// exaptation find to the financial book.
//
//   exaptation -> garden -> dev team -> business team -> finance -> approval gate
//
// For every stage it checks three things: the stage produced what the next one
// needs, the numbers reconcile with a fresh recomputation from the source data,
// and ArandMedia's Operation Omnis rules hold (affordable, built for the people
// struggling most). A "block" stops the launch; a "warn" is something Andrew
// should know; "info" is a note. Free: no model calls, no network.

export const AUDIT_STAGES = ["exaptation", "garden", "dev", "business", "finance", "gate"] as const;
export type AuditStage = (typeof AUDIT_STAGES)[number];
export const AUDIT_STAGE_LABELS: Record<AuditStage, string> = {
  exaptation: "1. Exaptation (the seed)",
  garden: "2. Garden (structure and plans)",
  dev: "3. Dev team (the product)",
  business: "4. Business team (marketing, sales, fulfillment, customer success)",
  finance: "5. Finance (profit and Omnis rules)",
  gate: "6. Approval gate (nothing goes out without Andrew)",
};

export type Severity = "block" | "warn" | "info";
export type Finding = { stage: AuditStage; check: string; ok: boolean; severity: Severity; detail: string };
export type StageResult = { ok: boolean; findings: Finding[] };
export type AuditReport = {
  at: string;
  plantId: string;
  subject: string;
  passed: boolean;
  // The first stage with a failing block, where the chain stops.
  stoppedAt: AuditStage | null;
  stages: Record<AuditStage, StageResult>;
  blocks: Finding[];
  warnings: Finding[];
};

// Test results recorded during a dry run carry this mark, so a simulated
// result can never pass for a real one.
export const SIMULATED_MARK = "[simulated]";

const CENTS = 0.011;
const near = (left: number, right: number, tolerance = CENTS) => Math.abs(left - right) <= tolerance;
const usd = (value: number) => `$${(Math.round(value * 100) / 100).toLocaleString("en-US")}`;
const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

export function auditPipeline(input: { plant: Plant; release?: ProductRelease | null; kit?: LaunchKit | null; now: Date }): AuditReport {
  const { plant, release, kit } = input;
  const findings: Finding[] = [];
  const add = (stage: AuditStage, check: string, ok: boolean, severity: Severity, detail: string) => findings.push({ stage, check, ok, severity, detail });

  // ---- 1. Exaptation -----------------------------------------------------------
  const match = plant.match;
  const scoresInRange = Object.values(match.scores).every((score) => Number.isFinite(score) && score >= 0 && score <= 5);
  add("exaptation", "Scores are real numbers from 0 to 5", scoresInRange, "block", scoresInRange ? "All eight scores are in range." : "A score is missing or out of range.");
  add("exaptation", "Has evidence", match.evidence.length > 0, "block", `${match.evidence.length} piece${match.evidence.length === 1 ? "" : "s"} of evidence.`);
  const verified = match.evidence.filter((item) => item.verified).length;
  add("exaptation", "Evidence was checked in a live search", verified > 0, "warn", verified ? `${verified} of ${match.evidence.length} sources came up in a live search.` : "No source was confirmed by a live search; treat the evidence as unchecked.");
  add("exaptation", "Has a demand signal", match.demandSignal.trim().length > 0, "block", match.demandSignal.trim() ? match.demandSignal.slice(0, 160) : "No reason to think anyone wants it.");
  add("exaptation", "Says who it helps", match.whoItHelps.trim().length > 0, "warn", match.whoItHelps.trim() || "Nobody named.");
  const cheapOk = Boolean(match.cheapTest.successSignal && match.cheapTest.stopSignal);
  add("exaptation", "Cheap test has a success line and a stop line", cheapOk, "warn", cheapOk ? `Go: ${match.cheapTest.successSignal}. Stop: ${match.cheapTest.stopSignal}.` : "The first test can't be judged without both lines.");

  // ---- 2. Garden ---------------------------------------------------------------
  const sieveOk = Boolean(plant.sieve?.passed);
  const sieveFailures = plant.sieve?.checks.filter((check) => !check.passed).map((check) => check.label) ?? [];
  add("garden", "Passed the sieve", sieveOk || Boolean(plant.plantedAnyway), "block",
    sieveOk ? "Every sieve check passed." : plant.plantedAnyway ? `Planted anyway over: ${sieveFailures.join(", ")}.` : plant.sieve ? `Stopped by: ${sieveFailures.join(", ")}.` : "Never went through the sieve.");
  if (!sieveOk && plant.plantedAnyway) add("garden", "Sieve override is on record", true, "warn", `Planted anyway over: ${sieveFailures.join(", ")}.`);

  const analysis = plant.analysis;
  const plan = plant.plan;
  add("garden", "Structures were scored against benchmark data", Boolean(analysis), "block", analysis ? `${analysis.scores.length} structures scored; data's pick: ${STRUCTURE_LABELS[analysis.recommended]}.` : "No structure scoring yet.");
  add("garden", "Has a garden plan", Boolean(plan), "block", plan ? `Structure: ${STRUCTURE_LABELS[plan.structure]}.` : "No plan yet.");

  if (analysis && plan) {
    const profile = analysis.profile;
    const chosen = analysis.scores.find((score) => score.structure === plan.structure);
    add("garden", "Plan's structure was one of the scored ones", Boolean(chosen), "block", chosen ? `${STRUCTURE_LABELS[plan.structure]}: ${pct(chosen.probability)} estimated chance of success.` : "The plan uses a structure the data never scored.");
    const labelOk = (plan.chosenBy === "data") === (plan.structure === analysis.recommended);
    add("garden", "Says honestly who picked the structure", labelOk, "block", labelOk ? (plan.chosenBy === "data" ? "The data's top pick." : "Picked over the data's top pick, and labelled so.") : "The plan's label doesn't match whether the data picked it.");
    if (chosen && plan.probability !== undefined) add("garden", "Plan's chance of success matches the scoring", near(plan.probability, chosen.probability, 0.0005), "block", `${pct(plan.probability)} in the plan, ${pct(chosen.probability)} from the scoring.`);
    add("garden", "Plan's price matches the seed profile", near(plan.economics.priceUsd, profile.priceUsd), "block", `${usd(plan.economics.priceUsd)} in the plan, ${usd(profile.priceUsd)} in the profile.`);
    const fresh = projectFinances(plan.structure, profile);
    const projectionOk = Boolean(plan.projection) && plan.projection!.months.length === fresh.months.length && plan.projection!.months.every((row, index) => near(row.netUsd, fresh.months[index].netUsd) && near(row.cumulativeUsd, fresh.months[index].cumulativeUsd));
    add("garden", "Plan's 12-month projection recomputes to the same numbers", projectionOk, "block", projectionOk ? `Break-even month ${fresh.breakEvenMonth ?? "none within 12"}.` : plan.projection ? "The projection in the plan doesn't match a fresh calculation." : "No projection in the plan.");
    const ranked = analysis.scores.every((score) => score.profit && score.combined !== undefined);
    const rankedOk = ranked
      && analysis.scores.every((score) => {
        const fresh = profitFor(score.structure, profile);
        return near(score.profit!.score, fresh.score, 0.0005) && score.profit!.breakEvenMonth === fresh.breakEvenMonth && near(score.combined!, combineScores(score.probability, fresh.score), 0.0005);
      })
      && analysis.scores.every((score, index) => index === 0 || analysis.scores[index - 1].combined! >= score.combined!);
    add("garden", "Structures are ranked on survival and profit together", rankedOk, "block",
      !ranked ? "This seed was scored before profit was part of the ranking; score it again." : rankedOk ? `Each structure has a survival chance, a profit score from the 12-month projection, and both combined; ranked by the combined score.` : "A profit or combined score doesn't match a fresh calculation, or the ranking is out of order.");
    const dataPick = analysis.scores.find((score) => score.structure === analysis.recommended)!;
    const dataPickBreakEven = projectFinances(analysis.recommended, profile).breakEvenMonth;
    add("garden", "The data's top pick can pay for itself", dataPickBreakEven !== null, "warn",
      dataPickBreakEven !== null
        ? `${STRUCTURE_LABELS[analysis.recommended]} makes a profit from month ${dataPickBreakEven}.`
        : `${STRUCTURE_LABELS[analysis.recommended]} (${pct(dataPick.probability)} estimated chance) has no profitable month in the first year at these numbers${analysis.recommended === "nonprofit" ? "; it would need grants or donations, which the scoring doesn't model" : ""}. Pick another structure, or change the numbers.`);
    const expected = kpisFor(plan.structure, profile).map((kpi) => kpi.key).sort().join(",");
    const actual = (plant.kpis ?? []).map((kpi) => kpi.key).sort().join(",");
    add("garden", "Execution targets match the chosen structure", expected === actual, "warn", expected === actual ? `${plant.kpis!.length} targets tracked.` : "The targets the grow stage tracks don't match the chosen structure.");
    const missing = DELIVERABLES.filter((key) => !plan.deliverables?.[key] || !plan.deliverables[key].sections.length);
    add("garden", "All four plans are written (marketing, sales, delivery and retention, financial book)", missing.length === 0, "block", missing.length ? `Missing: ${missing.map((key) => DELIVERABLE_LABELS[key]).join(", ")}. The Garden writes these with one capped model call, which needs ANTHROPIC_API_KEY in Vercel.` : "All four are there.");
    const principleOk = Boolean(plan.principle.whoStrugglesMost && plan.principle.howItLowersCost && plan.principle.resourcesGiven);
    add("garden", "Plan says who it helps most, how it lowers costs and what it gives", principleOk, "warn", principleOk ? plan.principle.whoStrugglesMost : "One or more of the Omnis principle lines is blank.");
  }
  const tests = plant.tests;
  const ideationMustPass = tests.some((test) => test.branch === "ideation" && test.mustPass);
  const financeTest = tests.some((test) => test.branch === "finances");
  add("garden", "Has a must-pass test on whether anyone wants it", ideationMustPass, "block", ideationMustPass ? `${tests.length} tests set.` : "No must-pass demand test.");
  add("garden", "Has a test on whether it can pay", financeTest, "warn", financeTest ? "Yes." : "No finance test, so profit is never checked before growing.");
  const simulated = tests.filter((test) => (test.note ?? "").includes(SIMULATED_MARK));
  add("garden", "Test results are real, not simulated", simulated.length === 0, "block", simulated.length ? `${simulated.length} result${simulated.length === 1 ? " was" : "s were"} simulated for a dry run.` : "No simulated results.");
  const suggested = suggestDecision(tests);
  const grown = plant.stage === "growing" || plant.stage === "transplanted";
  add("garden", "The Garden said grow before the product goes to market", grown || suggested.verdict === "grow", "block", grown ? "Growing." : `The tests say: ${suggested.verdict.replace("_", " ")}. ${suggested.reasons[0] ?? ""}`.trim());

  // ---- 3. Dev team ---------------------------------------------------------------
  if (!release) {
    add("dev", "The dev team handed over a release", false, "block", "Nothing built yet.");
  } else {
    add("dev", "Release is for this seed", release.plantId === plant.id, "block", release.plantId === plant.id ? release.name : "The release names a different seed.");
    add("dev", "Release is a real build, not a dry-run stand-in", !release.simulated, "block", release.simulated ? "This release was simulated for a dry run; no product was built." : "Built by the dev team.");
    add("dev", "QA passed", release.qaVerdict === "PASS", "block", `QA: ${release.qaVerdict}.`);
    add("dev", "Code review approved", release.reviewVerdict === "APPROVE", "block", `Review: ${release.reviewVerdict}.`);
    add("dev", "CI passed", release.ciPassed, "block", release.ciPassed ? "Type check and tests green." : "CI isn't green.");
    add("dev", "Has a pull request on record", release.pullRequest !== null, "warn", release.pullRequest !== null ? `PR #${release.pullRequest}.` : "No pull request number.");
    if (plan) {
      add("dev", "Product price matches the plan", near(release.priceUsd, plan.economics.priceUsd), "block", `${usd(release.priceUsd)} in the product, ${usd(plan.economics.priceUsd)} in the plan.`);
      const perPlan = plan.economics.pricePer.includes("month") ? "month" : "sale";
      add("dev", "Charges per month or per sale, as the plan says", release.per === perPlan, "block", `Product: per ${release.per}; plan: ${plan.economics.pricePer}.`);
    }
    const profile = analysis?.profile;
    if (profile) {
      const deliveryOk = profile.digital ? release.delivery !== "physical" : release.delivery !== "digital";
      add("dev", "Delivery type matches the plan", deliveryOk, "block", `Product: ${release.delivery}; plan: ${profile.digital ? "digital" : "physical"}.`);
    }
    if (release.delivery === "physical") add("dev", "Physical goods have a maker", release.fulfillmentPartner !== "none", "block", release.fulfillmentPartner === "none" ? "No print partner or maker named." : `Made by ${release.fulfillmentPartner}.`);
    add("dev", "Product is live", Boolean(release.liveUrl), "info", release.liveUrl ? release.liveUrl : "Not live yet; going live is Andrew's merge.");
  }

  // ---- 4. Business team --------------------------------------------------------
  if (!kit) {
    add("business", "The business team built a launch kit", false, "block", "No launch kit yet.");
  } else if (plan && analysis) {
    const profile = analysis.profile;
    const econ = economicsFor(plan.structure, profile);
    const bench = BENCHMARKS[plan.structure];
    const present = BUSINESS_ROLES.filter((role) => ({ marketing: kit.marketing, sales: kit.sales, fulfillment: kit.fulfillment, customer_success: kit.customerSuccess, finance: kit.finance })[role]);
    add("business", "Every role produced its part", present.length === BUSINESS_ROLES.length, "block", `${present.length} of ${BUSINESS_ROLES.length} roles.`);
    add("business", "Kit uses the plan's structure", kit.structure === plan.structure, "block", `${STRUCTURE_LABELS[kit.structure]} in the kit, ${STRUCTURE_LABELS[plan.structure]} in the plan.`);
    const chain = ["lead>marketing", "marketing>sales", "sales>fulfillment", "fulfillment>customer_success", "customer_success>finance", "finance>lead"];
    const links = new Set(kit.handoffs.map((handoff) => `${handoff.from}>${handoff.to}`));
    const broken = chain.filter((link) => !links.has(link));
    add("business", "Hand-offs connect every role in order", broken.length === 0, "block", broken.length ? `Missing: ${broken.join(", ")}.` : "Lead to marketing to sales to fulfillment to customer success to finance and back.");

    const budget = plan.structure === "nonprofit" ? 0 : profile.newCustomersPerMonth * profile.acquisitionUsd;
    add("business", "Marketing budget equals customers needed times cost to win one", near(kit.marketing.monthlyBudgetUsd, budget), "block", `${usd(kit.marketing.monthlyBudgetUsd)} a month; ${profile.newCustomersPerMonth} x ${usd(profile.acquisitionUsd)} = ${usd(budget)}.`);
    add("business", "Marketing aims for the plan's customer target", kit.marketing.targetNewCustomers === profile.newCustomersPerMonth, "block", `${kit.marketing.targetNewCustomers} a month in the kit, ${profile.newCustomersPerMonth} in the plan.`);
    if (bench.conversion) {
      const enough = kit.marketing.visitorsNeeded !== null && kit.marketing.visitorsNeeded * bench.conversion.value >= kit.marketing.targetNewCustomers - CENTS;
      add("business", "Enough sign-ups or visits to hit the target at the benchmark conversion", enough, "block", `${kit.marketing.visitorsNeeded ?? 0} x ${pct(bench.conversion.value)} vs ${kit.marketing.targetNewCustomers} customers.`);
    }
    add("business", "Sales and marketing aim for the same number", kit.sales.targetNewCustomers === kit.marketing.targetNewCustomers, "block", `Sales ${kit.sales.targetNewCustomers}, marketing ${kit.marketing.targetNewCustomers}.`);
    const funnelOut = kit.sales.funnel.at(-1)?.perMonth ?? null;
    add("business", "Sales funnel ends at the customer target", funnelOut === kit.sales.targetNewCustomers, "block", `Funnel ends at ${funnelOut ?? "nothing"}.`);
    if (release) add("business", "Sales offers the product's real price", near(kit.sales.offer.priceUsd, release.priceUsd) && kit.sales.offer.per === release.per, "block", `${usd(kit.sales.offer.priceUsd)} per ${kit.sales.offer.per}.`);
    const sequenceIds = new Set(kit.actions.map((action) => action.id));
    const sequenceOk = kit.sales.sequence.length > 0 && kit.sales.sequence.every((step) => sequenceIds.has(step.actionId));
    add("business", "Every automated sales message is a draft behind the gate", sequenceOk, "block", sequenceOk ? `${kit.sales.sequence.length} follow-up messages, each a draft.` : "A sales step has no draft behind the gate.");
    const unitCost = Math.round(econ.revenueUsd * (1 - econ.grossMargin) * 100) / 100;
    add("business", "Fulfillment's cost per unit matches the benchmark margin", near(kit.fulfillment.unitCostUsd, unitCost), "block", `${usd(kit.fulfillment.unitCostUsd)} per unit; ${usd(econ.revenueUsd)} at ${pct(econ.grossMargin)} margin = ${usd(unitCost)}.`);
    if (release) {
      const modeOk = release.delivery === "digital" ? kit.fulfillment.mode === "instant_digital" : release.delivery === "service" ? kit.fulfillment.mode === "service_hours" : kit.fulfillment.mode === "print_on_demand" || kit.fulfillment.mode === "made_by_hand";
      add("business", "Fulfillment delivers the way the product is built", modeOk, "block", `${kit.fulfillment.mode.replace(/_/g, " ")} for a ${release.delivery} product.`);
    }
    const churn = econ.monthlyChurn;
    add("business", "Customer success aims at the plan's churn target", churn === null ? kit.customerSuccess.churnTarget === null : kit.customerSuccess.churnTarget !== null && near(kit.customerSuccess.churnTarget, churn, 0.00001), "warn", churn === null ? "Not a recurring structure; no churn target." : `Keep monthly churn at or under ${pct(churn)}.`);
    add("business", "Customer feedback flows back to the Exaptation Engine", Boolean(kit.customerSuccess.feedbackLoop), "warn", kit.customerSuccess.feedbackLoop || "No feedback loop.");
  }

  // ---- 5. Finance --------------------------------------------------------------
  if (kit && plan && analysis) {
    const profile = analysis.profile;
    const econ = economicsFor(plan.structure, profile);
    const fresh = projectFinances(plan.structure, profile);
    const rowsOk = kit.finance.months.length === fresh.months.length && kit.finance.months.every((row, index) => {
      const source = fresh.months[index];
      return near(row.revenueUsd, source.revenueUsd) && near(row.marketingUsd, source.acquisitionUsd) && near(row.fixedUsd, source.fixedUsd) && near(row.fulfillmentUsd, source.revenueUsd - source.grossProfitUsd, 0.02);
    });
    add("finance", "Financial book recomputes from the plan's numbers", rowsOk, "block", rowsOk ? "Every month matches a fresh calculation." : "The book doesn't match a fresh calculation from the plan.");
    let running = 0;
    const sumsOk = kit.finance.months.every((row) => {
      running += row.netUsd;
      return near(row.netUsd, row.revenueUsd - row.fulfillmentUsd - row.marketingUsd - row.fixedUsd, 0.03) && near(row.cumulativeUsd, running, 0.05);
    });
    add("finance", "Each month's profit adds up (revenue minus every cost)", sumsOk, "block", sumsOk ? "Net and running totals add up." : "A month's net or running total doesn't add up.");
    const marketingLine = kit.finance.months[0]?.marketingUsd ?? 0;
    add("finance", "Marketing spend in the book equals the marketing budget", near(marketingLine, kit.marketing.monthlyBudgetUsd), "block", `${usd(marketingLine)} in the book, ${usd(kit.marketing.monthlyBudgetUsd)} in the marketing plan.`);
    const firstUnits = fresh.months[0] ? (econ.revenueUsd > 0 ? fresh.months[0].revenueUsd / econ.revenueUsd : 0) : 0;
    add("finance", "Fulfillment cost in the book equals units times fulfillment's unit cost", near(kit.finance.months[0]?.fulfillmentUsd ?? 0, firstUnits * kit.fulfillment.unitCostUsd, 0.5), "block", `Month 1: ${usd(kit.finance.months[0]?.fulfillmentUsd ?? 0)} vs ${Math.round(firstUnits * 100) / 100} units x ${usd(kit.fulfillment.unitCostUsd)}.`);
    add("finance", "Gross margin is positive", econ.grossMargin > 0 && econ.revenueUsd > 0, "block", `${pct(econ.grossMargin)} on ${usd(econ.revenueUsd)} kept per unit.`);
    add("finance", "Makes a profit within 12 months", fresh.breakEvenMonth !== null, "block", fresh.breakEvenMonth !== null ? `First profitable month: ${fresh.breakEvenMonth}. Cash needed before then: ${usd(-fresh.lowestCashUsd)}.` : `No profitable month in the first year; month 12 nets ${usd(fresh.months.at(-1)?.netUsd ?? 0)}.`);
    const cumulative = fresh.months.at(-1)?.cumulativeUsd ?? 0;
    add("finance", "Earns back the cash it needs within 12 months", cumulative >= 0, "warn", cumulative >= 0 ? `Up ${usd(cumulative)} after 12 months.` : `Still ${usd(-cumulative)} down after 12 months, with ${usd(-fresh.lowestCashUsd)} of cash needed at the low point.`);
    if (plan.structure !== "nonprofit") {
      add("finance", "Customer is worth at least 3x what it costs to win", econ.ltvToCac !== null && econ.ltvToCac >= TARGETS.ltvToCac.value, "warn", `${econ.ltvToCac ?? "n/a"}x against a 3x target.`);
      add("finance", "Earns back a customer's cost within 12 months", econ.paybackMonths !== null && econ.paybackMonths <= TARGETS.paybackMonths.value, "warn", `${econ.paybackMonths ?? "never"} months against a 12-month target.`);
    }
    // Operation Omnis: affordable for the people it's for.
    const ceiling = AFFORDABLE_CEILING[profile.ability];
    const price = release?.priceUsd ?? plan.economics.priceUsd;
    const affordable = !Number.isFinite(ceiling) || plan.structure === "nonprofit" || price <= ceiling;
    add("finance", "Omnis: price stays affordable for the people it's for", affordable, "block", Number.isFinite(ceiling) ? `${usd(price)} against a ${usd(ceiling)} ceiling for people with ${profile.ability} ability to pay.` : "No ceiling for people with plenty to spend.");
    if (profile.ability === "low") add("finance", "Omnis: a free tier for people with little money", Boolean(release?.freeTier), "warn", release?.freeTier ? "The core is free." : "No free tier for people with little or no money.");
    if (plan.structure !== "nonprofit") {
      const guardOk = kit.finance.guardrails.maxAcquisitionUsd === null || profile.acquisitionUsd <= kit.finance.guardrails.maxAcquisitionUsd;
      add("finance", "Cost to win a customer stays under finance's guardrail", guardOk, "warn", `${usd(profile.acquisitionUsd)} against a ${kit.finance.guardrails.maxAcquisitionUsd === null ? "no" : usd(kit.finance.guardrails.maxAcquisitionUsd)} limit (a third of what a customer is worth).`);
    }
  } else {
    add("finance", "Financial book exists", false, "block", "No launch kit, so no book.");
  }

  // ---- 6. Approval gate --------------------------------------------------------
  const actions = kit?.actions ?? [];
  const carriedOut = actions.filter((action) => action.status === "done" || action.status === "approved");
  const unapproved = carriedOut.filter((action) => !gateCheck(action).ok);
  add("gate", "Nothing went out or got approved without Andrew's yes", unapproved.length === 0, "block", unapproved.length ? `${unapproved.length} action${unapproved.length === 1 ? "" : "s"} marked approved or done without a valid approval.` : `${actions.length} outbound steps; ${actions.filter((action) => action.status === "draft").length} waiting for Andrew.`);
  const tampered = actions.filter((action) => action.contentHash !== hashContent(action));
  add("gate", "No draft was changed without going back to draft", tampered.length === 0, "block", tampered.length ? `${tampered.length} changed after it was written.` : "Every draft matches what was written.");
  const moneyWithoutAmount = actions.filter((action) => MONEY_KINDS.includes(action.kind) && action.amountUsd === null);
  add("gate", "Every money step names its amount", moneyWithoutAmount.length === 0, "block", moneyWithoutAmount.length ? `${moneyWithoutAmount.length} without an amount.` : "Yes.");
  if (kit) {
    const adSpend = actions.filter((action) => action.kind === "ad_spend").reduce((sum, action) => sum + (action.amountUsd ?? 0), 0);
    add("gate", "Paid ads stay inside the marketing budget", adSpend <= kit.marketing.monthlyBudgetUsd + CENTS, "block", `${usd(adSpend)} of ads against a ${usd(kit.marketing.monthlyBudgetUsd)} budget.`);
    const ratio = kit.finance.ltvToCac;
    const adsWhenWeak = adSpend > 0 && (ratio === null || ratio < TARGETS.ltvToCac.value);
    add("gate", "No paid ads unless a customer is worth 3x their cost", !adsWhenWeak, "block", adsWhenWeak ? `Ads drafted while a customer is worth only ${ratio ?? "an unknown"}x.` : adSpend > 0 ? `Ads drafted at ${ratio}x.` : "No paid ads drafted.");
  }

  const stages = Object.fromEntries(AUDIT_STAGES.map((stage) => {
    const list = findings.filter((finding) => finding.stage === stage);
    return [stage, { ok: list.every((finding) => finding.ok || finding.severity !== "block"), findings: list }];
  })) as Record<AuditStage, StageResult>;
  const blocks = findings.filter((finding) => !finding.ok && finding.severity === "block");
  const warnings = findings.filter((finding) => !finding.ok && finding.severity === "warn");
  return {
    at: input.now.toISOString(),
    plantId: plant.id,
    subject: plant.subject,
    passed: blocks.length === 0,
    stoppedAt: AUDIT_STAGES.find((stage) => !stages[stage].ok) ?? null,
    stages,
    blocks,
    warnings,
  };
}

export function auditMarkdown(report: AuditReport) {
  const lines = [`## Pipeline audit: ${report.passed ? "PASS" : "BLOCKED"}`, "", `${report.blocks.length} block${report.blocks.length === 1 ? "" : "s"}, ${report.warnings.length} warning${report.warnings.length === 1 ? "" : "s"}${report.stoppedAt ? `; the chain stops at ${AUDIT_STAGE_LABELS[report.stoppedAt]}` : ""}.`, ""];
  for (const stage of AUDIT_STAGES) {
    const result = report.stages[stage];
    lines.push(`### ${AUDIT_STAGE_LABELS[stage]}: ${result.ok ? "ok" : "blocked"}`);
    for (const finding of result.findings) {
      const mark = finding.ok ? "PASS" : finding.severity === "block" ? "BLOCK" : finding.severity === "warn" ? "WARN" : "NOTE";
      lines.push(`- **${mark}** ${finding.check}: ${finding.detail}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
