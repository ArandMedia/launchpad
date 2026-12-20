import { describe, expect, it, vi } from "vitest";
import { DEFAULT_EXAPTATION_MODEL, ExaptationEngineError, callForTool, exaptationEngineConfig, runExaptationEngine } from "./exaptation-engine-model";
import { parseExaptationInput } from "./exaptation-engine";

const parsed = parseExaptationInput({ start: "thing", subject: "Hydraulic ram pump", matchCount: 4 });
if (!parsed.ok) throw new Error("bad test input");
const input = parsed.input;
const env = { ANTHROPIC_API_KEY: "test-key" };

const breakdown = { summary: "A pump", traits: { uses: ["Lift water"], positives: [], negatives: [], attributes: [] }, tree: [{ node: "Water hammer", children: [] }], functions: [], tension: "", idealResult: "", whoStrugglesMost: "" };
const candidates = { candidates: [] };
const report = {
  matches: [{
    thing: "Ram pump", thingKind: "technology", sourceField: "Farming", sourceUse: "Troughs", targetField: "Gardens", proposedUse: "Garden water",
    buildType: "physical", origin: "whole", traitsUsed: [], mechanism: "Water hammer", transferType: "direct_reuse", quantitative: "", demandSignal: "",
    consensus: "", risks: [], whoItHelps: "",
    evidence: [{ kind: "data", claim: "Works", sourceTitle: "Guide", url: "https://example.org/ram" }],
    scores: { fit: 4, evidence: 4, demand: 3, affordability: 5, ease: 4, reach: 4, software: 1, risk: 1 },
    cheapTest: { hypothesis: "h", steps: [], costUsd: 50, days: 2, successSignal: "s", stopSignal: "t" },
  }],
  rejected: [], openQuestions: [],
};

const usage = { input_tokens: 100_000, output_tokens: 10_000, server_tool_use: { web_search_requests: 2 } };
const reply = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const toolReply = (name: string, value: unknown, extra: Record<string, unknown> = {}) =>
  reply({ model: DEFAULT_EXAPTATION_MODEL, stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: `t-${name}`, name, input: value }], ...extra });

describe("exaptationEngineConfig", () => {
  it("is off without a key and defaults the model", () => {
    expect(exaptationEngineConfig({})).toEqual({ apiKey: "", model: DEFAULT_EXAPTATION_MODEL, configured: false });
    expect(exaptationEngineConfig({ ANTHROPIC_API_KEY: " k ", EXAPTATION_ENGINE_MODEL: "other" })).toEqual({ apiKey: "k", model: "other", configured: true });
  });
});

