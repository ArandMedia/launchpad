import { describe, expect, it, vi } from "vitest";
import { parseExaptationInput } from "./exaptation-engine";
import { memoryStore, STORE_KEYS } from "./exaptation-store";
import { recordSpend } from "./exaptation-spend";
import { changeExperiment, changeHandoff, countExperiment, draftExperiment, pulseDaily, readLearning, runAndRecord } from "./exaptation-service";
import { readHandoff } from "./exaptation-handoff";

const env = { ANTHROPIC_API_KEY: "k", EXAPTATION_MONTHLY_CAP_USD: "10" };
const now = () => new Date("2026-12-20T12:00:00Z");
const usage = { input_tokens: 10_000, output_tokens: 1_000 };
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const tool = (name: string, input: unknown) => reply({ stop_reason: "tool_use", usage, model: "claude-sonnet-5-5", content: [{ type: "tool_use", id: `t-${name}`, name, input }] });

const strongMatch = {
  thing: "Battlefield triage", thingKind: "method", sourceField: "Military medicine", sourceUse: "Sort the wounded", targetField: "Tenant help desks",
  proposedUse: "Sort repairs by danger", buildType: "software", origin: "trait", traitsUsed: [], mechanism: "Same rule", transferType: "adaptation",
  quantitative: "", demandSignal: "", consensus: "", risks: [], whoItHelps: "Renters",
  evidence: [{ kind: "study", claim: "a", sourceTitle: "A", url: "https://a.example/1" }, { kind: "study", claim: "b", sourceTitle: "B", url: "https://b.example/2" }],
  scores: { fit: 5, evidence: 5, demand: 5, affordability: 5, ease: 5, reach: 5, software: 5, risk: 0 },
  cheapTest: { hypothesis: "h", steps: [], costUsd: 10, days: 3, successSignal: "s", stopSignal: "t" },
};

function engineFetcher(searchUrls: string[]) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const toolName = body.tools.at(-1)?.name;
    if (toolName === "submit_brief_extras") return tool("submit_brief_extras", { targetUsers: "Renters", principleFit: "Free for tenants", businessModel: "Landlord plan", softwareScope: ["Form"], firstMilestone: "One building" });
    if (toolName === "submit_experiment") return tool("submit_experiment", { headline: "Repairs sorted", subhead: "", bullets: [], cta: "I'd use this", question: "?", postDraft: "", visitorsNeeded: 20, interestRatePct: 10, days: 7 });
    const text = JSON.stringify(body.messages.at(-1));
    if (text.includes("Pass 3")) {
      return reply({ stop_reason: "tool_use", usage, content: [
        { type: "web_search_tool_result", tool_use_id: "s", content: searchUrls.map((url) => ({ type: "web_search_result", url })) },
        { type: "tool_use", id: "t-r", name: "submit_report", input: { matches: [strongMatch], rejected: [], openQuestions: [] } },
      ] });
    }
    if (text.includes("Pass 2")) return tool("submit_candidates", { candidates: [] });
    return tool("submit_breakdown", { summary: "Triage", traits: { uses: [], positives: [], negatives: [], attributes: [] }, tree: [], functions: [], tension: "", idealResult: "", whoStrugglesMost: "Renters" });
  });
}

const input = (() => {
  const parsed = parseExaptationInput({ start: "thing", subject: "Battlefield triage", mode: "deep" });
  if (!parsed.ok) throw new Error("bad input");
  return parsed.input;
})();

