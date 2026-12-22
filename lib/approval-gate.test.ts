import { describe, expect, it } from "vitest";
import { GateError, approve, assertApproved, draftAction, editAction, gateCheck, hashContent, markDone, reject, waitingForAndrew } from "./approval-gate";

const now = new Date("2026-12-22T12:00:00Z");
let counter = 0;
const meta = { now, makeId: () => `a${++counter}` };
const post = () => draftAction({ plantId: "p1", owner: "marketing", kind: "social_post", title: "Launch", audience: "Followers", channel: "Social", body: "We built it." }, meta);
const ads = () => draftAction({ plantId: "p1", owner: "marketing", kind: "ad_spend", title: "Ads", audience: "Searchers", channel: "Search ads", body: "Test", amountUsd: 90 }, meta);

describe("approval gate", () => {
  it("starts every outbound step as a draft that the gate refuses", () => {
    const action = post();
    expect(action.status).toBe("draft");
    expect(gateCheck(action).ok).toBe(false);
    expect(() => assertApproved(action)).toThrow(GateError);
    expect(() => markDone(action, now)).toThrow(GateError);
    expect(waitingForAndrew([action])).toHaveLength(1);
  });

  it("needs an amount on every money step", () => {
    expect(() => draftAction({ plantId: "p1", owner: "finance", kind: "payment", title: "Pay", audience: "Vendor", channel: "Card", body: "x" }, meta)).toThrow("needs an amount");
    expect(() => draftAction({ plantId: "p1", owner: "finance", kind: "purchase", title: "Buy", audience: "Vendor", channel: "Card", body: "x", amountUsd: -5 }, meta)).toThrow("needs an amount");
  });

  it("lets only Andrew approve, in his own words, the version he saw", () => {
    const action = post();
    expect(() => approve(action, { by: "marketing", note: "yes", now, seenHash: action.contentHash })).toThrow("Only Andrew");
    expect(() => approve(action, { by: "owner", note: "  ", now, seenHash: action.contentHash })).toThrow("own words");
    expect(() => approve(action, { by: "owner", note: "yes", now, seenHash: "00000000" })).toThrow("changed after Andrew saw it");
    const approved = approve(action, { by: "owner", note: "Yes, post it", now, seenHash: action.contentHash });
    expect(gateCheck(approved).ok).toBe(true);
    expect(markDone(approved, now).status).toBe("done");
  });

  it("ties a money approval to the amount Andrew saw", () => {
    const action = ads();
    expect(() => approve(action, { by: "owner", note: "yes", now, seenHash: action.contentHash, seenAmountUsd: 50 })).toThrow("amount");
    const approved = approve(action, { by: "owner", note: "Yes, $90", now, seenHash: action.contentHash, seenAmountUsd: 90 });
    expect(gateCheck(approved).ok).toBe(true);
  });

  it("drops the approval when anything changes", () => {
    const action = post();
    const approved = approve(action, { by: "owner", note: "yes", now, seenHash: action.contentHash });
    const edited = editAction(approved, { body: "We built it, and it's free." });
    expect(edited.status).toBe("draft");
    expect(edited.approval).toBeUndefined();
    expect(gateCheck(edited).ok).toBe(false);
  });

  it("catches content changed behind the gate's back", () => {
    const action = post();
    const approved = approve(action, { by: "owner", note: "yes", now, seenHash: action.contentHash });
    const tampered = { ...approved, body: "Something else" };
    expect(gateCheck(tampered).ok).toBe(false);
    const spend = ads();
    const approvedSpend = approve(spend, { by: "owner", note: "yes", now, seenHash: spend.contentHash, seenAmountUsd: 90 });
    expect(gateCheck({ ...approvedSpend, amountUsd: 900 }).ok).toBe(false);
    expect(hashContent(tampered)).not.toBe(approved.contentHash);
  });

  it("can reject a draft, and never touches one that's done", () => {
    const action = post();
    expect(reject(action).status).toBe("rejected");
    const done = markDone(approve(action, { by: "owner", note: "yes", now, seenHash: action.contentHash }), now);
    expect(() => editAction(done, { body: "x" })).toThrow("already carried out");
    expect(() => reject(done)).toThrow("already carried out");
  });

  it("refuses an unknown kind", () => {
    expect(() => draftAction({ plantId: "p1", owner: "sales", kind: "wire" as never, title: "x", audience: "x", channel: "x", body: "x" }, meta)).toThrow("Unknown action kind");
  });
});
