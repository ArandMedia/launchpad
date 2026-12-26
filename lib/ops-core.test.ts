import { describe, expect, it } from "vitest";
import {
  CONTENT_AGENTS, DEPARTMENTS, LADDER_INFO, LADDER_RUNGS, DEPARTMENT_INFO, OpsError, brandRuleProblems, buildScorecard, decideItem, editItem, isWeek, isoWeekOf, itemHash, markReady, moveItem,
  planWeek, postingCheck, postingPack, weeklyMix, type ContentItem, type PostMetrics,
} from "./ops-core";

const draft = (changes: Partial<ContentItem> = {}): ContentItem => ({
  id: "c1", brandId: "grizzlydrew", week: "2027-W02", workOrderId: null, format: "short_video", platforms: ["tiktok", "instagram"], stage: "draft",
  title: "Spin test", hook: "I let a slot machine pick my next business.", script: "Beat 1. Beat 2.", shotList: [{ shot: "Wide", seconds: 3 }],
  caption: "Watch what it picked.", hashtags: ["business"], slot: "Tue 7:00 PM", notes: "", contentHash: "", createdBy: "post-writer", ...changes,
});

describe("departments", () => {
  it("lists every department once, with its division", () => {
    expect(new Set(DEPARTMENTS).size).toBe(DEPARTMENTS.length);
    for (const dept of DEPARTMENTS) expect(DEPARTMENT_INFO[dept].label).toBeTruthy();
  });
  it("has the 19 content agents", () => {
    expect(Object.values(CONTENT_AGENTS).flat().length).toBe(19);
  });
});

describe("content stages and Andrew's yes", () => {
  it("freezes a fingerprint when a draft goes to Andrew", () => {
    const ready = markReady(draft());
    expect(ready.stage).toBe("ready");
    expect(ready.contentHash).toBe(itemHash(ready));
  });

  it("won't send an incomplete draft", () => {
    expect(() => markReady(draft({ caption: "" }))).toThrow(OpsError);
    expect(() => markReady(draft({ platforms: [] }))).toThrow(OpsError);
    expect(() => markReady(draft({ hook: "" }))).toThrow(OpsError);
  });

  it("flags copy that names the tools behind the work", () => {
    expect(brandRuleProblems("This video was AI-generated")).toHaveLength(1);
    expect(brandRuleProblems("Made with ChatGPT")).toHaveLength(1);
    expect(brandRuleProblems("I built this on camera in a weekend")).toHaveLength(0);
    expect(() => markReady(draft({ caption: "Made with AI tools, AI-powered edit" }))).toThrow(OpsError);
  });

  it("only Andrew approves, with a word, on the version he saw", () => {
    const ready = markReady(draft());
    expect(() => decideItem(ready, { by: "agent", decision: "approved", note: "yes", seenHash: ready.contentHash })).toThrow(OpsError);
    expect(() => decideItem(ready, { by: "owner", decision: "approved", note: " ", seenHash: ready.contentHash })).toThrow(OpsError);
    expect(() => decideItem(ready, { by: "owner", decision: "approved", note: "yes", seenHash: "deadbeef" })).toThrow(OpsError);
    const tampered = { ...ready, caption: "Something else" };
    expect(() => decideItem(tampered, { by: "owner", decision: "approved", note: "yes", seenHash: ready.contentHash })).toThrow(OpsError);
    expect(decideItem(ready, { by: "owner", decision: "approved", note: "yes", seenHash: ready.contentHash }).stage).toBe("approved");
  });

  it("asks for a reason with a change request or a no", () => {
    const ready = markReady(draft());
    expect(() => decideItem(ready, { by: "owner", decision: "changes", note: "", seenHash: ready.contentHash })).toThrow(OpsError);
    expect(decideItem(ready, { by: "owner", decision: "changes", note: "Shorter hook", seenHash: ready.contentHash }).stage).toBe("changes");
  });

  it("can't be approved by a plain move", () => {
    expect(() => moveItem(markReady(draft()), "approved")).toThrow(OpsError);
    expect(() => moveItem(draft(), "posted")).toThrow(OpsError);
  });

  it("an edit after approval voids the yes", () => {
    const ready = markReady(draft());
    const approved = decideItem(ready, { by: "owner", decision: "approved", note: "yes", seenHash: ready.contentHash });
    expect(postingCheck(approved, ready.contentHash).ok).toBe(true);
    const edited = editItem(approved, { caption: "New words" });
    expect(edited.stage).toBe("draft");
    expect(postingCheck(edited, ready.contentHash).ok).toBe(false);
    expect(postingCheck({ ...approved, caption: "Sneaky" }, ready.contentHash).ok).toBe(false);
    expect(postingCheck(ready, null).ok).toBe(false);
  });

  it("only schedules what was approved", () => {
    const ready = markReady(draft());
    const approved = decideItem(ready, { by: "owner", decision: "approved", note: "yes", seenHash: ready.contentHash });
    expect(moveItem(approved, "scheduled").stage).toBe("scheduled");
    expect(() => moveItem({ ...approved, caption: "changed" }, "scheduled")).toThrow(OpsError);
  });

  it("builds a posting pack per platform", () => {
    const pack = postingPack(draft());
    expect(pack).toHaveLength(2);
    expect(pack[0].caption).toContain("#business");
  });
});

