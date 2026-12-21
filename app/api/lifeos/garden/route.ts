import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { blobStore } from "@/lib/exaptation-blob-store";
import { buildMatches } from "@/lib/exaptation-engine";
import { exaptationEngineConfig } from "@/lib/exaptation-engine-model";
import { budgetStatus } from "@/lib/exaptation-spend";
import { VERDICTS, type Verdict } from "@/lib/garden-core";
import {
  GardenError, addFeedback, addSeed, analyzeSeed, compost, decide, gardenConfig, makePlan, markFeedbackSent, plantAnyway, prune, readGardenDoc,
  recordTest, removePlant, seedTray, transplant, water,
} from "@/lib/garden-service";

// A garden plan is one model call that writes four full plans; give it room.
export const maxDuration = 300;
const PLAN_TIMEOUT_MS = 285_000;

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const id = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : "");

// One paid plan at a time per server instance, so a double tap can't pay twice.
let planning = false;

export async function GET() {
  if (!await lifeOSOwner()) return fail();
  const { configured } = exaptationEngineConfig();
  const config = gardenConfig();
  const [doc, tray] = await Promise.all([readGardenDoc(blobStore), seedTray(blobStore)]);
  return NextResponse.json({
    plants: doc.plants,
    tray,
    configured,
    budget: configured ? await budgetStatus(blobStore) : null,
    sieve: config.sieve,
    dailyPlans: config.dailyPlans,
  });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null);
  const action = str(body?.action, 40);
  const plantId = id(body?.id);
  const deps = { store: blobStore };
  try {
    switch (action) {
      case "add": {
        if (body?.handoffId) {
          const handoffId = id(body.handoffId);
          if (!handoffId) return NextResponse.json({ error: "Pick a find to plant." }, { status: 400 });
          return NextResponse.json({ plant: await addSeed({ handoffId }, deps) });
        }
        const [match] = buildMatches({ matches: [body?.match] });
        if (!match) return NextResponse.json({ error: "That find is missing details." }, { status: 400 });
        return NextResponse.json({ plant: await addSeed({ match, subject: str(body?.subject, 1200) }, deps) });
      }
      case "analyze":
        return NextResponse.json({ plant: await analyzeSeed(plantId, body?.profile, deps) });
      case "plant_anyway":
        return NextResponse.json({ plant: await plantAnyway(plantId, str(body?.note, 300), deps) });
      case "plan": {
        if (planning) return NextResponse.json({ error: "A garden plan is already being made. Wait for it to finish." }, { status: 409 });
        planning = true;
        try {
          return NextResponse.json({ plant: await makePlan(plantId, { ...deps, signal: AbortSignal.timeout(PLAN_TIMEOUT_MS) }, { structure: str(body?.structure, 40) }) });
        } finally {
          planning = false;
        }
      }
      case "test":
        return NextResponse.json({ plant: await recordTest(plantId, id(body?.testId), Number(body?.result), str(body?.note, 300), deps) });
      case "decide": {
        if (!VERDICTS.includes(body?.verdict)) return NextResponse.json({ error: "Pick a decision." }, { status: 400 });
        return NextResponse.json({ plant: await decide(plantId, body.verdict as Verdict, str(body?.note, 300), deps) });
      }
      case "water":
        return NextResponse.json({ plant: await water(plantId, body?.metrics, deps) });
      case "prune":
        return NextResponse.json({ plant: await prune(plantId, str(body?.note, 300), deps) });
      case "transplant":
        return NextResponse.json({ plant: await transplant(plantId, str(body?.note, 300), deps) });
      case "compost":
        return NextResponse.json({ plant: await compost(plantId, str(body?.note, 300), deps) });
      case "remove":
        await removePlant(plantId, deps);
        return NextResponse.json({ removed: true });
      case "feedback":
        return NextResponse.json({ plant: await addFeedback(plantId, str(body?.note, 600), deps) });
      case "feedback_sent":
        return NextResponse.json({ plant: await markFeedbackSent(plantId, id(body?.feedbackId), deps) });
      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (caught) {
    if (caught instanceof GardenError) return NextResponse.json({ error: caught.message }, { status: caught.status });
    console.error("Garden action failed", caught);
    return NextResponse.json({ error: "The Garden hit an unexpected error. Please try again." }, { status: 500 });
  }
}
