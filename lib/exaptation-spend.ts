import { STORE_KEYS, type JsonStore } from "./exaptation-store";

// Spend tracking and caps. Every model call reports its token use; this turns
// it into dollars, keeps a running total for the month, and refuses new work
// once the monthly cap is reached. A per-run cap makes a single run skip web
// search in later passes once it gets expensive.
//
// The hard guarantee is the spend limit on the API key itself, set in the
// Claude Console; this cap keeps LaunchPAD well under it.

// US dollars per million tokens, and per web search.
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};
const UNKNOWN_MODEL_PRICE = { input: 5, output: 25 };
export const WEB_SEARCH_USD = 0.01;

export type Usage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  server_tool_use?: { web_search_requests?: number };
};

const n = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function usageCost(model: string, usage: Usage | null | undefined) {
  if (!usage) return 0;
  const price = PRICES[model] ?? UNKNOWN_MODEL_PRICE;
  const tokens =
    n(usage.input_tokens) * price.input +
    n(usage.cache_creation_input_tokens) * price.input * 1.25 +
    n(usage.cache_read_input_tokens) * price.input * 0.1 +
    n(usage.output_tokens) * price.output;
  return tokens / 1_000_000 + n(usage.server_tool_use?.web_search_requests) * WEB_SEARCH_USD;
}

export function spendConfig(env: Record<string, string | undefined> = process.env) {
  const number = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    runCapUsd: number(env.EXAPTATION_RUN_CAP_USD, 1.5),
    monthlyCapUsd: number(env.EXAPTATION_MONTHLY_CAP_USD, 40),
  };
}

export const monthKey = (date: Date) => date.toISOString().slice(0, 7);

export type Ledger = { month: string; spentUsd: number; entries: { at: string; kind: string; usd: number }[] };

export async function readLedger(store: JsonStore, now = new Date()): Promise<Ledger> {
  const month = monthKey(now);
  return (await store.read<Ledger>(STORE_KEYS.ledger(month))) ?? { month, spentUsd: 0, entries: [] };
}

export async function budgetStatus(store: JsonStore, env: Record<string, string | undefined> = process.env, now = new Date()) {
  const { monthlyCapUsd, runCapUsd } = spendConfig(env);
  const ledger = await readLedger(store, now);
  const remainingUsd = Math.max(0, monthlyCapUsd - ledger.spentUsd);
  return { month: ledger.month, spentUsd: round(ledger.spentUsd), monthlyCapUsd, runCapUsd, remainingUsd: round(remainingUsd), allowed: remainingUsd > 0 };
}

export async function recordSpend(store: JsonStore, kind: string, usd: number, now = new Date()) {
  if (!(usd > 0)) return;
  const ledger = await readLedger(store, now);
  ledger.spentUsd += usd;
  ledger.entries = [{ at: now.toISOString(), kind, usd: round(usd) }, ...ledger.entries].slice(0, 500);
  await store.write(STORE_KEYS.ledger(ledger.month), ledger);
}

export const round = (usd: number) => Math.round(usd * 10000) / 10000;