describe("superfan ladder", () => {
  it("has four rungs, each with its move", () => {
    expect(LADDER_RUNGS).toEqual(["stranger", "recogniser", "familiar", "superfan"]);
    for (const rung of LADDER_RUNGS) expect(LADDER_INFO[rung].move).toBeTruthy();
  });
});

describe("weeks", () => {
  it("names ISO weeks", () => {
    expect(isoWeekOf(new Date("2027-01-06T12:00:00Z"))).toBe("2027-W01");
    expect(isoWeekOf(new Date("2027-01-11T12:00:00Z"))).toBe("2027-W02");
    expect(isoWeekOf(new Date("2026-12-31T12:00:00Z"))).toBe("2026-W53");
    expect(isWeek("2027-W02")).toBe(true);
    expect(isWeek("2027-W60")).toBe(false);
  });
});

const post = (format: PostMetrics["format"], views: number, likes = 0): PostMetrics => ({
  platform: "tiktok", format, views, likes, comments: 0, shares: 0, saves: 0, clicks: 0, followersGained: 1,
});

describe("analytics loop", () => {
  it("adds up the week", () => {
    const card = buildScorecard("2027-W02", [post("short_video", 1000, 50), post("carousel", 200, 10)], { leads: 2, salesUsd: 19 });
    expect(card.posts).toBe(2);
    expect(card.views).toBe(1200);
    expect(card.engagementRate).toBe(0.05);
    expect(card.followersGained).toBe(2);
    expect(card.leads).toBe(2);
    expect(card.commentsPerPost).toBe(0);
  });

  it("tracks longevity: comments per post and saves plus shares per 1,000 views", () => {
    const rows = [{ ...post("short_video", 1000), comments: 10, saves: 4, shares: 1 }, { ...post("short_video", 1000), comments: 2, saves: 0, shares: 0 }];
    const card = buildScorecard("2027-W02", rows);
    expect(card.commentsPerPost).toBe(6);
    expect(card.savesSharesPer1k).toBe(2.5);
  });

  it("won't pick a winner on too few posts", () => {
    const card = buildScorecard("2027-W02", [post("short_video", 1000), post("carousel", 10)]);
    expect(card.best).toBeNull();
    expect(card.notes.join(" ")).toContain("Too early");
  });

  it("picks the best and worst format once each has enough posts", () => {
    const shorts = [1, 2, 3].map(() => post("short_video", 2000, 100));
    const carousels = [1, 2, 3].map(() => post("carousel", 300, 6));
    const card = buildScorecard("2027-W02", [...shorts, ...carousels]);
    expect(card.best).toBe("short_video");
    expect(card.worst).toBe("carousel");
    const mix = weeklyMix(card);
    expect(mix.short_video).toBe(4);
    expect(mix.carousel).toBe(0);
  });

  it("ignores junk numbers", () => {
    const card = buildScorecard("2027-W02", [post("short_video", -5), post("short_video", Number.NaN)]);
    expect(card.views).toBe(0);
  });
});

describe("orchestrator", () => {
  it("opens the week as a chain of work orders through the orchestrator", () => {
    const orders = planWeek({ id: "grizzlydrew", name: "GrizzlyDrew", channels: ["tiktok"] }, "2027-W02", null, ["45-day habit reset"]);
    expect(orders.map((order) => order.toDept)).toEqual(["analytics", "research", "creative", "quality", "distribution", "search"]);
    expect(orders.every((order) => order.fromDept === "orchestrator")).toBe(true);
    expect(orders[1].payload.mix).toEqual({ short_video: 3, carousel: 1, long_video: 1, email: 1 });
    expect(orders[4].payload.onlyApproved).toBe(true);
    expect(orders[1].payload.ladder).toEqual({ signatureEpisodes: 1, stancePosts: 1, replyVideos: 1 });
  });

  it("refuses a bad week", () => {
    expect(() => planWeek({ id: "g", name: "G", channels: [] }, "next week", null)).toThrow(OpsError);
  });
});
