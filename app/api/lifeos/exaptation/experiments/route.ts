import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { blobStore } from "@/lib/exaptation-blob-store";
import { ExaptationEngineError } from "@/lib/exaptation-engine-model";
import { buildMatches } from "@/lib/exaptation-engine";
import { readExperiments } from "@/lib/exaptation-experiments";
import { changeExperiment, draftExperiment } from "@/lib/exaptation-service";

export const maxDuration = 120;
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  return NextResponse.json(await readExperiments(blobStore));
}

// draft: prepares a page and post for one result (nothing goes public).
// approve: the owner's go-ahead to serve the page publicly at /e/<slug>.
// end: stops it and scores the result. delete: removes it.
export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  try {
    if (body?.action === "draft") {
      const [match] = buildMatches({ matches: [body?.match] });
      if (!match) return NextResponse.json({ error: "That result is missing details." }, { status: 400 });
      const experiment = await draftExperiment({ subject: typeof body.subject === "string" ? body.subject.slice(0, 1200) : "", match }, { store: blobStore, signal: AbortSignal.timeout(110_000) });
      return NextResponse.json({ experiment });
    }
    if (["approve", "end", "delete"].includes(body?.action) && typeof body?.id === "string") {
      const experiment = await changeExperiment(body.id, body.action, { store: blobStore });
      return NextResponse.json({ experiment });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (caught) {
    if (caught instanceof ExaptationEngineError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Experiment change failed", caught);
    return NextResponse.json({ error: "That didn't work. Please try again." }, { status: 500 });
  }
}
