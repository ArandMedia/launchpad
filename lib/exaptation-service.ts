const randomUUID = () => globalThis.crypto.randomUUID();
import type { ExaptationInput, ExaptationMatch, ExaptationRun } from "./exaptation-engine";
import { callForTool, ExaptationEngineError, runExaptationEngine } from "./exaptation-engine-model";
import { budgetStatus, recordSpend, spendConfig, round } from "./exaptation-spend";
import { STORE_KEYS, type JsonStore } from "./exaptation-store";
import { lessonsFrom, parseTracked, upsertTracked, type TrackedTest } from "./exaptation-tracker";
import {
  handoffConfig, handoffLessons, mergeIntoQueue, newHandoffItem, qualifies, readHandoff, setStatus,
  type BriefExtras, type HandoffItem, type HandoffStatus,
} from "./exaptation-handoff";
import {
  EXPERIMENT_SYSTEM, EXPERIMENT_TOOL, buildExperiment, evaluateExperiment, experimentLesson, experimentPrompt, interestRate, readExperiments,
  type Experiment,
} from "./exaptation-experiments";
import {
  THEME_SYSTEM, THEME_TOOL, buildThemes, collectSignals, dayKey, isoWeek, pulseConfig, readPulseDays, savePulseDay, shiftSubject, themePrompt, weeklyShifts,
  type Digest, type DigestItem,
} from "./exaptation-pulse";
import { emptyTraits } from "./exaptation-engine";

// Server-side orchestration: every paid call goes through here so the monthly
// cap is checked first and the cost is recorded after.

type Env = Record<string, string | undefined>;
type Deps = { store: JsonStore; env?: Env; now?: () => Date; fetcher?: typeof fetch; signal?: AbortSignal };

const nowOf = (deps: Deps) => (deps.now ? deps.now() : new Date());

async function requireBudget(deps: Deps) {
  const status = await budgetStatus(deps.store, deps.env, nowOf(deps));
  if (!status.allowed) {
    throw new ExaptationEngineError(`This month's Exaptation Engine budget of $${status.monthlyCapUsd} is used up. It resets next month, or the cap can be raised in Vercel.`, 402);
  }
  return status;
}

// ---- Learning log -----------------------------------------------------------

export async function readLearning(store: JsonStore) {
  return parseTracked((await store.read<{ tests: unknown }>(STORE_KEYS.learning))?.tests);
}

export async function writeLearning(store: JsonStore, tests: TrackedTest[]) {
  await store.write(STORE_KEYS.learning, { tests: tests.slice(0, 1000) });
}

export async function saveTrackedTest(store: JsonStore, test: TrackedTest | { key: string; remove: true }) {
  const tests = await readLearning(store);
  const next = "remove" in test ? tests.filter((item) => item.key !== test.key) : upsertTracked(tests, test);
  await writeLearning(store, next);
  return next;
}

// ---- Runs -------------------------------------------------------------------

const BRIEF_TOOL = {
  name: "submit_brief_extras",
  description: "Fill in the business side of a hand-off brief.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["targetUsers", "principleFit", "businessModel", "softwareScope", "firstMilestone"],
    properties: {
      targetUsers: { type: "string", description: "Who would use and pay for it, specifically." },
      principleFit: { type: "string", description: "How it helps the people struggling the most and stays affordable." },
      businessModel: { type: "string", description: "How it would earn money while staying affordable for those who need it." },
      softwareScope: { type: "array", items: { type: "string" }, description: "The software pieces a first version needs." },
      firstMilestone: { type: "string", description: "The first thing to build and prove, in one sentence." },
    },
  },
} as const;

const BRIEF_SYSTEM = "You turn a validated exaptation into the business side of a short brief for ArandMedia, whose rule is to build for the people struggling the most, keep things affordable, and give people more resources. Be concrete and modest; this is a draft for the owner to review. Call submit_brief_extras.";

async function briefExtras(match: ExaptationMatch, subject: string, deps: Deps): Promise<{ extras?: BriefExtras; costUsd: number }> {
  try {
    const result = await callForTool({
      system: BRIEF_SYSTEM,
      prompt: [`Found while exploring: ${subject}`, `Existing thing: ${match.thing} (${match.sourceField}: ${match.sourceUse})`, `New use: ${match.targetField}: ${match.proposedUse}`, `Mechanism: ${match.mechanism}`, `Demand: ${match.demandSignal}`, `Who it helps: ${match.whoItHelps}`].join("\n"),
      tool: BRIEF_TOOL,
      effort: "low",
    }, { env: deps.env, fetcher: deps.fetcher, signal: deps.signal });
    const raw = (result.input ?? {}) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 1200) : "");
    return {
      costUsd: result.costUsd,
      extras: {
        targetUsers: text(raw.targetUsers),
        principleFit: text(raw.principleFit),
        businessModel: text(raw.businessModel),
        softwareScope: Array.isArray(raw.softwareScope) ? raw.softwareScope.map(text).filter(Boolean).slice(0, 10) : [],
        firstMilestone: text(raw.firstMilestone),
      },
    };
  } catch {
    return { costUsd: 0 };
  }
}

