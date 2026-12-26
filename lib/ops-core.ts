// ArandMedia's AI departments: the shared rules every department follows.
//
// Pure functions only (no database, no network), so they can be tested and
// reused by the Departments tab, the weekly orchestrator run and the agents.
//
// The shape, from the blueprint (Claude Doc "ArandMedia AI departments
// blueprint", Dec 23 2026): one orchestrator, five divisions that match the
// Garden's five parts, and departments that never call each other directly.
// Every hand-off is a work order. Nothing here posts, sends or spends: content
// stops at "approved", and only Andrew approves, on the exact version he saw.

export const DIVISIONS = ["hq", "ideation", "marketing", "sales", "operations", "finance"] as const;
export type Division = (typeof DIVISIONS)[number];

export const DEPARTMENTS = [
  "orchestrator", "quality", "analytics",
  "research", "creative", "distribution", "search",
  "leads", "email",
  "fulfillment", "customer_success",
  "finance",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_INFO: Record<Department, { label: string; division: Division; job: string }> = {
  orchestrator: { label: "Orchestrator", division: "hq", job: "Sets each week's work orders and passes every hand-off on." },
  quality: { label: "Quality and approval", division: "hq", job: "Checks every hand-off and holds the approval gate." },
  analytics: { label: "Analytics loop", division: "hq", job: "Reads last week's posts, leads and sales and writes the scorecard." },
  research: { label: "Research and Content", division: "marketing", job: "Finds what the audience wants and writes briefs, scripts and captions." },
  creative: { label: "Creative Studio", division: "marketing", job: "Turns scripts into shot lists, graphics, edits and thumbnails." },
  distribution: { label: "Distribution and Community", division: "marketing", job: "Schedules approved posts and drafts replies to comments and messages." },
  search: { label: "Search and Website", division: "marketing", job: "Turns the best posts into pages and keeps the sites found in search." },
  leads: { label: "Leads and Booking", division: "sales", job: "Catches interested people and books the next step." },
  email: { label: "Email and Nurture", division: "sales", job: "Writes follow-ups and newsletters for people who asked to hear more." },
  fulfillment: { label: "Fulfillment", division: "operations", job: "Delivers what was sold." },
  customer_success: { label: "Customer success", division: "operations", job: "Onboards and keeps customers and sends their feedback to Ideation." },
  finance: { label: "Finance", division: "finance", job: "Keeps the books and checks every plan's numbers." },
};

// The content machine's 19 agents. Each has one job; the files live in .claude/agents.
export const CONTENT_AGENTS: Record<"research" | "creative" | "distribution" | "search", { file: string; label: string }[]> = {
  research: [
    { file: "trend-spotter", label: "Trend spotter" },
    { file: "audience-researcher", label: "Audience researcher" },
    { file: "keyword-finder", label: "Keyword finder" },
    { file: "post-writer", label: "Post writer" },
    { file: "email-writer", label: "Email writer" },
  ],
  creative: [
    { file: "video-maker", label: "Video maker" },
    { file: "graphic-designer", label: "Graphic designer" },
    { file: "voiceover", label: "Voiceover" },
    { file: "editor", label: "Editor" },
    { file: "approval-desk", label: "Approval desk" },
  ],
  distribution: [
    { file: "scheduler", label: "Scheduler" },
    { file: "short-form-poster", label: "Short-form poster" },
    { file: "long-form-poster", label: "Long-form poster" },
    { file: "comment-dm-agent", label: "Comment and DM agent" },
    { file: "escalation", label: "Escalation" },
  ],
  search: [
    { file: "seo-writer", label: "SEO writer" },
    { file: "rank-tracker", label: "Rank tracker" },
    { file: "page-updater", label: "Page updater" },
    { file: "repurposer", label: "Repurposer" },
  ],
};

// GrizzlyDrew's content strategy: the superfan ladder (Andrew sent it Dec 26
// 2026). Every item says which rung it works on, and each week covers all four.
export const LADDER_RUNGS = ["stranger", "recogniser", "familiar", "superfan"] as const;
export type LadderRung = (typeof LADDER_RUNGS)[number];
export const LADDER_INFO: Record<LadderRung, { label: string; move: string }> = {
  stranger: { label: "Stranger", move: "Call their name: the first two seconds name the viewer and their problem." },
  recogniser: { label: "Recogniser", move: "Signature series: same set, same opener, same sign-off, every week." },
  familiar: { label: "Familiar", move: "Show who Andrew is: opinions, stances and values, not just the content." },
  superfan: { label: "Superfan", move: "Reply back: answer comments on camera and make more of what they ask for." },
};
// What the research department must cover each week, on top of the format mix.
export const WEEKLY_LADDER = { signatureEpisodes: 1, stancePosts: 1, replyVideos: 1 } as const;

export const FORMATS = ["short_video", "long_video", "carousel", "post", "email"] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_LABELS: Record<Format, string> = {
  short_video: "Short video",
  long_video: "Long video",
  carousel: "Carousel",
  post: "Text post",
  email: "Email",
};

export const PLATFORMS = ["tiktok", "instagram", "youtube", "youtube_shorts", "linkedin", "email"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  youtube_shorts: "YouTube Shorts",
  linkedin: "LinkedIn",
  email: "Email",
};

export const STAGES = ["idea", "brief", "draft", "ready", "approved", "changes", "rejected", "scheduled", "posted"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  idea: "Idea",
  brief: "Brief",
  draft: "Draft",
  ready: "Ready for you",
  approved: "Approved",
  changes: "Changes asked",
  rejected: "Rejected",
  scheduled: "Scheduled",
  posted: "Posted",
};

// Which stage can follow which. "approved" only comes from an owner decision
// (decideItem), never from a plain move, and "scheduled" only after approval.
const NEXT: Record<Stage, Stage[]> = {
  idea: ["brief", "rejected"],
  brief: ["draft", "rejected"],
  draft: ["ready", "rejected"],
  ready: ["draft"],
  approved: ["scheduled", "draft"],
  changes: ["draft"],
  rejected: [],
  scheduled: ["posted", "approved"],
  posted: [],
};

export class OpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpsError";
  }
}

