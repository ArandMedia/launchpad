// Capacity: how many hours of the owner's own steps are waiting, against the
// hours protected for this work each week. A reading is loaded by the owner and
// kept in the private file store (lib/capacity-store.ts). Project names, task
// titles and counts never belong in this repository.

export const CAPACITY_FORMAT = "launchpad.capacity/v1";
export const MAX_CAPACITY_BYTES = 200 * 1024;
export const DEFAULT_HOURS = 16;
export const MAX_READINGS = 26;
export const STALE_DAYS = 7;
export const STAGES = ["Building", "In testing", "Setting up launch", "Live"] as const;

// CLOSE is finished work that only needs a look. QUICK takes 15 minutes or less.
export const STEP_KINDS = ["REAL", "QUICK", "CLOSE"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export type CapacityStep = { title: string; kind: StepKind; minutes: number; when: string };
export type CapacityGroup = { name: string; status: string; stage: number | null; inLine: boolean; steps: CapacityStep[] };
export type CapacityReading = { readOn: string; groups: CapacityGroup[]; notes: string[] };
export type CapacityDoc = { hoursPerWeek: number; readings: CapacityReading[] };

const MAX_GROUPS = 40;
const MAX_STEPS = 60;

const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function parseHours(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 80 ? Math.round(value * 2) / 2 : null;
}

export function parseReading(raw: unknown): { reading: CapacityReading } | { error: string } {
  if (!isRecord(raw) || raw.format !== CAPACITY_FORMAT) return { error: "That isn't a capacity reading." };
  if (!isDay(raw.readOn)) return { error: "The reading needs the day it was taken." };
  if (!Array.isArray(raw.groups) || !raw.groups.length) return { error: "The reading has no projects." };
  if (raw.groups.length > MAX_GROUPS) return { error: `The reading has more than ${MAX_GROUPS} projects.` };
  const groups: CapacityGroup[] = [];
  for (const entry of raw.groups) {
    const name = isRecord(entry) ? text(entry.name, 80) : "";
    if (!isRecord(entry) || !name) return { error: "Every project needs a name." };
    const listed = entry.steps ?? [];
    if (!Array.isArray(listed) || listed.length > MAX_STEPS) return { error: `${name} needs a list of up to ${MAX_STEPS} steps.` };
    const steps: CapacityStep[] = [];
    for (const item of listed) {
      const title = isRecord(item) ? text(item.title, 200) : "";
      const kind = isRecord(item) ? STEP_KINDS.find((key) => key === item.kind) : undefined;
      const minutes = isRecord(item) ? item.minutes : null;
      if (!title || !kind || typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0 || minutes > 6000) return { error: `A step in ${name} needs a title, a kind and minutes.` };
      steps.push({ title, kind, minutes, when: isRecord(item) ? text(item.when, 40) : "" });
    }
    const stage = typeof entry.stage === "number" && Number.isInteger(entry.stage) && entry.stage >= 1 && entry.stage <= STAGES.length ? entry.stage : null;
    groups.push({ name, status: text(entry.status, 200), stage, inLine: entry.inLine === true, steps });
  }
  const notes = Array.isArray(raw.notes) ? raw.notes.map((note) => text(note, 400)).filter(Boolean).slice(0, 8) : [];
  return { reading: { readOn: raw.readOn, groups, notes } };
}

// A second reading on the same day replaces the first. Oldest first.
export function addReading(doc: CapacityDoc, reading: CapacityReading): CapacityDoc {
  const readings = [...doc.readings.filter(({ readOn }) => readOn !== reading.readOn), reading].sort((a, b) => a.readOn.localeCompare(b.readOn));
  return { ...doc, readings: readings.slice(-MAX_READINGS) };
}

export const stepHours = (steps: CapacityStep[]) => steps.reduce((sum, { minutes }) => sum + minutes, 0) / 60;

export type CapacityLevel = "ROOM" | "FULL" | "OVER";

export function capacityLevel(hours: number, hoursPerWeek: number): CapacityLevel {
  return hours > hoursPerWeek ? "OVER" : hours > hoursPerWeek / 2 ? "FULL" : "ROOM";
}

export function summarize(reading: CapacityReading, hoursPerWeek: number) {
  const steps = reading.groups.flatMap((group) => group.steps);
  const of = (kind: StepKind) => steps.filter((step) => step.kind === kind);
  const small = steps.filter(({ kind }) => kind !== "REAL");
  const hours = stepHours(steps);
  const smallHours = stepHours(small);
  return {
    hours, smallHours, smallCount: small.length, stepCount: steps.length,
    level: capacityLevel(hours, hoursPerWeek),
    clearsWithSmall: hours - smallHours <= hoursPerWeek,
    kinds: STEP_KINDS.map((kind) => ({ kind, count: of(kind).length, hours: stepHours(of(kind)) })),
  };
}

export function showHours(hours: number) {
  if (hours > 0 && hours < 1) return `${Math.round(hours * 60)} min`;
  const rounded = Math.round(hours * 2) / 2;
  return `${rounded} hour${rounded === 1 ? "" : "s"}`;
}
