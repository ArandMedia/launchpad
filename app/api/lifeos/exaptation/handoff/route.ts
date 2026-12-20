import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { blobStore } from "@/lib/exaptation-blob-store";
import { buildMatches } from "@/lib/exaptation-engine";
import { HANDOFF_STATUSES, readHandoff, type HandoffStatus } from "@/lib/exaptation-handoff";
import { changeHandoff, promoteFinds } from "@/lib/exaptation-service";

export const maxDuration = 120;
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  return NextResponse.json(await readHandoff(blobStore));
}

// queue: send one result to the hand-off queue by hand.
// status: record what happened (worked, flopped, dropped), which the engine learns from.
export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  if (body?.action === "queue") {
    const [match] = buildMatches({ matches: [body?.match] });
    if (!match) return NextResponse.json({ error: "That result is missing details." }, { status: 400 });
    const { added } = await promoteFinds({ matches: [match], subject: String(body.subject ?? "").slice(0, 1200), framingSummary: "", whoStrugglesMost: "", source: "manual", force: true }, { store: blobStore, signal: AbortSignal.timeout(110_000) });
    return NextResponse.json({ added: added.length });
  }
  if (body?.action === "status" && Array.isArray(body?.ids) && HANDOFF_STATUSES.includes(body?.status)) {
    const ids = body.ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 50);
    const changed = await changeHandoff(ids, body.status as HandoffStatus, { store: blobStore }, typeof body.note === "string" ? body.note.slice(0, 300) : undefined);
    return NextResponse.json({ changed: changed.length });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
