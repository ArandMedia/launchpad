import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { blobStore } from "@/lib/exaptation-blob-store";
import { readLearning, saveTrackedTest } from "@/lib/exaptation-service";
import { TEST_OUTCOMES, summarizeTracked, type TestOutcome } from "@/lib/exaptation-tracker";

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const tests = await readLearning(blobStore);
  return NextResponse.json({ tests, summary: summarizeTracked(tests) });
}

// Saves or removes one tracked cheap test.
export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  const key = text(body?.key, 200);
  if (!key) return NextResponse.json({ error: "Missing test." }, { status: 400 });
  if (body?.remove === true) {
    const tests = await saveTrackedTest(blobStore, { key, remove: true });
    return NextResponse.json({ tests, summary: summarizeTracked(tests) });
  }
  if (!TEST_OUTCOMES.includes(body?.outcome)) return NextResponse.json({ error: "Pick an outcome." }, { status: 400 });
  const confidence = Number(body?.confidence);
  const priority = Number(body?.priority);
  const tests = await saveTrackedTest(blobStore, {
    key,
    source: "test",
    runId: text(body?.runId, 100),
    thing: text(body?.thing, 200),
    targetField: text(body?.targetField, 200),
    confidence: Number.isFinite(confidence) ? Math.min(100, Math.max(0, confidence)) : 0,
    priority: Number.isFinite(priority) ? Math.min(100, Math.max(0, priority)) : 0,
    outcome: body.outcome as TestOutcome,
    note: text(body?.note, 300),
    updatedAt: new Date().toISOString(),
  });
  return NextResponse.json({ tests, summary: summarizeTracked(tests) });
}
