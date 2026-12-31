// The shared ops database (Neon project "arandmedia-ops"; schema in
// db/ops-schema.sql). It is a separate database from LaunchPAD's own, reached
// with a second Prisma client on OPS_DATABASE_URL and raw SQL only, so no
// Prisma migration ever touches it (preview builds run migrations on the live
// LaunchPAD database). No new packages.
import { PrismaClient } from "@prisma/client";
import {
  OpsError, decideItem, itemHash, markReady, planWeek, type Brand, type ContentItem, type Decision, type Department, type Format, type Platform,
  type PostMetrics, type Scorecard, type ShotStep, type Stage, type WorkOrder, type WorkOrderStatus,
} from "./ops-core";

const globalForOps = global as unknown as { opsDb?: PrismaClient };

export function opsConfigured() {
  return Boolean(process.env.OPS_DATABASE_URL);
}

function client() {
  const url = process.env.OPS_DATABASE_URL;
  if (!url) throw new OpsError("The shared ops database isn't connected. Add OPS_DATABASE_URL in Vercel.");
  if (!globalForOps.opsDb) globalForOps.opsDb = new PrismaClient({ datasourceUrl: url, log: ["error"] });
  return globalForOps.opsDb;
}

async function q<T>(sql: string, ...params: unknown[]): Promise<T[]> {
  return client().$queryRawUnsafe<T[]>(sql, ...params);
}

type ItemRow = {
  id: string; brand_id: string; week: string; work_order_id: string | null; format: Format; platforms: Platform[]; stage: Stage; title: string;
  hook: string; script: string; shot_list: ShotStep[]; caption: string; hashtags: string[]; slot: string; notes: string; content_hash: string; created_by: string;
};
type OrderRow = { id: string; brand_id: string; week: string; from_dept: Department; to_dept: Department; kind: string; title: string; payload: Record<string, unknown>; status: WorkOrderStatus; parent_id: string | null };

const itemCols = "id::text, brand_id, week, work_order_id::text, format, platforms, stage, title, hook, script, shot_list, caption, hashtags, slot, notes, content_hash, created_by";
const toItem = (row: ItemRow): ContentItem => ({
  id: row.id, brandId: row.brand_id, week: row.week, workOrderId: row.work_order_id, format: row.format, platforms: row.platforms ?? [], stage: row.stage,
  title: row.title, hook: row.hook, script: row.script, shotList: Array.isArray(row.shot_list) ? row.shot_list : [], caption: row.caption, hashtags: row.hashtags ?? [],
  slot: row.slot, notes: row.notes, contentHash: row.content_hash, createdBy: row.created_by,
});
const toOrder = (row: OrderRow): WorkOrder => ({
  id: row.id, brandId: row.brand_id, week: row.week, fromDept: row.from_dept, toDept: row.to_dept, kind: row.kind, title: row.title, payload: row.payload ?? {},
  status: row.status, parentId: row.parent_id,
});

export async function listBrands(): Promise<Brand[]> {
  const rows = await q<{ id: string; name: string; channels: Platform[] }>("select id, name, channels from brands order by name");
  return rows.map((row) => ({ id: row.id, name: row.name, channels: row.channels ?? [] }));
}

async function brandById(id: string) {
  const [row] = await q<{ id: string; name: string; channels: Platform[] }>("select id, name, channels from brands where id = $1", id);
  if (!row) throw new OpsError("That brand isn't set up yet.");
  return { id: row.id, name: row.name, channels: row.channels ?? [] } satisfies Brand;
}

export async function weekView(brandId: string, week: string) {
  const [orders, items, card, weeks] = await Promise.all([
    q<OrderRow>("select id::text, brand_id, week, from_dept, to_dept, kind, title, payload, status, parent_id::text from work_orders where brand_id = $1 and week = $2 order by created_at", brandId, week),
    q<ItemRow>(`select ${itemCols} from content_items where brand_id = $1 and week = $2 order by created_at`, brandId, week),
    q<{ data: Scorecard }>("select data from scorecard_weekly where brand_id = $1 and week < $2 order by week desc limit 1", brandId, week),
    q<{ week: string }>("select distinct week from content_items where brand_id = $1 order by week desc limit 12", brandId),
  ]);
  return { orders: orders.map(toOrder), items: items.map(toItem), scorecard: card[0]?.data ?? null, weeks: weeks.map((row) => row.week) };
}

async function itemById(id: string) {
  const [row] = await q<ItemRow>(`select ${itemCols} from content_items where id = $1::uuid`, id);
  if (!row) throw new OpsError("That piece of content is gone.");
  return toItem(row);
}

