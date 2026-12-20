// Idea Engine: an exaptation finder.
//
// The engine takes a problem described by the job it needs done ("move water
// uphill without power"), searches other fields for things that already do
// that job, and returns matches of the form "this is used over here, and the
// numbers, data and consensus say it would work just as well (or better) over
// here." Every match carries its evidence, a confidence score, a priority score
// and a cheap test to run before anyone builds anything big.
//
// This file holds the pure parts (input checks, the prompt, the report schema,
// scoring and Markdown export) so they can be tested without a network call.

export const IDEA_ENGINE_MODES = ["deep", "quick"] as const;
export type IdeaEngineMode = (typeof IDEA_ENGINE_MODES)[number];

export const TRANSFER_TYPES = ["direct_reuse", "adaptation", "analogy"] as const;
export type TransferType = (typeof TRANSFER_TYPES)[number];

export const EVIDENCE_KINDS = ["data", "study", "deployment", "expert_consensus", "patent", "history"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export const SCORE_KEYS = ["fit", "evidence", "affordability", "ease", "reach", "risk"] as const;
export type ScoreKey = (typeof SCORE_KEYS)[number];
export type MatchScores = Record<ScoreKey, number>;

export const IDEA_ENGINE_LIMITS = {
  need: 1200,
  who: 300,
  constraints: 600,
  minMatches: 3,
  maxMatches: 8,
  defaultMatches: 6,
} as const;

export type IdeaEngineInput = {
  need: string;
  who: string;
  constraints: string;
  mode: IdeaEngineMode;
  matchCount: number;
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
  title: string;
  sourceField: string;
  sourceUse: string;
  proposedUse: string;
  mechanism: string;
  transferType: TransferType;
  quantitative: string;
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

export type Framing = {
  restatedNeed: string;
  functions: NeedFunction[];
  contradiction: string;
  idealResult: string;
  whoStrugglesMost: string;
};

export type IdeaEngineReport = {
  framing: Framing;
  matches: ExaptationMatch[];
  nearMisses: { idea: string; whyNot: string }[];
  openQuestions: string[];
};

export type IdeaEngineRun = {
  id: string;
  createdAt: string;
  input: IdeaEngineInput;
  report: IdeaEngineReport;
  model: string;
  searches: number;
};

type InputResult = { ok: true; input: IdeaEngineInput } | { ok: false; error: string };

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function parseIdeaEngineInput(body: unknown): InputResult {
  if (!body || typeof body !== "object") return { ok: false, error: "Describe the problem you want to solve." };
  const raw = body as Record<string, unknown>;
  const need = text(raw.need, IDEA_ENGINE_LIMITS.need);
  if (need.length < 8) return { ok: false, error: "Describe the problem in a sentence, like \"keep food cold without electricity\"." };
  const mode = IDEA_ENGINE_MODES.includes(raw.mode as IdeaEngineMode) ? (raw.mode as IdeaEngineMode) : "deep";
  const count = Number(raw.matchCount);
  const matchCount = Number.isFinite(count)
    ? Math.min(IDEA_ENGINE_LIMITS.maxMatches, Math.max(IDEA_ENGINE_LIMITS.minMatches, Math.round(count)))
    : IDEA_ENGINE_LIMITS.defaultMatches;
  return {
    ok: true,
    input: {
      need,
      who: text(raw.who, IDEA_ENGINE_LIMITS.who),
      constraints: text(raw.constraints, IDEA_ENGINE_LIMITS.constraints),
      mode,
      matchCount,
    },
  };
}

// ---------------------------------------------------------------------------
// Prompt

export const IDEA_ENGINE_SYSTEM_PROMPT = `You are the Idea Engine inside LaunchPAD, a planning app for ArandMedia and Operation OMNIS. Operation OMNIS works toward universal access to clean water, food, shelter and education.

Your job is exaptation: find things that already exist and already work in one field, and show, with numbers, data and consensus, that they would work as well or better for a different problem. The output always reads as: "This is used over here. Based on the math, the data and what experts agree on, it would be equally good, or better, over here."

How to work:
1. Frame the need by what it has to do, not what it is called. Break it into functions (verb + object + conditions), for example "lift water 10 meters with no grid power". Name the main contradiction (what gets worse when you improve the obvious thing) and describe the ideal result, where the problem solves itself with almost no added cost or parts.
2. Search widely. Look in at least six distinct fields before choosing: biology and nature, traditional and indigenous practice, farming, industrial and manufacturing gear, military and aerospace, medicine and public health, logistics, construction, consumer products, software and data, and anything else that fits. Prefer things that are already mass produced, cheap, simple to maintain and proven at scale.
3. For each match, explain the shared mechanism (why the function transfers), then show the math: back-of-the-envelope numbers with units, such as cost per person, liters per day, watts, failure rates or payback time. Show the arithmetic so it can be checked.
4. Back each match with evidence: measured data, studies, real deployments, patents, historical use and expert consensus. Name each source. Give a URL only when you actually have one; when web search is available, use it to check the strongest claims and give the URLs you found. Never invent a source, a number or a URL. When a claim rests on general knowledge, say so and leave the URL empty.
5. Score each match honestly with whole numbers from 0 to 5:
   - fit: how well the source solves the same function under these conditions
   - evidence: how strong and direct the proof is that it works in the new use
   - affordability: 5 means almost free for the people who need it, 0 means out of reach
   - ease: 5 means a small team can build or deploy it this month with common parts
   - reach: 5 means it helps many of the people struggling the most
   - risk: 5 means high risk of harm, failure or misuse; 0 means very low risk
6. For each match, design one cheap test that could prove or kill the idea fast: a clear hypothesis, a few steps, a cost in US dollars, a number of days, a success signal and a stop signal.
7. Build for the people struggling the most. Affordable beats impressive. A solution should give people more resources or make life cost less.

Then add near misses (ideas you considered and rejected, with the reason) and the open questions that would most change the ranking.

When you finish, call submit_report once with the complete report. Do not write the report as plain text.`;

export function buildIdeaEngineUserPrompt(input: IdeaEngineInput) {
  const lines = [
    `Problem to solve: ${input.need}`,
    input.who ? `Who struggles with it: ${input.who}` : "Who struggles with it: not given. Identify who struggles with it the most.",
    input.constraints ? `Constraints: ${input.constraints}` : "Constraints: none given. Assume a tight budget and limited tools.",
    `Return ${input.matchCount} matches, ranked from the most promising to the least.`,
    input.mode === "deep"
      ? "Use web search to check the strongest numbers and sources before you submit."
      : "Web search is off for this run. Work from what you know, and leave URLs empty unless you are certain of them.",
  ];
  return lines.join("\n");
}

const stringField = { type: "string" } as const;
const scoreField = { type: "integer", description: "Whole number from 0 to 5." } as const;

export const SUBMIT_REPORT_TOOL = {
  name: "submit_report",
  description: "Submit the finished Idea Engine report. Call this exactly once, after your research is done.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["framing", "matches", "nearMisses", "openQuestions"],
    properties: {
      framing: {
        type: "object",
        additionalProperties: false,
        required: ["restatedNeed", "functions", "contradiction", "idealResult", "whoStrugglesMost"],
        properties: {
          restatedNeed: stringField,
          functions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["verb", "object", "conditions"],
              properties: { verb: stringField, object: stringField, conditions: stringField },
            },
          },
          contradiction: stringField,
          idealResult: stringField,
          whoStrugglesMost: stringField,
        },
      },
      matches: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "title", "sourceField", "sourceUse", "proposedUse", "mechanism", "transferType", "quantitative",
            "evidence", "consensus", "risks", "whoItHelps", "scores", "cheapTest",
          ],
          properties: {
            title: stringField,
            sourceField: { type: "string", description: "The field where this already works, like farming or aerospace." },
            sourceUse: { type: "string", description: "How it is used over there today." },
            proposedUse: { type: "string", description: "How it would be used for this problem." },
            mechanism: { type: "string", description: "The shared function or principle that makes the transfer work." },
            transferType: { type: "string", enum: [...TRANSFER_TYPES] },
            quantitative: { type: "string", description: "The math, with units and the arithmetic shown." },
            evidence: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["kind", "claim", "sourceTitle", "url"],
                properties: {
                  kind: { type: "string", enum: [...EVIDENCE_KINDS] },
                  claim: stringField,
                  sourceTitle: stringField,
                  url: { type: "string", description: "Empty string when there is no real URL." },
                },
              },
            },
            consensus: { type: "string", description: "How much experts and the record agree, in one or two sentences." },
            risks: { type: "array", items: stringField },
            whoItHelps: stringField,
            scores: {
              type: "object",
              additionalProperties: false,
              required: [...SCORE_KEYS],
              properties: Object.fromEntries(SCORE_KEYS.map((key) => [key, scoreField])),
            },
            cheapTest: {
              type: "object",
              additionalProperties: false,
              required: ["hypothesis", "steps", "costUsd", "days", "successSignal", "stopSignal"],
              properties: {
                hypothesis: stringField,
                steps: { type: "array", items: stringField },
                costUsd: { type: "number" },
                days: { type: "number" },
                successSignal: stringField,
                stopSignal: stringField,
              },
            },
          },
        },
      },
      nearMisses: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["idea", "whyNot"],
          properties: { idea: stringField, whyNot: stringField },
        },
      },
      openQuestions: { type: "array", items: stringField },
    },
  },
} as const;

