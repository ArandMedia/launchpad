import { describe, expect, it } from "vitest";
import { CAPACITY_FORMAT, MAX_READINGS, addReading, capacityLevel, parseHours, parseReading, showHours, summarize, type CapacityDoc } from "./capacity";

const raw = (over: Record<string, unknown> = {}) => ({
  format: CAPACITY_FORMAT, readOn: "2030-01-09", notes: ["  A note  ", 7],
  groups: [
    { name: "Project one", status: "Next up", stage: 3, inLine: true, steps: [
      { title: "Long step", kind: "REAL", minutes: 600, when: "Jan 12" },
      { title: "Short step", kind: "QUICK", minutes: 15 },
      { title: "Done step", kind: "CLOSE", minutes: 45 },
    ] },
    { name: "Project two", stage: 9 },
  ],
  ...over,
});
const reading = (over: Record<string, unknown> = {}) => {
  const parsed = parseReading(raw(over));
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed.reading;
};

describe("capacity readings", () => {
  it("keeps what the page needs and drops the rest", () => {
    const parsed = reading();
    expect(parsed.notes).toEqual(["A note"]);
    expect(parsed.groups[0].steps[1]).toEqual({ title: "Short step", kind: "QUICK", minutes: 15, when: "" });
    expect(parsed.groups[1]).toEqual({ name: "Project two", status: "", stage: null, inLine: false, steps: [] });
  });

  it("turns away files it can't trust", () => {
    const step = (over: object) => raw({ groups: [{ name: "Project one", steps: [{ title: "Step", kind: "REAL", minutes: 5, ...over }] }] });
    for (const bad of [null, [], "x", raw({ format: "other" }), raw({ readOn: "2030-02-31" }), raw({ groups: [] }), raw({ groups: [null] }), raw({ groups: [{ name: " " }] }), raw({ groups: [{ name: "Project one", steps: "x" }] }), step({ minutes: -1 }), step({ minutes: "5" }), step({ kind: "BIG" }), step({ title: "" })]) {
      expect(parseReading(bad)).toHaveProperty("error");
    }
  });

  it("replaces a reading from the same day and caps the history", () => {
    let doc: CapacityDoc = { hoursPerWeek: 10, readings: [] };
    for (let day = 1; day <= 28; day += 1) doc = addReading(doc, reading({ readOn: `2030-01-${String(day).padStart(2, "0")}` }));
    expect(doc.readings).toHaveLength(MAX_READINGS);
    doc = addReading(doc, reading({ readOn: "2030-01-20", notes: ["Second look"] }));
    expect(doc.readings).toHaveLength(MAX_READINGS);
    expect(doc.readings.find(({ readOn }) => readOn === "2030-01-20")?.notes).toEqual(["Second look"]);
    expect(doc.readings.at(-1)?.readOn).toBe("2030-01-28");
  });
});

describe("the capacity rule", () => {
  it("changes level only past half a week and past a full one", () => {
    expect([0, 5, 5.1, 10, 10.1].map((hours) => capacityLevel(hours, 10))).toEqual(["ROOM", "ROOM", "FULL", "FULL", "OVER"]);
  });

  it("adds up the steps and says whether the small ones are enough", () => {
    const total = summarize(reading(), 10);
    expect(total).toMatchObject({ hours: 11, smallHours: 1, smallCount: 2, stepCount: 3, level: "OVER", clearsWithSmall: true });
    expect(total.kinds.map(({ kind, count }) => [kind, count])).toEqual([["REAL", 1], ["QUICK", 1], ["CLOSE", 1]]);
    expect(summarize(reading(), 9).clearsWithSmall).toBe(false);
  });

  it("accepts sensible weekly hours only", () => {
    expect([16, 7.6, 0, 81, "16", Number.NaN, undefined].map(parseHours)).toEqual([16, 7.5, null, null, null, null, null]);
  });

  it("shows hours the way a person would say them", () => {
    expect([0, 0.7, 1, 2.4, 17.15].map(showHours)).toEqual(["0 hours", "42 min", "1 hour", "2.5 hours", "17 hours"]);
  });
});
