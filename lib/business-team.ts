import { draftAction, type AgentRole, type OutboundAction } from "./approval-gate";
import { BENCHMARKS, TARGETS } from "./garden-benchmarks";
import { STRUCTURE_LABELS, type Plant, type Structure } from "./garden-core";
import { AFFORDABLE_CEILING, economicsFor, kpisFor, projectFinances, type SeedProfile } from "./garden-structure";

// The business team: what happens after the dev team ships a product.
//
// Five roles, each a Claude Code agent in .claude/agents/, each with a free,
// rule-based starting point here so the numbers are computed in code and the
// agents only write the words around them:
//
//   marketing -> sales -> fulfillment -> customer success -> finance
//
// Every hand-off says what it carries, so the next role (and the pipeline
// auditor) can check it. Nothing here sends, posts, buys or pays: every
// outbound step is a draft behind the approval gate (lib/approval-gate.ts).

export const BUSINESS_ROLES = ["marketing", "sales", "fulfillment", "customer_success", "finance"] as const;
export type BusinessRole = (typeof BUSINESS_ROLES)[number];
export const ROLE_LABELS: Record<AgentRole, string> = {
  lead: "Lead (Claude)",
  marketing: "Marketing",
  sales: "Sales",
  fulfillment: "Fulfillment",
  customer_success: "Customer success",
  finance: "Finance",
  auditor: "Pipeline auditor",
};

// What the dev team hands over when a product is built: the lead fills this in
// from the dev team's pull request and QA and review reports.
export type ProductRelease = {
  plantId: string;
  name: string;
  summary: string;
  delivery: "digital" | "physical" | "service";
  priceUsd: number;
  per: "month" | "sale";
  freeTier: boolean;
  features: string[];
  pullRequest: number | null;
  qaVerdict: "PASS" | "FAIL" | "none";
  reviewVerdict: "APPROVE" | "REQUEST CHANGES" | "none";
  ciPassed: boolean;
  liveUrl: string | null;
  // Physical goods only: who makes and ships them.
  fulfillmentPartner: "none" | "printful" | "manual";
  // True for a stand-in used in a dry run; the auditor never passes one as a real build.
  simulated: boolean;
};

export type Handoff = { from: AgentRole; to: AgentRole; artifact: string; carries: Record<string, number | string | boolean | null> };

export type Channel = { name: string; share: number; paid: boolean; why: string };

export type MarketingOut = {
  targetNewCustomers: number;
  acquisitionUsd: number;
  monthlyBudgetUsd: number;
  paidBudgetUsd: number;
  conversion: number | null;
  // Free sign-ups or visits needed each month to reach the target, from the benchmark conversion rate.
  visitorsNeeded: number | null;
  channels: Channel[];
  messages: string[];
};

export type FunnelStage = { stage: string; perMonth: number | null };
export type SalesOut = {
  offer: { priceUsd: number; per: "month" | "sale"; freeTier: boolean; promise: string };
  targetNewCustomers: number;
  funnel: FunnelStage[];
  // The automated follow-up after someone signs up. Each step is a draft action.
  sequence: { day: number; step: string; actionId: string }[];
};

export type FulfillmentOut = {
  mode: "instant_digital" | "print_on_demand" | "made_by_hand" | "service_hours";
  partner: ProductRelease["fulfillmentPartner"];
  unitCostUsd: number;
  steps: string[];
  serviceLevel: string;
  andrewSteps: string[];
};

export type CustomerSuccessOut = {
  churnTarget: number | null;
  onboarding: string[];
  checkIns: { day: number; what: string }[];
  // Customer notes go back to the Exaptation Engine as new problem-first seeds.
  feedbackLoop: string;
};

export type FinanceMonth = { month: number; customers: number; revenueUsd: number; fulfillmentUsd: number; marketingUsd: number; fixedUsd: number; netUsd: number; cumulativeUsd: number };
export type FinanceOut = {
  structure: Structure;
  months: FinanceMonth[];
  breakEvenMonth: number | null;
  cashNeededUsd: number;
  grossMargin: number;
  ltvToCac: number | null;
  paybackMonths: number | null;
  guardrails: { minGrossMargin: number; maxAcquisitionUsd: number | null; priceCeilingUsd: number | null };
  omnis: { priceUsd: number; ceilingUsd: number | null; affordable: boolean; freeTier: boolean };
};