// Andrew's decision, stored with the fingerprint of the version he saw.
export async function decide(id: string, decision: Decision, note: string, seenHash: string) {
  const item = await itemById(id);
  const next = decideItem(item, { by: "owner", decision, note, seenHash });
  await client().$transaction([
    client().$executeRawUnsafe("insert into approvals (content_item_id, decision, note, content_hash) values ($1::uuid, $2, $3, $4)", id, decision, note.trim().slice(0, 600), itemHash(item)),
    client().$executeRawUnsafe("update content_items set stage = $2, updated_at = now() where id = $1::uuid and stage = 'ready' and content_hash = $3", id, next.stage, item.contentHash),
  ]);
  return itemById(id);
}

// The orchestrator opens the week's work orders (once per brand and week).
export async function openWeek(brandId: string, week: string, focus: string[] = []) {
  const existing = await q<{ n: number }>("select count(*)::int as n from work_orders where brand_id = $1 and week = $2", brandId, week);
  if ((existing[0]?.n ?? 0) > 0) throw new OpsError("This week already has its work orders.");
  const brand = await brandById(brandId);
  const [card] = await q<{ data: Scorecard }>("select data from scorecard_weekly where brand_id = $1 and week < $2 order by week desc limit 1", brandId, week);
  const planned = planWeek(brand, week, card?.data ?? null, focus);
  for (const order of planned) {
    await q("insert into work_orders (brand_id, week, from_dept, to_dept, kind, title, payload) values ($1, $2, $3, $4, $5, $6, $7::jsonb)",
      order.brandId, order.week, order.fromDept, order.toDept, order.kind, order.title, JSON.stringify(order.payload));
  }
  return planned.length;
}

export async function setOrderStatus(id: string, status: WorkOrderStatus) {
  await q("update work_orders set status = $2, updated_at = now() where id = $1::uuid", id, status);
}

export type NewItem = Omit<ContentItem, "id" | "stage" | "contentHash" | "workOrderId"> & { workOrderKind?: string };

// Research and Creative save drafts here; the approval desk then freezes them for Andrew.
export async function saveDraft(input: NewItem, ready: boolean) {
  const draft: ContentItem = { ...input, id: "new", workOrderId: null, stage: "draft", contentHash: "" };
  const item = ready ? markReady(draft) : draft;
  const [order] = input.workOrderKind
    ? await q<{ id: string }>("select id::text from work_orders where brand_id = $1 and week = $2 and kind = $3 limit 1", input.brandId, input.week, input.workOrderKind)
    : [];
  const [row] = await q<{ id: string }>(
    `insert into content_items (brand_id, week, work_order_id, format, platforms, stage, title, hook, script, shot_list, caption, hashtags, slot, notes, content_hash, created_by)
     values ($1, $2, $3::uuid, $4, $5::text[], $6, $7, $8, $9, $10::jsonb, $11, $12::text[], $13, $14, $15, $16) returning id::text`,
    item.brandId, item.week, order?.id ?? null, item.format, item.platforms, item.stage, item.title, item.hook, item.script, JSON.stringify(item.shotList),
    item.caption, item.hashtags, item.slot, item.notes, item.contentHash, item.createdBy,
  );
  return row.id;
}

// The analytics loop records each post's numbers (typed in, or imported later).
export async function recordPost(brandId: string, metrics: PostMetrics & { contentItemId?: string | null; url?: string; postedAt?: string | null }) {
  await q(
    `insert into posts (brand_id, content_item_id, platform, format, url, posted_at, views, likes, comments, shares, saves, clicks, followers_gained)
     values ($1, $2::uuid, $3, $4, $5, $6::timestamptz, $7, $8, $9, $10, $11, $12, $13)`,
    brandId, metrics.contentItemId ?? null, metrics.platform, metrics.format, metrics.url ?? "", metrics.postedAt ?? null,
    metrics.views, metrics.likes, metrics.comments, metrics.shares, metrics.saves, metrics.clicks, metrics.followersGained,
  );
}

export async function postsForWeek(brandId: string, week: string): Promise<PostMetrics[]> {
  const rows = await q<{ platform: Platform; format: Format; views: number; likes: number; comments: number; shares: number; saves: number; clicks: number; followers_gained: number }>(
    `select platform, format, views, likes, comments, shares, saves, clicks, followers_gained from posts
     where brand_id = $1 and to_char(posted_at at time zone 'America/Chicago', 'IYYY-"W"IW') = $2`, brandId, week);
  return rows.map((row) => ({ platform: row.platform, format: row.format, views: row.views, likes: row.likes, comments: row.comments, shares: row.shares, saves: row.saves, clicks: row.clicks, followersGained: row.followers_gained }));
}

export async function saveScorecard(brandId: string, card: Scorecard) {
  await q("insert into scorecard_weekly (brand_id, week, data) values ($1, $2, $3::jsonb) on conflict (brand_id, week) do update set data = excluded.data, created_at = now()",
    brandId, card.week, JSON.stringify(card));
}