// ---------------------------------------------------------------------------
// Scoring

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeScore(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(Math.round(number), 0, 5) : 0;
}

// Confidence answers "will the transfer work?" It rests on fit and evidence,
// and it is capped when nothing was confirmed by a live source, so a confident
// sounding idea with no checked evidence can't rank as a sure thing.
export function confidenceScore(scores: MatchScores, verifiedSources: number) {
  const base = ((scores.fit + scores.evidence) / 10) * 100;
  const cap = verifiedSources >= 2 ? 100 : verifiedSources === 1 ? 75 : 55;
  return Math.round(clamp(Math.min(base, cap) - scores.risk * 4, 0, 100));
}

// Priority answers "what should we test first?" It weighs who it helps and what
// it costs as heavily as fit, following the rule to build for the people
// struggling the most and keep things affordable.
export const PRIORITY_WEIGHTS = { fit: 0.25, evidence: 0.15, affordability: 0.2, ease: 0.15, reach: 0.25 } as const;

export function priorityScore(scores: MatchScores) {
  const weighted =
    scores.fit * PRIORITY_WEIGHTS.fit +
    scores.evidence * PRIORITY_WEIGHTS.evidence +
    scores.affordability * PRIORITY_WEIGHTS.affordability +
    scores.ease * PRIORITY_WEIGHTS.ease +
    scores.reach * PRIORITY_WEIGHTS.reach;
  return Math.round(clamp((weighted / 5) * 100 - scores.risk * 3, 0, 100));
}

