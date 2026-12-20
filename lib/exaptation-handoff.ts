import type { ExaptationMatch } from "./exaptation-engine";
import { STORE_KEYS, type JsonStore } from "./exaptation-store";
import { upsertTracked, type TrackedTest } from "./exaptation-tracker";

// The hand-off queue. When a find scores above the high-potential threshold,
// it is saved here with a complete, self-contained brief, so an outside agent
// can pick it up and draft a brand, a business plan and the software for
// review. Nothing here is built or published automatically.

export const HANDOFF_STATUSES = ["queued", "picked_up", "worked", "flopped", "dropped"] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];

export type BriefExtras = {
  targetUsers: string;
  principleFit: string;
  businessModel: string;
  softwareScope: string[];
  firstMilestone: string;
};

export type HandoffItem = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: HandoffStatus;
  source: "run" | "pulse" | "experiment" | "manual";
  subject: string;
  framingSummary: string;
  whoStrugglesMost: string;
  match: ExaptationMatch;
  experiment?: { views: number; interested: number; ratePct: number; outcome: string };
  extras?: BriefExtras;
  outcomeNote?: string;
  brief: string;
};

export type HandoffDoc = { items: HandoffItem[] };

export function handoffConfig(env: Record<string, string | undefined> = process.env) {
  const number = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : fallback;
  };
  return {
    minPriority: number(env.EXAPTATION_HANDOFF_MIN_PRIORITY, 70),
    minConfidence: number(env.EXAPTATION_HANDOFF_MIN_CONFIDENCE, 60),
    token: env.EXAPTATION_HANDOFF_TOKEN?.trim() || "",
  };
}

export const handoffKey = (match: Pick<ExaptationMatch, "thing" | "targetField">) =>
  `${match.thing}|${match.targetField}`.toLowerCase().replace(/[^a-z0-9|]+/g, " ").trim();

export function qualifies(match: ExaptationMatch, config: { minPriority: number; minConfidence: number }) {
  return match.priority >= config.minPriority && match.confidence >= config.minConfidence;
}

export async function readHandoff(store: JsonStore): Promise<HandoffDoc> {
  return (await store.read<HandoffDoc>(STORE_KEYS.handoff)) ?? { items: [] };
}

