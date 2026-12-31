import { NextRequest, NextResponse } from "next/server";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { DEPARTMENT_INFO, FORMATS, OpsError, PLATFORMS, buildScorecard, isWeek, isoWeekOf, type Decision, type Format, type Platform } from "@/lib/ops-core";
import { decide, listBrands, openWeek, opsConfigured, postsForWeek, recordPost, saveScorecard, setOrderStatus, weekView } from "@/lib/ops-db";

// The Departments tab. Owner only; everyone else gets a plain 404.
// Nothing here posts, sends or spends. Approving only records Andrew's yes.
const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const uuid = (value: unknown) => (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : "");
const slug = (value: unknown) => (typeof value === "string" && /^[a-z0-9-]{1,40}$/.test(value) ? value : "");
const count = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.min(Math.round(number), 1_000_000_000) : 0;
};
const DECISIONS: Decision[] = ["approved", "changes", "rejected"];

export async function GET(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  if (!opsConfigured()) return NextResponse.json({ configured: false, departments: DEPARTMENT_INFO });
  const params = req.nextUrl.searchParams;
  const brands = await listBrands();
  const brandId = slug(params.get("brand")) || brands[0]?.id || "";
  const week = isWeek(params.get("week")) ? params.get("week")! : isoWeekOf(new Date());
  const view = brandId ? await weekView(brandId, week) : { orders: [], items: [], scorecard: null, weeks: [] };
  return NextResponse.json({ configured: true, departments: DEPARTMENT_INFO, brands, brandId, week, ...view });
}

export async function POST(req: NextRequest) {
  if (!await lifeOSOwner()) return fail();
  if (!opsConfigured()) return NextResponse.json({ error: "The shared ops database isn't connected yet." }, { status: 503 });
  const body = await req.json().catch(() => null);
  const action = str(body?.action, 40);
  const brandId = slug(body?.brand);
  try {
    switch (action) {
      case "decide": {
        const decision = DECISIONS.find((entry) => entry === body?.decision);
        if (!decision || !uuid(body?.id)) return NextResponse.json({ error: "Pick a decision." }, { status: 400 });
        return NextResponse.json({ item: await decide(uuid(body.id), decision, str(body?.note, 600), str(body?.seenHash, 16)) });
      }
      case "open_week": {
        if (!brandId || !isWeek(body?.week)) return NextResponse.json({ error: "Pick a brand and a week." }, { status: 400 });
        const focus = Array.isArray(body?.focus) ? body.focus.map((entry: unknown) => str(entry, 200)).filter(Boolean) : [];
        return NextResponse.json({ opened: await openWeek(brandId, body.week, focus) });
      }
      case "order_status": {
        const status = ["open", "in_progress", "done", "blocked"].find((entry) => entry === body?.status) as "open" | "in_progress" | "done" | "blocked" | undefined;
        if (!status || !uuid(body?.id)) return NextResponse.json({ error: "Pick a status." }, { status: 400 });
        await setOrderStatus(uuid(body.id), status);
        return NextResponse.json({ ok: true });
      }
      case "record_post": {
        const platform = PLATFORMS.find((entry) => entry === body?.platform) as Platform | undefined;
        const format = FORMATS.find((entry) => entry === body?.format) as Format | undefined;
        if (!brandId || !platform || !format) return NextResponse.json({ error: "Pick the platform and format." }, { status: 400 });
        const postedAt = typeof body?.postedAt === "string" && !Number.isNaN(Date.parse(body.postedAt)) ? new Date(body.postedAt).toISOString() : null;
        await recordPost(brandId, {
          platform, format, views: count(body?.views), likes: count(body?.likes), comments: count(body?.comments), shares: count(body?.shares),
          saves: count(body?.saves), clicks: count(body?.clicks), followersGained: count(body?.followersGained),
          contentItemId: uuid(body?.contentItemId) || null, url: str(body?.url, 500), postedAt,
        });
        return NextResponse.json({ ok: true });
      }
      case "scorecard": {
        if (!brandId || !isWeek(body?.week)) return NextResponse.json({ error: "Pick a brand and a week." }, { status: 400 });
        const card = buildScorecard(body.week, await postsForWeek(brandId, body.week));
        await saveScorecard(brandId, card);
        return NextResponse.json({ scorecard: card });
      }
      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (caught) {
    if (caught instanceof OpsError) return NextResponse.json({ error: caught.message }, { status: 400 });
    console.error("departments route", caught);
    return NextResponse.json({ error: "That didn't save. Try again." }, { status: 500 });
  }
}
