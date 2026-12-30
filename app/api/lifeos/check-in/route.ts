import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { decryptHealthPayload, decryptWorkoutPayload, encryptHealthPayload, encryptWorkoutPayload, isDomainKey } from "@/lib/lifeos-core";
import { HEALTH_CHECK_IN_METRICS, validateHealthCheckIn, type HealthMetricKey } from "@/lib/lifeos-health";
import { programDayForDate } from "@/lib/lifeos-program";
import { dayNoon, dayStart, isDay, parseTopThree, shiftDay, type TopThreeInput } from "@/lib/lifeos-scorecard";
import { loadTopThree } from "@/lib/lifeos-scorecard-data";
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

// Checks the items against what is stored. A slot that was typed over is a new
// item, so the one it replaced keeps its own title and goes back to the list. A
// finished item stays on the day it was finished.
async function resolveItems(ownerId: string, items: TopThreeInput[]) {
  const ids = items.flatMap(({ id }) => id ? [id] : []);
  const stored = ids.length ? await db.lifeOSAction.findMany({ where: { ownerId, id: { in: ids } }, select: { id: true, title: true, status: true } }) : [];
  if (stored.length !== ids.length) return null;
  return items.flatMap((item) => {
    const record = stored.find(({ id }) => id === item.id);
    if (!record) return [item];
    if (record.title !== item.title) return [{ ...item, id: null }];
    return record.status === "OPEN" ? [item] : [];
  });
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
      ? db.lifeOSAction.updateMany({ where: { id, ownerId }, data: { domainKey, dueAt } })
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

  if (body.kind === "tick") {
    if (typeof body.id !== "string" || typeof body.done !== "boolean") return invalid();
    const record = await db.lifeOSAction.findFirst({ where: { id: body.id, ownerId }, select: { dueAt: true } });
    if (!record) return fail();
    // An item left from an earlier day counts for the day it gets done.
    const late = Boolean(record.dueAt && record.dueAt < dayStart(day));
    await db.lifeOSAction.updateMany({ where: { id: body.id, ownerId }, data: { status: body.done ? "DONE" : "OPEN", ...(body.done && late ? { dueAt: dayNoon(day) } : {}) } });
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "top-three") {
    const wanted = parseTopThree(body.items, isDomainKey);
    if (!wanted?.length) return invalid("Enter one to three things.");
    const items = await resolveItems(ownerId, wanted);
    if (!items) return fail();
    await db.$transaction(topThreeWrites(ownerId, day, items));
    await db.lifeOSActivity.create({ data: { ownerId, domainKey: wanted[0].domainKey, entityType: "TOP_THREE", entityId: day, action: "UPDATED", summary: `Top three set for ${day}` } });
    return NextResponse.json({ ok: true, items: (await loadTopThree(ownerId, day)).today });
  }

  if (body.kind === "evening") {
    const wanted = parseTopThree(body.tomorrow ?? [], isDomainKey);
    if (!wanted) return invalid("Tomorrow takes up to three things.");
    const answers = [body.actual, body.next].map((value) => typeof value === "string" ? value.trim() : "");
    if (answers.some((value) => value.length > 4000)) return invalid("Review too long");
    const readings = { sleep_duration_hours: body.sleep, subjective_energy: body.energy };
    const entered = Object.values(readings).some((value) => value !== "" && value !== null && value !== undefined);
    const health = entered ? validateHealthCheckIn(readings) : {};
    if (!health) return invalid("Sleep is 0 to 24 hours and energy is 1 to 5.");
    const tomorrow = await resolveItems(ownerId, wanted);
    if (!tomorrow) return fail();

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
    const planned = await db.lifeOSAction.findMany({ where: { ownerId, OR: [{ status: "OPEN", dueAt: { lt: dayRange.lt } }, { status: "DONE", dueAt: dayRange }] }, orderBy: { createdAt: "asc" }, select: { title: true, status: true } });
    const intended = planned.map(({ title, status }) => `${status === "DONE" ? "Done" : "Not done"}: ${title}`).join("\n").slice(0, 4000);
    const earlier = await db.lifeOSReview.findUnique({ where: { ownerId_date: { ownerId, date } }, select: { intended: true } });

    const definitions: Array<{ id: string; value: number; note: string }> = [];
    for (const [metricKey, value] of Object.entries(health) as Array<[HealthMetricKey, number]>) {
      const config = HEALTH_CHECK_IN_METRICS.find((metric) => metric.key === metricKey)!;
      const definition = await db.lifeOSMetricDefinition.upsert({
        where: { ownerId_metricKey: { ownerId, metricKey } },
        create: { ownerId, metricKey, domainKey: "HEALTH", name: config.name, unit: config.unit, direction: "NEUTRAL", sensitivity: "HEALTH" },
        update: { active: true },
      });
      // The Health Log keeps its note with each reading, so carry it over, and
      // leave a reading alone when the number didn't change.
      const current = await db.lifeOSHealthMeasurement.findFirst({ where: { ownerId, metricId: definition.id, observedAt: new Date(`${day}T12:00:00.000Z`) }, select: { ciphertext: true, iv: true, authTag: true } });
      let before: { value: number; note: string } | null = null;
      try { before = current && decryptHealthPayload(current); } catch { /* An unreadable reading is replaced. */ }
      if (before?.value !== value) definitions.push({ id: definition.id, value, note: before?.note ?? "" });
    }

    await db.$transaction([
      db.lifeOSReview.upsert({
        where: { ownerId_date: { ownerId, date } },
        create: { ownerId, date, intended, actual: answers[0], next: answers[1] },
        update: { actual: answers[0], next: answers[1], ...(earlier?.intended ? {} : { intended }) },
      }),
      // Only the readings entered here are replaced; a fuller Health Log entry for the day stays.
      ...definitions.flatMap(({ id, value, note }) => [
        db.lifeOSHealthMeasurement.deleteMany({ where: { ownerId, metricId: id, observedAt: date } }),
        db.lifeOSHealthMeasurement.create({ data: { ownerId, metricId: id, observedAt: date, source: "MANUAL_AAR", ...encryptHealthPayload({ value, note }) } }),
      ]),
      ...(workout ? [db.lifeOSWorkout.create({ data: { ownerId, occurredAt: day === today ? new Date() : dayNoon(day), ...encryptWorkoutPayload(workout) } })] : []),
      // An empty plan counts too: clearing every slot takes those items off tomorrow.
      ...(Array.isArray(body.tomorrow) ? topThreeWrites(ownerId, shiftDay(day, 1), tomorrow) : []),
      db.lifeOSActivity.create({ data: { ownerId, domainKey: "SELF", entityType: "CHECK_IN", entityId: day, action: "RECORDED", summary: `Check-in saved for ${day}` } }),
    ]);
    return NextResponse.json({ ok: true, workoutLogged: Boolean(workout) });
  }

  return invalid("Unsupported action");
}
