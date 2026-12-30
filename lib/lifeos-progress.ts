import { addLocal, chicagoLocalToUtc, floorLocal, LIFEOS_TIME_ZONE, nowInChicago } from "./lifeos-time";

export const progressRanges = [7, 30, 90] as const;
export type ProgressRange = (typeof progressRanges)[number];

const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const activityDateLabel = new Intl.DateTimeFormat("en-US", { timeZone: LIFEOS_TIME_ZONE, month: "short", day: "numeric" });

export function progressRange(value: unknown): ProgressRange {
  return value === "30" ? 30 : value === "90" ? 90 : 7;
}

export function progressWindow(days: ProgressRange, now = new Date()) {
  const today = floorLocal(nowInChicago(now), "DAY");
  const todayDate = today.slice(0, 10);
  const startDay = addLocal(today, "day", 1 - days);
  const priorDay = addLocal(startDay, "day", -days);
  const startDate = new Date(`${startDay.slice(0, 10)}T00:00:00Z`);
  const priorDate = new Date(`${priorDay.slice(0, 10)}T00:00:00Z`);
  const endDate = new Date(`${addLocal(today, "day", 1).slice(0, 10)}T00:00:00Z`);
  return {
    now, days, todayDate, startDay, startDate, priorDate, endDate,
    start: new Date(chicagoLocalToUtc(startDay)!),
    priorStart: new Date(chicagoLocalToUtc(priorDay)!),
    label: `${dateLabel.format(startDate)} – ${dateLabel.format(new Date(`${todayDate}T00:00:00Z`))}`,
  };
}

export function trackedCounts(dates: Date[], start: Date) {
  const current = dates.filter((date) => date >= start).length;
  return { current, previous: dates.length - current };
}

export function workoutBuckets(dates: Date[], window: ReturnType<typeof progressWindow>) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const date of dates) {
    if (date < window.start || date > window.now) continue;
    const day = nowInChicago(date).slice(0, 10);
    const offset = (new Date(`${day}T00:00:00Z`).valueOf() - window.startDate.valueOf()) / 86_400_000;
    const bucket = Math.floor(offset * counts.length / window.days);
    counts[bucket] += 1;
  }
  return counts;
}

export function findWealthEvidence<T extends { metric: { name: string; metricKey: string | null }; observedAt: Date }>(measurements: T[]) {
  const isAssets = (item: T) => /\b(asset|assets|net worth|portfolio|equity|property value|valuation|investments?)\b/i.test(`${item.metric.name} ${item.metric.metricKey ?? ""}`.replaceAll("_", " "));
  return {
    money: measurements.find((item) => item.metric.metricKey === "cash_on_hand") ?? measurements.find((item) => !isAssets(item) && /\b(savings|cash|bank|balance|debt|income|expenses?|budget|receivables|revenue|profit)\b/i.test(`${item.metric.name} ${item.metric.metricKey ?? ""}`.replaceAll("_", " "))),
    assets: measurements.find(isAssets),
  };
}
