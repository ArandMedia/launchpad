import { db } from "./db";
import { decryptHealthPayload } from "./lifeos-core";
import { DEFAULT_OMNIS_MISSION } from "./lifeos-domains";
import { addLocal, chicagoLocalToUtc, nowInChicago } from "./lifeos-time";
import { activityDateLabel, findWealthEvidence, progressWindow, trackedCounts, workoutBuckets, type ProgressRange } from "./lifeos-progress";

const domains = ["HEALTH", "WEALTH", "RELATIONSHIPS", "SELF", "ARANDMEDIA", "OMNIS"];
const pillarHrefs: Record<string, string> = {
  HEALTH: "/lifeos/pillars/health",
  WEALTH: "/lifeos/pillars/wealth",
  RELATIONSHIPS: "/lifeos/pillars/relationships",
  SELF: "/lifeos/self",
  ARANDMEDIA: "/lifeos/arandmedia",
  OMNIS: "/lifeos/omnis",
};

export async function loadLifeOSProgress(ownerId: string, days: ProgressRange) {
  const window = progressWindow(days);
  const { now, priorStart, start, startDate, priorDate, endDate } = window;
  const elapsed = { gte: priorStart, lte: now };
  const nextWeek = new Date(chicagoLocalToUtc(addLocal(`${window.todayDate}T00:00`, "day", 7))!);
  const recentReviewStart = new Date(`${addLocal(`${window.todayDate}T00:00`, "day", -13).slice(0, 10)}T00:00:00Z`);
  const [
    states, goals, actions, workouts, plans, sleep, measures, milestones, activeProjects,
    routines, commitments, principles, weeklyReview, reminders, feeds,
  ] = await Promise.all([
    db.lifeOSDomainState.findMany({ where: { ownerId, domainKey: { in: domains } }, select: { domainKey: true, desiredState: true } }),
    db.lifeOSGoal.findMany({ where: { ownerId, domainKey: { in: domains }, done: false, NOT: { horizon: "SPRINT", targetDate: { lt: new Date(`${window.todayDate}T00:00:00Z`) } } }, orderBy: [{ targetDate: "asc" }, { updatedAt: "desc" }], select: { domainKey: true, title: true, targetDate: true } }),
    db.lifeOSAction.findFirst({ where: { ownerId, status: "OPEN", domainKey: { in: domains }, dueAt: { lt: nextWeek } }, orderBy: { dueAt: "asc" }, select: { title: true, dueAt: true, domainKey: true } }),
    db.lifeOSWorkout.findMany({ where: { ownerId, occurredAt: elapsed }, select: { occurredAt: true } }),
    db.lifeOSWorkoutPlan.findMany({ where: { ownerId, scheduledFor: { gte: startDate, lt: endDate } }, select: { workout: { select: { occurredAt: true } } } }),
    db.lifeOSHealthMeasurement.findMany({ where: { ownerId, observedAt: { gte: start, lte: now }, metric: { ownerId, metricKey: "sleep_duration_hours" } }, select: { ciphertext: true, iv: true, authTag: true, observedAt: true }, orderBy: { observedAt: "desc" } }),
    db.lifeOSMeasurement.findMany({
      where: { ownerId, observedAt: { lte: now }, metric: { ownerId, active: true, domainKey: { in: ["WEALTH", "ARANDMEDIA"] } } },
      distinct: ["metricId"], orderBy: { observedAt: "desc" }, select: { value: true, observedAt: true, metric: { select: { name: true, metricKey: true, unit: true } } },
    }),
    db.milestone.findMany({ where: { completedAt: elapsed, project: { archivedAt: null } }, select: { completedAt: true } }),
    db.project.count({ where: { archivedAt: null, status: { not: "COMPLETE" } } }),
    db.lifeOSRoutineOccurrence.findMany({ where: { ownerId, date: { gte: priorDate, lt: endDate }, status: "COMPLETED", routine: { ownerId, domainKey: { in: ["SELF", "RELATIONSHIPS"] } } }, select: { date: true, routine: { select: { domainKey: true } } } }),
    db.lifeOSRelationshipCommitment.count({ where: { ownerId, active: true } }),
    db.lifeOSPrinciple.findMany({ where: { ownerId, domainKey: "SELF", active: true, kind: { in: ["STRENGTH", "GROWTH_EDGE"] } }, orderBy: [{ importance: "desc" }, { updatedAt: "desc" }], select: { kind: true, title: true, why: true } }),
    db.lifeOSReviewCycle.findFirst({
      where: { ownerId, domainKey: null, period: "WEEKLY", decision: { not: "" }, periodStart: { gte: recentReviewStart, lt: endDate } },
      orderBy: { updatedAt: "desc" }, select: { decision: true },
    }),
    db.lifeOSAppleReminders.findUnique({ where: { ownerId }, select: { lastSyncedAt: true } }),
    db.lifeOSCalendarFeed.findMany({ where: { ownerId, active: true }, select: { lastSyncedAt: true, lastError: true } }),
  ]);

  function direction(domain: string) {
    const goal = goals.find((item) => item.domainKey === domain);
    return goal?.title || states.find((item) => item.domainKey === domain)?.desiredState || "";
  }

  const sleepByDay = new Map<string, number>();
  for (const entry of sleep) {
    const day = nowInChicago(entry.observedAt).slice(0, 10);
    if (sleepByDay.has(day)) continue;
    try { sleepByDay.set(day, decryptHealthPayload(entry).value); } catch { /* Leave unreadable data out of the average. */ }
  }
  const sleepValues = [...sleepByDay.values()];
  const workoutDates = workouts.map((item) => item.occurredAt);
  const milestoneDates = milestones.flatMap(({ completedAt }) => completedAt ? [completedAt] : []);
  const routineDates = (key: string) => routines.filter((item) => item.routine.domainKey === key).map((item) => item.date);
  const focus = weeklyReview ? {
    title: weeklyReview.decision, detail: "From your weekly review", label: "Open review", href: "/lifeos/weekly-review",
  } : actions?.dueAt ? {
    title: actions.title,
    detail: nowInChicago(actions.dueAt).slice(0, 10) < window.todayDate ? `Past due · ${activityDateLabel.format(actions.dueAt)}` : `Due ${activityDateLabel.format(actions.dueAt)}`,
    label: "Open next action", href: pillarHrefs[actions.domainKey],
  } : {
    title: "Choose one move for the week", detail: "Pick an action that moves a pillar forward.", label: "Start weekly review", href: "/lifeos/weekly-review",
  };

  return {
    window, focus, weeklyDecision: weeklyReview?.decision,
    mission: states.find((item) => item.domainKey === "OMNIS")?.desiredState || DEFAULT_OMNIS_MISSION,
    legacyMilestone: direction("OMNIS"),
    health: {
      direction: direction("HEALTH"), workouts: trackedCounts(workoutDates, start), workoutBuckets: workoutBuckets(workoutDates, window),
      plans: plans.length, completedPlans: plans.filter((plan) => plan.workout && plan.workout.occurredAt <= now).length,
      sleep: sleepValues.length ? sleepValues.reduce((total, value) => total + value, 0) / sleepValues.length : null, nights: sleepValues.length,
    },
    wealth: { direction: direction("WEALTH") || direction("ARANDMEDIA"), ...findWealthEvidence(measures), milestones: trackedCounts(milestoneDates, start), activeProjects },
    relationships: {
      direction: direction("RELATIONSHIPS"), selfDirection: direction("SELF"),
      self: trackedCounts(routineDates("SELF"), startDate), people: trackedCounts(routineDates("RELATIONSHIPS"), startDate), commitments,
    },
    strength: principles.find((item) => item.kind === "STRENGTH"),
    growth: principles.find((item) => item.kind === "GROWTH_EDGE"),
    reminders, feeds,
  };
}
