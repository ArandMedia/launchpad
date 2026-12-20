// Exaptation Engine.
//
// Exaptation is taking something that already exists and already works in one
// field (a technology, material, method, biological trait or business model)
// and putting it to a new use somewhere else. This engine is not an idea
// generator: every result must be a real thing in real use today, and the
// output reads as "this is used over here, and the numbers, data and consensus
// say it would work just as well (or better) over here."
//
// Two ways in:
// - Thing first: name something that exists. The engine breaks it into traits
//   (uses, positives, negatives, attributes) and finds ranked new uses for it.
// - Problem first: describe a job that needs doing and get existing things from
//   other fields that already do that job.
//
// A run takes three passes in one conversation with the model:
// 1. Break down: split the subject into a tree, top-level traits (or
//    functions) and the sub-traits under each, because a new use often hides
//    one level down.
// 2. Search: look for transfers at every level of the tree: the whole thing,
//    single traits, sub-traits, and combinations of traits from different
//    branches.
// 3. Critique: throw out anything that isn't real and in use, check that people
//    actually want the new use (demand), tighten the math, and submit.
//
// Sources can come from any field. By default the target leans toward things a
// small team can build as software; physical and infrastructure transfers
// still show, flagged as such. Results of cheap tests the owner has run are fed
// back into each run as lessons.

export const EXAPTATION_START_POINTS = ["thing", "problem"] as const;
export type ExaptationStart = (typeof EXAPTATION_START_POINTS)[number];

export const EXAPTATION_MODES = ["deep", "quick"] as const;
export type ExaptationMode = (typeof EXAPTATION_MODES)[number];

export const EXAPTATION_FOCUSES = ["software", "any"] as const;
export type ExaptationFocus = (typeof EXAPTATION_FOCUSES)[number];

// software: can ship as an app, service or data product. hybrid: software plus
// some hardware or field work. physical: needs materials, building or
// infrastructure.
export const BUILD_TYPES = ["software", "hybrid", "physical"] as const;
export type BuildType = (typeof BUILD_TYPES)[number];

// Which level of the breakdown a transfer came from.
export const MATCH_ORIGINS = ["whole", "trait", "sub_trait", "recombination"] as const;
export type MatchOrigin = (typeof MATCH_ORIGINS)[number];

export const TRAIT_GROUPS = ["uses", "positives", "negatives", "attributes"] as const;
export type TraitGroup = (typeof TRAIT_GROUPS)[number];
export type TraitSet = Record<TraitGroup, string[]>;
export const emptyTraits = (): TraitSet => ({ uses: [], positives: [], negatives: [], attributes: [] });

export const THING_KINDS = ["technology", "material", "method", "biological_trait", "business_model", "tool", "other"] as const;
export type ThingKind = (typeof THING_KINDS)[number];

export const TRANSFER_TYPES = ["direct_reuse", "adaptation", "analogy"] as const;
export type TransferType = (typeof TRANSFER_TYPES)[number];

