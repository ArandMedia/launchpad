import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { SPRINT_DAYS, SPRINT_MEASURES, WEEKLY_NUMBERS, dayStart, daysBetween, formatAmount, isDay, parseAmount, parseWeeklyNumbers, shiftDay, sprintWindow, type SprintMeasure } from "@/lib/lifeos-scorecard";
import { nowInChicago } from "@/lib/lifeos-time";

const fail = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const invalid = (message = "Invalid request") => NextResponse.json({ error: message }, { status: 400 });
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const WEEKLY_SOURCE = "WEEKLY_REVIEW";

export async function POST(req: NextRequest) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) return fail();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return invalid("Invalid JSON");
  const today = nowInChicago().slice(0, 10);

  if (body.kind === "weekly-numbers") {
    const numbers = parseWeeklyNumbers(body.numbers);
    if (!numbers) return invalid("Numbers must be zero or more.");
    const observedAt = new Date(`${today}T12:00:00.000Z`);
    const entered = WEEKLY_NUMBERS.filter(({ key }) => numbers[key] !== undefined);
    const readings = [];
    for (const { key, domainKey, name, unit, direction } of entered) {
      const metric = await db.lifeOSMetricDefinition.upsert({
        where: { ownerId_metricKey: { ownerId, metricKey: key } },
        create: { ownerId, metricKey: key, domainKey, name, unit, direction },
        update: { active: true },
      });
      readings.push({ metricId: metric.id, value: numbers[key]! });
    }
    if (readings.length) await db.$transaction([
      // Saving again within three days corrects this week's numbers instead of counting them twice.
      db.lifeOSMeasurement.deleteMany({ where: { ownerId, source: WEEKLY_SOURCE, metricId: { in: readings.map(({ metricId }) => metricId) }, observedAt: { gt: new Date(`${shiftDay(today, -3)}T12:00:00.000Z`) } } }),
      ...readings.map((reading) => db.lifeOSMeasurement.create({ data: { ownerId, observedAt, source: WEEKLY_SOURCE, ...reading } })),
      db.lifeOSActivity.create({ data: { ownerId, domainKey: "WEALTH", entityType: "WEEKLY_NUMBERS", entityId: today, action: "RECORDED", summary: `${readings.length} weekly number${readings.length === 1 ? "" : "s"} recorded` } }),
    ]);
    return NextResponse.json({ ok: true, recorded: readings.length });
  }

  if (body.kind === "sprint") {
    if (!isDay(body.startDay) || Math.abs(daysBetween(today, body.startDay)) > SPRINT_DAYS) return invalid("Pick a start date within 13 weeks of today.");
    if (body.editing !== undefined && !isDay(body.editing)) return invalid();
    if (!Array.isArray(body.targets) || !body.targets.length) return invalid("Set at least one target.");
    const targets: Array<{ measure: SprintMeasure; target: number; purpose: string }> = [];
    for (const entry of body.targets as Array<Record<string, unknown> | null>) {
      const measure = SPRINT_MEASURES.find(({ key }) => key === entry?.measureKey);
      const target = parseAmount(entry?.target);
      if (!measure || typeof target !== "number") return invalid("Each target needs a number.");
      if (target === 0 && measure.direction === "HIGHER") return invalid(`${measure.name} needs a target above zero.`);
      if (targets.some((item) => item.measure.domainKey === measure.domainKey)) return invalid("Pick one target for each area.");
      targets.push({ measure, target, purpose: text(entry?.purpose, 1500) });
    }

    const { endDay } = sprintWindow(body.startDay, today);
    const existing = await db.lifeOSGoal.findMany({
      where: { ownerId, horizon: "SPRINT", startAt: dayStart(body.editing ?? body.startDay), targetValue: { not: null }, targetUnit: { in: SPRINT_MEASURES.map(({ name }) => name) } },
      select: { id: true, domainKey: true },
    });
    const schedule = { startAt: dayStart(body.startDay), endAt: dayStart(shiftDay(endDay, 1)), targetDate: new Date(`${endDay}T12:00:00.000Z`) };
    // The sprint review is stored under the sprint's first day, so it moves along
    // with it, unless the new first day already has a review of its own.
    const reviewAt = (day: string) => ({ ownerId, domainKey: null, period: "QUARTERLY", periodStart: new Date(`${day}T12:00:00.000Z`) });
    const moved = existing.length > 0 && body.editing && body.editing !== body.startDay
      && !await db.lifeOSReviewCycle.findFirst({ where: reviewAt(body.startDay), select: { id: true } });
    await db.$transaction([
      ...(moved ? [db.lifeOSReviewCycle.updateMany({ where: reviewAt(body.editing), data: { periodStart: reviewAt(body.startDay).periodStart } })] : []),
      ...targets.map(({ measure, target, purpose }) => {
        const data = {
          title: `${measure.name}: ${formatAmount(target, measure.unit)} by ${shortDate.format(schedule.targetDate)}`,
          purpose, targetValue: target, targetUnit: measure.name, ...schedule,
        };
        const saved = existing.find(({ domainKey }) => domainKey === measure.domainKey);
        return saved
          ? db.lifeOSGoal.updateMany({ where: { id: saved.id, ownerId }, data })
          : db.lifeOSGoal.create({ data: { ownerId, horizon: "SPRINT", domainKey: measure.domainKey, ...data } });
      }),
      // The form is the whole sprint: an area left blank is dropped from it.
      db.lifeOSGoal.deleteMany({ where: { ownerId, horizon: "SPRINT", id: { in: existing.filter(({ domainKey }) => !targets.some(({ measure }) => measure.domainKey === domainKey)).map(({ id }) => id) } } }),
      db.lifeOSActivity.create({ data: { ownerId, domainKey: targets[0].measure.domainKey, entityType: "SPRINT", entityId: body.startDay, action: "UPDATED", summary: `13-week sprint set from ${body.startDay}` } }),
    ]);
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "sprint-review") {
    if (!isDay(body.startDay)) return invalid();
    const sprint = await db.lifeOSGoal.findFirst({ where: { ownerId, horizon: "SPRINT", startAt: dayStart(body.startDay) }, select: { id: true } });
    if (!sprint) return fail();
    const periodStart = new Date(`${body.startDay}T12:00:00.000Z`);
    const data = { observation: text(body.observation, 5000), recommendation: text(body.recommendation, 5000), decision: text(body.decision, 5000) };
    if (!data.observation && !data.recommendation && !data.decision) return invalid("Answer at least one question.");
    const saved = await db.lifeOSReviewCycle.findFirst({ where: { ownerId, domainKey: null, period: "QUARTERLY", periodStart }, select: { id: true } });
    const record = saved
      ? await db.lifeOSReviewCycle.update({ where: { id: saved.id, ownerId }, data, select: { id: true } })
      : await db.lifeOSReviewCycle.create({ data: { ownerId, period: "QUARTERLY", periodStart, domainKey: null, ...data }, select: { id: true } });
    await db.lifeOSActivity.create({ data: { ownerId, domainKey: "OMNIS", entityType: "REVIEW", entityId: record.id, action: saved ? "UPDATED" : "CREATED", summary: "13-week sprint review recorded" } });
    return NextResponse.json({ ok: true });
  }

  return invalid("Unsupported action");
}
