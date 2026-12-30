import { db } from "./db";
import { decryptHealthPayload, decryptWorkoutPayload } from "./lifeos-core";
import type { LifeOSDomainKey } from "./lifeos-domains";
import { nowInChicago } from "./lifeos-time";
import {
  SPRINT_DOMAINS, TRAINING_DAYS, WEEKLY_NUMBERS, dayStart, shiftDay, sprintMeasureFor, sprintWindow, targetProgress,
  type Reading, type WeeklyNumberKey,
} from "./lifeos-scorecard";

const localDay = (date: Date) => nowInChicago(date).slice(0, 10);
const storedDay = (day: string) => new Date(`${day}T12:00:00.000Z`);

export async function loadTopThree(ownerId: string, today: string) {
  const start = dayStart(today);
  const end = dayStart(shiftDay(today, 1));
  const later = dayStart(shiftDay(today, 2));
  const records = await db.lifeOSAction.findMany({
    where: { ownerId, OR: [{ status: "OPEN", dueAt: { lt: later } }, { status: "DONE", dueAt: { gte: start, lt: later } }] },
    orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, title: true, domainKey: true, status: true, dueAt: true },
  });
  const items = records.map(({ id, title, domainKey, status, dueAt }) => ({
    id, title, domainKey: domainKey as LifeOSDomainKey, done: status === "DONE", dueAt: dueAt!, late: dueAt! < start,
  }));
  const plain = ({ dueAt: _dueAt, ...item }: (typeof items)[number]) => item;
  return { today: items.filter((item) => item.dueAt < end).map(plain), tomorrow: items.filter((item) => item.dueAt >= end).map(plain) };
}

export type TopThreeItem = Awaited<ReturnType<typeof loadTopThree>>["today"][number];

export async function loadCheckIn(ownerId: string, today = localDay(new Date())) {
  const [topThree, review, health, workouts, lastWorkout] = await Promise.all([
    loadTopThree(ownerId, today),
    db.lifeOSReview.findUnique({ where: { ownerId_date: { ownerId, date: storedDay(today) } }, select: { actual: true, learned: true, next: true } }),
    db.lifeOSHealthMeasurement.findMany({
      where: { ownerId, observedAt: storedDay(today), metric: { ownerId, metricKey: { in: ["sleep_duration_hours", "subjective_energy"] } } },
      select: { ciphertext: true, iv: true, authTag: true, metric: { select: { metricKey: true } } },
    }),
    db.lifeOSWorkout.count({ where: { ownerId, occurredAt: { gte: dayStart(today), lt: dayStart(shiftDay(today, 1)) } } }),
    db.lifeOSWorkout.findFirst({ where: { ownerId }, orderBy: { occurredAt: "desc" }, select: { ciphertext: true, iv: true, authTag: true } }),
  ]);
  const reading = (key: string) => {
    const record = health.find((item) => item.metric.metricKey === key);
    try { return record ? decryptHealthPayload(record).value : null; } catch { return null; }
  };
  let weightKnown = false;
  try { weightKnown = Boolean(lastWorkout && decryptWorkoutPayload(lastWorkout)); } catch { /* Ask again when the last entry can't be read. */ }
  return {
    today, topThree, trained: workouts > 0, weightKnown,
    sleep: reading("sleep_duration_hours"), energy: reading("subjective_energy"),
    review: { actual: review?.actual ?? "", next: review?.next ?? "" },
    checkedIn: Boolean(review && (review.actual || review.next || review.learned)),
  };
}

export async function loadWeeklyNumbers(ownerId: string) {
  const records = await db.lifeOSMeasurement.findMany({
    where: { ownerId, metric: { ownerId, metricKey: { in: WEEKLY_NUMBERS.map(({ key }) => key) } } },
    distinct: ["metricId"], orderBy: { observedAt: "desc" },
    select: { value: true, observedAt: true, metric: { select: { metricKey: true } } },
  });
  return Object.fromEntries(records.map(({ value, observedAt, metric }) => [metric.metricKey, { value, day: observedAt.toISOString().slice(0, 10) }])) as Partial<Record<WeeklyNumberKey, { value: number; day: string }>>;
}

export async function loadSprint(ownerId: string, today = localDay(new Date())) {
  const goals = await db.lifeOSGoal.findMany({
    where: { ownerId, horizon: "SPRINT", domainKey: { in: SPRINT_DOMAINS }, targetValue: { not: null }, startAt: { not: null } },
    orderBy: { startAt: "desc" }, take: 30,
    select: { id: true, domainKey: true, targetValue: true, targetUnit: true, purpose: true, startAt: true },
  });
  const tracked = goals.flatMap((goal) => {
    const measure = sprintMeasureFor(goal.domainKey, goal.targetUnit);
    return measure ? [{ ...goal, measure, startDay: localDay(goal.startAt!), target: goal.targetValue! }] : [];
  });
  if (!tracked.length) return null;

  const window = sprintWindow(tracked[0].startDay, today);
  const current = tracked.filter(({ startDay }) => startDay === window.startDay);
  const keys = current.map(({ measure }) => measure.key).filter((key) => key !== TRAINING_DAYS);
  const start = dayStart(window.startDay);
  const end = dayStart(shiftDay(window.endDay, 1));
  const [measurements, workouts, reviews, aar] = await Promise.all([
    keys.length ? db.lifeOSMeasurement.findMany({
      where: { ownerId, observedAt: { lt: end }, metric: { ownerId, metricKey: { in: keys } } },
      orderBy: { observedAt: "asc" }, select: { value: true, observedAt: true, metric: { select: { metricKey: true } } },
    }) : [],
    current.some(({ measure }) => measure.key === TRAINING_DAYS)
      ? db.lifeOSWorkout.findMany({ where: { ownerId, occurredAt: { gte: start, lt: end } }, select: { occurredAt: true } }) : [],
    db.lifeOSReview.findMany({
      where: { ownerId, date: { gte: storedDay(window.startDay), lte: storedDay(window.endDay) } },
      orderBy: { date: "desc" }, select: { date: true, actual: true, learned: true, next: true },
    }),
    db.lifeOSReviewCycle.findFirst({
      where: { ownerId, domainKey: null, period: "QUARTERLY", periodStart: storedDay(window.startDay) },
      select: { observation: true, recommendation: true, decision: true },
    }),
  ]);
  const trainingDays: Reading[] = [...new Set(workouts.map(({ occurredAt }) => localDay(occurredAt)))].sort().map((day) => ({ day, value: 1 }));
  const readingsFor = (key: string): Reading[] => key === TRAINING_DAYS ? trainingDays
    : measurements.filter(({ metric }) => metric.metricKey === key).map(({ value, observedAt }) => ({ day: observedAt.toISOString().slice(0, 10), value }));

  return {
    window, aar,
    targets: SPRINT_DOMAINS.flatMap((domainKey) => current.filter((goal) => goal.domainKey === domainKey).slice(0, 1)).map(({ domainKey, measure, target, purpose }) => ({
      domainKey: measure.domainKey, measure, target, purpose, progress: targetProgress(measure, target, readingsFor(measure.key), window, today),
    })),
    reviewCount: reviews.length,
    lessons: reviews.map(({ date, learned, next, actual }) => ({ day: date.toISOString().slice(0, 10), text: next || learned || actual })).filter(({ text }) => text).slice(0, 14),
  };
}

export type SprintData = NonNullable<Awaited<ReturnType<typeof loadSprint>>>;