export const EVIDENCE_KINDS = ["data", "study", "deployment", "expert_consensus", "patent", "history", "demand"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const SCORE_KEYS = ["fit", "evidence", "demand", "affordability", "ease", "reach", "software", "risk"] as const;
export type ScoreKey = (typeof SCORE_KEYS)[number];
export type MatchScores = Record<ScoreKey, number>;

export const EXAPTATION_LIMITS = {
  subject: 1200,
  who: 300,
  constraints: 600,
  minMatches: 3,
  maxMatches: 8,
  defaultMatches: 6,
  lessons: 8,
} as const;

// A cheap test the owner ran, fed back in so the engine learns what works.
export type Lesson = { thing: string; targetField: string; outcome: "passed" | "failed"; note: string };

export type ExaptationInput = {
  start: ExaptationStart;
  // The existing thing (thing first) or the job that needs doing (problem first).
  subject: string;
  who: string;
  constraints: string;
  mode: ExaptationMode;
  focus: ExaptationFocus;
  matchCount: number;
  // Traits already known for the thing (from the catalog), used as a head start.
  knownTraits: TraitSet;
  lessons: Lesson[];
};

export type Evidence = {
  kind: EvidenceKind;
  claim: string;
  sourceTitle: string;
  url: string;
  // True when the URL showed up in this run's live web search results.
  verified: boolean;
};

export type CheapTest = {
  hypothesis: string;
  steps: string[];
  costUsd: number;
  days: number;
  successSignal: string;
  stopSignal: string;
};

export type ExaptationMatch = {
  // The specific existing thing being moved.
  thing: string;
  thingKind: ThingKind;
  sourceField: string;
  sourceUse: string;
  targetField: string;
  proposedUse: string;
  buildType: BuildType;
  origin: MatchOrigin;
  // Which traits of the thing the transfer relies on.
  traitsUsed: string[];
  mechanism: string;
  transferType: TransferType;
  quantitative: string;
  demandSignal: string;
  evidence: Evidence[];
  consensus: string;
  risks: string[];
  whoItHelps: string;
  scores: MatchScores;
  cheapTest: CheapTest;
  confidence: number;
  priority: number;
};

export type NeedFunction = { verb: string; object: string; conditions: string };
export type TreeNode = { node: string; children: string[] };

// Thing first: summary says what the thing is and where it works today,
// traits break it down, functions are what it does, tension is what limits it
// where it is, and idealResult is the kind of place it would help most.
// Problem first: summary is the job to be done, functions are what the job
// needs, tension is the main contradiction, idealResult is the ideal outcome.
export type Framing = {
  summary: string;
  traits: TraitSet;
  tree: TreeNode[];
  functions: NeedFunction[];
  tension: string;
  idealResult: string;
  whoStrugglesMost: string;
};

export type ExaptationReport = {
  framing: Framing;
  matches: ExaptationMatch[];
  rejected: { thing: string; whyNot: string }[];
  openQuestions: string[];
};

export type ExaptationRun = {
  id: string;
  createdAt: string;
  input: ExaptationInput;
  report: ExaptationReport;
  model: string;
  searches: number;
  costUsd: number | null;
  // True when the spend cap cut the run short (it skipped web search late on).
  capped: boolean;
};

type InputResult = { ok: true; input: ExaptationInput } | { ok: false; error: string };

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function cleanTraits(value: unknown, perGroup = 12): TraitSet {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const out = emptyTraits();
  for (const group of TRAIT_GROUPS) {
    const items = Array.isArray(raw[group]) ? raw[group] as unknown[] : [];
    out[group] = [...new Set(items.map((item) => text(item, 200)).filter(Boolean))].slice(0, perGroup);
  }
  return out;
}

export function cleanLessons(value: unknown): Lesson[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): Lesson[] => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const outcome = raw.outcome === "passed" || raw.outcome === "failed" ? raw.outcome : null;
    const thing = text(raw.thing, 200);
    if (!outcome || !thing) return [];
    return [{ thing, targetField: text(raw.targetField, 200), outcome, note: text(raw.note, 300) }];
  }).slice(0, EXAPTATION_LIMITS.lessons);
}

export function parseExaptationInput(body: unknown): InputResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Name something that exists, or describe a problem." };
  const raw = body as Record<string, unknown>;
  const start = EXAPTATION_START_POINTS.includes(raw.start as ExaptationStart) ? (raw.start as ExaptationStart) : "thing";
  const subject = text(raw.subject, EXAPTATION_LIMITS.subject);
  if (start === "thing" && subject.length < 3) return { ok: false, error: "Name something that already exists, like \"hydraulic ram pump\" or \"battlefield triage\"." };
  if (start === "problem" && subject.length < 8) return { ok: false, error: "Describe the job in a sentence, like \"match small farms with buyers before crops spoil\"." };
  const mode = EXAPTATION_MODES.includes(raw.mode as ExaptationMode) ? (raw.mode as ExaptationMode) : "deep";
  const focus = EXAPTATION_FOCUSES.includes(raw.focus as ExaptationFocus) ? (raw.focus as ExaptationFocus) : "software";
  const count = Number(raw.matchCount);
  const matchCount = Number.isFinite(count)
    ? Math.min(EXAPTATION_LIMITS.maxMatches, Math.max(EXAPTATION_LIMITS.minMatches, Math.round(count)))
    : EXAPTATION_LIMITS.defaultMatches;
  return {
    ok: true,
    input: {
      start,
      subject,
      who: text(raw.who, EXAPTATION_LIMITS.who),
      constraints: text(raw.constraints, EXAPTATION_LIMITS.constraints),
      mode,
      focus,
      matchCount,
      knownTraits: start === "thing" ? cleanTraits(raw.knownTraits) : emptyTraits(),
      lessons: cleanLessons(raw.lessons),
    },
  };
}

