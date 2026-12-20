import {
  BREAKDOWN_TOOL_NAME,
  CANDIDATES_TOOL_NAME,
  EXAPTATION_SYSTEM_PROMPT,
  EXAPTATION_TOOLS,
  REPORT_TOOL_NAME,
  buildBreakdownPrompt,
  buildCritiquePrompt,
  buildReport,
  buildSearchPrompt,
  type ExaptationInput,
  type ExaptationReport,
} from "./exaptation-engine";
import { usageCost, type Usage } from "./exaptation-spend";

// Talks to the Claude Messages API over HTTPS. Set ANTHROPIC_API_KEY in the
// Vercel project to turn the Exaptation Engine on; EXAPTATION_ENGINE_MODEL is
// optional.

export const DEFAULT_EXAPTATION_MODEL = "claude-sonnet-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_RESUMES = 4;
const SEARCHES_PER_REQUEST = 4;

export class ExaptationEngineError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
    this.name = "ExaptationEngineError";
  }
}

export function exaptationEngineConfig(env: Record<string, string | undefined> = process.env) {
  const apiKey = env.ANTHROPIC_API_KEY?.trim() || "";
  const model = env.EXAPTATION_ENGINE_MODEL?.trim() || DEFAULT_EXAPTATION_MODEL;
  return { apiKey, model, configured: Boolean(apiKey) };
}

export type ContentBlock = { type: string; [key: string]: unknown };
type ApiMessage = { content: ContentBlock[]; stop_reason: string | null; model?: string; container?: { id?: string } | null; usage?: Usage };
type Fetcher = typeof fetch;
type Message = { role: "user" | "assistant"; content: unknown };

export type ExaptationEngineResult = {
  report: ExaptationReport;
  model: string;
  searches: number;
  costUsd: number;
  capped: boolean;
};

// Collect every URL the live web search returned during the run, so evidence
// can be marked as found in a real source rather than recalled from memory.
export function searchResultUrls(blocks: ContentBlock[]) {
  const urls: string[] = [];
  for (const block of blocks) {
    if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) continue;
    for (const result of block.content as Array<Record<string, unknown>>) {
      if (result?.type === "web_search_result" && typeof result.url === "string") urls.push(result.url);
    }
  }
  return urls;
}

export function countSearches(blocks: ContentBlock[]) {
  return blocks.filter((block) => block.type === "server_tool_use" && block.name === "web_search").length;
}

type Conversation = {
  apiKey: string;
  model: string;
  system: string;
  tools: Array<Record<string, unknown>>;
  messages: Message[];
  seen: ContentBlock[];
  costUsd: number;
  servedBy: string;
  containerId: string;
  fetcher: Fetcher;
  signal?: AbortSignal;
  effort: "low" | "medium" | "high";
};

// Sends the conversation until the model calls the expected tool, resuming
// paused turns and nudging once if it answers in plain text instead.
async function untilTool(conversation: Conversation, toolName: string, allowSearch: boolean) {
  let nudged = false;
  for (let turn = 0; turn <= MAX_RESUMES + 1; turn += 1) {
    const useFallbacks = conversation.model === DEFAULT_EXAPTATION_MODEL;
    const message = await callApi(conversation.fetcher, conversation.apiKey, {
      model: conversation.model,
      max_tokens: 32000,
      system: conversation.system,
      thinking: { type: "adaptive" },
      output_config: { effort: conversation.effort },
      // The tool list stays the same in every pass so the conversation only
      // ever grows at the end; each pass's prompt says whether to search.
      tools: conversation.tools,
      tool_choice: { type: "auto" },
      messages: conversation.messages,
      ...(conversation.containerId ? { container: conversation.containerId } : {}),
      ...(useFallbacks ? { fallbacks: "default" } : {}),
    }, useFallbacks, conversation.signal);

    if (message.model) conversation.servedBy = message.model;
    if (message.containerId) conversation.containerId = message.containerId;
    conversation.costUsd += usageCost(conversation.servedBy, message.usage);
    conversation.seen.push(...message.content);

    if (message.stop_reason === "refusal") {
      throw new ExaptationEngineError("The model declined this request. Try wording it differently.", 422);
    }
    const call = message.content.find((block) => block.type === "tool_use" && block.name === toolName);
    if (call) {
      conversation.messages.push({ role: "assistant", content: message.content });
      return call;
    }
    if (message.stop_reason === "max_tokens") {
      throw new ExaptationEngineError("The engine ran out of room before it finished. Ask for fewer results and run it again.");
    }
    conversation.messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason === "pause_turn") continue;
    if (nudged) break;
    nudged = true;
    // A call to the wrong tool still needs a result before the next message.
    const stray = message.content.filter((block) => block.type === "tool_use");
    conversation.messages.push({
      role: "user",
      content: [
        ...stray.map((block) => ({ type: "tool_result", tool_use_id: block.id, content: "Not this tool yet." })),
        { type: "text", text: `Please call ${toolName} now.${allowSearch ? "" : " Do not search the web."}` },
      ],
    });
  }
  throw new ExaptationEngineError("The engine finished without a result. Please run it again.");
}