export function briefMarkdown(item: Omit<HandoffItem, "brief">) {
  const { match, extras, experiment } = item;
  const lines = [
    `# Hand-off brief: ${match.thing} for ${match.targetField}`,
    "",
    `Found ${item.createdAt.slice(0, 10)} by the LaunchPAD Exaptation Engine (${item.source}). Status: ${item.status}.`,
    "",
    "## The exaptation",
    `- **Used here:** ${match.sourceField}: ${match.sourceUse}`,
    `- **Would work here:** ${match.targetField}: ${match.proposedUse}`,
    `- **Why it transfers:** ${match.mechanism}`,
    match.traitsUsed.length ? `- **Traits it relies on:** ${match.traitsUsed.join("; ")}` : "",
    `- **Build type:** ${match.buildType}`,
    `- **Scores:** priority ${match.priority}, confidence ${match.confidence}; fit ${match.scores.fit}, evidence ${match.scores.evidence}, demand ${match.scores.demand}, affordability ${match.scores.affordability}, ease ${match.scores.ease}, reach ${match.scores.reach}, software ${match.scores.software}, risk ${match.scores.risk} (each out of 5)`,
    "",
    "## The math",
    match.quantitative || "Not given.",
    "",
    "## Demand",
    match.demandSignal || "Not given.",
    "",
    "## Evidence",
    ...(match.evidence.length
      ? match.evidence.map((entry) => `- ${entry.claim} (${entry.url ? `${entry.sourceTitle || "source"}: ${entry.url}` : entry.sourceTitle || "general knowledge"}${entry.verified ? ", found in live search" : ", not checked"})`)
      : ["- None given."]),
    match.consensus ? `\nConsensus: ${match.consensus}` : "",
    "",
    "## Experiment results",
    experiment
      ? `${experiment.views} visitors, ${experiment.interested} said they'd use it (${experiment.ratePct}%). Outcome: ${experiment.outcome}.`
      : "No experiment run yet.",
    "",
    "## Who it's for",
    extras?.targetUsers || match.whoItHelps || item.whoStrugglesMost || "Not given.",
    "",
    "## Why it fits ArandMedia's principle",
    "Build for the people struggling the most; keep it affordable; give people more resources.",
    extras?.principleFit || `Affordability ${match.scores.affordability}/5 and reach ${match.scores.reach}/5. ${match.whoItHelps}`,
    "",
    "## Suggested business model",
    extras?.businessModel || "To be drafted.",
    "",
    "## Software scope",
    ...(extras?.softwareScope?.length ? extras.softwareScope.map((part) => `- ${part}`) : ["- To be drafted."]),
    "",
    "## First milestone",
    extras?.firstMilestone || match.cheapTest.hypothesis,
    "",
    "## Risks",
    ...(match.risks.length ? match.risks.map((risk) => `- ${risk}`) : ["- None given."]),
    "",
    "## Cheap test",
    `${match.cheapTest.hypothesis} About $${match.cheapTest.costUsd} and ${match.cheapTest.days} days.`,
    ...match.cheapTest.steps.map((step, index) => `${index + 1}. ${step}`),
    `Keep going if: ${match.cheapTest.successSignal}`,
    `Stop if: ${match.cheapTest.stopSignal}`,
    "",
    "Everything above is a draft for review. Nothing should be published, purchased or sent without the owner's approval.",
  ];
  return lines.filter((line) => line !== "").join("\n").replace(/\n## /g, "\n\n## ") + "\n";
}

export function newHandoffItem(args: {
  id: string;
  now: Date;
  source: HandoffItem["source"];
  subject: string;
  framingSummary: string;
  whoStrugglesMost: string;
  match: ExaptationMatch;
  extras?: BriefExtras;
  experiment?: HandoffItem["experiment"];
}): HandoffItem {
  const base: Omit<HandoffItem, "brief"> = {
    id: args.id,
    createdAt: args.now.toISOString(),
    updatedAt: args.now.toISOString(),
    status: "queued",
    source: args.source,
    subject: args.subject,
    framingSummary: args.framingSummary,
    whoStrugglesMost: args.whoStrugglesMost,
    match: args.match,
    extras: args.extras,
    experiment: args.experiment,
  };
  return { ...base, brief: briefMarkdown(base) };
}

// Adds items the queue doesn't already hold (same thing, same target field).
export function mergeIntoQueue(doc: HandoffDoc, items: HandoffItem[]) {
  const known = new Set(doc.items.map((item) => handoffKey(item.match)));
  const fresh = items.filter((item) => !known.has(handoffKey(item.match)));
  return { doc: { items: [...fresh, ...doc.items].slice(0, 300) }, added: fresh };
}

export function setStatus(doc: HandoffDoc, ids: string[], status: HandoffStatus, now: Date, note?: string) {
  const wanted = new Set(ids);
  const changed: HandoffItem[] = [];
  const items = doc.items.map((item) => {
    if (!wanted.has(item.id)) return item;
    const next = { ...item, status, updatedAt: now.toISOString(), outcomeNote: note ?? item.outcomeNote };
    const updated = { ...next, brief: briefMarkdown(next) };
    changed.push(updated);
    return updated;
  });
  return { doc: { items }, changed };
}

// Hand-off outcomes teach the engine too: a find that worked counts as a pass,
// one that flopped as a fail. Dropped finds teach nothing.
export function handoffLessons(tests: TrackedTest[], changed: HandoffItem[]) {
  let next = tests;
  for (const item of changed) {
    if (item.status !== "worked" && item.status !== "flopped") continue;
    next = upsertTracked(next, {
      key: `handoff:${item.id}`,
      source: "handoff",
      runId: item.id,
      thing: item.match.thing,
      targetField: item.match.targetField,
      confidence: item.match.confidence,
      priority: item.match.priority,
      outcome: item.status === "worked" ? "passed" : "failed",
      note: item.outcomeNote ?? "",
      updatedAt: item.updatedAt,
    });
  }
  return next;
}

// Constant-time comparison for the feed's bearer token.
export function tokenMatches(header: string | null, token: string) {
  if (!token || !header?.startsWith("Bearer ")) return false;
  const given = header.slice(7);
  if (given.length !== token.length) return false;
  let diff = 0;
  for (let index = 0; index < token.length; index += 1) diff |= given.charCodeAt(index) ^ token.charCodeAt(index);
  return diff === 0;
}
