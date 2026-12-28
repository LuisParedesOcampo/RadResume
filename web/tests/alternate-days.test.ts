/**
 * Courses on alternate days. engine.py does not have them, so they are checked in two ways: against
 * courses worked out by hand, and against the once-daily engine (already compared with Python) with
 * Tuesday and Thursday as rest days, which is the same course when it follows Monday, Wednesday, Friday.
 */
import { describe, expect, it } from "vitest";
import { buildAuditRecord } from "../src/audit";
import { buildCalendar } from "../src/calendar-view";
import { toIso, weekday, type Day } from "../src/dates";
import {
  calculate, deliveredTreatmentDays, deliveryMismatch, missedTreatmentDays, remainingTreatmentDays, suggestStartDate,
  treatmentDates, type CourseInputs,
} from "../src/engine";
import { initialForm, readForm } from "../src/form";
import { alternateDayWarning, bidMethod } from "../src/guidance";
import { day } from "./helpers";

const WEEKEND = new Set([5, 6]);
const NONE = new Set<Day>();
const iso = (days: Day[]) => days.map(toIso);

/** 36.25 Gy in 5 fractions. First fraction on Tuesday 5 January 2027, second on Thursday 7. */
const course: CourseInputs = {
  totalDose: 36.25, totalFractions: 5, deliveredFractions: 2,
  startDate: day("2027-01-05"), lastFractionDate: day("2027-01-07"), restartDate: day("2027-01-11"),
  tumourAb: 1.6, kFactor: 0.5, tDelay: 5, normalAb: 3, restWeekdays: WEEKEND, plannedHolidays: NONE,
  unplannedHolidays: NONE, treatOnRestDays: false, fractionsPerDay: 1, alternateDays: true,
};

/** Repeatable pseudo-random whole numbers from 0 to `n` - 1. */
function randomSource(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}

describe("the pattern", () => {
  const dates = (start: string, count: number, closures: Day[] = [], rest = WEEKEND) =>
    iso(treatmentDates(day(start), count, rest, new Set(closures), 2));

  it("starts on any weekday and leaves a free day, over weekends too", () => {
    expect(dates("2027-01-04", 5)).toEqual(["2027-01-04", "2027-01-06", "2027-01-08", "2027-01-11", "2027-01-13"]);
    expect(dates("2027-01-05", 5)).toEqual(["2027-01-05", "2027-01-07", "2027-01-11", "2027-01-13", "2027-01-15"]);
    expect(dates("2027-01-06", 5)).toEqual(["2027-01-06", "2027-01-08", "2027-01-11", "2027-01-13", "2027-01-15"]);
    expect(dates("2027-01-07", 5)).toEqual(["2027-01-07", "2027-01-11", "2027-01-13", "2027-01-15", "2027-01-18"]);
    expect(dates("2027-01-08", 5)).toEqual(["2027-01-08", "2027-01-11", "2027-01-13", "2027-01-15", "2027-01-18"]);
  });
  it("moves to the next open day after a holiday", () => {
    expect(dates("2027-01-04", 4, [day("2027-01-06")])).toEqual(["2027-01-04", "2027-01-07", "2027-01-11", "2027-01-13"]);
  });
  it("suggests the latest possible first fraction", () => {
    const start = (last: string, delivered: number) =>
      toIso(suggestStartDate(day(last), delivered, 1, WEEKEND, NONE, 2)!);
    expect(start("2027-01-15", 5)).toBe("2027-01-06");
    expect(start("2027-01-07", 2)).toBe("2027-01-05");
    expect(start("2027-01-05", 1)).toBe("2027-01-05");
  });
});