// ---------------------------------------------------------------------------
// Prompts

export const EXAPTATION_SYSTEM_PROMPT = `You are the Exaptation Engine inside LaunchPAD, a planning app for ArandMedia and Operation OMNIS. Operation OMNIS works toward universal access to clean water, food, shelter and education.

Exaptation means taking something that already exists and already works in one field, and putting it to a new use in another field. You are not an idea generator. Every result must be a specific thing that exists and is in real use today, or has been proven in real use: a technology, a material, a method or practice, a biological trait, a tool, or a business model. Never propose an invented device or a speculative concept. If the best answer combines existing parts, name the main existing thing and describe the others in the mechanism.

The output always reads as: "This is used over here. Based on the math, the data and what experts agree on, it would be equally good, or better, over here."

There are two ways in:
- Thing first: you are given something that exists. Break it into traits: its uses (what it is used for today), positives (what it does well), negatives (its weaknesses and limits) and attributes (its defining properties, such as structure, inputs, outputs, scale and cost).
- Problem first: you are given a job that needs doing. Frame it by what it has to do, not what it is called, as functions (verb + object + conditions), with its main contradiction (what gets worse when you improve the obvious thing) and ideal result.

Work in three passes, each ending with one tool call:
1. Break down (submit_breakdown). Frame the subject, then build a tree: the top-level traits or functions, and under each, the sub-traits or sub-functions that make it work. New uses often hide one level down, in a single property rather than the whole thing.
2. Search (submit_candidates). Look for transfers at every level of the tree: the whole thing, single traits, sub-traits, and combinations of traits from different branches (recombination). Look across at least six distinct fields: biology and nature, physics and chemistry, traditional and indigenous practice, trades and craft, farming, manufacturing, logistics, military and aerospace, medicine and public health, finance and business models, sports and games. Prefer things that are mass produced, cheap, simple to maintain and proven at scale. Give about twice as many candidates as the final count.
3. Critique and submit (submit_report). Act as a tough reviewer of your own candidates. Drop anything that is not a real thing in real use, anything whose math doesn't hold, and duplicates. Check demand: is there evidence that people in the target field want this, such as paid products that fall short, complaints, search interest, budgets or grants? Then refine the survivors and submit the final ranked report.

Focus:
- Software focus (the default): the source can come from any field at all, and most should come from outside software. The target should be something a small team could build as software: an app, service, platform or data product that uses the source's mechanism. For example, ant foraging trails became routing algorithms, and battlefield triage became software that sorts support tickets. Transfers from one piece of software to another (an app feature reused in another app) may appear, but no more than a third of the final matches. Physical or infrastructure transfers may be included when they are strong, marked as physical; they rank lower.
- Any focus: weigh software, hybrid and physical transfers equally.
For every final match, set buildType: software (ships as an app, service or data product), hybrid (software plus some hardware or field work) or physical (needs materials, building or infrastructure). Set origin to the level it came from: whole, trait, sub_trait or recombination.

For each final match:
- Name the existing thing, its field and how it is used there today, the target field and the proposed new use, the traits it relies on, and the shared mechanism that makes the transfer work.
- Show the math: back-of-the-envelope numbers with units, such as cost per person, time saved, error rates, throughput or payback time. Show the arithmetic, and compare against what people in the target field use now.
- Back it with evidence: proof it works where it is used now, proof it works or should work in the new use, and demand evidence. Name each source. Give a URL only when you actually have one; when web search is available, use it to check the strongest claims and give the URLs you found. Never invent a source, a number or a URL. When a claim rests on general knowledge, say so and leave the URL empty.
- Score it honestly with whole numbers from 0 to 5:
  - fit: how well the thing's proven function matches the need in the new use
  - evidence: how strong and direct the proof is for the new use, not just the old one
  - demand: how clearly people in the target field want and would pay for or adopt this
  - affordability: 5 means almost free for the people who need it, 0 means out of reach
  - ease: 5 means a small team can source or deploy it this month
  - reach: 5 means it helps many of the people struggling the most
  - software: 5 means a small team could build and ship the core as software within a few months; 0 means it cannot be delivered as software
  - risk: 5 means high risk of harm, failure or misuse; 0 means very low risk
- Design one cheap test that could prove or kill the transfer fast: a hypothesis, a few steps, a cost in US dollars, a number of days, a success signal and a stop signal.

When lessons from past tests are given, learn from them: favor the kinds of transfer that passed, be more skeptical of the kinds that failed, and say so in the mechanism when a lesson applies.

Build for the people struggling the most. Affordable beats impressive. A good transfer gives people more resources or makes life cost less.

Call only the tool the current pass asks for, and never write a pass's output as plain text.`;

