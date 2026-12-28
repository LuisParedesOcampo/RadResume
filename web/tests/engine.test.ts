/** The TypeScript engine against results exported from engine.py and recovery_options.py. */
import { describe, expect, it } from "vitest";
import { formatDay, parseDay, today, toIso, weekday } from "../src/dates";
import { calculate, deliveryMismatch, eqd2, suggestStartDate, validate } from "../src/engine";
import { describeDelay, listOptions, signedBed, signedPercent } from "../src/recovery-options";
import { day, fixture, toInputs } from "./helpers";

const { cases } = fixture("engine");
const caseNamed = (name: string) => calculate(toInputs(cases.find((c: any) => c.name === name).inputs));

const camel = (key: string) => key.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

/** Same fields and values as Python. Numbers may differ by floating-point noise (relative 1e-12). */
function same(actual: any, expected: any, path = "") {
  if (expected === null || typeof expected === "boolean") {
    expect(actual, path).toBe(expected);
  } else if (typeof expected === "number") {
    expect(Math.abs(actual - expected), `${path}: ${actual} and ${expected}`)
      .toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(expected)));
  } else if (typeof expected === "string") {
    expect(toIso(actual), path).toBe(expected);
  } else {
    expect(Object.keys(actual).sort(), path).toEqual(Object.keys(expected).map(camel).sort());
    for (const key of Object.keys(expected)) same(actual[camel(key)], expected[key], `${path}.${key}`);
  }
}

function check(c: any) {
  const inputs = toInputs(c.inputs);
  expect(validate(inputs)).toEqual(c.errors);
  const start = suggestStartDate(inputs.lastFractionDate, inputs.deliveredFractions, inputs.fractionsPerDay,
    inputs.restWeekdays, new Set([...inputs.plannedHolidays, ...inputs.unplannedHolidays]));
  expect(start === null ? null : toIso(start)).toBe(c.suggestedStart);
  if (c.errors.length > 0) {
    expect(() => calculate(inputs)).toThrow(c.errors.join(" "));
    return;
  }
  const result = calculate(inputs);
  same(result, c.result, c.name);
  expect(deliveryMismatch(inputs)).toBe(c.mismatch);
  expect(result.doseAdjustment === result.unchanged).toBe(c.doseUnchanged);
  expect(listOptions(inputs, result).map((o) => [
    o.letter, o.name, o.schedule, toIso(o.endDate),
    describeDelay(o.endDate, result.plannedEndDate), signedBed(o.tumourBedDifference),
  ])).toEqual(c.options.map((o: any) => [o.letter, o.name, o.schedule, o.end_date, o.delay, o.signed]));
}

describe("against engine.py", () => {
  const named = cases.filter((c: any) => !c.name.startsWith("random"));
  const random = cases.filter((c: any) => c.name.startsWith("random"));
  it.each<[string, any]>(named.map((c: any) => [c.name, c]))("%s", (_, c) => check(c));
  it("500 random cases", () => {
    expect(random.length).toBe(500);
    random.forEach(check);
  });
});

it("proposes no dose change without a loss of BED", () => {
  for (const c of cases.filter((c: any) => c.result && c.result.ott_extension === 0)) {
    const result = calculate(toInputs(c.inputs));
    expect(result.doseAdjustment, c.name).toBe(result.unchanged);
  }
});

describe("EQD2 and change from the prescription", () => {
  it("leaves a course of 2 Gy fractions at its physical dose", () => {
    for (const ab of [1.6, 3, 10]) expect(eqd2(70 * (1 + 2 / ab), ab)).toBeCloseTo(70, 9);
  });
  it("RCR example 3 without compensation: 61.5 of 67.8 Gy BED", () => {
    const { unchanged, prescribedTumourBed, prescribedNormalBed } = caseNamed("RCR example 3: seventh week lost, Monday restart");
    expect(eqd2(prescribedTumourBed, 10)).toBeCloseTo(56.5, 6);
    expect(eqd2(unchanged.tumourBed, 10)).toBeCloseTo(51.25, 6);
    expect(signedPercent(unchanged.tumourBed, prescribedTumourBed)).toBe("-9.3%");
    expect(signedPercent(unchanged.normalBed, prescribedNormalBed)).toBe("0.0%");
  });
  it("shows the sign, and no percentage of a value that is not positive", () => {
    expect(signedPercent(103, 100)).toBe("+3.0%");
    expect(signedPercent(99.96, 100)).toBe("0.0%");
    expect(signedPercent(5, 0)).toBe("–");
  });
});

describe("values printed in RCR Appendix B", () => {
  it("prescription: 46 days, 67.8 Gy tumour BED, 116.7 Gy normal tissue BED", () => {
    const result = caseNamed("no gap");
    expect(result.plannedOverallTime).toBe(46);
    expect(result.prescribedTumourBed).toBeCloseTo(67.8, 6);
    expect(result.prescribedNormalBed).toBeCloseTo(116.7, 1);
  });
  it("example 1: 20 weekdays left, twice daily on 5 of them", () => {
    expect(caseNamed("RCR example 1: third week lost").bid).toMatchObject({ availableDays: 20, bidDays: 5, feasible: true });
    expect(caseNamed("RCR example 1: with weekends").bid).toMatchObject({ availableDays: 26, bidDays: 0 });
  });
  it("example 2: twice daily on 5 days, or on 3 with the weekend", () => {
    expect(caseNamed("RCR example 2: sixth week lost").bid).toMatchObject({ availableDays: 5, bidDays: 5, feasible: true });
    expect(caseNamed("RCR example 2: weekend restart").bid).toMatchObject({ availableDays: 7, bidDays: 3 });
  });
  it("example 3: 61.5 Gy uncorrected; 5 fractions of 2.62 Gy in 51 days", () => {
    expect(caseNamed("RCR example 3: seventh week lost, Monday restart").unchanged.tumourBed).toBeCloseTo(61.5, 6);
    const adjusted = caseNamed("RCR example 3: seventh week lost, weekend restart").doseAdjustment;
    expect(adjusted).toMatchObject({ fractions: 5, overallTime: 51 });
    expect(adjusted.dosePerFraction).toBeCloseTo(2.62, 2);
  });
  it("example 4: 10 fractions of 2.85 Gy in 60 days, normal tissue BED 19% higher", () => {
    const adjusted = caseNamed("RCR example 4: sixth and seventh weeks lost").doseAdjustment;
    expect(adjusted).toMatchObject({ fractions: 10, overallTime: 60 });
    expect(adjusted.dosePerFraction).toBeCloseTo(2.85, 2);
    expect(Math.round(adjusted.normalBedExcessPct)).toBe(19);
  });
});

describe("dates", () => {
  it("rejects dates that do not exist", () => {
    for (const text of ["", "2026-02-29", "2026-13-01", "2026-1-5", "12026-01-05"]) expect(parseDay(text)).toBeNull();
    expect(toIso(parseDay("2028-02-29")!)).toBe("2028-02-29");
  });
  it("knows the weekday", () => {
    expect(weekday(day("1970-01-01"))).toBe(3);
    expect(weekday(day("1969-12-31"))).toBe(2);
    expect(formatDay(day("2026-01-05"))).toBe("Mon 05 Jan 2026");
  });
  it("takes today from the local clock", () => {
    expect(toIso(today(new Date(2026, 11, 31, 23, 59)))).toBe("2026-12-31");
    expect(toIso(today(new Date(2026, 2, 29, 0, 1)))).toBe("2026-03-29");
  });
});
