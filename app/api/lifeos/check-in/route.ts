import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { decryptWorkoutPayload, encryptHealthPayload, encryptWorkoutPayload, isDomainKey } from "@/lib/lifeos-core";
import { HEALTH_CHECK_IN_METRICS, validateHealthCheckIn, type HealthMetricKey } from "@/lib/lifeos-health";
import { programDayForDate } from "@/lib/lifeos-program";
import { dayNoon, dayStart, isDay, parseTopThree, shiftDay, type TopThreeInput } from "@/lib/lifeos-scorecard";
import { nowInChicago } from "@/lib/lifeos-time";
import { estimateWorkoutCalories, workoutMet, type WorkoutActivityKey, type WorkoutIntensity, type WorkoutPayload } from "@/lib/lifeos-workouts";

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const invalid = (message = "Invalid request") => NextResponse.json({ error: message }, { status: 400 });

const sessions: Record<"LIFT" | "MOBILITY" | "REST", { activityKey: WorkoutActivityKey; intensity: WorkoutIntensity; durationMinutes: number }> = {
  LIFT: { activityKey: "STRENGTH", intensity: "MODERATE", durationMinutes: 50 },
  MOBILITY: { activityKey: "YOGA", intensity: "MODERATE", durationMinutes: 40 },
  REST: { activityKey: "WALKING", intensity: "LIGHT", durationMinutes: 30 },
};

function programWorkout(day: string, bodyWeightLbs: number): WorkoutPayload {
  const program = programDayForDate(new Date(`${day}T12:00:00`));
  const session = sessions[program.kind];
  const met = workoutMet(session.activityKey, session.intensity);
  const calories = estimateWorkoutCalories(met, bodyWeightLbs, session.durationMinutes);
  return {
    ...session, met, bodyWeightLbs, activityLabel: program.kind === "REST" ? "Walk" : program.title,
    estimatedCalories: calories, caloriesBurned: calories, calorieSource: "ESTIMATED",
    notes: "Logged from Check-in with the program's usual length. Edit it here if today was different.",
  };
}

async function ownsAll(ownerId: string, items: TopThreeInput[]) {
  const ids = items.flatMap(({ id }) => id ? [id] : []);
  return !ids.length || await db.lifeOSAction.count({ where: { ownerId, id: { in: ids } } }) === ids.length;
}

// Puts the items on one day. Open items from that day or earlier that were not
// kept lose their day and go back to the ordinary next-action list, so nothing
// is deleted and nothing piles up as overdue.
function topThreeWrites(ownerId: string, day: string, items: TopThreeInput[]) {
  const dueAt = dayNoon(day);
  const kept = items.flatMap(({ id }) => id ? [id] : []);
  return [
    db.lifeOSAction.updateMany({ where: { ownerId, status: "OPEN", dueAt: { lt: dayStart(shiftDay(day, 1)) }, id: { notIn: kept } }, data: { dueAt: null } }),
    ...items.map(({ id, title, domainKey }) => id
      ? db.lifeOSAction.updateMany({ where: { id, ownerId }, data: { title, domainKey, dueAt } })
      : db.lifeOSAction.create({ data: { ownerId, title, domainKey, dueAt } })),
  ];
}