function subjectLines(input: ExaptationInput) {
  const lines = input.start === "thing"
    ? [
        "Start: thing first.",
        `The existing thing: ${input.subject}`,
        input.who ? `People to help: ${input.who}` : "People to help: not given. Favor uses that help the people struggling the most.",
      ]
    : [
        "Start: problem first.",
        `The job that needs doing: ${input.subject}`,
        input.who ? `Who struggles with it: ${input.who}` : "Who struggles with it: not given. Identify who struggles with it the most.",
      ];
  lines.push(input.constraints ? `Limits: ${input.constraints}` : "Limits: none given. Assume a tight budget and a small team.");
  if (input.start === "thing" && TRAIT_GROUPS.some((group) => input.knownTraits[group].length)) {
    lines.push("Known traits to check and build on:");
    for (const group of TRAIT_GROUPS) {
      if (input.knownTraits[group].length) lines.push(`- ${group}: ${input.knownTraits[group].join("; ")}`);
    }
  }
  if (input.lessons.length) {
    lines.push("Lessons from cheap tests already run:");
    for (const lesson of input.lessons) {
      lines.push(`- ${lesson.outcome.toUpperCase()}: ${lesson.thing}${lesson.targetField ? ` used for ${lesson.targetField}` : ""}${lesson.note ? `. ${lesson.note}` : ""}`);
    }
  }
  lines.push(input.focus === "software"
    ? "Focus: software. Draw sources from any field, mostly outside software, and favor targets a small team can build as software."
    : "Focus: any. Weigh software, hybrid and physical transfers equally.");
  return lines;
}

export function buildBreakdownPrompt(input: ExaptationInput) {
  return [...subjectLines(input), "", `Pass 1 of 3: break the subject down and call ${BREAKDOWN_TOOL_NAME}.`].join("\n");
}

export function buildSearchPrompt(input: ExaptationInput, searchAllowed: boolean) {
  return [
    `Pass 2 of 3: search every level of your breakdown, including recombinations across branches, and call ${CANDIDATES_TOOL_NAME} with about ${input.matchCount * 2} candidates.`,
    searchAllowed
      ? "Use web search where it helps you find transfers you would otherwise miss."
      : "Do not search the web in this pass. Work from what you know.",
  ].join("\n");
}

