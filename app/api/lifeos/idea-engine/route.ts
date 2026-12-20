import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { parseIdeaEngineInput } from "@/lib/idea-engine";
import { IdeaEngineError, ideaEngineConfig, runIdeaEngine } from "@/lib/idea-engine-model";

// A deep run searches the web and reasons over the results, which can take a
// few minutes.
export const maxDuration = 300;
const RUN_TIMEOUT_MS = 285_000;

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// One run at a time per server instance keeps a double tap from paying twice.
let running = false;

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const { configured, model } = ideaEngineConfig();
  return NextResponse.json({ configured, model });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const parsed = parseIdeaEngineInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (running) return NextResponse.json({ error: "A run is already going. Wait for it to finish, then try again." }, { status: 409 });

  running = true;
  try {
    const result = await runIdeaEngine(parsed.input, { signal: AbortSignal.timeout(RUN_TIMEOUT_MS) });
    return NextResponse.json({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      input: parsed.input,
      ...result,
    });
  } catch (caught) {
    if (caught instanceof IdeaEngineError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Idea Engine run failed", caught);
    return NextResponse.json({ error: "The Idea Engine hit an unexpected error. Please try again." }, { status: 500 });
  } finally {
    running = false;
  }
}