export type ShotStep = { shot: string; seconds: number };

export type ContentItem = {
  id: string;
  brandId: string;
  week: string;
  workOrderId: string | null;
  format: Format;
  platforms: Platform[];
  stage: Stage;
  title: string;
  hook: string;
  script: string;
  shotList: ShotStep[];
  caption: string;
  hashtags: string[];
  slot: string;
  notes: string;
  contentHash: string;
  createdBy: string;
};

export type WorkOrderStatus = "open" | "in_progress" | "done" | "blocked";
export type WorkOrder = {
  id: string;
  brandId: string;
  week: string;
  fromDept: Department;
  toDept: Department;
  kind: string;
  title: string;
  payload: Record<string, unknown>;
  status: WorkOrderStatus;
  parentId: string | null;
};

export type Decision = "approved" | "changes" | "rejected";

// FNV-1a over everything that would go out. Same idea as lib/approval-gate.ts:
// any edit after Andrew looked changes the fingerprint and voids his yes.
export function itemHash(item: Pick<ContentItem, "format" | "platforms" | "title" | "hook" | "script" | "caption" | "hashtags" | "slot">) {
  const input = JSON.stringify([item.format, [...item.platforms].sort(), item.title, item.hook, item.script, item.caption, [...item.hashtags], item.slot]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function moveItem(item: ContentItem, to: Stage): ContentItem {
  if (to === "approved") throw new OpsError("Only Andrew approves content, on the Departments screen.");
  if (!NEXT[item.stage].includes(to)) throw new OpsError(`Can't move from ${STAGE_LABELS[item.stage]} to ${STAGE_LABELS[to]}.`);
  if (to === "scheduled") {
    const check = postingCheck(item, null);
    if (!check.ok) throw new OpsError(check.reason);
  }
  return { ...item, stage: to };
}

// Editing anything that goes out sends the item back to draft and drops the fingerprint.
export function editItem(item: ContentItem, changes: Partial<Pick<ContentItem, "title" | "hook" | "script" | "caption" | "hashtags" | "slot" | "platforms">>): ContentItem {
  if (item.stage === "posted") throw new OpsError("This one is already live.");
  const next = { ...item, ...changes };
  return { ...next, stage: "draft", contentHash: "" };
}

// The approval desk hands an item to Andrew: freeze its fingerprint.
export function markReady(item: ContentItem): ContentItem {
  if (item.stage !== "draft") throw new OpsError("Only a draft can go to Andrew.");
  const problems = readinessProblems(item);
  if (problems.length) throw new OpsError(problems.join(" "));
  return { ...item, stage: "ready", contentHash: itemHash(item) };
}

export function readinessProblems(item: ContentItem): string[] {
  const problems: string[] = [];
  if (!item.title.trim()) problems.push("It needs a title.");
  if (!item.platforms.length) problems.push("Pick at least one platform.");
  if (item.format !== "email" && !item.caption.trim()) problems.push("It needs a caption.");
  if ((item.format === "short_video" || item.format === "long_video") && !item.hook.trim()) problems.push("A video needs a hook.");
  if ((item.format === "short_video" || item.format === "long_video") && !item.script.trim()) problems.push("A video needs a script.");
  problems.push(...brandRuleProblems(`${item.title}\n${item.hook}\n${item.script}\n${item.caption}`));
  return problems;
}

// Andrew's own rule (Dec 25 2026) for anything customers see: the tools behind
// the work are ArandMedia's own process, so copy doesn't call them out. This
// flags copy for a human look; it never changes what someone asked a person.
const PROCESS_WORDS = [/\bAI[- ]?(generated|powered|made|created|written)\b/i, /\bmade (with|by) AI\b/i, /\bchat ?gpt\b/i, /\bclaude\b/i, /\bgenerative AI\b/i];
export function brandRuleProblems(text: string): string[] {
  return PROCESS_WORDS.some((pattern) => pattern.test(text))
    ? ["The copy names the tools behind the work. Talk about the result instead."]
    : [];
}

// Only Andrew decides, with his own words, on the exact version he saw.
export function decideItem(item: ContentItem, args: { by: string; decision: Decision; note: string; seenHash: string }): ContentItem {
  if (args.by !== "owner") throw new OpsError("Only Andrew decides on content.");
  const note = args.note.trim().slice(0, 600);
  if (args.decision === "approved" && !note) throw new OpsError("A yes needs a word from you, even just \"yes\".");
  if (args.decision !== "approved" && !note) throw new OpsError("Say what to change, or why not.");
  if (item.stage !== "ready") throw new OpsError(`This one is ${STAGE_LABELS[item.stage].toLowerCase()}, not waiting for you.`);
  const current = itemHash(item);
  if (item.contentHash !== current || args.seenHash !== current) throw new OpsError("This changed after you opened it. Look at the new version.");
  return { ...item, stage: args.decision };
}

export type PostingResult = { ok: boolean; reason: string };

// What any poster must ask first. `approvedHash` is the fingerprint stored with
// Andrew's latest "approved" decision; without one, nothing goes out.
export function postingCheck(item: ContentItem, approvedHash: string | null): PostingResult {
  if (item.stage !== "approved" && item.stage !== "scheduled") return { ok: false, reason: `Waiting for your yes (${STAGE_LABELS[item.stage].toLowerCase()}).` };
  const current = itemHash(item);
  if (item.contentHash !== current) return { ok: false, reason: "The content changed after you approved it." };
  if (approvedHash !== null && approvedHash !== current) return { ok: false, reason: "Your yes was for a different version." };
  return { ok: true, reason: "Approved by you." };
}

// ISO week like "2027-W02", from a date.
export function isoWeekOf(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function isWeek(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(value);
}

// ---------- Analytics loop ----------

export type PostMetrics = {
  platform: Platform;
  format: Format;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  followersGained: number;
};

export type FormatScore = { format: Format; posts: number; avgViews: number; engagementRate: number };
export type Scorecard = {
  week: string;
  posts: number;
  views: number;
  engagementRate: number;
  followersGained: number;
  clicks: number;
  byPlatform: { platform: Platform; posts: number; views: number }[];
  byFormat: FormatScore[];
  best: Format | null;
  worst: Format | null;
  leads: number;
  salesUsd: number;
  // Longevity over raw growth: people who talk back and keep it.
  commentsPerPost: number;
  savesSharesPer1k: number;
  notes: string[];
};

const clean = (value: number) => (Number.isFinite(value) && value > 0 ? Math.round(value) : 0);
const rate = (engaged: number, views: number) => (views > 0 ? Math.round((engaged / views) * 10000) / 10000 : 0);
// A format needs this many posts before the loop trusts its numbers.
export const MIN_POSTS_TO_JUDGE = 3;

export function buildScorecard(week: string, posts: PostMetrics[], extra: { leads?: number; salesUsd?: number } = {}): Scorecard {
  const rows = posts.map((post) => ({ ...post, views: clean(post.views), likes: clean(post.likes), comments: clean(post.comments), shares: clean(post.shares), saves: clean(post.saves), clicks: clean(post.clicks), followersGained: clean(post.followersGained) }));
  const engaged = (row: (typeof rows)[number]) => row.likes + row.comments + row.shares + row.saves;
  const views = rows.reduce((sum, row) => sum + row.views, 0);
  const byPlatform = PLATFORMS.map((platform) => {
    const list = rows.filter((row) => row.platform === platform);
    return { platform, posts: list.length, views: list.reduce((sum, row) => sum + row.views, 0) };
  }).filter((entry) => entry.posts > 0);
  const byFormat: FormatScore[] = FORMATS.map((format) => {
    const list = rows.filter((row) => row.format === format);
    const formatViews = list.reduce((sum, row) => sum + row.views, 0);
    return { format, posts: list.length, avgViews: list.length ? Math.round(formatViews / list.length) : 0, engagementRate: rate(list.reduce((sum, row) => sum + engaged(row), 0), formatViews) };
  }).filter((entry) => entry.posts > 0);
  // Judge formats on reach and engagement together, and only with enough posts.
  const judged = byFormat.filter((entry) => entry.posts >= MIN_POSTS_TO_JUDGE && entry.format !== "email");
  const score = (entry: FormatScore) => entry.avgViews * (1 + entry.engagementRate * 10);
  const sorted = [...judged].sort((a, b) => score(b) - score(a));
  const notes: string[] = [];
  if (!rows.length) notes.push("No posts measured this week.");
  else if (judged.length < 2) notes.push(`Too early to pick a winning format: each needs ${MIN_POSTS_TO_JUDGE} posts.`);
  return {
    week,
    posts: rows.length,
    views,
    engagementRate: rate(rows.reduce((sum, row) => sum + engaged(row), 0), views),
    followersGained: rows.reduce((sum, row) => sum + row.followersGained, 0),
    clicks: rows.reduce((sum, row) => sum + row.clicks, 0),
    byPlatform,
    byFormat,
    best: sorted.length >= 2 ? sorted[0].format : null,
    worst: sorted.length >= 2 ? sorted[sorted.length - 1].format : null,
    leads: clean(extra.leads ?? 0),
    commentsPerPost: rows.length ? Math.round((rows.reduce((sum, row) => sum + row.comments, 0) / rows.length) * 10) / 10 : 0,
    savesSharesPer1k: views > 0 ? Math.round((rows.reduce((sum, row) => sum + row.saves + row.shares, 0) / views) * 10000) / 10 : 0,
    salesUsd: Math.max(0, Math.round((extra.salesUsd ?? 0) * 100) / 100),
    notes,
  };
}

// ---------- Orchestrator ----------

export type Brand = { id: string; name: string; channels: Platform[] };

// Starting mix for a week on free tools: one person can film this.
export const DEFAULT_MIX: Partial<Record<Format, number>> = { short_video: 3, carousel: 1, long_video: 1, email: 1 };

// Shift one slot toward the format that worked and away from the one that didn't.
export function weeklyMix(scorecard: Scorecard | null, base: Partial<Record<Format, number>> = DEFAULT_MIX) {
  const mix: Partial<Record<Format, number>> = { ...base };
  if (scorecard?.best && scorecard.worst && scorecard.best !== scorecard.worst && (mix[scorecard.worst] ?? 0) > 0) {
    mix[scorecard.worst] = (mix[scorecard.worst] ?? 0) - 1;
    mix[scorecard.best] = (mix[scorecard.best] ?? 0) + 1;
  }
  return mix;
}

export type PlannedOrder = Omit<WorkOrder, "id" | "status" | "parentId"> & { step: number };

// The week's chain of work orders. Departments never call each other: each
// order goes back through the orchestrator, which opens the next one.
export function planWeek(brand: Brand, week: string, scorecard: Scorecard | null, focus: string[] = []): PlannedOrder[] {
  if (!isWeek(week)) throw new OpsError("Pick a week like 2027-W02.");
  const mix = weeklyMix(scorecard);
  const count = Object.values(mix).reduce((sum, value) => sum + (value ?? 0), 0);
  const base = { brandId: brand.id, week };
  return [
    { ...base, step: 1, fromDept: "orchestrator", toDept: "analytics", kind: "scorecard", title: `Scorecard for the week before ${week}`, payload: { previous: scorecard?.week ?? null } },
    { ...base, step: 2, fromDept: "orchestrator", toDept: "research", kind: "briefs", title: `${count} briefs for ${brand.name}`, payload: { mix, focus: focus.slice(0, 5), best: scorecard?.best ?? null, channels: brand.channels, ladder: WEEKLY_LADDER } },
    { ...base, step: 3, fromDept: "orchestrator", toDept: "creative", kind: "assets", title: "Shot lists, graphics and edits for each brief", payload: {} },
    { ...base, step: 4, fromDept: "orchestrator", toDept: "quality", kind: "approval_bundle", title: "Bundle the week for Andrew's yes", payload: { checks: ["brand rules", "every claim has a source", "platforms set"] } },
    { ...base, step: 5, fromDept: "orchestrator", toDept: "distribution", kind: "schedule", title: "Schedule what Andrew approved", payload: { onlyApproved: true } },
    { ...base, step: 6, fromDept: "orchestrator", toDept: "search", kind: "repurpose", title: "Turn the best post into a page or long video", payload: {} },
  ];
}

// The posting pack the scheduler hands over for an approved item: everything a
// person (or a scheduler Andrew turns on later) needs, nothing more.
export function postingPack(item: ContentItem) {
  return item.platforms.map((platform) => ({
    platform: PLATFORM_LABELS[platform],
    slot: item.slot,
    caption: platform === "email" ? item.script : [item.caption, item.hashtags.map((tag) => `#${tag.replace(/^#/, "")}`).join(" ")].filter(Boolean).join("\n\n"),
  }));
}
