import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { blobStore } from "@/lib/exaptation-blob-store";
import { ExaptationEngineError } from "@/lib/exaptation-engine-model";
import { STORE_KEYS } from "@/lib/exaptation-store";
import { pulseConfig, readPulseDays, weeklyShifts, type Digest } from "@/lib/exaptation-pulse";
import { pulseDaily, pulseWeekly } from "@/lib/exaptation-service";

export const maxDuration = 300;
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const days = await readPulseDays(blobStore, 14);
  return NextResponse.json({
    enabled: pulseConfig().enabled,
    days: days.map((day) => ({ day: day.day, collected: day.collected, themes: day.themes.slice(0, 8), costUsd: day.costUsd })),
    shifts: weeklyShifts(days, new Date()),
    digest: await blobStore.read<Digest>(STORE_KEYS.digest),
  });
}

// Lets the owner run the daily listen or the weekly digest by hand, even while
// the schedule is off.
export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  try {
    if (body?.job === "daily") return NextResponse.json({ day: await pulseDaily({ store: blobStore, signal: AbortSignal.timeout(120_000) }) });
    if (body?.job === "weekly") return NextResponse.json({ digest: await pulseWeekly({ store: blobStore, signal: AbortSignal.timeout(290_000) }) });
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  } catch (caught) {
    if (caught instanceof ExaptationEngineError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Pulse job failed", caught);
    return NextResponse.json({ error: "The pulse job failed. Please try again." }, { status: 500 });
  }
}