// Promotes the strongest finds of a run into the hand-off queue.
export async function promoteFinds(
  args: { matches: ExaptationMatch[]; subject: string; framingSummary: string; whoStrugglesMost: string; source: HandoffItem["source"]; force?: boolean; experiment?: HandoffItem["experiment"] },
  deps: Deps,
) {
  const config = handoffConfig(deps.env);
  const chosen = (args.force ? args.matches : args.matches.filter((match) => qualifies(match, config))).slice(0, 2);
  if (!chosen.length) return { added: [] as HandoffItem[], costUsd: 0 };
  let costUsd = 0;
  const items: HandoffItem[] = [];
  for (const match of chosen) {
    const budget = await budgetStatus(deps.store, deps.env, nowOf(deps));
    const { extras, costUsd: spent } = budget.allowed ? await briefExtras(match, args.subject, deps) : { extras: undefined, costUsd: 0 };
    costUsd += spent;
    items.push(newHandoffItem({ id: randomUUID(), now: nowOf(deps), source: args.source, subject: args.subject, framingSummary: args.framingSummary, whoStrugglesMost: args.whoStrugglesMost, match, extras, experiment: args.experiment }));
  }
  const { doc, added } = mergeIntoQueue(await readHandoff(deps.store), items);
  await deps.store.write(STORE_KEYS.handoff, doc);
  await recordSpend(deps.store, "hand-off brief", costUsd, nowOf(deps));
  return { added, costUsd };
}

export async function runAndRecord(input: ExaptationInput, deps: Deps): Promise<ExaptationRun & { handoffAdded: number }> {
  await requireBudget(deps);
  const { runCapUsd } = spendConfig(deps.env);
  const lessons = lessonsFrom(await readLearning(deps.store));
  const withLessons = { ...input, lessons: lessons.length ? lessons : input.lessons };
  const result = await runExaptationEngine(withLessons, { env: deps.env, fetcher: deps.fetcher, signal: deps.signal, runCapUsd });
  await recordSpend(deps.store, `run: ${input.subject.slice(0, 60)}`, result.costUsd, nowOf(deps));
  const promoted = await promoteFinds({
    matches: result.report.matches,
    subject: input.subject,
    framingSummary: result.report.framing.summary,
    whoStrugglesMost: result.report.framing.whoStrugglesMost,
    source: "run",
  }, deps);
  return {
    id: randomUUID(),
    createdAt: nowOf(deps).toISOString(),
    input: withLessons,
    report: result.report,
    model: result.model,
    searches: result.searches,
    costUsd: round(result.costUsd + promoted.costUsd),
    capped: result.capped,
    handoffAdded: promoted.added.length,
  };
}

// ---- Experiments ------------------------------------------------------------

export async function draftExperiment(args: { subject: string; match: ExaptationMatch }, deps: Deps) {
  await requireBudget(deps);
  const result = await callForTool({ system: EXPERIMENT_SYSTEM, prompt: experimentPrompt(args.subject, args.match), tool: EXPERIMENT_TOOL, effort: "low" }, { env: deps.env, fetcher: deps.fetcher, signal: deps.signal });
  await recordSpend(deps.store, "experiment draft", result.costUsd, nowOf(deps));
  const experiment = buildExperiment(result.input, { id: randomUUID().replace(/-/g, ""), now: nowOf(deps), subject: args.subject, match: args.match });
  const doc = await readExperiments(deps.store);
  await deps.store.write(STORE_KEYS.experiments, { experiments: [experiment, ...doc.experiments].slice(0, 100) });
  return experiment;
}

