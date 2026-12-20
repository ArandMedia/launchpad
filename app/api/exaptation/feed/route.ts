import { NextRequest, NextResponse } from "next/server";
import { blobStore } from "@/lib/exaptation-blob-store";
import { HANDOFF_STATUSES, handoffConfig, readHandoff, tokenMatches, type HandoffStatus } from "@/lib/exaptation-handoff";
import { changeHandoff } from "@/lib/exaptation-service";

// The hand-off feed for an outside agent.
//
// GET  /api/exaptation/feed?status=queued            -> JSON briefs
// GET  /api/exaptation/feed?status=queued&format=md  -> the same briefs as Markdown
// POST /api/exaptation/feed { "ids": [...], "action": "picked_up" }
//
// Every request needs "Authorization: Bearer <EXAPTATION_HANDOFF_TOKEN>". With
// no token set, the feed is off and answers 404. The feed can read briefs and
// mark them picked up; it can't change anything else.

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET(req: NextRequest) {
  if (!tokenMatches(req.headers.get("authorization"), handoffConfig().token)) return notFound();
  const wanted = req.nextUrl.searchParams.get("status") || "queued";
  const status = HANDOFF_STATUSES.includes(wanted as HandoffStatus) ? (wanted as HandoffStatus) : "queued";
  const items = (await readHandoff(blobStore)).items.filter((item) => item.status === status);
  if (req.nextUrl.searchParams.get("format") === "md") {
    return new NextResponse(items.map((item) => `<!-- id: ${item.id} -->\n${item.brief}`).join("\n---\n\n") || "No briefs.\n", {
      headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return NextResponse.json({ items }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!tokenMatches(req.headers.get("authorization"), handoffConfig().token)) return notFound();
  const body = await req.json().catch(() => null);
  if (body?.action !== "picked_up" || !Array.isArray(body?.ids)) return NextResponse.json({ error: "Send ids and action picked_up." }, { status: 400 });
  const ids = body.ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 50);
  const changed = await changeHandoff(ids, "picked_up", { store: blobStore });
  return NextResponse.json({ picked_up: changed.map((item) => item.id) });
}
