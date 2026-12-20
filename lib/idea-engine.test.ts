import { describe, expect, it } from "vitest";
import {
  SUBMIT_REPORT_TOOL,
  buildIdeaEngineUserPrompt,
  buildReport,
  confidenceScore,
  parseIdeaEngineInput,
  priorityScore,
  reportToMarkdown,
  type MatchScores,
} from "./idea-engine";

const scores = (overrides: Partial<MatchScores> = {}): MatchScores => ({ fit: 4, evidence: 4, affordability: 4, ease: 4, reach: 4, risk: 1, ...overrides });

const rawMatch = (overrides: Record<string, unknown> = {}) => ({
  title: "Hydraulic ram pump",
  sourceField: "Farming",
  sourceUse: "Lifts stream water to livestock troughs using the water's own momentum.",
  proposedUse: "Lift water to community gardens with no power.",
  mechanism: "Water hammer converts the flow of a lot of water into lift for a little.",
  transferType: "direct_reuse",
  quantitative: "10 L/min at 1.5 m fall lifts about 1 L/min to 10 m.",
  evidence: [
    { kind: "deployment", claim: "Used for 200 years on farms.", sourceTitle: "Field guide", url: "https://www.example.org/ram-pump/" },
    { kind: "study", claim: "Efficiency 60%.", sourceTitle: "Paper", url: "https://journal.example.com/ram#results" },
    { kind: "data", claim: "General knowledge.", sourceTitle: "", url: "" },
  ],
  consensus: "Widely agreed.",
  risks: ["Needs a steady stream"],
  whoItHelps: "Off-grid farms",
  scores: scores(),
  cheapTest: { hypothesis: "A $60 pump lifts 500 L a day.", steps: ["Build it", "Measure it"], costUsd: 60, days: 3, successSignal: "500 L a day", stopSignal: "Under 100 L a day" },
  ...overrides,
});

describe("parseIdeaEngineInput", () => {
  it("rejects a missing or too short problem", () => {
    expect(parseIdeaEngineInput(null).ok).toBe(false);
    expect(parseIdeaEngineInput({ need: "pump" }).ok).toBe(false);
  });

  it("trims fields and defaults mode and match count", () => {
    const parsed = parseIdeaEngineInput({ need: "  Move water uphill without power  ", who: " farms ", mode: "nope" });
    expect(parsed).toEqual({ ok: true, input: { need: "Move water uphill without power", who: "farms", constraints: "", mode: "deep", matchCount: 6 } });
  });

  it("clamps the match count", () => {
    const high = parseIdeaEngineInput({ need: "Keep food cold without power", matchCount: 50 });
    const low = parseIdeaEngineInput({ need: "Keep food cold without power", matchCount: 1, mode: "quick" });
    expect(high.ok && high.input.matchCount).toBe(8);
    expect(low.ok && low.input).toMatchObject({ matchCount: 3, mode: "quick" });
  });
});

describe("prompt and schema", () => {
  it("tells a quick run not to invent URLs and a deep run to search", () => {
    const base = { need: "Keep food cold", who: "", constraints: "", matchCount: 5 };
    expect(buildIdeaEngineUserPrompt({ ...base, mode: "quick" })).toContain("leave URLs empty");
    expect(buildIdeaEngineUserPrompt({ ...base, mode: "deep" })).toContain("Use web search");
    expect(buildIdeaEngineUserPrompt({ ...base, mode: "deep" })).toContain("Return 5 matches");
  });

  it("keeps the strict schema closed and fully required", () => {
    const check = (schema: any) => {
      if (schema.type === "object") {
        expect(schema.additionalProperties).toBe(false);
        expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
        Object.values(schema.properties).forEach(check);
      }
      if (schema.type === "array") check(schema.items);
    };
    check(SUBMIT_REPORT_TOOL.input_schema);
  });
});

describe("scoring", () => {
  it("caps confidence until evidence is found in live sources", () => {
    const strong = scores({ fit: 5, evidence: 5, risk: 0 });
    expect(confidenceScore(strong, 0)).toBe(55);
    expect(confidenceScore(strong, 1)).toBe(75);
    expect(confidenceScore(strong, 2)).toBe(100);
    expect(confidenceScore(scores({ fit: 5, evidence: 5, risk: 5 }), 2)).toBe(80);
  });

  it("ranks affordable, wide-reaching ideas above clever expensive ones", () => {
    const humble = priorityScore(scores({ fit: 3, affordability: 5, reach: 5, ease: 4 }));
    const fancy = priorityScore(scores({ fit: 5, affordability: 1, reach: 1, ease: 2 }));
    expect(humble).toBeGreaterThan(fancy);
  });
});

describe("buildReport", () => {
  it("marks evidence as verified only when the URL came from live search", () => {
    const report = buildReport({ framing: {}, matches: [rawMatch()], nearMisses: [], openQuestions: [] }, ["https://example.org/ram-pump"]);
    const [match] = report.matches;
    expect(match.evidence.map((entry) => entry.verified)).toEqual([true, false, false]);
    expect(match.evidence[1].url).toBe("https://journal.example.com/ram");
    expect(match.confidence).toBe(75 - 4);
  });

  it("cleans bad values, drops unsafe URLs and sorts by priority", () => {
    const report = buildReport({
      framing: { restatedNeed: "Lift water", functions: [{ verb: "lift", object: "water", conditions: "no power" }, {}] },
      matches: [
        rawMatch({ title: "Low", scores: scores({ fit: 1, reach: 1, affordability: 1 }) }),
        rawMatch({ title: "High", transferType: "teleport", scores: { fit: 9, evidence: "4", affordability: 5, ease: -2, reach: 5, risk: 0 },
          evidence: [{ kind: "rumor", claim: "Works", sourceTitle: "x", url: "javascript:alert(1)" }] }),
      ],
      nearMisses: [{ idea: "Solar pump", whyNot: "Too costly" }, { whyNot: "no idea" }],
      openQuestions: ["How high?", 7],
    });
    expect(report.matches.map((match) => match.title)).toEqual(["High", "Low"]);
    const high = report.matches[0];
    expect(high.transferType).toBe("adaptation");
    expect(high.scores).toEqual({ fit: 5, evidence: 4, affordability: 5, ease: 0, reach: 5, risk: 0 });
    expect(high.evidence[0]).toMatchObject({ kind: "data", url: "", verified: false });
    expect(report.framing.functions).toHaveLength(1);
    expect(report.nearMisses).toHaveLength(1);
    expect(report.openQuestions).toEqual(["How high?"]);
  });

  it("survives a malformed tool input", () => {
    expect(buildReport("nonsense").matches).toEqual([]);
  });
});

describe("reportToMarkdown", () => {
  it("writes the used-here and could-work-here lines with sources", () => {
    const report = buildReport({ framing: { restatedNeed: "Lift water" }, matches: [rawMatch()], nearMisses: [], openQuestions: [] }, ["https://example.org/ram-pump"]);
    const markdown = reportToMarkdown({ input: { need: "Move water uphill", who: "", constraints: "", mode: "deep", matchCount: 6 }, report, createdAt: "2026-12-20T12:00:00.000Z" });
    expect(markdown).toContain("# Idea Engine: Move water uphill");
    expect(markdown).toContain("**Used here:** Farming");
    expect(markdown).toContain("**Could work here:** Lift water to community gardens");
    expect(markdown).toContain("[Field guide](https://www.example.org/ram-pump/), found in live search");
    expect(markdown).toContain("About $60 and 3 days");
  });
});
