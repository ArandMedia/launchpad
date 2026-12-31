import { NextRequest, NextResponse } from "next/server";
import { MAX_CAPACITY_BYTES, addReading, parseHours, parseReading } from "@/lib/capacity";
import { loadCapacity, saveCapacity } from "@/lib/capacity-store";
import { lifeOSOwner } from "@/lib/lifeos-auth";

// Capacity readings, owner-only.
// PUT  -> load a reading (the JSON file made from the owner's task lists)
// POST -> { hoursPerWeek } changes the weekly hours the reading is held against

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
const invalid = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });
const unavailable = () => invalid("Couldn't reach your saved readings. Nothing changed. Try again.", 503);

export async function PUT(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_CAPACITY_BYTES) return invalid("That file is too large.", 413);
  const body = await req.text();
  if (Buffer.byteLength(body, "utf8") > MAX_CAPACITY_BYTES) return invalid("That file is too large.", 413);
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return invalid("That file couldn't be read."); }
  const parsed = parseReading(raw);
  if ("error" in parsed) return invalid(parsed.error);
  try {
    await saveCapacity(addReading(await loadCapacity(), parsed.reading));
  } catch { return unavailable(); }
  return NextResponse.json({ ok: true, readOn: parsed.reading.readOn }, { headers: NO_STORE });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  const body = await req.json().catch(() => null) as { hoursPerWeek?: unknown } | null;
  const hoursPerWeek = parseHours(body?.hoursPerWeek);
  if (hoursPerWeek === null) return invalid("Use between 1 and 80 hours.");
  try {
    await saveCapacity({ ...await loadCapacity(), hoursPerWeek });
  } catch { return unavailable(); }
  return NextResponse.json({ ok: true, hoursPerWeek }, { headers: NO_STORE });
}