function nextPass(conversation: Conversation, call: ContentBlock, prompt: string) {
  conversation.messages.push({
    role: "user",
    content: [
      { type: "tool_result", tool_use_id: call.id, content: "Received." },
      { type: "text", text: prompt },
    ],
  });
}

export async function runExaptationEngine(
  input: ExaptationInput,
  options: { env?: Record<string, string | undefined>; fetcher?: Fetcher; signal?: AbortSignal; runCapUsd?: number } = {},
): Promise<ExaptationEngineResult> {
  const config = exaptationEngineConfig(options.env);
  if (!config.configured) {
    throw new ExaptationEngineError("The Exaptation Engine needs an ANTHROPIC_API_KEY in the LaunchPAD Vercel project before it can run.", 503);
  }
  const runCap = options.runCapUsd ?? Number.POSITIVE_INFINITY;
  const deep = input.mode === "deep";
  const tools: Array<Record<string, unknown>> = [...EXAPTATION_TOOLS];
  if (deep) tools.unshift({ type: "web_search_20260318", name: "web_search", max_uses: SEARCHES_PER_REQUEST });

  const conversation: Conversation = {
    apiKey: config.apiKey,
    model: config.model,
    system: EXAPTATION_SYSTEM_PROMPT,
    tools,
    messages: [{ role: "user", content: buildBreakdownPrompt(input) }],
    seen: [],
    costUsd: 0,
    servedBy: config.model,
    containerId: "",
    fetcher: options.fetcher ?? fetch,
    signal: options.signal,
    effort: "high",
  };

  let capped = false;
  const breakdown = await untilTool(conversation, BREAKDOWN_TOOL_NAME, false);

  // Once half the run budget is gone, later passes skip web search.
  const searchInSearchPass = deep && conversation.costUsd < runCap / 2;
  capped ||= deep && !searchInSearchPass;
  nextPass(conversation, breakdown, buildSearchPrompt(input, searchInSearchPass));
  const candidates = await untilTool(conversation, CANDIDATES_TOOL_NAME, searchInSearchPass);

  const searchInCritique = deep && conversation.costUsd < runCap * 0.75;
  capped ||= deep && !searchInCritique;
  nextPass(conversation, candidates, buildCritiquePrompt(input, searchInCritique));
  const report = await untilTool(conversation, REPORT_TOOL_NAME, searchInCritique);

  return {
    report: buildReport(breakdown.input, report.input, searchResultUrls(conversation.seen), input.focus),
    model: conversation.servedBy,
    searches: countSearches(conversation.seen),
    costUsd: conversation.costUsd,
    capped,
  };
}

// A single structured call, used for small jobs like sorting pulse signals or
// drafting an experiment. Returns the tool input and what it cost.
export async function callForTool(
  args: { system: string; prompt: string; tool: Record<string, unknown> & { name: string }; model?: string; effort?: "low" | "medium" | "high" },
  options: { env?: Record<string, string | undefined>; fetcher?: Fetcher; signal?: AbortSignal } = {},
) {
  const config = exaptationEngineConfig(options.env);
  if (!config.configured) throw new ExaptationEngineError("An ANTHROPIC_API_KEY is needed first.", 503);
  const model = args.model || config.model;
  const conversation: Conversation = {
    apiKey: config.apiKey,
    model,
    system: args.system,
    tools: [args.tool],
    messages: [{ role: "user", content: args.prompt }],
    seen: [],
    costUsd: 0,
    servedBy: model,
    containerId: "",
    fetcher: options.fetcher ?? fetch,
    signal: options.signal,
    effort: args.effort ?? "medium",
  };
  const call = await untilTool(conversation, args.tool.name, false);
  return { input: call.input, costUsd: conversation.costUsd, model: conversation.servedBy };
}

async function callApi(fetcher: Fetcher, apiKey: string, body: Record<string, unknown>, withFallbacks: boolean, signal?: AbortSignal) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": API_VERSION,
  };
  if (withFallbacks) headers["anthropic-beta"] = FALLBACK_BETA;

  let response: Response;
  try {
    response = await fetcher(API_URL, { method: "POST", headers, body: JSON.stringify(body), signal });
  } catch {
    if (signal?.aborted) throw new ExaptationEngineError("The engine took too long. Try a quick run or fewer results.", 504);
    throw new ExaptationEngineError("LaunchPAD could not reach the model service. Please try again.");
  }
  const data = await response.json().catch(() => null) as (ApiMessage & { error?: { message?: string } }) | null;
  if (!response.ok || !data) {
    if (response.status === 401 || response.status === 403) throw new ExaptationEngineError("The ANTHROPIC_API_KEY was rejected. Check the key in Vercel.", 502);
    if (response.status === 429) throw new ExaptationEngineError("The model service is busy or the key hit its limit. Try again in a minute.", 429);
    throw new ExaptationEngineError("The model service returned an error. Please try again.");
  }
  return {
    content: Array.isArray(data.content) ? data.content : [],
    stop_reason: data.stop_reason ?? null,
    model: data.model,
    usage: data.usage,
    containerId: typeof data.container?.id === "string" ? data.container.id : "",
  };
}
