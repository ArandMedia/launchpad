import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { BACKTEST_CASES, BACKTEST_VERSION, backtestInput, scoreBacktest } from "@/lib/exaptation-backtest";
import { ExaptationEngineError, exaptationEngineConfig, runExaptationEngine } from "@/lib/exaptation-engine-model";
import { blobStore } from "@/lib/exaptation-blob-store";
import { budgetStatus, recordSpend } from "@/lib/exaptation-spend";

// Runs one accuracy-check case at a time; the tab steps through the list.
export const maxDuration = 300;
const RUN_TIMEOUT_MS = 285_000;

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
let running = false;

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const { configured, model } = exaptationEngineConfig();
  return NextResponse.json({
    version: BACKTEST_VERSION,
    configured,
    model,
    cases: BACKTEST_CASES.map(({ id, split, start, year }) => ({ id, split, start, year })),
  });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  const testCase = BACKTEST_CASES.find((item) => item.id === body?.caseId);
  if (!testCase) return NextResponse.json({ error: "Unknown case." }, { status: 400 });
  if (running) return NextResponse.json({ error: "A check is already running." }, { status: 409 });
  const budget = await budgetStatus(blobStore);
  if (!budget.allowed) return NextResponse.json({ error: "This month's Exaptation Engine budget is used up." }, { status: 402 });

  running = true;
  try {
    const result = await runExaptationEngine(backtestInput(testCase), { signal: AbortSignal.timeout(RUN_TIMEOUT_MS) });
    await recordSpend(blobStore, `accuracy check: ${testCase.id}`, result.costUsd);
    return NextResponse.json({
      version: BACKTEST_VERSION,
      model: result.model,
      costUsd: result.costUsd,
      answer: testCase.answer,
      result: scoreBacktest(testCase, result.report.matches),
    });
  } catch (caught) {
    if (caught instanceof ExaptationEngineError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Exaptation backtest case failed", caught);
    return NextResponse.json({ error: "The check hit an unexpected error." }, { status: 500 });
  } finally {
    running = false;
  }
}
