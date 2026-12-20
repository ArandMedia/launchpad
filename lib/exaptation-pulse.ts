import type { ExaptationMatch } from "./exaptation-engine";
import { STORE_KEYS, type JsonStore } from "./exaptation-store";

// The pulse: a cheap daily listen to what people publicly ask for and complain
// about, so the engine knows which needs are rising before it spends money
// thinking about them.
//
// Daily: collect new posts from free public sources, then one small model call
// sorts them into themes (a need or frustration each). Weekly: compare this
// week's theme counts with last week's, keep the real shifts, and run the
// engine on the top few to pair each shift with an exaptation.
//
// Sources that need no account: Hacker News (Ask HN, via the free Algolia API)
// and Stack Exchange (money, parenting, workplace, home improvement, cooking,
// software recommendations, web apps). A free Stack Exchange key raises the
// daily request limit. Reddit, app-store reviews and search trends would add a
// lot, but each needs an account or paid access, so they're left off.

export const STACK_EXCHANGE_SITES = ["money", "parenting", "workplace", "diy", "cooking", "softwarerecs", "webapps"] as const;

export type Signal = { source: string; title: string; url: string };
export type Theme = { name: string; need: string; count: number; examples: { title: string; url: string }[] };
export type PulseDay = { day: string; collected: number; themes: Theme[]; costUsd: number };
export type Shift = { theme: string; need: string; thisWeek: number; lastWeek: number; examples: { title: string; url: string }[] };
export type DigestItem = Shift & { match: ExaptationMatch | null; subject: string };
export type Digest = { week: string; generatedAt: string; items: DigestItem[]; costUsd: number; note: string };
export type PulseIndex = { days: string[] };

export function pulseConfig(env: Record<string, string | undefined> = process.env) {
  return {
    enabled: env.EXAPTATION_PULSE_ENABLED === "true",
    model: env.EXAPTATION_PULSE_MODEL?.trim() || "claude-haiku-5-5",
    stackExchangeKey: env.STACKEXCHANGE_KEY?.trim() || "",
    cronSecret: env.CRON_SECRET?.trim() || "",
  };
}

const decode = (text: string) => text.replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export async function collectSignals(fetcher: typeof fetch, now: Date, stackExchangeKey = ""): Promise<{ signals: Signal[]; failed: string[] }> {
  const since = Math.floor(now.getTime() / 1000) - 24 * 60 * 60;
  const signals: Signal[] = [];
  const failed: string[] = [];
  const getJson = async (url: string) => {
    const response = await fetcher(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<any>;
  };

  try {
    const data = await getJson(`https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&numericFilters=created_at_i>${since}&hitsPerPage=100`);
    for (const hit of Array.isArray(data?.hits) ? data.hits : []) {
      if (typeof hit?.title === "string" && hit.objectID) {
        signals.push({ source: "Hacker News", title: decode(hit.title).slice(0, 200), url: `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}` });
      }
    }
  } catch {
    failed.push("Hacker News");
  }

  for (const site of STACK_EXCHANGE_SITES) {
    try {
      const key = stackExchangeKey ? `&key=${encodeURIComponent(stackExchangeKey)}` : "";
      const data = await getJson(`https://api.stackexchange.com/2.3/questions?order=desc&sort=creation&site=${site}&fromdate=${since}&pagesize=50${key}`);
      for (const item of Array.isArray(data?.items) ? data.items : []) {
        if (typeof item?.title === "string" && typeof item?.link === "string" && item.link.startsWith("https://")) {
          signals.push({ source: `Stack Exchange: ${site}`, title: decode(item.title).slice(0, 200), url: item.link });
        }
      }
    } catch {
      failed.push(`Stack Exchange: ${site}`);
    }
  }
  return { signals: signals.slice(0, 400), failed };
}

export const THEME_TOOL = {
  name: "submit_themes",
  description: "Group the posts into themes of human need or frustration.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["themes"],
    properties: {
      themes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "need", "postNumbers"],
          properties: {
            name: { type: "string", description: "A short, stable theme name. Reuse an existing name when it fits." },
            need: { type: "string", description: "The underlying need or frustration, in one sentence." },
            postNumbers: { type: "array", items: { type: "integer" } },
          },
        },
      },
    },
  },
} as const;

