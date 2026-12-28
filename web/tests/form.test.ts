import { describe, expect, it } from "vitest";
import { toIso } from "../src/dates";
import { initialForm, readForm, readHoliday, type Form } from "../src/form";
import { day } from "./helpers";

// 10 fractions delivered by Friday 11 December 2026
const form: Form = { ...initialForm(day("2026-12-11")), lastFraction: "2026-12-11", delivered: "10" };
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

describe("last fraction date", () => {
  const last = (changes: Partial<Form>) =>
    toIso(readForm({ ...form, lastFraction: null, start: "2026-11-30", ...changes }).lastFraction.value!);

  it("is calculated from an entered first date, the schedule and the holidays", () => {
    expect(last({})).toBe("2026-12-11");
    expect(last({ fractionsPerDay: 2 })).toBe("2026-12-04");
    expect(last({ alternateDays: true })).toBe("2026-12-21");
    expect(last({ alternateDays: true, start: "2026-12-01", delivered: "3" })).toBe("2026-12-07");
    expect(last({ holidays: [{ date: "2026-12-08", planned: true }] })).toBe("2026-12-14");
    expect(last({ start: "2026-11-28", delivered: "2" })).toBe("2026-11-30"); // treated on a Saturday
    expect(last({ delivered: "1" })).toBe("2026-11-30");
  });
  it("gives back the first date it came from", () => {
    for (let n = 1; n <= 40; n++) {
      for (const fractionsPerDay of [1, 2] as const) {
        const changes = { delivered: String(n), fractionsPerDay };
        expect(start({ ...changes, lastFraction: last(changes) })).toBe("2026-11-30");
      }
    }
  });
  it("is the default one until a date is entered", () => {
    const read = readForm({ ...form, lastFraction: null });
    expect(toIso(read.lastFraction.value!)).toBe("2026-12-11");
    expect(read).toMatchObject({ isLastCalculated: false, areBothEntered: false });
  });
  it("waits for the fractions delivered and a valid first date", () => {
    for (const changes of [{ delivered: "" }, { start: "" }]) {
      const read = readForm({ ...form, lastFraction: null, start: "2026-11-30", ...changes });
      expect(read.lastFraction).toEqual({ value: null, error: null });
      expect(read.inputs).toBeNull();
    }
  });
  it("is reported when it is later than today", () => {
    const changed = { ...form, lastFraction: null, start: "2026-12-07" }; // ends on Friday 18
    expect(readForm(changed, day("2026-12-17")).isLastInFuture).toBe(true);
    expect(readForm(changed, day("2026-12-18")).isLastInFuture).toBe(false);
  });
  it("does not fail without treatment days", () => {
    expect(readForm({ ...form, lastFraction: null, start: "2026-11-30", restWeekdays: [0, 1, 2, 3, 4, 5, 6] }).inputs)
      .not.toBeNull();
  });
});

it("keeps two entered dates and counts the days that do not match the fractions", () => {
  const both = (startDate: string) => readForm({ ...form, start: startDate });
  for (const [startDate, mismatch] of [["2026-11-30", 0], ["2026-11-26", 2], ["2026-12-02", -2]] as const) {
    const read = both(startDate);
    expect([toIso(read.start.value!), toIso(read.lastFraction.value!)]).toEqual([startDate, "2026-12-11"]);
    expect(read).toMatchObject({ areBothEntered: true, mismatch });
  }
  expect(both("2026-12-20").mismatch).toBe(0); // in the wrong order: the result panel explains it
});

describe("fractions delivered", () => {
  it("start empty, and are asked for without an error or a calculated date", () => {
    const read = readForm(initialForm(day("2026-12-11")));
    expect(read).toMatchObject({ inputs: null, deliveredError: null, isOnlyDeliveredMissing: true });
    expect(read.start).toEqual({ value: null, error: null });
  });
  it("do not hide other fields that need correcting", () => {
    expect(readForm({ ...form, delivered: "", totalDose: "" }).isOnlyDeliveredMissing).toBe(false);
  });
  it("are marked when no fraction would remain, also after the total changes", () => {
    for (const delivered of ["5", "10"]) {
      expect(readForm({ ...form, totalFractions: "5", delivered }).deliveredError).toBe("Must be fewer than the 5 prescribed");
    }
    expect(readForm({ ...form, totalFractions: "5", delivered: "4" }).deliveredError).toBeNull();
    expect(readForm({ ...form, delivered: "0" }).deliveredError).toBe("Must be at least 1");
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