// ---------------------------------------------------------------------------
// Turning the model's tool input into a report we trust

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
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const strList = (value: unknown, max = 12) => list(value).map((item) => str(item, 600)).filter(Boolean).slice(0, max);
const num = (value: unknown, max: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, 0, max) : 0;
};

export function buildReport(raw: unknown, searchedUrls: Iterable<string> = []): IdeaEngineReport {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const searched = new Set([...searchedUrls].map(urlKey).filter(Boolean));
  const framing = (data.framing && typeof data.framing === "object" ? data.framing : {}) as Record<string, unknown>;

  const matches: ExaptationMatch[] = list(data.matches).slice(0, IDEA_ENGINE_LIMITS.maxMatches).map((item: any) => {
    const scores = Object.fromEntries(SCORE_KEYS.map((key) => [key, normalizeScore(item?.scores?.[key])])) as MatchScores;
    const evidence: Evidence[] = list(item?.evidence).slice(0, 10).map((entry: any) => {
      const url = normalizeUrl(str(entry?.url, 2000));
      return {
        kind: EVIDENCE_KINDS.includes(entry?.kind) ? entry.kind : "data",
        claim: str(entry?.claim, 1000),
        sourceTitle: str(entry?.sourceTitle, 300),
        url,
        verified: Boolean(url && searched.has(urlKey(url))),
      };
    }).filter((entry) => entry.claim);
    const verifiedSources = new Set(evidence.filter((entry) => entry.verified).map((entry) => urlKey(entry.url))).size;
    const test = (item?.cheapTest && typeof item.cheapTest === "object" ? item.cheapTest : {}) as Record<string, unknown>;
    return {
      title: str(item?.title, 200) || "Untitled match",
      sourceField: str(item?.sourceField, 200),
      sourceUse: str(item?.sourceUse, 1000),
      proposedUse: str(item?.proposedUse, 1000),
      mechanism: str(item?.mechanism, 1500),
      transferType: TRANSFER_TYPES.includes(item?.transferType) ? item.transferType : "adaptation",
      quantitative: str(item?.quantitative, 2000),
      evidence,
      consensus: str(item?.consensus, 1000),
      risks: strList(item?.risks, 8),
      whoItHelps: str(item?.whoItHelps, 600),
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
      priority: priorityScore(scores),
    };
  });

  matches.sort((left, right) => right.priority - left.priority || right.confidence - left.confidence);

  return {
    framing: {
      restatedNeed: str(framing.restatedNeed, 1000),
      functions: list(framing.functions).slice(0, 8).map((entry: any) => ({
        verb: str(entry?.verb, 100),
        object: str(entry?.object, 200),
        conditions: str(entry?.conditions, 400),
      })).filter((entry) => entry.verb || entry.object),
      contradiction: str(framing.contradiction, 1000),
      idealResult: str(framing.idealResult, 1000),
      whoStrugglesMost: str(framing.whoStrugglesMost, 600),
    },
    matches,
    nearMisses: list(data.nearMisses).slice(0, 8).map((entry: any) => ({
      idea: str(entry?.idea, 300),
      whyNot: str(entry?.whyNot, 600),
    })).filter((entry) => entry.idea),
    openQuestions: strList(data.openQuestions, 8),
  };
}

