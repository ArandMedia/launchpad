import {
  IDEA_ENGINE_SYSTEM_PROMPT,
  SUBMIT_REPORT_TOOL,
  buildIdeaEngineUserPrompt,
  buildReport,
  type IdeaEngineInput,
  type IdeaEngineReport,
} from "./idea-engine";

// Talks to the Claude Messages API over HTTPS. Set ANTHROPIC_API_KEY in the
// Vercel project to turn the Idea Engine on; IDEA_ENGINE_MODEL is optional.

export const DEFAULT_IDEA_ENGINE_MODEL = "claude-sonnet-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_RESUMES = 4;
const DEEP_SEARCH_LIMIT = 6;

export class IdeaEngineError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
    this.name = "IdeaEngineError";
  }
}

export function ideaEngineConfig(env: Record<string, string | undefined> = process.env) {
  const apiKey = env.ANTHROPIC_API_KEY?.trim() || "";
  const model = env.IDEA_ENGINE_MODEL?.trim() || DEFAULT_IDEA_ENGINE_MODEL;
  return { apiKey, model, configured: Boolean(apiKey) };
}

type ContentBlock = { type: string; [key: string]: unknown };
type ApiMessage = { content: ContentBlock[]; stop_reason: string | null; model?: string; container?: { id?: string } | null };
type Fetcher = typeof fetch;

export type IdeaEngineResult = {
  report: IdeaEngineReport;
  model: string;
  searches: number;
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

export async function runIdeaEngine(
  input: IdeaEngineInput,
  options: { env?: Record<string, string | undefined>; fetcher?: Fetcher; signal?: AbortSignal } = {},
): Promise<IdeaEngineResult> {
  const config = ideaEngineConfig(options.env);
  if (!config.configured) {
    throw new IdeaEngineError("The Idea Engine needs an ANTHROPIC_API_KEY in the LaunchPAD Vercel project before it can run.", 503);
  }
  const fetcher = options.fetcher ?? fetch;
  const useFallbacks = config.model === DEFAULT_IDEA_ENGINE_MODEL;
  const tools: Array<Record<string, unknown>> = [SUBMIT_REPORT_TOOL];
  if (input.mode === "deep") tools.unshift({ type: "web_search_20260318", name: "web_search", max_uses: DEEP_SEARCH_LIMIT });

  const messages: Array<{ role: "user" | "assistant"; content: unknown }> = [
    { role: "user", content: buildIdeaEngineUserPrompt(input) },
  ];
  const seen: ContentBlock[] = [];
  let askedToSubmit = false;
  let servedBy = config.model;
  let containerId = "";

  for (let turn = 0; turn <= MAX_RESUMES + 1; turn += 1) {
    const message = await callApi(fetcher, config.apiKey, {
      model: config.model,
      max_tokens: 32000,
      system: IDEA_ENGINE_SYSTEM_PROMPT,
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      tools,
      tool_choice: { type: "auto" },
      messages,
      ...(containerId ? { container: containerId } : {}),
      ...(useFallbacks ? { fallbacks: "default" } : {}),
    }, useFallbacks, options.signal);

    if (message.model) servedBy = message.model;
    // Web search runs inside a server container; a resumed turn must reuse it.
    if (message.containerId) containerId = message.containerId;
    seen.push(...message.content);

    if (message.stop_reason === "refusal") {
      throw new IdeaEngineError("The model declined this request. Try describing the problem differently.", 422);
    }

    const submitted = message.content.find((block) => block.type === "tool_use" && block.name === SUBMIT_REPORT_TOOL.name);
    if (submitted) {
      return { report: buildReport(submitted.input, searchResultUrls(seen)), model: servedBy, searches: countSearches(seen) };
    }

    if (message.stop_reason === "max_tokens") {
      throw new IdeaEngineError("The report ran too long before it finished. Ask for fewer matches and run it again.");
    }

    messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason === "pause_turn") continue;
    if (askedToSubmit) break;
    askedToSubmit = true;
    messages.push({ role: "user", content: "Please call submit_report now with the complete report." });
  }

  throw new IdeaEngineError("The engine finished without a report. Please run it again.");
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
  } catch (caught) {
    if (signal?.aborted) throw new IdeaEngineError("The engine took too long. Try a quick run or fewer matches.", 504);
    throw new IdeaEngineError("LaunchPAD could not reach the model service. Please try again.");
  }
  const data = await response.json().catch(() => null) as (ApiMessage & { error?: { message?: string } }) | null;
  if (!response.ok || !data) {
    if (response.status === 401 || response.status === 403) throw new IdeaEngineError("The ANTHROPIC_API_KEY was rejected. Check the key in Vercel.", 502);
    if (response.status === 429) throw new IdeaEngineError("The model service is busy or the key hit its limit. Try again in a minute.", 429);
    throw new IdeaEngineError("The model service returned an error. Please try again.");
  }
  return {
    content: Array.isArray(data.content) ? data.content : [],
    stop_reason: data.stop_reason ?? null,
    model: data.model,
    containerId: typeof data.container?.id === "string" ? data.container.id : "",
  };
}
