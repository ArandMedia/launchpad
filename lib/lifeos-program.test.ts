import { describe, expect, it } from "vitest";
import { PROGRAM_DAYS, PROGRAM_DAY_KEYS, PROGRAM_MOVES, programDayForDate, programMove } from "./lifeos-program";

describe("full-body program", () => {
  it("covers every day of the week in order with the planned split", () => {
    expect(PROGRAM_DAYS.map((day) => day.key)).toEqual([...PROGRAM_DAY_KEYS]);
    expect(PROGRAM_DAYS.filter((day) => day.kind === "LIFT").map((day) => day.key)).toEqual(["MON", "WED", "FRI"]);
    expect(PROGRAM_DAYS.filter((day) => day.kind === "MOBILITY").map((day) => day.key)).toEqual(["TUE", "THU", "SAT"]);
    expect(PROGRAM_DAYS.find((day) => day.key === "SUN")?.blocks).toEqual([]);
  });

  it("only references moves that exist", () => {
    for (const day of PROGRAM_DAYS) for (const block of day.blocks) for (const item of block.items) {
      expect(programMove(item.moveId), `${day.key} ${item.moveId}`).toBeDefined();
      expect(item.prescription.length).toBeGreaterThan(0);
    }
  });

  it("gives every move a full how-to and an https demo link", () => {
    expect(new Set(PROGRAM_MOVES.map((move) => move.id)).size).toBe(PROGRAM_MOVES.length);
    for (const move of PROGRAM_MOVES) {
      expect(move.setup.length, move.id).toBeGreaterThan(20);
      expect(move.steps.length, move.id).toBeGreaterThanOrEqual(3);
      expect(move.steps.length, move.id).toBeLessThanOrEqual(5);
      expect(move.mistake.length, move.id).toBeGreaterThan(10);
      expect(move.easier.length, move.id).toBeGreaterThan(10);
      expect(new URL(move.demo.url).protocol, move.id).toBe("https:");
    }
  });

  it("maps a date to that weekday's session", () => {
    expect(programDayForDate(new Date(2026, 11, 14)).key).toBe("MON");
    expect(programDayForDate(new Date(2026, 11, 19)).key).toBe("SAT");
    expect(programDayForDate(new Date(2026, 11, 20)).kind).toBe("REST");
  });
});