export async function POST(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return invalid("Invalid JSON");
  const today = nowInChicago().slice(0, 10);
  // A check-in opened before midnight can be saved after it.
  if (!isDay(body.day) || ![today, shiftDay(today, -1)].includes(body.day)) return invalid("Reload the page and try again. A check-in covers today.");
  const day: string = body.day;

  if (body.kind === "top-three") {
    const items = parseTopThree(body.items, isDomainKey);
    if (!items?.length) return invalid("Enter one to three things.");
    if (!await ownsAll(ownerId, items)) return fail();
    await db.$transaction(topThreeWrites(ownerId, day, items));
    await db.lifeOSActivity.create({ data: { ownerId, domainKey: items[0].domainKey, entityType: "TOP_THREE", entityId: day, action: "UPDATED", summary: `Top three set for ${day}` } });
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "evening") {
    const tomorrow = parseTopThree(body.tomorrow ?? [], isDomainKey);
    if (!tomorrow) return invalid("Tomorrow takes up to three things.");
    const answers = [body.actual, body.next].map((value) => typeof value === "string" ? value.trim() : "");
    if (answers.some((value) => value.length > 4000)) return invalid("Review too long");
    const readings = { sleep_duration_hours: body.sleep, subjective_energy: body.energy };
    const entered = Object.values(readings).some((value) => value !== "" && value !== null && value !== undefined);
    const health = entered ? validateHealthCheckIn(readings) : {};
    if (!health) return invalid("Sleep is 0 to 24 hours and energy is 1 to 5.");
    if (!await ownsAll(ownerId, tomorrow)) return fail();

    const dayRange = { gte: dayStart(day), lt: dayStart(shiftDay(day, 1)) };
    let workout: WorkoutPayload | null = null;
    if (body.trained === true && !await db.lifeOSWorkout.count({ where: { ownerId, occurredAt: dayRange } })) {
      let weight = Number(body.weight);
      if (!body.weight) {
        const last = await db.lifeOSWorkout.findFirst({ where: { ownerId }, orderBy: { occurredAt: "desc" }, select: { ciphertext: true, iv: true, authTag: true } });
        try { weight = last ? decryptWorkoutPayload(last).bodyWeightLbs : NaN; } catch { weight = NaN; }
      }
      if (!Number.isFinite(weight) || weight < 40 || weight > 1000) return invalid("Add your body weight once so the workout can be logged.");
      workout = programWorkout(day, Math.round(weight * 10) / 10);
    }

    const date = new Date(`${day}T12:00:00.000Z`);
    const planned = await db.lifeOSAction.findMany({ where: { ownerId, status: { in: ["OPEN", "DONE"] }, dueAt: dayRange }, orderBy: { createdAt: "asc" }, select: { title: true, status: true } });
    const intended = planned.map(({ title, status }) => `${status === "DONE" ? "Done" : "Not done"}: ${title}`).join("\n").slice(0, 4000);
    const earlier = await db.lifeOSReview.findUnique({ where: { ownerId_date: { ownerId, date } }, select: { intended: true } });

    const definitions = [];
    for (const [metricKey, value] of Object.entries(health) as Array<[HealthMetricKey, number]>) {
      const config = HEALTH_CHECK_IN_METRICS.find((metric) => metric.key === metricKey)!;
      const definition = await db.lifeOSMetricDefinition.upsert({
        where: { ownerId_metricKey: { ownerId, metricKey } },
        create: { ownerId, metricKey, domainKey: "HEALTH", name: config.name, unit: config.unit, direction: "NEUTRAL", sensitivity: "HEALTH" },
        update: { active: true },
      });
      definitions.push({ id: definition.id, value });
    }

    await db.$transaction([
      db.lifeOSReview.upsert({
        where: { ownerId_date: { ownerId, date } },
        create: { ownerId, date, intended, actual: answers[0], next: answers[1] },
        update: { actual: answers[0], next: answers[1], ...(earlier?.intended ? {} : { intended }) },
      }),
      // Only the readings entered here are replaced; a fuller Health Log entry for the day stays.
      ...definitions.flatMap(({ id, value }) => [
        db.lifeOSHealthMeasurement.deleteMany({ where: { ownerId, metricId: id, observedAt: date } }),
        db.lifeOSHealthMeasurement.create({ data: { ownerId, metricId: id, observedAt: date, source: "MANUAL_AAR", ...encryptHealthPayload({ value, note: "" }) } }),
      ]),
      ...(workout ? [db.lifeOSWorkout.create({ data: { ownerId, occurredAt: day === today ? new Date() : dayNoon(day), ...encryptWorkoutPayload(workout) } })] : []),
      ...(tomorrow.length ? topThreeWrites(ownerId, shiftDay(day, 1), tomorrow) : []),
      db.lifeOSActivity.create({ data: { ownerId, domainKey: "SELF", entityType: "CHECK_IN", entityId: day, action: "RECORDED", summary: `Check-in saved for ${day}` } }),
    ]);
    return NextResponse.json({ ok: true, workoutLogged: Boolean(workout) });
  }

  return invalid("Unsupported action");
}
