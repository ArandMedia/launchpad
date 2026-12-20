import { NextRequest, NextResponse } from "next/server";
import { blobStore } from "@/lib/exaptation-blob-store";
import { pulseConfig } from "@/lib/exaptation-pulse";
import { tokenMatches } from "@/lib/exaptation-handoff";
import { pulseDaily, pulseWeekly } from "@/lib/exaptation-service";

// Scheduled pulse jobs, called by Vercel Cron with CRON_SECRET. They do nothing
// unless EXAPTATION_PULSE_ENABLED is "true".
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const config = pulseConfig();
  if (!tokenMatches(req.headers.get("authorization"), config.cronSecret)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!config.enabled) return NextResponse.json({ skipped: "The pulse is switched off." });
  const job = req.nextUrl.searchParams.get("job");
  try {
    if (job === "daily") {
      const day = await pulseDaily({ store: blobStore, signal: AbortSignal.timeout(120_000) });
      return NextResponse.json({ day: day.day, collected: day.collected, themes: day.themes.length });
    }
    if (job === "weekly") {
      const digest = await pulseWeekly({ store: blobStore, signal: AbortSignal.timeout(290_000) });
      return NextResponse.json({ week: digest.week, items: digest.items.length });
    }
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  } catch (caught) {
    console.error("Scheduled pulse job failed", caught);
    return NextResponse.json({ error: "Pulse job failed." }, { status: 500 });
  }
}
