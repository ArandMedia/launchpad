import { describe, expect, it } from "vitest";
import { dryRunMarkdown, dryRunSeed, runDryRun } from "./pipeline-dry-run";

describe("pipeline dry run", () => {
  it("runs one real-evidence seed through every stage with no paid calls", () => {
    const seed = dryRunSeed();
    expect(seed.evidence.every((item) => item.verified && item.url.startsWith("https://"))).toBe(true);
    const result = runDryRun();
    expect(result.final.plant.sieve?.passed).toBe(true);
    expect(result.final.plant.plan?.costUsd).toBe(0);
    expect(result.final.kit.actions.every((action) => action.status === "draft")).toBe(true);
  });

  it("replants the data's pick when the auditor finds it can't make a profit", () => {
    const result = runDryRun();
    expect(result.first.structure).toBe("nonprofit");
    expect(result.final.structure).toBe("subscription");
    expect(result.final.plant.plan?.chosenBy).toBe("owner");
    expect(result.final.kit.finance.breakEvenMonth).not.toBeNull();
  });

  it("ends blocked only by its own stand-ins", () => {
    const { final } = runDryRun();
    expect(final.audit.blocks.map((finding) => finding.check).sort()).toEqual(["Release is a real build, not a dry-run stand-in", "Test results are real, not simulated"]);
    expect(dryRunMarkdown(runDryRun())).toMatch(/Real blocks:\*\* none/);
  });
});