export type LaunchKit = {
  plantId: string;
  builtAt: string;
  structure: Structure;
  profile: SeedProfile;
  release: ProductRelease;
  marketing: MarketingOut;
  sales: SalesOut;
  fulfillment: FulfillmentOut;
  customerSuccess: CustomerSuccessOut;
  finance: FinanceOut;
  handoffs: Handoff[];
  actions: OutboundAction[];
};

export class PipelineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PipelineError";
  }
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const usd = (value: number) => `$${round2(value).toLocaleString("en-US")}`;

export function kitInputs(plant: Plant) {
  const profile = plant.analysis?.profile ?? plant.profile;
  const structure = plant.plan?.structure;
  if (!plant.plan || !structure) throw new PipelineError("The Garden hasn't written a plan for this seed yet.");
  if (!profile) throw new PipelineError("The Garden hasn't scored this seed's structures yet.");
  return { profile, structure, plan: plant.plan };
}

// ---- Marketing ----------------------------------------------------------------

function channelsFor(profile: SeedProfile, ltvToCac: number | null): Channel[] {
  // Free channels first. Paid ads only when a customer is worth at least three
  // times what they cost to win, and even then only a slice.
  const paidOk = ltvToCac !== null && ltvToCac >= TARGETS.ltvToCac.value;
  const free: Channel[] = profile.customer === "consumer"
    ? [
        { name: "Community partners (libraries, food banks, 211 lines, churches)", share: 0, paid: false, why: "They already serve the people struggling most, and referrals from them are trusted." },
        { name: "Short videos and posts on our own accounts", share: 0, paid: false, why: "Free reach; fits the GrizzlyDrew and ArandMedia voice." },
        { name: "Refer a friend", share: 0, paid: false, why: "People in the same spot tell each other; costs nothing to run." },
      ]
    : [
        { name: "Direct outreach to local businesses", share: 0, paid: false, why: "Small businesses buy from people they've talked to." },
        { name: "Search: a free tool or checklist page", share: 0, paid: false, why: "Owners search for the problem; a free tool earns the visit." },
        { name: "Partners (trade groups, chambers, suppliers)", share: 0, paid: false, why: "One partner reaches many shops." },
      ];
  const channels = paidOk ? [...free, { name: "Small paid test (search or social ads)", share: 0, paid: true, why: `A customer is worth ${ltvToCac}x what they cost to win, above the 3x target, so a small test can pay back.` }] : free;
  const paidShare = paidOk ? 0.25 : 0;
  const freeShare = (1 - paidShare) / free.length;
  return channels.map((channel) => ({ ...channel, share: round2(channel.paid ? paidShare : freeShare) }));
}

// ---- The kit ------------------------------------------------------------------