describe("runExaptationEngine", () => {
  it("refuses to run without a key", async () => {
    await expect(runExaptationEngine(input, { env: {}, fetcher: vi.fn() })).rejects.toMatchObject({ status: 503 });
  });

  it("runs breakdown, search and critique in one growing conversation", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(toolReply("submit_breakdown", breakdown))
      .mockResolvedValueOnce(reply({
        model: DEFAULT_EXAPTATION_MODEL, stop_reason: "pause_turn", container: { id: "cntr_1" }, usage,
        content: [
          { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "ram pump" } },
          { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://example.org/ram", title: "Guide" }] },
        ],
      }))
      .mockResolvedValueOnce(toolReply("submit_candidates", candidates))
      .mockResolvedValueOnce(toolReply("submit_report", report));

    const result = await runExaptationEngine(input, { env, fetcher });

    expect(fetcher).toHaveBeenCalledTimes(4);
    const first = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(first.tools.map((tool: any) => tool.name)).toEqual(["web_search", "submit_breakdown", "submit_candidates", "submit_report"]);
    expect(first.fallbacks).toBe("default");
    const last = JSON.parse(fetcher.mock.calls[3][1].body);
    expect(last.container).toBe("cntr_1");
    // Each pass appends: the earlier messages are sent back unchanged.
    expect(last.messages.slice(0, first.messages.length)).toEqual(first.messages);
    expect(last.messages[1].content[0]).toMatchObject({ type: "tool_use", name: "submit_breakdown" });
    expect(last.messages[2].content[0]).toEqual({ type: "tool_result", tool_use_id: "t-submit_breakdown", content: "Received." });
    expect(last.messages.at(-1).content[1].text).toContain("Pass 3 of 3");
    expect(result.report.framing.tree).toEqual([{ node: "Water hammer", children: [] }]);
    expect(result.report.matches[0].evidence[0].verified).toBe(true);
    expect(result.searches).toBe(1);
    // Four calls at $0.20 in + $0.10 out + $0.02 search each.
    expect(result.costUsd).toBeCloseTo(4 * 0.32, 5);
    expect(result.capped).toBe(false);
  });

  it("turns web search off in later passes once the run cap is near", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(toolReply("submit_breakdown", breakdown))
      .mockResolvedValueOnce(toolReply("submit_candidates", candidates))
      .mockResolvedValueOnce(toolReply("submit_report", report));
    const result = await runExaptationEngine(input, { env, fetcher, runCapUsd: 0.5 });
    expect(result.capped).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).messages.at(-1).content[1].text).toContain("Do not search the web");
  });

  it("leaves web search and fallbacks off when they don't apply", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(toolReply("submit_breakdown", breakdown))
      .mockResolvedValueOnce(toolReply("submit_candidates", candidates))
      .mockResolvedValueOnce(toolReply("submit_report", report));
    await runExaptationEngine({ ...input, mode: "quick" }, { env: { ...env, EXAPTATION_ENGINE_MODEL: "custom-model" }, fetcher });
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.tools.map((tool: any) => tool.name)).toEqual(["submit_breakdown", "submit_candidates", "submit_report"]);
    expect(body.fallbacks).toBeUndefined();
    expect(fetcher.mock.calls[0][1].headers["anthropic-beta"]).toBeUndefined();
  });

  it("nudges once when the model answers in plain text, then gives up", async () => {
    const plain = () => reply({ stop_reason: "end_turn", content: [{ type: "text", text: "Here are thoughts" }] });
    const fetcher = vi.fn().mockImplementation(async () => plain());
    await expect(runExaptationEngine(input, { env, fetcher })).rejects.toBeInstanceOf(ExaptationEngineError);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).messages.at(-1).content.at(-1).text).toBe("Please call submit_breakdown now. Do not search the web.");
  });

  it("answers a call to the wrong tool before nudging", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(toolReply("submit_report", report))
      .mockResolvedValueOnce(toolReply("submit_breakdown", breakdown))
      .mockResolvedValueOnce(toolReply("submit_candidates", candidates))
      .mockResolvedValueOnce(toolReply("submit_report", report));
    await runExaptationEngine({ ...input, mode: "quick" }, { env, fetcher });
    const second = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(second.messages.at(-1).content[0]).toEqual({ type: "tool_result", tool_use_id: "t-submit_report", content: "Not this tool yet." });
  });

  it("explains refusals, bad keys and rate limits", async () => {
    await expect(runExaptationEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ stop_reason: "refusal", content: [] })) })).rejects.toMatchObject({ status: 422 });
    await expect(runExaptationEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ error: {} }, 401)) })).rejects.toMatchObject({ message: expect.stringContaining("rejected") });
    await expect(runExaptationEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ error: {} }, 429)) })).rejects.toMatchObject({ status: 429 });
  });
});

describe("callForTool", () => {
  it("returns the tool input and its cost", async () => {
    const fetcher = vi.fn().mockResolvedValue(toolReply("submit_themes", { themes: [] }));
    const result = await callForTool({ system: "s", prompt: "p", tool: { name: "submit_themes" }, model: "claude-haiku-5-5" }, { env, fetcher });
    expect(result.input).toEqual({ themes: [] });
    expect(JSON.parse(fetcher.mock.calls[0][1].body).model).toBe("claude-haiku-5-5");
    expect(result.costUsd).toBeGreaterThan(0);
  });
});
