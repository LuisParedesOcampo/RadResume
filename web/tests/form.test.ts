import { describe, expect, it } from "vitest";
import { toIso } from "../src/dates";
import { initialForm, readForm, readHoliday, type Form } from "../src/form";
import { day } from "./helpers";

// 10 fractions delivered by Friday 11 December 2026
const form: Form = { ...initialForm(day("2026-12-11")), lastFraction: "2026-12-11" };
const start = (changes: Partial<Form>) => toIso(readForm({ ...form, ...changes }).start.value!);

describe("first fraction date", () => {
  it("is calculated from the fractions, their number per day and the holidays", () => {
    expect(start({})).toBe("2026-11-30");
    expect(start({ fractionsPerDay: 2 })).toBe("2026-12-07");
    for (const planned of [true, false]) {
      expect(start({ holidays: [{ date: "2026-12-08", planned }] })).toBe("2026-11-27");
    }
  });
  it("is kept once entered", () => {
    expect(start({ start: "2026-11-26", delivered: "9" })).toBe("2026-11-26");
  });
});

describe("holidays", () => {
  it("reach the engine in their own list", () => {
    const { inputs } = readForm({
      ...form, holidays: [{ date: "2026-12-25", planned: true }, { date: "2027-01-01", planned: false }],
    });
    expect([...inputs!.plannedHolidays].map(toIso)).toEqual(["2026-12-25"]);
    expect([...inputs!.unplannedHolidays].map(toIso)).toEqual(["2027-01-01"]);
  });
  it("cannot be repeated, on a rest day or incomplete", () => {
    const withHoliday = { ...form, holidays: [{ date: "2026-12-25", planned: true }] };
    expect(readHoliday("2026-12-24", withHoliday).error).toBeNull();
    for (const text of ["2026-12-25", "2026-12-26", ""]) expect(readHoliday(text, withHoliday).error).not.toBeNull();
  });
});