export async function changeExperiment(id: string, action: "approve" | "end" | "delete", deps: Deps) {
  const doc = await readExperiments(deps.store);
  const experiment = doc.experiments.find((item) => item.id === id);
  if (!experiment) throw new ExaptationEngineError("That experiment wasn't found.", 404);
  if (action === "delete") {
    await deps.store.write(STORE_KEYS.experiments, { experiments: doc.experiments.filter((item) => item.id !== id) });
    return null;
  }
  let updated: Experiment = experiment;
  if (action === "approve" && experiment.status === "draft") updated = { ...experiment, status: "live", approvedAt: nowOf(deps).toISOString() };
  if (action === "end" && experiment.status === "live") {
    const ended = { ...experiment, status: "ended" as const, endedAt: nowOf(deps).toISOString() };
    updated = { ...ended, outcome: evaluateExperiment(ended) };
    await writeLearning(deps.store, experimentLesson(await readLearning(deps.store), updated));
    if (updated.outcome === "passed") {
      await promoteFinds({
        matches: [updated.match], subject: updated.subject, framingSummary: "", whoStrugglesMost: "", source: "experiment", force: true,
        experiment: { views: updated.views, interested: updated.interested, ratePct: interestRate(updated), outcome: updated.outcome },
      }, deps);
    }
  }
  await deps.store.write(STORE_KEYS.experiments, { experiments: doc.experiments.map((item) => (item.id === id ? updated : item)) });
  return updated;
}

// Public page counters. Only live (approved) experiments count anything.
export async function countExperiment(slug: string, kind: "view" | "interested", store: JsonStore) {
  const doc = await readExperiments(store);
  const experiment = doc.experiments.find((item) => item.slug === slug && item.status === "live");
  if (!experiment) return null;
  const updated = kind === "view" ? { ...experiment, views: experiment.views + 1 } : { ...experiment, interested: experiment.interested + 1 };
  await store.write(STORE_KEYS.experiments, { experiments: doc.experiments.map((item) => (item.id === experiment.id ? updated : item)) });
  return updated;
}

// ---- Hand-off ---------------------------------------------------------------

export async function changeHandoff(ids: string[], status: HandoffStatus, deps: Deps, note?: string) {
  const { doc, changed } = setStatus(await readHandoff(deps.store), ids, status, nowOf(deps), note);
  await deps.store.write(STORE_KEYS.handoff, doc);
  if (status === "worked" || status === "flopped") {
    await writeLearning(deps.store, handoffLessons(await readLearning(deps.store), changed));
  }
  return changed;
}

// ---- Pulse ------------------------------------------------------------------

export async function pulseDaily(deps: Deps) {
  const config = pulseConfig(deps.env);
  const now = nowOf(deps);
  await requireBudget(deps);
  const { signals, failed } = await collectSignals(deps.fetcher ?? fetch, now, config.stackExchangeKey);
  if (!signals.length) return { day: dayKey(now), collected: 0, themes: [], costUsd: 0, failed };
  const known = [...new Set((await readPulseDays(deps.store, 14)).flatMap((day) => day.themes.map((theme) => theme.name)))];
  const result = await callForTool({ system: THEME_SYSTEM, prompt: themePrompt(signals, known), tool: THEME_TOOL, model: config.model, effort: "low" }, { env: deps.env, fetcher: deps.fetcher, signal: deps.signal });
  await recordSpend(deps.store, "pulse: daily listen", result.costUsd, now);
  const day = { day: dayKey(now), collected: signals.length, themes: buildThemes(result.input, signals), costUsd: round(result.costUsd) };
  await savePulseDay(deps.store, day);
  return { ...day, failed };
}

export async function pulseWeekly(deps: Deps): Promise<Digest> {
  const now = nowOf(deps);
  const shifts = weeklyShifts(await readPulseDays(deps.store, 14), now).slice(0, 3);
  let costUsd = 0;
  const items: DigestItem[] = [];
  for (const shift of shifts) {
    const subject = shiftSubject(shift);
    let match: ExaptationMatch | null = null;
    const budget = await budgetStatus(deps.store, deps.env, now);
    if (budget.allowed) {
      try {
        const run = await runAndRecord({ start: "problem", subject, who: "", constraints: "", mode: "quick", focus: "software", matchCount: 3, knownTraits: emptyTraits(), lessons: [] }, deps);
        costUsd += run.costUsd ?? 0;
        match = run.report.matches[0] ?? null;
      } catch {
        match = null;
      }
    }
    items.push({ ...shift, subject, match });
  }
  const digest: Digest = {
    week: isoWeek(now),
    generatedAt: now.toISOString(),
    items,
    costUsd: round(costUsd),
    note: shifts.length ? "" : "No theme grew enough this week to count as a real shift.",
  };
  await deps.store.write(STORE_KEYS.digest, digest);
  return digest;
}
