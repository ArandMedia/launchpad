import { addLocal, chicagoLocalToUtc } from "./lifeos-time";
import type { LifeOSDomainKey } from "./lifeos-domains";

// The Check-in and Sprint pages run on what LaunchPAD already stores: top-three
// items are next actions with a day, sprint targets are SPRINT outcomes, and the
// weekly numbers are ordinary measurements. Nothing here needs a new table.

export const TOP_THREE_LIMIT = 3;
export const SPRINT_DAYS = 91;

export const WEEKLY_NUMBERS = [
  { key: "cash_on_hand", domainKey: "WEALTH", name: "Cash on hand", unit: "USD", kind: "LATEST", direction: "HIGHER", help: "Everything you could spend this week." },
  { key: "debt_owed", domainKey: "WEALTH", name: "Debt owed", unit: "USD", kind: "LATEST", direction: "LOWER", help: "Cards and loans, added up." },
  { key: "sales_conversations", domainKey: "ARANDMEDIA", name: "Sales conversations", unit: "conversations", kind: "SUM", direction: "HIGHER", help: "Real talks with possible customers this week." },
  { key: "paying_customers", domainKey: "ARANDMEDIA", name: "Paying customers", unit: "customers", kind: "LATEST", direction: "HIGHER", help: "How many are paying today." },
  { key: "monthly_recurring_revenue", domainKey: "ARANDMEDIA", name: "Monthly recurring revenue", unit: "USD", kind: "LATEST", direction: "HIGHER", help: "What comes in every month without a new sale." },
] as const;

export type WeeklyNumberKey = (typeof WEEKLY_NUMBERS)[number]["key"];
export type SprintDomain = Extract<LifeOSDomainKey, "HEALTH" | "WEALTH" | "ARANDMEDIA">;
type MeasureKind = "LATEST" | "SUM";
type Direction = "HIGHER" | "LOWER";
export type SprintMeasure = { key: string; domainKey: SprintDomain; name: string; unit: string; kind: MeasureKind; direction: Direction; reported: "DAILY" | "WEEKLY" };

export const TRAINING_DAYS = "training_days";
export const SPRINT_DOMAINS: SprintDomain[] = ["HEALTH", "WEALTH", "ARANDMEDIA"];
export const SPRINT_MEASURES: SprintMeasure[] = [
  { key: TRAINING_DAYS, domainKey: "HEALTH", name: "Training days", unit: "days", kind: "SUM", direction: "HIGHER", reported: "DAILY" },
  ...WEEKLY_NUMBERS.map(({ key, domainKey, name, unit, kind, direction }) => ({ key, domainKey, name, unit, kind, direction, reported: "WEEKLY" as const })),
];

// A sprint outcome names its measure in targetUnit, so it reads sensibly on
// every other page that lists outcomes.
export function sprintMeasureFor(domainKey: string, targetUnit: string) {
  return SPRINT_MEASURES.find((measure) => measure.domainKey === domainKey && measure.name === targetUnit);
}

export function formatAmount(value: number, unit: string) {
  if (unit === "USD") return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

// Date fields pass through years like 0202 while someone is typing.
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000") return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function shiftDay(day: string, amount: number) {
  return addLocal(`${day}T00:00`, "day", amount).slice(0, 10);
}

export function dayStart(day: string) {
  return new Date(chicagoLocalToUtc(`${day}T00:00`)!);
}

export function dayNoon(day: string) {
  return new Date(chicagoLocalToUtc(`${day}T12:00`)!);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Blank is "not entered", which is different from zero. Anything else must be a
// real, non-negative number.
export function parseAmount(value: unknown): number | null | undefined {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000 ? amount : undefined;
}

export function parseWeeklyNumbers(value: unknown): Partial<Record<WeeklyNumberKey, number>> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const parsed: Partial<Record<WeeklyNumberKey, number>> = {};
  for (const { key } of WEEKLY_NUMBERS) {
    const amount = parseAmount(input[key]);
    if (amount === undefined) return null;
    if (amount !== null) parsed[key] = amount;
  }
  return parsed;
}

export type SprintWindow = { startDay: string; endDay: string; week: number; daysLeft: number; share: number; state: "UPCOMING" | "ACTIVE" | "ENDED" };

