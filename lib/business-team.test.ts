import { describe, expect, it } from "vitest";
import { BENCHMARKS } from "./garden-benchmarks";
import { economicsFor, projectFinances } from "./garden-structure";
import { BUSINESS_ROLES, PipelineError, buildLaunchKit } from "./business-team";
import { runDryRun } from "./pipeline-dry-run";

const now = new Date("2026-12-22T12:00:00Z");
const { final } = runDryRun(now);
let counter = 0;
const meta = { now, makeId: () => `k${++counter}` };

describe("business team launch kit", () => {
  it("gives every role its part and hands off in order", () => {
    const kit = buildLaunchKit(final.plant, final.release, meta);
    expect(kit.marketing && kit.sales && kit.fulfillment && kit.customerSuccess && kit.finance).toBeTruthy();
    expect(BUSINESS_ROLES).toHaveLength(5);
    expect(kit.handoffs.map((handoff) => `${handoff.from}>${handoff.to}`)).toEqual([
      "lead>marketing", "marketing>sales", "sales>fulfillment", "fulfillment>customer_success", "customer_success>finance", "finance>lead", "lead>auditor",
    ]);
  });

  it("computes the numbers from the plan, not by hand", () => {
    const kit = buildLaunchKit(final.plant, final.release, meta);
    const profile = final.plant.analysis!.profile;
    const structure = final.plant.plan!.structure;
    const econ = economicsFor(structure, profile);
    expect(kit.marketing.monthlyBudgetUsd).toBe(profile.newCustomersPerMonth * profile.acquisitionUsd);
    expect(kit.marketing.visitorsNeeded! * BENCHMARKS[structure].conversion!.value).toBeGreaterThanOrEqual(profile.newCustomersPerMonth);
    expect(kit.sales.targetNewCustomers).toBe(kit.marketing.targetNewCustomers);
    expect(kit.fulfillment.unitCostUsd).toBeCloseTo(econ.revenueUsd * (1 - econ.grossMargin), 2);
    expect(kit.customerSuccess.churnTarget).toBe(econ.monthlyChurn);
    expect(kit.finance.breakEvenMonth).toBe(projectFinances(structure, profile).breakEvenMonth);
    for (const row of kit.finance.months) expect(row.netUsd).toBeCloseTo(row.revenueUsd - row.fulfillmentUsd - row.marketingUsd - row.fixedUsd, 1);
  });

  it("only drafts: every outbound step waits for Andrew", () => {
    const kit = buildLaunchKit(final.plant, final.release, meta);
    expect(kit.actions.length).toBeGreaterThan(0);
    expect(kit.actions.every((action) => action.status === "draft" && !action.approval)).toBe(true);
    expect(kit.sales.sequence.every((step) => kit.actions.some((action) => action.id === step.actionId))).toBe(true);
  });

  it("drafts paid ads only when a customer is worth 3x their cost, and inside the budget", () => {
    const kit = buildLaunchKit(final.plant, final.release, meta);
    const ads = kit.actions.filter((action) => action.kind === "ad_spend");
    expect(kit.finance.ltvToCac! >= 3).toBe(true);
    expect(ads).toHaveLength(1);
    expect(ads[0].amountUsd!).toBeLessThanOrEqual(kit.marketing.monthlyBudgetUsd);
    const weak = { ...final.plant, analysis: { ...final.plant.analysis!, profile: { ...final.plant.analysis!.profile, acquisitionUsd: 200 } } };
    const weakKit = buildLaunchKit(weak, final.release, meta);
    expect(weakKit.actions.some((action) => action.kind === "ad_spend")).toBe(false);
    expect(weakKit.marketing.channels.every((channel) => !channel.paid)).toBe(true);
  });

  it("puts physical goods through a print partner and lists Andrew's step", () => {
    const kit = buildLaunchKit(final.plant, { ...final.release, delivery: "physical", fulfillmentPartner: "printful" }, meta);
    expect(kit.fulfillment.mode).toBe("print_on_demand");
    expect(kit.fulfillment.andrewSteps.join(" ")).toMatch(/Printful/);
  });

  it("refuses a release for another seed, or a seed with no plan", () => {
    expect(() => buildLaunchKit(final.plant, { ...final.release, plantId: "other" }, meta)).toThrow(PipelineError);
    expect(() => buildLaunchKit({ ...final.plant, plan: undefined }, final.release, meta)).toThrow("hasn't written a plan");
  });
});