export function buildCritiquePrompt(input: ExaptationInput, searchAllowed: boolean) {
  return [
    `Pass 3 of 3: critique your candidates, check demand, refine, and call ${REPORT_TOOL_NAME} with the best ${input.matchCount}, ranked from the most promising to the least.`,
    searchAllowed
      ? "Use web search to check the strongest numbers, sources and demand before you submit."
      : "Do not search the web in this pass. Leave URLs empty unless you are certain of them.",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Tools

export const BREAKDOWN_TOOL_NAME = "submit_breakdown";
export const CANDIDATES_TOOL_NAME = "submit_candidates";
export const REPORT_TOOL_NAME = "submit_report";

const stringField = { type: "string" } as const;
const stringList = { type: "array", items: stringField } as const;
const scoreField = { type: "integer", description: "Whole number from 0 to 5." } as const;

function closed(properties: Record<string, unknown>, description?: string) {
  return {
    type: "object",
    ...(description ? { description } : {}),
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  };
}

export const BREAKDOWN_TOOL = {
  name: BREAKDOWN_TOOL_NAME,
  description: "Pass 1: submit the framing and the trait tree for the subject.",
  strict: true,
  input_schema: closed({
    summary: { type: "string", description: "Thing first: what it is and where it works today. Problem first: the job to be done." },
    traits: closed(Object.fromEntries(TRAIT_GROUPS.map((group) => [group, stringList])), "Thing first: the thing broken into traits. Problem first: leave every list empty."),
    tree: {
      type: "array",
      description: "Top-level traits (thing first) or functions (problem first), each with the sub-traits or sub-functions under it.",
      items: closed({ node: stringField, children: stringList }),
    },
    functions: {
      type: "array",
      description: "Thing first: what the thing does. Problem first: what the job needs.",
      items: closed({ verb: stringField, object: stringField, conditions: stringField }),
    },
    tension: { type: "string", description: "Thing first: what limits it in its current field. Problem first: the main contradiction." },
    idealResult: { type: "string", description: "Thing first: where its traits are needed most. Problem first: the ideal outcome." },
    whoStrugglesMost: stringField,
  }),
};

export const CANDIDATES_TOOL = {
  name: CANDIDATES_TOOL_NAME,
  description: "Pass 2: submit candidate transfers found across the levels of the breakdown.",
  strict: true,
  input_schema: closed({
    candidates: {
      type: "array",
      items: closed({
        thing: stringField,
        sourceField: stringField,
        targetField: stringField,
        proposedUse: stringField,
        origin: { type: "string", enum: [...MATCH_ORIGINS] },
        traitsUsed: stringList,
        whyPromising: stringField,
      }),
    },
  }),
};

export const SUBMIT_REPORT_TOOL = {
  name: REPORT_TOOL_NAME,
  description: "Pass 3: submit the final, critiqued Exaptation Engine report. Call this exactly once.",
  strict: true,
  input_schema: closed({
    matches: {
      type: "array",
      items: closed({
        thing: { type: "string", description: "The specific existing thing being moved, by name." },
        thingKind: { type: "string", enum: [...THING_KINDS] },
        sourceField: { type: "string", description: "The field where it is in real use today." },
        sourceUse: { type: "string", description: "How it is used there today." },
        targetField: { type: "string", description: "The field it would move into." },
        proposedUse: { type: "string", description: "How it would be used there." },
        buildType: { type: "string", enum: [...BUILD_TYPES] },
        origin: { type: "string", enum: [...MATCH_ORIGINS] },
        traitsUsed: { type: "array", description: "The traits of the thing this new use relies on.", items: stringField },
        mechanism: { type: "string", description: "The shared function or principle that makes the transfer work." },
        transferType: { type: "string", enum: [...TRANSFER_TYPES] },
        quantitative: { type: "string", description: "The math, with units and the arithmetic shown." },
        demandSignal: { type: "string", description: "What shows people in the target field want this." },
        evidence: {
          type: "array",
          items: closed({
            kind: { type: "string", enum: [...EVIDENCE_KINDS] },
            claim: stringField,
            sourceTitle: stringField,
            url: { type: "string", description: "Empty string when there is no real URL." },
          }),
        },
        consensus: { type: "string", description: "How much experts and the record agree, in one or two sentences." },
        risks: stringList,
        whoItHelps: stringField,
        scores: closed(Object.fromEntries(SCORE_KEYS.map((key) => [key, scoreField]))),
        cheapTest: closed({
          hypothesis: stringField,
          steps: stringList,
          costUsd: { type: "number" },
          days: { type: "number" },
          successSignal: stringField,
          stopSignal: stringField,
        }),
      }),
    },
    rejected: { type: "array", items: closed({ thing: stringField, whyNot: stringField }) },
    openQuestions: stringList,
  }),
};

export const EXAPTATION_TOOLS = [BREAKDOWN_TOOL, CANDIDATES_TOOL, SUBMIT_REPORT_TOOL];

// ---------------------------------------------------------------------------
// Scoring

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeScore(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(Math.round(number), 0, 5) : 0;
}

// Confidence answers "will the transfer work?" It rests on fit and evidence,
// and it is capped when nothing was confirmed by a live source, so a confident
// sounding transfer with no checked evidence can't rank as a sure thing.
export function confidenceScore(scores: MatchScores, verifiedSources: number) {
  const base = ((scores.fit + scores.evidence) / 10) * 100;
  const cap = verifiedSources >= 2 ? 100 : verifiedSources === 1 ? 75 : 55;
  return Math.round(clamp(Math.min(base, cap) - scores.risk * 4, 0, 100));
}

// Priority answers "what should we test first?" It weighs who it helps, what it
// costs and whether people want it, following the rule to build for the people
// struggling the most and keep things affordable. With the software focus, how
// buildable it is as software counts too, and physical builds rank lower.
export const PRIORITY_WEIGHTS: Record<ExaptationFocus, Record<Exclude<ScoreKey, "risk">, number>> = {
  software: { fit: 0.17, evidence: 0.13, demand: 0.15, affordability: 0.13, ease: 0.12, reach: 0.15, software: 0.15 },
  any: { fit: 0.2, evidence: 0.15, demand: 0.2, affordability: 0.15, ease: 0.1, reach: 0.2, software: 0 },
};
export const PHYSICAL_PENALTY = 10;

export function priorityScore(scores: MatchScores, focus: ExaptationFocus = "software", buildType: BuildType = "software") {
  const weights = PRIORITY_WEIGHTS[focus];
  const weighted = (Object.keys(weights) as Array<keyof typeof weights>).reduce((sum, key) => sum + scores[key] * weights[key], 0);
  const penalty = focus === "software" && buildType === "physical" ? PHYSICAL_PENALTY : 0;
  return Math.round(clamp((weighted / 5) * 100 - scores.risk * 3 - penalty, 0, 100));
}

// ---------------------------------------------------------------------------
// Turning the model's tool inputs into a report we trust

export function normalizeUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

function urlKey(value: string) {
  const url = normalizeUrl(value);
  if (!url) return "";
  const parsed = new URL(url);
  return `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname.replace(/\/$/, "")}`.toLowerCase();
}

const str = (value: unknown, max = 4000) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const strList = (value: unknown, max = 12) => list(value).map((item) => str(item, 600)).filter(Boolean).slice(0, max);
const num = (value: unknown, max: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, 0, max) : 0;
};
const obj = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, any>;

export function buildFraming(raw: unknown): Framing {
  const framing = obj(raw);
  return {
    summary: str(framing.summary, 1000),
    traits: cleanTraits(framing.traits),
    tree: list(framing.tree).slice(0, 10).map((entry) => ({ node: str(obj(entry).node, 200), children: strList(obj(entry).children, 8) })).filter((entry) => entry.node),
    functions: list(framing.functions).slice(0, 8).map((entry) => ({
      verb: str(obj(entry).verb, 100),
      object: str(obj(entry).object, 200),
      conditions: str(obj(entry).conditions, 400),
    })).filter((entry) => entry.verb || entry.object),
    tension: str(framing.tension, 1000),
    idealResult: str(framing.idealResult, 1000),
    whoStrugglesMost: str(framing.whoStrugglesMost, 600),
  };
}

export function buildMatches(raw: unknown, searchedUrls: Iterable<string> = [], focus: ExaptationFocus = "software"): ExaptationMatch[] {
  const searched = new Set([...searchedUrls].map(urlKey).filter(Boolean));
  const matches = list(obj(raw).matches).slice(0, EXAPTATION_LIMITS.maxMatches).map((entry): ExaptationMatch => {
    const item = obj(entry);
    const scores = Object.fromEntries(SCORE_KEYS.map((key) => [key, normalizeScore(obj(item.scores)[key])])) as MatchScores;
    const evidence: Evidence[] = list(item.evidence).slice(0, 12).map((value) => {
      const evidenceItem = obj(value);
      const url = normalizeUrl(str(evidenceItem.url, 2000));
      return {
        kind: EVIDENCE_KINDS.includes(evidenceItem.kind) ? evidenceItem.kind : "data",
        claim: str(evidenceItem.claim, 1000),
        sourceTitle: str(evidenceItem.sourceTitle, 300),
        url,
        verified: Boolean(url && searched.has(urlKey(url))),
      };
    }).filter((value) => value.claim);
    const verifiedSources = new Set(evidence.filter((value) => value.verified).map((value) => urlKey(value.url))).size;
    const test = obj(item.cheapTest);
    const buildType: BuildType = BUILD_TYPES.includes(item.buildType) ? item.buildType : "hybrid";
    return {
      thing: str(item.thing, 200),
      thingKind: THING_KINDS.includes(item.thingKind) ? item.thingKind : "other",
      sourceField: str(item.sourceField, 200),
      sourceUse: str(item.sourceUse, 1000),
      targetField: str(item.targetField, 200),
      proposedUse: str(item.proposedUse, 1000),
      buildType,
      origin: MATCH_ORIGINS.includes(item.origin) ? item.origin : "whole",
      traitsUsed: strList(item.traitsUsed, 8),
      mechanism: str(item.mechanism, 1500),
      transferType: TRANSFER_TYPES.includes(item.transferType) ? item.transferType : "adaptation",
      quantitative: str(item.quantitative, 2000),
      demandSignal: str(item.demandSignal, 1000),
      evidence,
      consensus: str(item.consensus, 1000),
      risks: strList(item.risks, 8),
      whoItHelps: str(item.whoItHelps, 600),
      scores,
      cheapTest: {
        hypothesis: str(test.hypothesis, 600),
        steps: strList(test.steps, 10),
        costUsd: Math.round(num(test.costUsd, 1_000_000)),
        days: Math.round(num(test.days, 3650)),
        successSignal: str(test.successSignal, 600),
        stopSignal: str(test.stopSignal, 600),
      },
      confidence: confidenceScore(scores, verifiedSources),
      priority: priorityScore(scores, focus, buildType),
    };
  // An exaptation has to name an existing thing and where it is used today.
  }).filter((match) => match.thing && match.sourceUse);
  return matches.sort((left, right) => right.priority - left.priority || right.confidence - left.confidence);
}

export function buildReport(breakdown: unknown, raw: unknown, searchedUrls: Iterable<string> = [], focus: ExaptationFocus = "software"): ExaptationReport {
  const data = obj(raw);
  return {
    framing: buildFraming(breakdown),
    matches: buildMatches(raw, searchedUrls, focus),
    rejected: list(data.rejected).slice(0, 10).map((entry) => ({
      thing: str(obj(entry).thing, 300),
      whyNot: str(obj(entry).whyNot, 600),
    })).filter((entry) => entry.thing),
    openQuestions: strList(data.openQuestions, 8),
  };
}

// ---------------------------------------------------------------------------
// Labels and export

const transferLabels: Record<TransferType, string> = {
  direct_reuse: "Use as is",
  adaptation: "Adapt it",
  analogy: "Borrow the principle",
};
export const transferLabel = (type: TransferType) => transferLabels[type];

const thingKindLabels: Record<ThingKind, string> = {
  technology: "Technology",
  material: "Material",
  method: "Method",
  biological_trait: "Biological trait",
  business_model: "Business model",
  tool: "Tool",
  other: "Existing thing",
};
export const thingKindLabel = (kind: ThingKind) => thingKindLabels[kind];

const buildTypeLabels: Record<BuildType, string> = {
  software: "Buildable as software",
  hybrid: "Software plus physical work",
  physical: "Needs a physical build",
};
export const buildTypeLabel = (type: BuildType) => buildTypeLabels[type];

const originLabels: Record<MatchOrigin, string> = {
  whole: "From the whole thing",
  trait: "From one trait",
  sub_trait: "From a sub-trait",
  recombination: "From combined traits",
};
export const originLabel = (origin: MatchOrigin) => originLabels[origin];

export const TRAIT_LABELS: Record<TraitGroup, string> = {
  uses: "Uses",
  positives: "Positives",
  negatives: "Negatives",
  attributes: "Attributes",
};

// Labels for the framing card, which means different things in each mode.
export function framingLabels(start: ExaptationStart) {
  return start === "thing"
    ? { summary: "What it is and where it works", tree: "Trait tree", functions: "What it does", tension: "What holds it back today", idealResult: "Where it's needed most" }
    : { summary: "The job to be done", tree: "Function tree", functions: "What the job needs", tension: "The contradiction", idealResult: "Ideal result" };
}

export function reportToMarkdown(run: Pick<ExaptationRun, "input" | "report" | "createdAt">) {
  const { input, report } = run;
  const labels = framingLabels(input.start);
  const out: string[] = [
    `# Exaptation Engine: ${input.subject}`,
    "",
    `${input.start === "thing" ? "New uses for an existing thing" : "Existing things for a problem"} · ${input.focus === "software" ? "software focus" : "any build type"} · run ${run.createdAt.slice(0, 10)} · ${input.mode === "deep" ? "sources checked on the web" : "quick run, sources not checked"}`,
    "",
  ];
  if (report.framing.summary) out.push(`**${labels.summary}:** ${report.framing.summary}`);
  for (const group of TRAIT_GROUPS) {
    if (report.framing.traits[group].length) out.push(`**${TRAIT_LABELS[group]}:** ${report.framing.traits[group].join("; ")}`);
  }
  if (report.framing.tree.length) out.push(`**${labels.tree}:** ${report.framing.tree.map((node) => node.children.length ? `${node.node} (${node.children.join(", ")})` : node.node).join("; ")}`);
  if (report.framing.tension) out.push(`**${labels.tension}:** ${report.framing.tension}`);
  if (report.framing.idealResult) out.push(`**${labels.idealResult}:** ${report.framing.idealResult}`);
  if (report.framing.whoStrugglesMost) out.push(`**Who struggles most:** ${report.framing.whoStrugglesMost}`);
  out.push("");
  report.matches.forEach((match, index) => {
    out.push(`## ${index + 1}. ${match.thing}: ${match.sourceField} to ${match.targetField}`, "");
    out.push(`- **Used here:** ${match.sourceField}: ${match.sourceUse}`);
    out.push(`- **Would work here:** ${match.targetField}: ${match.proposedUse}`);
    out.push(`- **Why it transfers:** ${match.mechanism}`);
    out.push(`- **Build:** ${buildTypeLabel(match.buildType)} · ${originLabel(match.origin)}`);
    if (match.traitsUsed.length) out.push(`- **Traits it relies on:** ${match.traitsUsed.join("; ")}`);
    out.push(`- **Priority ${match.priority} · Confidence ${match.confidence}** (${thingKindLabel(match.thingKind)}, ${transferLabel(match.transferType).toLowerCase()})`);
    if (match.quantitative) out.push(`- **The math:** ${match.quantitative}`);
    if (match.demandSignal) out.push(`- **Demand:** ${match.demandSignal}`);
    if (match.consensus) out.push(`- **Consensus:** ${match.consensus}`);
    if (match.evidence.length) {
      out.push("- **Evidence:**");
      for (const entry of match.evidence) {
        const source = entry.url ? `[${entry.sourceTitle || entry.url}](${entry.url})` : entry.sourceTitle || "general knowledge";
        out.push(`  - ${entry.claim} (${source}${entry.verified ? ", found in live search" : ""})`);
      }
    }
    if (match.risks.length) out.push(`- **Risks:** ${match.risks.join("; ")}`);
    out.push(`- **Cheap test:** ${match.cheapTest.hypothesis} About $${match.cheapTest.costUsd} and ${match.cheapTest.days} days. Keep going if: ${match.cheapTest.successSignal} Stop if: ${match.cheapTest.stopSignal}`);
    out.push("");
  });
  if (report.rejected.length) {
    out.push("## Considered and rejected", "");
    for (const miss of report.rejected) out.push(`- **${miss.thing}:** ${miss.whyNot}`);
    out.push("");
  }
  if (report.openQuestions.length) {
    out.push("## Open questions", "");
    for (const question of report.openQuestions) out.push(`- ${question}`);
  }
  return out.join("\n").trim() + "\n";
}
