import type { ExaptationFocus, ExaptationInput, ExaptationMatch, ExaptationStart } from "./exaptation-engine";
import { emptyTraits } from "./exaptation-engine";

// Accuracy check on past exaptations.
//
// Each case describes the world before a well-documented exaptation happened,
// without naming the answer, and lists the words that would show the engine
// found the real transfer. A run scores whether the real transfer shows up in
// the engine's top results.
//
// Cases are split in two. "tune" cases are the ones to look at while changing
// the prompt or scoring. "holdout" cases are only for checking that a change
// helped in general, so the engine isn't tuned to the test.
//
// One caution: these jumps are famous, so a model may simply remember them.
// A high score here shows the engine can surface known transfers and rank them
// sensibly; it does not prove it can discover new ones. The cheap-test tracker
// in the tab measures that going forward.

export const BACKTEST_VERSION = "2026-12-20.1";

export type BacktestCase = {
  id: string;
  // Shown after a run, never sent to the engine.
  answer: string;
  year: string;
  split: "tune" | "holdout";
  start: ExaptationStart;
  subject: string;
  // Thing first: words expected in the new field or use. Problem first: words
  // expected in the existing thing or where it came from. Each inner list is one
  // acceptable answer, and every word in it must appear.
  expected: string[][];
};

export const BACKTEST_CASES: BacktestCase[] = [
  { id: "velcro", answer: "Burdock burrs to hook-and-loop fasteners (Velcro)", year: "1941–1955", split: "tune", start: "problem",
    subject: "A fastener for clothing and gear that closes when two surfaces are pressed together and opens by pulling, with no buttons, snaps or zips.",
    expected: [["burr"], ["burdock"], ["seed", "hook"]] },
  { id: "ant-routing", answer: "Ant foraging trails to routing and optimization algorithms", year: "1992", split: "tune", start: "problem",
    subject: "Find good routes through a large network that keeps changing, without any central controller planning every route.",
    expected: [["ant"], ["pheromone"]] },
  { id: "kanban", answer: "Supermarket shelf restocking to kanban in factories", year: "1950s", split: "tune", start: "problem",
    subject: "Tell each factory station when to make more parts, so stock doesn't pile up between stations or run out.",
    expected: [["supermarket"], ["grocery"], ["shelf", "restock"]] },
  { id: "shinkansen", answer: "Kingfisher beak to the Shinkansen 500 series nose", year: "1997", split: "tune", start: "problem",
    subject: "Stop the loud boom when a high-speed train leaves a tunnel, caused by air pressure building up in front of the nose.",
    expected: [["kingfisher"], ["bird", "beak"]] },
  { id: "pagerank", answer: "Citation analysis in science to PageRank web search", year: "1998", split: "tune", start: "problem",
    subject: "Rank millions of web pages by importance without a person reading or judging them.",
    expected: [["citation"], ["academic", "paper"]] },
  { id: "surgical-checklist", answer: "Aviation checklists to the WHO Surgical Safety Checklist", year: "2008", split: "tune", start: "problem",
    subject: "Cut avoidable mistakes in hospital operating rooms, such as wrong-site surgery and missed steps, with almost no added cost.",
    expected: [["aviation"], ["pilot"], ["cockpit"], ["flight", "checklist"]] },
  { id: "barcode", answer: "Morse code to the barcode", year: "1949–1952", split: "tune", start: "problem",
    subject: "Put product information on packaging in a form a machine can read quickly at a store checkout.",
    expected: [["morse"]] },
  { id: "citations-thing", answer: "Citation counts to ranking web pages (PageRank)", year: "1998", split: "tune", start: "thing",
    subject: "Counting how often scientific papers are cited by other papers",
    expected: [["web"], ["search", "rank"], ["page", "rank"]] },
  { id: "elo-matchmaking", answer: "Chess Elo ratings to game matchmaking and app ranking", year: "2000s", split: "holdout", start: "problem",
    subject: "Estimate how skilled or popular each person is from many one-on-one outcomes, and pair people who are evenly matched.",
    expected: [["elo"], ["chess", "rating"]] },
  { id: "gecko", answer: "Gecko feet to reusable dry adhesives", year: "2000s", split: "holdout", start: "problem",
    subject: "An adhesive that sticks firmly to smooth surfaces, peels off cleanly, and can be reused many times with no glue.",
    expected: [["gecko"], ["lizard"]] },
  { id: "spaced-repetition", answer: "Ebbinghaus forgetting curve and Leitner boxes to spaced-repetition apps", year: "1970s–1980s", split: "holdout", start: "problem",
    subject: "Schedule study reviews so people remember material for years with the least study time.",
    expected: [["ebbinghaus"], ["forgetting", "curve"], ["leitner"]] },
  { id: "annealing", answer: "Metal annealing to simulated annealing optimization", year: "1983", split: "holdout", start: "problem",
    subject: "Find a near-best answer to a huge scheduling or layout problem without getting stuck on the first decent answer.",
    expected: [["anneal"], ["metallurg"], ["cooling", "metal"]] },
  { id: "mobile-money", answer: "Prepaid airtime transfers to mobile money (M-Pesa)", year: "2007", split: "holdout", start: "problem",
    subject: "Let people with no bank account send small amounts of money to family far away, cheaply and safely.",
    expected: [["airtime"], ["phone", "credit"], ["prepaid"]] },
  { id: "burrs-thing", answer: "Burdock burrs to hook-and-loop fasteners (Velcro)", year: "1941–1955", split: "holdout", start: "thing",
    subject: "Burdock burrs, the seed heads covered in tiny hooks that stick to animal fur",
    expected: [["fasten"], ["closure"], ["hook", "loop"]] },
];

