import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { parseExaptationInput } from "@/lib/exaptation-engine";
import { ExaptationEngineError, exaptationEngineConfig } from "@/lib/exaptation-engine-model";
import { blobStore } from "@/lib/exaptation-blob-store";
import { budgetStatus } from "@/lib/exaptation-spend";
import { handoffConfig } from "@/lib/exaptation-handoff";
import { pulseConfig } from "@/lib/exaptation-pulse";
import { runAndRecord } from "@/lib/exaptation-service";

// A deep run takes three passes with web search, which can take a few minutes.
export const maxDuration = 300;
const RUN_TIMEOUT_MS = 285_000;

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// One run at a time per server instance keeps a double tap from paying twice.
let running = false;

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const { configured, model } = exaptationEngineConfig();
  const handoff = handoffConfig();
  return NextResponse.json({
    configured,
    model,
    budget: configured ? await budgetStatus(blobStore) : null,
    handoff: { minPriority: handoff.minPriority, minConfidence: handoff.minConfidence, feedEnabled: Boolean(handoff.token) },
    pulseEnabled: pulseConfig().enabled,
  });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const parsed = parseExaptationInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (running) return NextResponse.json({ error: "A run is already going. Wait for it to finish, then try again." }, { status: 409 });

  running = true;
  try {
    const run = await runAndRecord(parsed.input, { store: blobStore, signal: AbortSignal.timeout(RUN_TIMEOUT_MS) });
    return NextResponse.json(run);
  } catch (caught) {
    if (caught instanceof ExaptationEngineError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Exaptation Engine run failed", caught);
    return NextResponse.json({ error: "The Exaptation Engine hit an unexpected error. Please try again." }, { status: 500 });
  } finally {
    running = false;
  }
}
