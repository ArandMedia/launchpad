import { describe, expect, it, vi } from "vitest";
import { DEFAULT_IDEA_ENGINE_MODEL, IdeaEngineError, ideaEngineConfig, runIdeaEngine } from "./idea-engine-model";
import type { IdeaEngineInput } from "./idea-engine";

const input: IdeaEngineInput = { need: "Move water uphill without power", who: "", constraints: "", mode: "deep", matchCount: 4 };
const env = { ANTHROPIC_API_KEY: "test-key" };

const report = {
  framing: { restatedNeed: "Lift water", functions: [], contradiction: "", idealResult: "", whoStrugglesMost: "" },
  matches: [{
    title: "Ram pump", sourceField: "Farming", sourceUse: "Troughs", proposedUse: "Gardens", mechanism: "Water hammer",
    transferType: "direct_reuse", quantitative: "", consensus: "", risks: [], whoItHelps: "",
    evidence: [{ kind: "data", claim: "Works", sourceTitle: "Guide", url: "https://example.org/ram" }],
    scores: { fit: 4, evidence: 4, affordability: 5, ease: 4, reach: 4, risk: 1 },
    cheapTest: { hypothesis: "h", steps: [], costUsd: 50, days: 2, successSignal: "s", stopSignal: "t" },
  }],
  nearMisses: [], openQuestions: [],
};

const reply = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("ideaEngineConfig", () => {
  it("is off without a key and defaults the model", () => {
    expect(ideaEngineConfig({})).toEqual({ apiKey: "", model: DEFAULT_IDEA_ENGINE_MODEL, configured: false });
    expect(ideaEngineConfig({ ANTHROPIC_API_KEY: " k ", IDEA_ENGINE_MODEL: "other" })).toEqual({ apiKey: "k", model: "other", configured: true });
  });
});

describe("runIdeaEngine", () => {
  it("refuses to run without a key", async () => {
    await expect(runIdeaEngine(input, { env: {}, fetcher: vi.fn() })).rejects.toMatchObject({ status: 503 });
  });

  it("sends web search on a deep run, resumes a paused turn and verifies searched URLs", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(reply({
        model: DEFAULT_IDEA_ENGINE_MODEL, stop_reason: "pause_turn", container: { id: "cntr_1" },
        content: [
          { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "ram pump" } },
          { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://example.org/ram", title: "Guide" }] },
        ],
      }))
      .mockResolvedValueOnce(reply({
        model: DEFAULT_IDEA_ENGINE_MODEL, stop_reason: "tool_use",
        content: [{ type: "tool_use", id: "t1", name: "submit_report", input: report }],
      }));

    const result = await runIdeaEngine(input, { env, fetcher });

    expect(fetcher).toHaveBeenCalledTimes(2);
    const first = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(first.tools.map((tool: any) => tool.name)).toEqual(["web_search", "submit_report"]);
    expect(first.fallbacks).toBe("default");
    expect(fetcher.mock.calls[0][1].headers["anthropic-beta"]).toBe("server-side-fallback-2026-07-01");
    const second = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(second.container).toBe("cntr_1");
    expect(second.messages).toHaveLength(2);
    expect(result.searches).toBe(1);
    expect(result.report.matches[0].evidence[0].verified).toBe(true);
  });

  it("leaves web search and fallbacks off when they don't apply", async () => {
    const fetcher = vi.fn().mockResolvedValue(reply({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "submit_report", input: report }] }));
    const result = await runIdeaEngine({ ...input, mode: "quick" }, { env: { ...env, IDEA_ENGINE_MODEL: "custom-model" }, fetcher });
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.tools.map((tool: any) => tool.name)).toEqual(["submit_report"]);
    expect(body.fallbacks).toBeUndefined();
    expect(fetcher.mock.calls[0][1].headers["anthropic-beta"]).toBeUndefined();
    expect(result.report.matches[0].evidence[0].verified).toBe(false);
  });

  it("asks once for the report when the model answers in plain text", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(reply({ stop_reason: "end_turn", content: [{ type: "text", text: "Here are ideas" }] }))
      .mockResolvedValueOnce(reply({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "submit_report", input: report }] }));
    await runIdeaEngine(input, { env, fetcher });
    const second = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(second.messages.at(-1)).toEqual({ role: "user", content: "Please call submit_report now with the complete report." });
  });

  it("gives up after one reminder", async () => {
    const fetcher = vi.fn().mockResolvedValue(reply({ stop_reason: "end_turn", content: [{ type: "text", text: "no" }] }));
    await expect(runIdeaEngine(input, { env, fetcher })).rejects.toBeInstanceOf(IdeaEngineError);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("explains refusals, bad keys and rate limits", async () => {
    await expect(runIdeaEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ stop_reason: "refusal", content: [] })) })).rejects.toMatchObject({ status: 422 });
    await expect(runIdeaEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ error: {} }, 401)) })).rejects.toMatchObject({ message: expect.stringContaining("rejected") });
    await expect(runIdeaEngine(input, { env, fetcher: vi.fn().mockResolvedValue(reply({ error: {} }, 429)) })).rejects.toMatchObject({ status: 429 });
  });
});
