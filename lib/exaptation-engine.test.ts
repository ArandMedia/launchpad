import { describe, expect, it } from "vitest";
import {
  SUBMIT_REPORT_TOOL,
  BREAKDOWN_TOOL,
  CANDIDATES_TOOL,
  buildBreakdownPrompt,
  buildCritiquePrompt,
  buildReport,
  buildSearchPrompt,
  parseExaptationInput as parse,
  confidenceScore,
  framingLabels,
  parseExaptationInput,
  priorityScore,
  reportToMarkdown,
  type MatchScores,
} from "./exaptation-engine";

const scores = (overrides: Partial<MatchScores> = {}): MatchScores => ({ fit: 4, evidence: 4, demand: 4, affordability: 4, ease: 4, reach: 4, software: 4, risk: 1, ...overrides });

const rawMatch = (overrides: Record<string, unknown> = {}) => ({
  thing: "Hydraulic ram pump",
  thingKind: "technology",
  sourceField: "Farming",
  sourceUse: "Lifts stream water to livestock troughs using the water's own momentum.",
  targetField: "Community gardens",
  proposedUse: "Lift water to community gardens with no power.",
  buildType: "physical",
  origin: "whole",
  traitsUsed: ["No fuel"],
  demandSignal: "Garden groups ask for off-grid pumps.",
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

const parsedInput = parse({ start: "thing", subject: "Hydraulic ram pump", matchCount: 6 });
if (!parsedInput.ok) throw new Error("test input should parse");
const input = parsedInput.input;

describe("parseExaptationInput", () => {
  it("rejects a missing subject, and a problem that's too short", () => {
    expect(parseExaptationInput(null).ok).toBe(false);
    expect(parseExaptationInput({ start: "thing", subject: "a" }).ok).toBe(false);
    expect(parseExaptationInput({ start: "problem", subject: "pump" }).ok).toBe(false);
  });

  it("accepts a short thing name and defaults to thing first", () => {
    const parsed = parseExaptationInput({ subject: "  Zeolite ", who: " farms ", mode: "nope" });
    expect(parsed.ok && parsed.input).toMatchObject({ start: "thing", subject: "Zeolite", who: "farms", constraints: "", mode: "deep", focus: "software", matchCount: 6, lessons: [] });
  });

  it("clamps the result count", () => {
    const high = parseExaptationInput({ start: "problem", subject: "Keep food cold without power", matchCount: 50 });
    const low = parseExaptationInput({ start: "problem", subject: "Keep food cold without power", matchCount: 1, mode: "quick" });
    expect(high.ok && high.input.matchCount).toBe(8);
    expect(low.ok && low.input).toMatchObject({ start: "problem", matchCount: 3, mode: "quick" });
  });
});

describe("prompt and schema", () => {
  it("frames the thing or the problem in the first pass, with traits and lessons", () => {
    const withTraits = { ...input, knownTraits: { uses: ["Lift water"], positives: [], negatives: [], attributes: [] }, lessons: [{ thing: "Kanban", targetField: "Clinics", outcome: "passed" as const, note: "Clinic signed up" }] };
    const prompt = buildBreakdownPrompt(withTraits);
    expect(prompt).toContain("The existing thing: Hydraulic ram pump");
    expect(prompt).toContain("- uses: Lift water");
    expect(prompt).toContain("PASSED: Kanban used for Clinics. Clinic signed up");
    expect(prompt).toContain("Focus: software");
    expect(buildBreakdownPrompt({ ...input, start: "problem", subject: "Keep food cold" })).toContain("The job that needs doing: Keep food cold");
  });

  it("asks for twice the candidates, then the final count, and says when not to search", () => {
    expect(buildSearchPrompt({ ...input, matchCount: 5 }, true)).toContain("about 10 candidates");
    expect(buildSearchPrompt(input, false)).toContain("Do not search the web");
    expect(buildCritiquePrompt({ ...input, matchCount: 5 }, true)).toContain("the best 5");
    expect(buildCritiquePrompt(input, false)).toContain("Leave URLs empty");
  });

  it("keeps every strict schema closed and fully required", () => {
    const check = (schema: any) => {
      if (schema.type === "object") {
        expect(schema.additionalProperties).toBe(false);
        expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
        Object.values(schema.properties).forEach(check);
      }
      if (schema.type === "array") check(schema.items);
    };
    check(SUBMIT_REPORT_TOOL.input_schema);
    check(BREAKDOWN_TOOL.input_schema);
    check(CANDIDATES_TOOL.input_schema);
  });

  it("labels the framing for each starting point", () => {
    expect(framingLabels("thing").functions).toBe("What it does");
    expect(framingLabels("problem").tension).toBe("The contradiction");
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

  it("ranks affordable, wide-reaching transfers above clever expensive ones", () => {
    const humble = priorityScore(scores({ fit: 3, affordability: 5, reach: 5, ease: 4 }));
    const fancy = priorityScore(scores({ fit: 5, affordability: 1, reach: 1, ease: 2 }));
    expect(humble).toBeGreaterThan(fancy);
  });

  it("favors software builds under the software focus and not under any focus", () => {
    const same = scores();
    expect(priorityScore(same, "software", "software")).toBeGreaterThan(priorityScore(same, "software", "physical"));
    expect(priorityScore(same, "any", "software")).toBe(priorityScore(same, "any", "physical"));
    expect(priorityScore(scores({ software: 5 }), "software")).toBeGreaterThan(priorityScore(scores({ software: 0 }), "software"));
  });
});

describe("buildReport", () => {
  it("marks evidence as verified only when the URL came from live search", () => {
    const report = buildReport({}, { matches: [rawMatch()], rejected: [], openQuestions: [] }, ["https://example.org/ram-pump"]);
    const [match] = report.matches;
    expect(match.evidence.map((entry) => entry.verified)).toEqual([true, false, false]);
    expect(match.evidence[1].url).toBe("https://journal.example.com/ram");
    expect(match.confidence).toBe(75 - 4);
  });

  it("drops results that don't name an existing thing and where it's used now", () => {
    const report = buildReport({}, { matches: [rawMatch({ thing: "" }), rawMatch({ sourceUse: " " }), rawMatch()] });
    expect(report.matches).toHaveLength(1);
  });

  it("cleans bad values, drops unsafe URLs and sorts by priority", () => {
    const report = buildReport({ summary: "A pump", tree: [{ node: "Water hammer", children: ["Valve timing"] }, { children: [] }], functions: [{ verb: "lift", object: "water", conditions: "no power" }, {}] }, {
      matches: [
        rawMatch({ thing: "Low", scores: scores({ fit: 1, reach: 1, affordability: 1 }) }),
        rawMatch({ thing: "High", thingKind: "spell", transferType: "teleport", buildType: "magic", origin: "dream", scores: { fit: 9, evidence: "4", demand: 5, affordability: 5, ease: -2, reach: 5, software: 5, risk: 0 },
          evidence: [{ kind: "rumor", claim: "Works", sourceTitle: "x", url: "javascript:alert(1)" }] }),
      ],
      rejected: [{ thing: "Solar pump", whyNot: "Too costly" }, { whyNot: "no thing" }],
      openQuestions: ["How high?", 7],
    });
    expect(report.matches.map((match) => match.thing)).toEqual(["High", "Low"]);
    const high = report.matches[0];
    expect(high.thingKind).toBe("other");
    expect(high.transferType).toBe("adaptation");
    expect(high.buildType).toBe("hybrid");
    expect(high.origin).toBe("whole");
    expect(high.scores).toEqual({ fit: 5, evidence: 4, demand: 5, affordability: 5, ease: 0, reach: 5, software: 5, risk: 0 });
    expect(report.framing.tree).toEqual([{ node: "Water hammer", children: ["Valve timing"] }]);
    expect(high.evidence[0]).toMatchObject({ kind: "data", url: "", verified: false });
    expect(report.framing.functions).toHaveLength(1);
    expect(report.rejected).toHaveLength(1);
    expect(report.openQuestions).toEqual(["How high?"]);
  });

  it("survives a malformed tool input", () => {
    expect(buildReport("nonsense", "nonsense").matches).toEqual([]);
  });
});

describe("reportToMarkdown", () => {
  it("writes the used-here and would-work-here lines with sources", () => {
    const report = buildReport({ summary: "A pump that runs on water" }, { matches: [rawMatch()], rejected: [], openQuestions: [] }, ["https://example.org/ram-pump"]);
    const markdown = reportToMarkdown({ input, report, createdAt: "2026-12-20T12:00:00.000Z" });
    expect(markdown).toContain("# Exaptation Engine: Hydraulic ram pump");
    expect(markdown).toContain("New uses for an existing thing");
    expect(markdown).toContain("## 1. Hydraulic ram pump: Farming to Community gardens");
    expect(markdown).toContain("**Used here:** Farming");
    expect(markdown).toContain("**Would work here:** Community gardens: Lift water");
    expect(markdown).toContain("[Field guide](https://www.example.org/ram-pump/), found in live search");
    expect(markdown).toContain("About $60 and 3 days");
    expect(markdown).toContain("**Build:** Needs a physical build · From the whole thing");
    expect(markdown).toContain("**Demand:** Garden groups ask for off-grid pumps.");
  });
});
