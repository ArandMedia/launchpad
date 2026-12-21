// Cheap-test tracker: records what happened when a cheap test from the engine
// was actually run, so the engine's hit rate and the honesty of its confidence
// scores can be measured on real work, not just on history.

export const TEST_OUTCOMES = ["planned", "running", "passed", "failed"] as const;
export type TestOutcome = (typeof TEST_OUTCOMES)[number];

export type TrackedTest = {
  key: string;
  // Where the result came from: a cheap test you ran, a self-run experiment,
  // or a find that was handed off and built.
  source?: "test" | "experiment" | "handoff" | "garden";
  runId: string;
  thing: string;
  targetField: string;
  confidence: number;
  priority: number;
  outcome: TestOutcome;
  note: string;
  updatedAt: string;
};

export const trackedKey = (runId: string, matchIndex: number) => `${runId}:${matchIndex}`;

export type TrackerSummary = {
  tracked: number;
  finished: number;
  passed: number;
  failed: number;
  // Share of finished tests that passed, or null before any finish.
  hitRate: number | null;
  avgConfidencePassed: number | null;
  avgConfidenceFailed: number | null;
};

const average = (values: number[]) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null);

export function summarizeTracked(tests: TrackedTest[]): TrackerSummary {
  const passed = tests.filter((test) => test.outcome === "passed");
  const failed = tests.filter((test) => test.outcome === "failed");
  const finished = passed.length + failed.length;
  return {
    tracked: tests.length,
    finished,
    passed: passed.length,
    failed: failed.length,
    hitRate: finished ? Math.round((passed.length / finished) * 100) : null,
    avgConfidencePassed: average(passed.map((test) => test.confidence)),
    avgConfidenceFailed: average(failed.map((test) => test.confidence)),
  };
}

export function upsertTracked(tests: TrackedTest[], next: TrackedTest) {
  return [next, ...tests.filter((test) => test.key !== next.key)];
}

export function parseTracked(value: unknown): TrackedTest[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TrackedTest =>
    Boolean(item) && typeof item.key === "string" && typeof item.thing === "string" && TEST_OUTCOMES.includes(item.outcome) && Number.isFinite(item.confidence));
}

// Lessons fed back into each run: the newest finished results, balanced so the
// engine sees both what worked and what didn't.
export function lessonsFrom(tests: TrackedTest[], limit = 8) {
  const finished = [...tests]
    .filter((test) => test.outcome === "passed" || test.outcome === "failed")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const half = Math.ceil(limit / 2);
  const passed = finished.filter((test) => test.outcome === "passed").slice(0, half);
  const failed = finished.filter((test) => test.outcome === "failed").slice(0, limit - passed.length);
  return [...passed, ...failed].slice(0, limit).map((test) => ({
    thing: test.thing,
    targetField: test.targetField,
    outcome: test.outcome as "passed" | "failed",
    note: [test.source === "experiment" ? "from an experiment" : test.source === "handoff" ? "from a hand-off" : test.source === "garden" ? "from the Garden" : "", test.note].filter(Boolean).join(": "),
  }));
}