export const THEME_SYSTEM = "You sort public posts into themes of human need or frustration, for a tool that looks for existing solutions people could use. Ignore posts that are only news, jokes or self-promotion. Use short, stable theme names, and reuse the names you are given when a post fits one, so themes can be compared from week to week. Call submit_themes.";

export function themePrompt(signals: Signal[], knownThemes: string[]) {
  return [
    knownThemes.length ? `Theme names already in use: ${knownThemes.slice(0, 60).join("; ")}` : "No themes yet.",
    "",
    "Posts:",
    ...signals.map((signal, index) => `${index + 1}. [${signal.source}] ${signal.title}`),
  ].join("\n");
}

export function buildThemes(raw: unknown, signals: Signal[]): Theme[] {
  const themes = (raw && typeof raw === "object" && Array.isArray((raw as any).themes) ? (raw as any).themes : []) as any[];
  return themes.flatMap((theme): Theme[] => {
    const name = typeof theme?.name === "string" ? theme.name.trim().slice(0, 80) : "";
    if (!name) return [];
    const numbers: number[] = [...new Set<number>((Array.isArray(theme.postNumbers) ? theme.postNumbers : []).map(Number))]
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= signals.length);
    if (!numbers.length) return [];
    return [{
      name,
      need: typeof theme.need === "string" ? theme.need.trim().slice(0, 300) : "",
      count: numbers.length,
      examples: numbers.slice(0, 5).map((number) => ({ title: signals[number - 1].title, url: signals[number - 1].url })),
    }];
  }).sort((left, right) => right.count - left.count);
}

export const dayKey = (date: Date) => date.toISOString().slice(0, 10);

export function isoWeek(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const themeKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A shift is a theme that grew clearly this week: at least `minCount` posts and
// half again as many as last week (a brand-new theme needs one more post).
export function weeklyShifts(days: PulseDay[], now: Date, options = { minCount: 3, growth: 1.5, limit: 5 }): Shift[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const age = (day: string) => Math.floor((today - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  const totals = new Map<string, Shift>();
  for (const day of days) {
    const daysAgo = age(day.day);
    if (daysAgo < 0 || daysAgo >= 14) continue;
    for (const theme of day.themes) {
      const key = themeKey(theme.name);
      const entry = totals.get(key) ?? { theme: theme.name, need: theme.need, thisWeek: 0, lastWeek: 0, examples: [] };
      if (daysAgo < 7) {
        entry.thisWeek += theme.count;
        entry.examples = [...entry.examples, ...theme.examples].slice(0, 5);
        if (theme.need) entry.need = theme.need;
      } else {
        entry.lastWeek += theme.count;
      }
      totals.set(key, entry);
    }
  }
  return [...totals.values()]
    .filter((shift) => {
      if (shift.lastWeek === 0) return shift.thisWeek >= options.minCount + 1;
      return shift.thisWeek >= options.minCount && shift.thisWeek >= shift.lastWeek * options.growth;
    })
    .sort((left, right) => (right.thisWeek - right.lastWeek) - (left.thisWeek - left.lastWeek))
    .slice(0, options.limit);
}

export async function readPulseDays(store: JsonStore, limit = 14): Promise<PulseDay[]> {
  const index = (await store.read<PulseIndex>(STORE_KEYS.pulseIndex)) ?? { days: [] };
  const days = await Promise.all(index.days.slice(0, limit).map((day) => store.read<PulseDay>(STORE_KEYS.pulseDay(day))));
  return days.filter((day): day is PulseDay => Boolean(day));
}

export async function savePulseDay(store: JsonStore, day: PulseDay) {
  await store.write(STORE_KEYS.pulseDay(day.day), day);
  const index = (await store.read<PulseIndex>(STORE_KEYS.pulseIndex)) ?? { days: [] };
  const days = [day.day, ...index.days.filter((value) => value !== day.day)].sort().reverse().slice(0, 120);
  await store.write(STORE_KEYS.pulseIndex, { days });
}

export function shiftSubject(shift: Shift) {
  return `${shift.need || shift.theme} (a need that grew from ${shift.lastWeek} to ${shift.thisWeek} public posts this week)`;
}
