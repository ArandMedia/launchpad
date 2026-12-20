import type { ExaptationMatch } from "./exaptation-engine";
import { STORE_KEYS, type JsonStore } from "./exaptation-store";
import { upsertTracked, type TrackedTest } from "./exaptation-tracker";

// Self-run experiments. For a promising find, the engine drafts a tiny landing
// page and a short post, plus the number that would count as success. The page
// stays private as a draft until the owner presses Approve in the tab; only
// then is it served publicly at /e/<slug>. Nothing is posted to any social
// account; the post is a draft to copy. When the owner ends the experiment,
// the result feeds the learning loop.

export type ExperimentStatus = "draft" | "live" | "ended";
export type ExperimentOutcome = "passed" | "failed" | "inconclusive";

export type ExperimentPage = { headline: string; subhead: string; bullets: string[]; cta: string; question: string };

export type Experiment = {
  id: string;
  slug: string;
  createdAt: string;
  status: ExperimentStatus;
  approvedAt?: string;
  endedAt?: string;
  thing: string;
  targetField: string;
  hypothesis: string;
  page: ExperimentPage;
  postDraft: string;
  metric: { visitorsNeeded: number; interestRatePct: number; days: number };
  views: number;
  interested: number;
  outcome?: ExperimentOutcome;
  match: ExaptationMatch;
  subject: string;
};

export type ExperimentsDoc = { experiments: Experiment[] };

export const EXPERIMENT_TOOL = {
  name: "submit_experiment",
  description: "Submit a small landing-page experiment that tests demand for one exaptation.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["headline", "subhead", "bullets", "cta", "question", "postDraft", "visitorsNeeded", "interestRatePct", "days"],
    properties: {
      headline: { type: "string", description: "Under 10 words, says what it does for the visitor." },
      subhead: { type: "string", description: "One sentence on how it works." },
      bullets: { type: "array", items: { type: "string" }, description: "Three short benefits." },
      cta: { type: "string", description: "Button text, such as \"I'd use this\"." },
      question: { type: "string", description: "One short question shown above the button." },
      postDraft: { type: "string", description: "A short, honest post the owner could share to send people to the page." },
      visitorsNeeded: { type: "integer", description: "Visitors needed before judging, usually 50 to 300." },
      interestRatePct: { type: "number", description: "Share of visitors who press the button that would count as real interest." },
      days: { type: "integer", description: "How long to run it." },
    },
  },
} as const;

export const EXPERIMENT_SYSTEM = `You write small, honest demand tests for LaunchPAD's Exaptation Engine. Given a proposed new use for an existing thing, write a landing page that describes the product as something being considered, not something that already exists. Make no claims that aren't supported, no fake reviews, no fake numbers and no urgency tricks. The page counts how many visitors press one button; it collects no personal details. Set a fair success bar based on typical landing-page interest rates for the audience, and explain nothing else. Call submit_experiment.`;

export function experimentPrompt(subject: string, match: ExaptationMatch) {
  return [
    `Existing thing: ${match.thing} (used in ${match.sourceField}: ${match.sourceUse})`,
    `Proposed new use: ${match.targetField}: ${match.proposedUse}`,
    `Why it transfers: ${match.mechanism}`,
    `Who it helps: ${match.whoItHelps}`,
    `Cheap test from the engine: ${match.cheapTest.hypothesis}`,
    `Run started from: ${subject}`,
  ].join("\n");
}

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const clampNumber = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

export function slugify(text: string, suffix: string) {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "test";
  return `${base}-${suffix}`;
}

export function buildExperiment(raw: unknown, args: { id: string; now: Date; subject: string; match: ExaptationMatch }): Experiment {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bullets = Array.isArray(data.bullets) ? data.bullets.map((item) => str(item, 160)).filter(Boolean).slice(0, 3) : [];
  return {
    id: args.id,
    slug: slugify(args.match.targetField || args.match.thing, args.id.slice(0, 6)),
    createdAt: args.now.toISOString(),
    status: "draft",
    thing: args.match.thing,
    targetField: args.match.targetField,
    hypothesis: args.match.cheapTest.hypothesis,
    page: {
      headline: str(data.headline, 120) || args.match.proposedUse.slice(0, 120),
      subhead: str(data.subhead, 300),
      bullets,
      cta: str(data.cta, 40) || "I'd use this",
      question: str(data.question, 160) || "Would this help you?",
    },
    postDraft: str(data.postDraft, 800),
    metric: {
      visitorsNeeded: Math.round(clampNumber(data.visitorsNeeded, 20, 5000, 100)),
      interestRatePct: clampNumber(data.interestRatePct, 1, 90, 10),
      days: Math.round(clampNumber(data.days, 1, 90, 14)),
    },
    views: 0,
    interested: 0,
    match: args.match,
    subject: args.subject,
  };
}

export const interestRate = (experiment: Pick<Experiment, "views" | "interested">) =>
  experiment.views ? Math.round((experiment.interested / experiment.views) * 1000) / 10 : 0;

export function evaluateExperiment(experiment: Experiment): ExperimentOutcome {
  if (experiment.views < experiment.metric.visitorsNeeded) return "inconclusive";
  return interestRate(experiment) >= experiment.metric.interestRatePct ? "passed" : "failed";
}

export async function readExperiments(store: JsonStore): Promise<ExperimentsDoc> {
  return (await store.read<ExperimentsDoc>(STORE_KEYS.experiments)) ?? { experiments: [] };
}

export function findLive(doc: ExperimentsDoc, slug: string) {
  return doc.experiments.find((experiment) => experiment.slug === slug && experiment.status === "live") ?? null;
}

// Passed and failed experiments become lessons; inconclusive ones don't.
export function experimentLesson(tests: TrackedTest[], experiment: Experiment) {
  if (experiment.outcome !== "passed" && experiment.outcome !== "failed") return tests;
  return upsertTracked(tests, {
    key: `experiment:${experiment.id}`,
    source: "experiment",
    runId: experiment.id,
    thing: experiment.thing,
    targetField: experiment.targetField,
    confidence: experiment.match.confidence,
    priority: experiment.match.priority,
    outcome: experiment.outcome,
    note: `${experiment.views} visitors, ${interestRate(experiment)}% interested against a ${experiment.metric.interestRatePct}% bar`,
    updatedAt: experiment.endedAt ?? new Date().toISOString(),
  });
}