describe("runAndRecord", () => {
  it("records spend, uses stored lessons and promotes strong finds with a full brief", async () => {
    const store = memoryStore({ [STORE_KEYS.learning]: { tests: [{ key: "x", runId: "r", thing: "Kanban", targetField: "Clinics", confidence: 70, priority: 70, outcome: "passed", note: "", updatedAt: "2026-12-01T00:00:00Z" }] } });
    const fetcher = engineFetcher(["https://a.example/1", "https://b.example/2"]);
    const run = await runAndRecord(input, { store, env, now, fetcher: fetcher as unknown as typeof fetch });
    expect(run.input.lessons[0]).toMatchObject({ thing: "Kanban", outcome: "passed" });
    expect(JSON.stringify(JSON.parse(String(fetcher.mock.calls[0][1].body)).messages[0])).toContain("PASSED: Kanban");
    expect(run.report.matches[0].confidence).toBe(100);
    expect(run.handoffAdded).toBe(1);
    const queue = await readHandoff(store);
    expect(queue.items[0].brief).toContain("Landlord plan");
    expect((store.data["exaptation/ledger-2026-12.json"] as any).spentUsd).toBeGreaterThan(0);
  });

  it("refuses to run once the monthly cap is used", async () => {
    const store = memoryStore();
    await recordSpend(store, "earlier", 10, now());
    await expect(runAndRecord(input, { store, env, now, fetcher: vi.fn() as unknown as typeof fetch })).rejects.toMatchObject({ status: 402 });
  });

  it("learns from hand-off outcomes", async () => {
    const store = memoryStore();
    await runAndRecord(input, { store, env, now, fetcher: engineFetcher(["https://a.example/1", "https://b.example/2"]) as unknown as typeof fetch });
    const [item] = (await readHandoff(store)).items;
    await changeHandoff([item.id], "flopped", { store, env, now }, "Nobody paid");
    expect((await readLearning(store))[0]).toMatchObject({ source: "handoff", outcome: "failed", note: "Nobody paid" });
  });
});

describe("experiments", () => {
  it("stay private until approved, count only while live, and teach when ended", async () => {
    const store = memoryStore();
    const fetcher = engineFetcher([]) as unknown as typeof fetch;
    const [match] = (await runAndRecord({ ...input, mode: "quick" }, { store, env, now, fetcher })).report.matches;
    const draft = await draftExperiment({ subject: "s", match }, { store, env, now, fetcher });
    expect(await countExperiment(draft.slug, "view", store)).toBeNull();
    await changeExperiment(draft.id, "approve", { store, env, now });
    for (let index = 0; index < 25; index += 1) await countExperiment(draft.slug, "view", store);
    for (let index = 0; index < 5; index += 1) await countExperiment(draft.slug, "interested", store);
    const ended = await changeExperiment(draft.id, "end", { store, env, now, fetcher });
    expect(ended).toMatchObject({ status: "ended", outcome: "passed", views: 25, interested: 5 });
    expect(await countExperiment(draft.slug, "view", store)).toBeNull();
    expect((await readLearning(store))[0]).toMatchObject({ source: "experiment", outcome: "passed" });
    expect((await readHandoff(store)).items.some((item) => item.source === "experiment" || item.source === "run")).toBe(true);
  });
});

describe("pulse", () => {
  it("collects free public posts, sorts them into themes and saves the day", async () => {
    const store = memoryStore();
    const fetcher = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.startsWith("https://hn.algolia.com/")) return reply({ hits: [{ title: "Ask HN: Is there a tool to split rent?", objectID: "1" }] });
      if (url.startsWith("https://api.stackexchange.com/")) return reply({ items: url.includes("site=money") ? [{ title: "How do I budget on irregular income?", link: "https://money.stackexchange.com/q/1" }] : [] });
      return tool("submit_themes", { themes: [{ name: "Irregular income", need: "Budget with uneven pay", postNumbers: [2] }] });
    });
    const day = await pulseDaily({ store, env, now, fetcher: fetcher as unknown as typeof fetch });
    expect(day.collected).toBe(2);
    expect(day.themes[0]).toMatchObject({ name: "Irregular income", count: 1 });
    expect(store.data[STORE_KEYS.pulseIndex]).toEqual({ days: ["2026-12-20"] });
    const classify = JSON.parse(String(fetcher.mock.calls.at(-1)![1]!.body));
    expect(classify.model).toBe("claude-haiku-5-5");
  });
});