export function buildLaunchKit(plant: Plant, release: ProductRelease, meta: { now: Date; makeId: () => string }): LaunchKit {
  const { profile, structure, plan } = kitInputs(plant);
  if (release.plantId !== plant.id) throw new PipelineError("This release belongs to a different seed.");
  const econ = economicsFor(structure, profile);
  const bench = BENCHMARKS[structure];
  const nonprofit = structure === "nonprofit";
  const actions: OutboundAction[] = [];
  const draft = (owner: AgentRole, input: Omit<Parameters<typeof draftAction>[0], "plantId" | "owner">) => {
    const action = draftAction({ ...input, plantId: plant.id, owner }, meta);
    actions.push(action);
    return action;
  };
  const name = release.name;
  const who = plan.principle.whoStrugglesMost || plant.match.whoItHelps;

  // Marketing: budget is the plan's own numbers (customers a month times the cost to win one).
  const target = profile.newCustomersPerMonth;
  const monthlyBudgetUsd = nonprofit ? 0 : round2(target * profile.acquisitionUsd);
  const conversion = bench.conversion?.value ?? null;
  const channels = channelsFor(profile, econ.ltvToCac);
  const paidShare = channels.filter((channel) => channel.paid).reduce((sum, channel) => sum + channel.share, 0);
  const paidBudgetUsd = round2(monthlyBudgetUsd * paidShare);
  const marketing: MarketingOut = {
    targetNewCustomers: target,
    acquisitionUsd: profile.acquisitionUsd,
    monthlyBudgetUsd,
    paidBudgetUsd,
    conversion,
    visitorsNeeded: conversion ? Math.ceil(target / conversion) : null,
    channels,
    messages: [
      `${name}: ${release.summary}`,
      `Built for ${who}.`,
      release.freeTier ? "The core is free, for good." : `${usd(release.priceUsd)} ${release.per === "month" ? "a month" : "once"}, no surprises.`,
    ],
  };
  draft("marketing", {
    kind: "social_post",
    title: `Launch post for ${name}`,
    audience: "Followers of our accounts (public)",
    channel: "ArandMedia and GrizzlyDrew social accounts",
    body: `${marketing.messages.join(" ")}${release.liveUrl ? ` ${release.liveUrl}` : ""}`,
  });
  draft("marketing", {
    kind: "outreach_message",
    title: `Partner note for ${name}`,
    audience: profile.customer === "consumer" ? "Local community partners Andrew picks" : "Local partners Andrew picks",
    channel: "Email from Andrew's account",
    body: `Hi, I'm Andrew from ArandMedia. We built ${name} for ${who}. ${release.summary} ${release.freeTier ? "It's free for the people you serve." : `It costs ${usd(release.priceUsd)}${release.per === "month" ? " a month" : ""}.`} Could we share it with the people you work with?`,
  });
  if (paidBudgetUsd > 0) {
    draft("marketing", {
      kind: "ad_spend",
      title: `First month of paid tests for ${name}`,
      audience: "People searching for this problem",
      channel: "Search or social ads",
      body: `Small test, capped at ${usd(paidBudgetUsd)} for the month. Stop if the cost to win a customer goes over ${usd(profile.acquisitionUsd)}.`,
      amountUsd: paidBudgetUsd,
    });
  }

  // Sales: the offer and the automated follow-up after sign-up. The sequence is
  // drafts until Andrew approves each message.
  const sequenceSteps = [
    { day: 0, step: "Welcome and the one thing to do first" },
    { day: 2, step: "Check they got set up; offer help" },
    { day: 7, step: release.freeTier ? "Show what the paid plan adds, no pressure" : "Ask how it's going and what's missing" },
    { day: 21, step: "Ask for honest feedback in one question" },
  ];
  const sequence = sequenceSteps.map((entry) => {
    const action = draft("sales", {
      kind: "email",
      title: `${name} follow-up, day ${entry.day}`,
      audience: "People who signed up themselves",
      channel: "Product email (sends only after Andrew turns on sending)",
      body: entry.step,
    });
    return { ...entry, actionId: action.id };
  });
  const sales: SalesOut = {
    offer: {
      priceUsd: release.priceUsd,
      per: release.per,
      freeTier: release.freeTier,
      promise: plan.principle.howItLowersCost || "Saves time and money from the first week.",
    },
    targetNewCustomers: target,
    funnel: [
      { stage: release.freeTier ? "Free sign-ups" : "Visitors", perMonth: marketing.visitorsNeeded },
      { stage: "Paying customers", perMonth: target },
    ],
    sequence,
  };

  // Fulfillment: how each sale is delivered, and what it costs per unit.
  const unitCostUsd = round2(econ.revenueUsd * (1 - econ.grossMargin));
  const mode: FulfillmentOut["mode"] = release.delivery === "digital" ? "instant_digital" : release.delivery === "service" ? "service_hours" : release.fulfillmentPartner === "printful" ? "print_on_demand" : "made_by_hand";
  const andrewSteps: string[] = [];
  if (mode === "print_on_demand") andrewSteps.push("Connect his Printful account and add its key in Vercel (his step; nothing is ordered until he approves).");
  if (release.delivery === "digital" && !release.liveUrl) andrewSteps.push("Say yes to put the product live (merge the dev team's pull request).");
  const fulfillment: FulfillmentOut = {
    mode,
    partner: release.fulfillmentPartner,
    unitCostUsd,
    steps: {
      instant_digital: ["Account created on sign-up", "Access opens right away", "Receipt and how-to email (draft until sending is turned on)"],
      print_on_demand: ["Order placed with the print partner only after payment clears", "Partner prints and ships", "Tracking sent to the customer"],
      made_by_hand: ["Order confirmed", "Made and packed", "Shipped with tracking"],
      service_hours: ["Booking confirmed", "Work delivered", "Follow-up to confirm it solved the problem"],
    }[mode],
    serviceLevel: mode === "instant_digital" ? "Access within a minute of sign-up" : mode === "service_hours" ? "First response within one business day" : "Ships within 5 business days",
    andrewSteps,
  };

  // Customer success: keep people, and feed what they say back into the engine.
  const kpis = plant.kpis ?? kpisFor(structure, profile);
  const churnKpi = kpis.find((kpi) => kpi.key === "churn");
  const customerSuccess: CustomerSuccessOut = {
    churnTarget: churnKpi ? churnKpi.target : null,
    onboarding: ["One clear first step", "A working result in the first session", "Help from a person if they get stuck"],
    checkIns: [
      { day: 3, what: "Did it work the first time?" },
      { day: 30, what: "Is it still saving them time or money?" },
      { day: 90, what: "What would make them tell a friend?" },
    ],
    feedbackLoop: "Each customer note can be sent from the Garden to the Exaptation tab as a new problem-first seed.",
  };

  // Finance: the 12-month book, split so every cost line is visible, plus the
  // guardrails the other roles must stay inside.
  const projection = projectFinances(structure, profile);
  const months: FinanceMonth[] = projection.months.map((row) => ({
    month: row.month,
    customers: row.customers,
    revenueUsd: row.revenueUsd,
    fulfillmentUsd: round2(row.revenueUsd - row.grossProfitUsd),
    marketingUsd: row.acquisitionUsd,
    fixedUsd: row.fixedUsd,
    netUsd: row.netUsd,
    cumulativeUsd: row.cumulativeUsd,
  }));
  const ceiling = AFFORDABLE_CEILING[profile.ability];
  const finiteCeiling = Number.isFinite(ceiling) ? ceiling : null;
  const finance: FinanceOut = {
    structure,
    months,
    breakEvenMonth: projection.breakEvenMonth,
    cashNeededUsd: round2(-projection.lowestCashUsd),
    grossMargin: econ.grossMargin,
    ltvToCac: econ.ltvToCac,
    paybackMonths: econ.paybackMonths,
    guardrails: {
      minGrossMargin: round2(bench.grossMargin.value * 0.8),
      maxAcquisitionUsd: econ.lifetimeValueUsd > 0 ? round2(econ.lifetimeValueUsd / TARGETS.ltvToCac.value) : null,
      priceCeilingUsd: finiteCeiling,
    },
    omnis: { priceUsd: release.priceUsd, ceilingUsd: finiteCeiling, affordable: finiteCeiling === null || release.priceUsd <= finiteCeiling, freeTier: release.freeTier },
  };

  const handoffs: Handoff[] = [
    { from: "lead", to: "marketing", artifact: "Garden plan and dev team release", carries: { structure: STRUCTURE_LABELS[structure], priceUsd: release.priceUsd, targetNewCustomers: target, acquisitionUsd: profile.acquisitionUsd } },
    { from: "marketing", to: "sales", artifact: "Marketing plan", carries: { visitorsNeeded: marketing.visitorsNeeded, targetNewCustomers: target, monthlyBudgetUsd } },
    { from: "sales", to: "fulfillment", artifact: "Offer and sales sequence", carries: { priceUsd: release.priceUsd, per: release.per, paidPerMonth: target } },
    { from: "fulfillment", to: "customer_success", artifact: "Delivery steps", carries: { mode, unitCostUsd, serviceLevel: fulfillment.serviceLevel } },
    { from: "customer_success", to: "finance", artifact: "Retention plan", carries: { churnTarget: customerSuccess.churnTarget } },
    { from: "finance", to: "lead", artifact: "Financial book and guardrails", carries: { breakEvenMonth: finance.breakEvenMonth, cashNeededUsd: finance.cashNeededUsd, monthlyMarketingUsd: monthlyBudgetUsd } },
    { from: "lead", to: "auditor", artifact: "Whole launch kit", carries: { actionsWaitingForAndrew: actions.length } },
  ];

  return {
    plantId: plant.id,
    builtAt: meta.now.toISOString(),
    structure,
    profile,
    release,
    marketing,
    sales,
    fulfillment,
    customerSuccess,
    finance,
    handoffs,
    actions,
  };
}