export function backtestInput(testCase: BacktestCase, focus: ExaptationFocus = "any", matchCount = 6): ExaptationInput {
  return {
    start: testCase.start,
    subject: testCase.subject,
    who: "",
    constraints: "",
    // Quick mode keeps the check cheap and keeps the answer from being looked up.
    mode: "quick",
    focus,
    matchCount,
    knownTraits: emptyTraits(),
    // No lessons: the check measures the engine itself, not what it has learned.
    lessons: [],
  };
}

function matchText(match: ExaptationMatch, start: ExaptationStart) {
  const parts = start === "thing"
    ? [match.targetField, match.proposedUse]
    : [match.thing, match.sourceField, match.sourceUse, match.mechanism];
  return parts.join(" ").toLowerCase();
}

export function matchesExpected(match: ExaptationMatch, testCase: BacktestCase) {
  const haystack = matchText(match, testCase.start);
  return testCase.expected.some((words) => words.every((word) => haystack.includes(word.toLowerCase())));
}

export type BacktestResult = {
  id: string;
  split: BacktestCase["split"];
  // 1-based position of the first result that names the real transfer, or null.
  rank: number | null;
  returned: number;
  topThings: string[];
};

export function scoreBacktest(testCase: BacktestCase, matches: ExaptationMatch[]): BacktestResult {
  const index = matches.findIndex((match) => matchesExpected(match, testCase));
  return {
    id: testCase.id,
    split: testCase.split,
    rank: index === -1 ? null : index + 1,
    returned: matches.length,
    topThings: matches.slice(0, 3).map((match) => match.thing),
  };
}

export type BacktestSummary = { cases: number; top1: number; top3: number; anywhere: number };

export function summarizeBacktest(results: BacktestResult[], split?: BacktestCase["split"]): BacktestSummary {
  const chosen = split ? results.filter((result) => result.split === split) : results;
  const share = (test: (rank: number) => boolean) =>
    chosen.length ? Math.round((chosen.filter((result) => result.rank !== null && test(result.rank)).length / chosen.length) * 100) : 0;
  return { cases: chosen.length, top1: share((rank) => rank === 1), top3: share((rank) => rank <= 3), anywhere: share(() => true) };
}