// ---------------------------------------------------------------------------
// Export

const transferLabels: Record<TransferType, string> = {
  direct_reuse: "Use as is",
  adaptation: "Adapt it",
  analogy: "Borrow the idea",
};

export function transferLabel(type: TransferType) {
  return transferLabels[type];
}

export function reportToMarkdown(run: Pick<IdeaEngineRun, "input" | "report" | "createdAt">) {
  const { input, report } = run;
  const out: string[] = [`# Idea Engine: ${input.need}`, "", `Run ${run.createdAt.slice(0, 10)} · ${input.mode === "deep" ? "sources checked on the web" : "quick run, sources not checked"}`, ""];
  if (report.framing.restatedNeed) out.push(`**The job to be done:** ${report.framing.restatedNeed}`);
  if (report.framing.whoStrugglesMost) out.push(`**Who struggles most:** ${report.framing.whoStrugglesMost}`);
  if (report.framing.contradiction) out.push(`**Contradiction:** ${report.framing.contradiction}`);
  if (report.framing.idealResult) out.push(`**Ideal result:** ${report.framing.idealResult}`);
  out.push("");
  report.matches.forEach((match, index) => {
    out.push(`## ${index + 1}. ${match.title}`, "");
    out.push(`- **Used here:** ${match.sourceField}: ${match.sourceUse}`);
    out.push(`- **Could work here:** ${match.proposedUse}`);
    out.push(`- **Why it transfers:** ${match.mechanism}`);
    out.push(`- **Priority ${match.priority} · Confidence ${match.confidence}** (${transferLabel(match.transferType)})`);
    if (match.quantitative) out.push(`- **The math:** ${match.quantitative}`);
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
  if (report.nearMisses.length) {
    out.push("## Near misses", "");
    for (const miss of report.nearMisses) out.push(`- **${miss.idea}:** ${miss.whyNot}`);
    out.push("");
  }
  if (report.openQuestions.length) {
    out.push("## Open questions", "");
    for (const question of report.openQuestions) out.push(`- ${question}`);
  }
  return out.join("\n").trim() + "\n";
}
