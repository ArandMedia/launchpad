// The approval gate for everything the business agents prepare.
//
// The business team (marketing, sales, fulfillment, customer success, finance)
// only drafts. Anything that would reach a real person, publish something or
// move money is an OutboundAction, and it starts as a draft. Only Andrew can
// approve one, and the approval is tied to the exact content and amount he saw:
// change a word or a dollar afterwards and the approval no longer counts.
//
// There is deliberately no code here, or anywhere in the pipeline, that sends,
// posts, buys or pays. `gateCheck` is what a future sender must call first;
// `markDone` only records that an approved action was carried out.

export const OUTBOUND_KINDS = [
  "email",
  "sms",
  "social_post",
  "outreach_message",
  "publish",
  "listing",
  "price_change",
  "ad_spend",
  "purchase",
  "payment",
  "refund",
] as const;
export type OutboundKind = (typeof OUTBOUND_KINDS)[number];

export const OUTBOUND_LABELS: Record<OutboundKind, string> = {
  email: "Email",
  sms: "Text message",
  social_post: "Public social post",
  outreach_message: "Message to a partner or prospect",
  publish: "Publish a page or product",
  listing: "Store or marketplace listing",
  price_change: "Change a live price",
  ad_spend: "Paid ads",
  purchase: "Purchase",
  payment: "Payment",
  refund: "Refund",
};

// Kinds that move money. These must carry an amount, and the approval must
// name the same amount.
export const MONEY_KINDS: readonly OutboundKind[] = ["ad_spend", "purchase", "payment", "refund"];

export const AGENT_ROLES = ["lead", "marketing", "sales", "fulfillment", "customer_success", "finance", "auditor"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export type ActionStatus = "draft" | "approved" | "rejected" | "done";

export type Approval = {
  by: "owner";
  at: string;
  // Andrew's own words, for the record ("Yes, post it").
  note: string;
  contentHash: string;
  amountUsd: number | null;
};

export type OutboundAction = {
  id: string;
  plantId: string;
  owner: AgentRole;
  kind: OutboundKind;
  title: string;
  // Who it reaches, in words ("people who signed up", "local food banks").
  audience: string;
  channel: string;
  body: string;
  amountUsd: number | null;
  status: ActionStatus;
  contentHash: string;
  approval?: Approval;
  doneAt?: string;
  createdAt: string;
};

export class GateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GateError";
  }
}

const cut = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// FNV-1a over the parts that matter. Not for security against an attacker
// (the owner check is the security); it makes any edit after approval visible.
export function hashContent(action: Pick<OutboundAction, "kind" | "audience" | "channel" | "title" | "body" | "amountUsd">) {
  const input = JSON.stringify([action.kind, action.audience, action.channel, action.title, action.body, action.amountUsd]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export type DraftInput = {
  plantId: string;
  owner: AgentRole;
  kind: OutboundKind;
  title: string;
  audience: string;
  channel: string;
  body: string;
  amountUsd?: number | null;
};

export function draftAction(input: DraftInput, meta: { now: Date; makeId: () => string }): OutboundAction {
  if (!(OUTBOUND_KINDS as readonly string[]).includes(input.kind)) throw new GateError(`Unknown action kind: ${String(input.kind)}`);
  const money = MONEY_KINDS.includes(input.kind);
  const amount = input.amountUsd ?? null;
  if (money && (amount === null || !Number.isFinite(amount) || amount < 0)) throw new GateError(`${OUTBOUND_LABELS[input.kind]} needs an amount.`);
  const base = {
    kind: input.kind,
    title: cut(input.title, 200),
    audience: cut(input.audience, 300),
    channel: cut(input.channel, 120),
    body: cut(input.body, 4000),
    amountUsd: money ? Math.round(amount! * 100) / 100 : amount === null ? null : Math.round(amount * 100) / 100,
  };
  return {
    id: meta.makeId(),
    plantId: cut(input.plantId, 80),
    owner: input.owner,
    ...base,
    status: "draft",
    contentHash: hashContent(base),
    createdAt: meta.now.toISOString(),
  };
}

// Only the owner approves, only with his own words, and only the version he saw.
export function approve(action: OutboundAction, args: { by: string; note: string; now: Date; seenHash: string; seenAmountUsd?: number | null }): OutboundAction {
  if (args.by !== "owner") throw new GateError("Only Andrew can approve an outbound action.");
  const note = cut(args.note, 600);
  if (!note) throw new GateError("An approval needs Andrew's own words.");
  if (action.status === "done") throw new GateError("This action was already carried out.");
  const current = hashContent(action);
  if (current !== action.contentHash || args.seenHash !== current) throw new GateError("The draft changed after Andrew saw it. Show him the new version.");
  if (MONEY_KINDS.includes(action.kind) && (args.seenAmountUsd ?? null) !== action.amountUsd) throw new GateError("The amount Andrew approved doesn't match the draft.");
  return {
    ...action,
    status: "approved",
    approval: { by: "owner", at: args.now.toISOString(), note, contentHash: current, amountUsd: action.amountUsd },
  };
}

export function reject(action: OutboundAction): OutboundAction {
  if (action.status === "done") throw new GateError("This action was already carried out.");
  const { approval: _approval, ...rest } = action;
  return { ...rest, status: "rejected" };
}

// Any edit sends the action back to draft and drops the approval.
export function editAction(action: OutboundAction, changes: Partial<Pick<OutboundAction, "title" | "audience" | "channel" | "body" | "amountUsd">>): OutboundAction {
  if (action.status === "done") throw new GateError("This action was already carried out.");
  const { approval: _approval, ...rest } = action;
  const next = {
    ...rest,
    title: changes.title !== undefined ? cut(changes.title, 200) : action.title,
    audience: changes.audience !== undefined ? cut(changes.audience, 300) : action.audience,
    channel: changes.channel !== undefined ? cut(changes.channel, 120) : action.channel,
    body: changes.body !== undefined ? cut(changes.body, 4000) : action.body,
    amountUsd: changes.amountUsd !== undefined ? changes.amountUsd : action.amountUsd,
  };
  return { ...next, status: "draft", contentHash: hashContent(next) };
}

export type GateResult = { ok: boolean; reason: string };

// The one question any sender must ask before acting.
export function gateCheck(action: OutboundAction): GateResult {
  if (action.status !== "approved" && action.status !== "done") return { ok: false, reason: `Waiting for Andrew's yes (${action.status}).` };
  const approval = action.approval;
  if (!approval || approval.by !== "owner" || !approval.note) return { ok: false, reason: "No approval from Andrew on record." };
  const current = hashContent(action);
  if (approval.contentHash !== current || action.contentHash !== current) return { ok: false, reason: "The content changed after Andrew approved it." };
  if (MONEY_KINDS.includes(action.kind) && approval.amountUsd !== action.amountUsd) return { ok: false, reason: "The amount changed after Andrew approved it." };
  return { ok: true, reason: `Approved by Andrew on ${approval.at.slice(0, 10)}.` };
}

export function assertApproved(action: OutboundAction) {
  const result = gateCheck(action);
  if (!result.ok) throw new GateError(result.reason);
}

// Records that an approved action was carried out (by Andrew, or later by a
// sender he turns on). Refuses anything the gate doesn't pass.
export function markDone(action: OutboundAction, now: Date): OutboundAction {
  assertApproved(action);
  return { ...action, status: "done", doneAt: now.toISOString() };
}

export function waitingForAndrew(actions: OutboundAction[]) {
  return actions.filter((action) => action.status === "draft");
}