describe("a course that starts on a Tuesday", () => {
  it("has no delay if it restarts as planned", () => {
    const result = calculate(course);
    expect(toIso(result.plannedEndDate)).toBe("2027-01-15");
    expect(result).toMatchObject({ missedDays: 0, ottExtension: 0 });
    expect(result.doseAdjustment).toBe(result.unchanged);
    expect(deliveryMismatch(course)).toBe(0);
  });
  it("counts only the planned days that were lost", () => {
    const inputs = { ...course, restartDate: day("2027-01-14") }; // Monday 11 and Wednesday 13 lost
    const result = calculate(inputs);
    expect(iso(missedTreatmentDays(inputs))).toEqual(["2027-01-11", "2027-01-13"]);
    expect(iso(remainingTreatmentDays(inputs, 3))).toEqual(["2027-01-14", "2027-01-18", "2027-01-20"]);
    expect(result).toMatchObject({ missedDays: 2, ottExtension: 5 });
    // 5 days more at 0.5 Gy/day, all of them after T_delay
    expect(result.unchanged.tumourBedDifference).toBeCloseTo(-2.5, 9);
    expect(result.doseAdjustment.tumourBedDifference).toBeCloseTo(0, 9);
  });
  it("draws the treated days from the first fraction", () => {
    const inputs = { ...course, deliveredFractions: 3, lastFractionDate: day("2027-01-11"), restartDate: day("2027-01-13") };
    expect(iso(deliveredTreatmentDays(inputs))).toEqual(["2027-01-05", "2027-01-07", "2027-01-11"]);
    const cells = buildCalendar(inputs, calculate(inputs), []).months[0].weeks.flat();
    const label = (date: number) => cells.find((c) => c?.date === date)!.label;
    expect(label(6)).toBe("Wed 06 Jan 2027: No treatment");
    expect(label(7)).toBe("Thu 07 Jan 2027: Treated before the gap");
  });
  it("is never accelerated, and says so", () => {
    const inputs = { ...course, restartDate: day("2027-01-14") };
    const result = calculate(inputs);
    expect(result.bid).toMatchObject({ availableDays: 1, bidDays: 0, feasible: false });
    expect(bidMethod(inputs, result).messages[0].text).toContain("Not offered for alternate-day courses");
  });
  it("warns of a restart without a free day", () => {
    expect(alternateDayWarning(course)).toEqual([]);
    expect(alternateDayWarning({ ...course, restartDate: day("2027-01-08") })).toHaveLength(1);
  });
  it("is named in the audit record", () => {
    const record = buildAuditRecord({
      inputs: course, result: calculate(course), intent: "radical", site: "Prostate", category: 2, isStartEntered: false,
      today: day("2027-01-08"),
    });
    expect(record).toContain("Fractions per day   : 1, on alternate days (at least one free day between fractions)");
  });
});

it("reads the schedule from the form", () => {
  const form = { ...initialForm(day("2027-01-15")), delivered: "5", alternateDays: true };
  const read = readForm(form);
  expect(toIso(read.start.value!)).toBe("2027-01-06");
  expect(read.inputs!.alternateDays).toBe(true);
});

it("equals the once-daily engine with Tuesday and Thursday off, for 300 Monday-Wednesday-Friday courses", () => {
  const random = randomSource(1);
  for (let i = 0; i < 300; i++) {
    const totalFractions = 3 + random(30);
    const deliveredFractions = 1 + random(totalFractions - 1);
    const rest = new Set([1, 3, 5, 6]);
    const start = treatmentDates(day("2027-01-04") + random(300), 1, rest, NONE)[0];
    const last = treatmentDates(start, deliveredFractions, rest, NONE).at(-1)!;
    const restart = treatmentDates(last + 1 + random(20), 1, rest, NONE)[0];
    const inputs = {
      ...course, totalFractions, deliveredFractions, startDate: start, lastFractionDate: last, restartDate: restart,
      totalDose: totalFractions * (2 + random(50) / 10), tumourAb: 1.5 + random(9), kFactor: random(10) / 10,
      tDelay: random(35),
    };
    const { bid: _, restDayTreatment: __, ...alternate } = calculate(inputs);
    const { bid: ___, restDayTreatment: ____, ...daily } = calculate({ ...inputs, alternateDays: false, restWeekdays: rest });
    expect(alternate).toEqual(daily);
    expect(deliveryMismatch(inputs)).toBe(0);
  }
});

it("uses the fewest rest days, as found by trying every combination", () => {
  const random = randomSource(2);
  let used = 0;
  for (let i = 0; i < 300; i++) {
    const totalFractions = 4 + random(5);
    const deliveredFractions = 1 + random(2);
    const start = treatmentDates(day("2027-01-04") + random(7), 1, WEEKEND, NONE)[0];
    const last = treatmentDates(start, deliveredFractions, WEEKEND, NONE, 2).at(-1)!;
    const restart = treatmentDates(last + 2 + random(6), 1, WEEKEND, NONE)[0];
    const inputs = { ...course, totalFractions, deliveredFractions, startDate: start, lastFractionDate: last, restartDate: restart };
    const { plannedEndDate, restDayTreatment: rest } = calculate(inputs);

    const needed = totalFractions - deliveredFractions;
    let fewest = Infinity;
    const tryFrom = (from: Day, left: number, restDays: number) => {
      if (left === 0) fewest = Math.min(fewest, restDays);
      else for (let d = from; d <= plannedEndDate; d++) tryFrom(d + 2, left - 1, restDays + (weekday(d) > 4 ? 1 : 0));
    };
    tryFrom(restart, needed, 0);
    if (fewest === Infinity) expect(rest?.feasible ?? false).toBe(false);
    else expect(rest?.restDaysUsed ?? 0).toBe(fewest);
    if (rest?.feasible) used++;
  }
  expect(used).toBeGreaterThan(20);
});
