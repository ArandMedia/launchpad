import { describe, expect, it } from "vitest";
import { approve, draftAction } from "./approval-gate";
import type { Plant } from "./garden-core";
import type { LaunchKit, ProductRelease } from "./business-team";
import { AUDIT_STAGES, SIMULATED_MARK, auditMarkdown, auditPipeline } from "./pipeline-audit";
import { runDryRun } from "./pipeline-dry-run";

const now = new Date("2026-12-22T12:00:00Z");
const { final } = runDryRun(now);

// The dry run with its stand-ins swapped for real-looking records.
function clean(): { plant: Plant; release: ProductRelease; kit: LaunchKit } {
  const plant: Plant = { ...final.plant, tests: final.plant.tests.map((test) => ({ ...test, note: "Recorded by Andrew" })) };
  const release: ProductRelease = { ...final.release, simulated: false, pullRequest: 70 };
  return { plant, release, kit: { ...final.kit, release } };
}
const failed = (report: ReturnType<typeof auditPipeline>) => report.blocks.map((finding) => finding.check);

describe("pipeline audit", () => {
  it("passes a clean pipeline end to end and checks every stage", () => {
    const report = auditPipeline({ ...clean(), now });
    expect(report.blocks).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.stoppedAt).toBeNull();
    for (const stage of AUDIT_STAGES) expect(report.stages[stage].findings.length).toBeGreaterThan(0);
    expect(auditMarkdown(report)).toMatch(/Pipeline audit: PASS/);
  });

  it("never passes simulated test results or a stand-in release", () => {
    expect(failed(final.audit)).toContain("Test results are real, not simulated");
    expect(failed(final.audit)).toContain("Release is a real build, not a dry-run stand-in");
    expect(final.audit.passed).toBe(false);
    expect(final.plant.tests.every((test) => test.note?.includes(SIMULATED_MARK))).toBe(true);
  });

  it("blocks a plan that never makes a profit", () => {
    const { plant, release, kit } = clean();
    const analysis = { ...plant.analysis!, profile: { ...plant.analysis!.profile, acquisitionUsd: 200 } };
    const report = auditPipeline({ plant: { ...plant, analysis }, release, kit, now });
    expect(report.blocks.some((finding) => finding.stage === "finance" && finding.check === "Makes a profit within 12 months")).toBe(true);
  });

  it("stops at the first missing stage", () => {
    const { plant } = clean();
    const report = auditPipeline({ plant, release: null, kit: null, now });
    expect(report.stoppedAt).toBe("dev");
    expect(failed(report)).toContain("The dev team handed over a release");
    expect(failed(report)).toContain("The business team built a launch kit");
  });

  it("catches a seed with no evidence or demand", () => {
    const { plant, release, kit } = clean();
    const weak = { ...plant, match: { ...plant.match, evidence: [], demandSignal: "" } };
    const report = auditPipeline({ plant: weak, release, kit, now });
    expect(report.stoppedAt).toBe("exaptation");
    expect(failed(report)).toContain("Has evidence");
    expect(failed(report)).toContain("Has a demand signal");
  });

  it("blocks when the Garden's four plans weren't written, and says what's missing", () => {
    const { plant, release, kit } = clean();
    const report = auditPipeline({ plant: { ...plant, plan: { ...plant.plan!, deliverables: undefined } }, release, kit, now });
    const finding = report.blocks.find((item) => item.check.startsWith("All four plans"));
    expect(finding?.detail).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("blocks numbers that don't reconcile between stages", () => {
    const { plant, release, kit } = clean();
    const badBudget = auditPipeline({ plant, release, kit: { ...kit, marketing: { ...kit.marketing, monthlyBudgetUsd: 999 } }, now });
    expect(failed(badBudget)).toContain("Marketing budget equals customers needed times cost to win one");
    expect(failed(badBudget)).toContain("Marketing spend in the book equals the marketing budget");
    const badBook = auditPipeline({ plant, release, kit: { ...kit, finance: { ...kit.finance, months: kit.finance.months.map((row) => ({ ...row, revenueUsd: row.revenueUsd * 2 })) } }, now });
    expect(failed(badBook)).toContain("Financial book recomputes from the plan's numbers");
    const badCost = auditPipeline({ plant, release, kit: { ...kit, fulfillment: { ...kit.fulfillment, unitCostUsd: 0.1 } }, now });
    expect(failed(badCost)).toContain("Fulfillment's cost per unit matches the benchmark margin");
    const badPlan = auditPipeline({ plant: { ...plant, plan: { ...plant.plan!, probability: 0.9 } }, release, kit, now });
    expect(failed(badPlan)).toContain("Plan's chance of success matches the scoring");
  });

  it("blocks a product whose price or delivery doesn't match the plan", () => {
    const { plant, release, kit } = clean();
    const pricey = { ...release, priceUsd: 7 };
    const report = auditPipeline({ plant, release: pricey, kit: { ...kit, release: pricey }, now });
    expect(failed(report)).toContain("Product price matches the plan");
    expect(failed(report)).toContain("Sales offers the product's real price");
    const physical = auditPipeline({ plant, release: { ...release, delivery: "physical" }, kit, now });
    expect(failed(physical)).toContain("Delivery type matches the plan");
    expect(failed(physical)).toContain("Physical goods have a maker");
    const untested = auditPipeline({ plant, release: { ...release, qaVerdict: "FAIL", ciPassed: false }, kit, now });
    expect(failed(untested)).toContain("QA passed");
    expect(failed(untested)).toContain("CI passed");
  });

  it("blocks a price above the Omnis affordability ceiling", () => {
    const { plant, release, kit } = clean();
    const analysis = { ...plant.analysis!, profile: { ...plant.analysis!.profile, priceUsd: 20 } };
    const report = auditPipeline({ plant: { ...plant, analysis, plan: { ...plant.plan!, economics: { ...plant.plan!.economics, priceUsd: 20 } } }, release: { ...release, priceUsd: 20 }, kit, now });
    expect(failed(report)).toContain("Omnis: price stays affordable for the people it's for");
  });

  it("blocks anything carried out without Andrew's yes, or changed after it", () => {
    const { plant, release, kit } = clean();
    const sneaky = { ...kit.actions[0], status: "done" as const };
    expect(failed(auditPipeline({ plant, release, kit: { ...kit, actions: [sneaky, ...kit.actions.slice(1)] }, now }))).toContain("Nothing went out or got approved without Andrew's yes");
    const approved = approve(kit.actions[0], { by: "owner", note: "Yes", now, seenHash: kit.actions[0].contentHash });
    const edited = { ...approved, body: "Different words" };
    const report = auditPipeline({ plant, release, kit: { ...kit, actions: [edited, ...kit.actions.slice(1)] }, now });
    expect(failed(report)).toContain("Nothing went out or got approved without Andrew's yes");
    expect(failed(report)).toContain("No draft was changed without going back to draft");
    const ok = auditPipeline({ plant, release, kit: { ...kit, actions: [approved, ...kit.actions.slice(1)] }, now });
    expect(ok.passed).toBe(true);
  });

  it("blocks paid ads over budget or when a customer isn't worth 3x", () => {
    const { plant, release, kit } = clean();
    const big = draftAction({ plantId: plant.id, owner: "marketing", kind: "ad_spend", title: "Big", audience: "All", channel: "Ads", body: "x", amountUsd: 5000 }, { now, makeId: () => "big" });
    expect(failed(auditPipeline({ plant, release, kit: { ...kit, actions: [...kit.actions, big] }, now }))).toContain("Paid ads stay inside the marketing budget");
    const weak = auditPipeline({ plant, release, kit: { ...kit, finance: { ...kit.finance, ltvToCac: 1.2 } }, now });
    expect(failed(weak)).toContain("No paid ads unless a customer is worth 3x their cost");
  });

  it("blocks going to market before the Garden says grow", () => {
    const { plant, release, kit } = clean();
    const open = { ...plant, tests: plant.tests.map((test) => ({ ...test, status: "open" as const, result: undefined })) };
    expect(failed(auditPipeline({ plant: open, release, kit, now }))).toContain("The Garden said grow before the product goes to market");
  });

  it("blocks a Garden ranking that ignores profit or doesn't recompute", () => {
    const { plant, release, kit } = clean();
    const old = { ...plant.analysis!, scores: plant.analysis!.scores.map(({ profit: _profit, combined: _combined, ...rest }) => rest) };
    expect(failed(auditPipeline({ plant: { ...plant, analysis: old }, release, kit, now }))).toContain("Structures are ranked on survival and profit together");
    const fudged = { ...plant.analysis!, scores: plant.analysis!.scores.map((score, index) => (index === 0 ? { ...score, combined: 0.99 } : score)) };
    expect(failed(auditPipeline({ plant: { ...plant, analysis: fudged }, release, kit, now }))).toContain("Structures are ranked on survival and profit together");
  });
});