// endDay is the last day inside the sprint, so a Wednesday start ends on a Tuesday.
export function sprintWindow(startDay: string, today: string): SprintWindow {
  const endDay = shiftDay(startDay, SPRINT_DAYS - 1);
  const elapsed = daysBetween(startDay, today);
  const state = elapsed < 0 ? "UPCOMING" : elapsed >= SPRINT_DAYS ? "ENDED" : "ACTIVE";
  const inside = Math.min(Math.max(elapsed, 0), SPRINT_DAYS - 1);
  return {
    startDay, endDay, state,
    week: Math.floor(inside / 7) + 1,
    daysLeft: state === "ENDED" ? 0 : SPRINT_DAYS - 1 - inside,
    share: state === "UPCOMING" ? 0 : state === "ENDED" ? 1 : (inside + 1) / SPRINT_DAYS,
  };
}

export type Reading = { day: string; value: number };
export type TargetStatus = "NO_DATA" | "BASELINE" | "BEHIND" | "ON_PACE" | "REACHED";
export type TargetProgress = { status: TargetStatus; current: number | null; share: number; recent: number | null; previous: number | null };

const PACE_SLACK = 0.05;

// Readings are oldest first. SUM adds every reading inside the sprint. LATEST
// compares the newest reading with the first one, taking the last reading before
// the sprint as the starting line when there is one. Numbers that come in once a
// week are judged as of the last one, so a target isn't late between reviews.
export function targetProgress(measure: Pick<SprintMeasure, "kind" | "direction" | "reported">, target: number, readings: Reading[], window: SprintWindow, today: string): TargetProgress {
  const inside = readings.filter(({ day }) => day >= window.startDay && day <= window.endDay && day <= today);
  const timeUsed = measure.reported === "WEEKLY" && inside.length ? sprintWindow(window.startDay, inside.at(-1)!.day).share : window.share;
  const judge = (share: number, reached: boolean): TargetStatus => reached ? "REACHED" : share + PACE_SLACK >= timeUsed ? "ON_PACE" : "BEHIND";

  if (measure.kind === "SUM") {
    const total = (from: string, to: string) => inside.filter(({ day }) => day > from && day <= to).reduce((sum, { value }) => sum + value, 0);
    const current = inside.reduce((sum, { value }) => sum + value, 0);
    const weekAgo = shiftDay(today, -7);
    const share = target > 0 ? Math.min(current / target, 1) : 1;
    return {
      current, share,
      recent: total(weekAgo, today), previous: total(shiftDay(today, -14), weekAgo),
      status: window.state === "UPCOMING" || (measure.reported === "WEEKLY" && !inside.length) ? "NO_DATA" : judge(share, current >= target),
    };
  }

  const before = readings.filter(({ day }) => day < window.startDay).at(-1);
  const trail = before ? [before, ...inside] : inside;
  if (!trail.length) return { status: "NO_DATA", current: null, share: 0, recent: null, previous: null };
  const current = trail.at(-1)!.value;
  const previous = trail.length > 1 ? trail.at(-2)!.value : null;
  const meets = (value: number) => measure.direction === "LOWER" ? value <= target : value >= target;
  const reached = meets(current);
  const distance = target - trail[0].value;
  // Starting past the target and slipping back is lost ground, not progress.
  const share = reached ? 1 : meets(trail[0].value) ? 0 : Math.min(Math.max((current - trail[0].value) / distance, 0), 1);
  if (trail.length === 1 && !reached) return { status: "BASELINE", current, share: 0, recent: current, previous };
  return { status: !reached && meets(trail[0].value) ? "BEHIND" : judge(share, reached), current, share, recent: current, previous };
}

export type TopThreeInput = { id: string | null; title: string; domainKey: LifeOSDomainKey };

export function parseTopThree(value: unknown, isDomain: (key: unknown) => key is LifeOSDomainKey): TopThreeInput[] | null {
  if (!Array.isArray(value) || value.length > TOP_THREE_LIMIT) return null;
  const items: TopThreeInput[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const { id, title, domainKey } = entry as Record<string, unknown>;
    if (typeof title !== "string" || !isDomain(domainKey)) return null;
    const name = title.trim();
    if (!name) continue;
    if (name.length > 180) return null;
    const key = typeof id === "string" && id ? id : null;
    if (key && seen.has(key)) return null;
    if (key) seen.add(key);
    items.push({ id: key, title: name, domainKey });
  }
  return items;
}
