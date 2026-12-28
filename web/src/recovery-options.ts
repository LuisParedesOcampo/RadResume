/** The ways of finishing the course after a gap, side by side. Port of recovery_options.py. */
import type { Day } from "./dates";
import { dosePerFraction, MAX_BID_DOSE, remainingFractions, type CourseInputs, type InterruptionResult } from "./engine";
import { fixed } from "./format";

export interface RecoveryOption {
  letter: "W" | "B" | "D" | "A";
  name: string;
  schedule: string;
  endDate: Day;
  tumourBedDifference: number; // against the prescribed tumour BED
}

/** Options that apply to this course, in the RCR order of preference. */
export function listOptions(inputs: CourseInputs, result: InterruptionResult): RecoveryOption[] {
  const remaining = remainingFractions(inputs);
  const dose = dosePerFraction(inputs);
  const original = `${remaining} fx of ${fixed(dose)} Gy`;
  const { restDayTreatment: rest, bid, doseAdjustment: adjusted, addedFractions: added } = result;
  const options: RecoveryOption[] = [];

  if (rest) {
    options.push({
      letter: "W", name: "Weekend / rest-day treatment",
      schedule: rest.feasible ? `${original}, using ${rest.restDaysUsed} rest day(s)` : `${original}, ${inputs.alternateDays ? "on alternate days including rest days" : "treating every day"}`,
      endDate: rest.endDate, tumourBedDifference: rest.tumourBedDifference,
    });
  }
  if (bid.bidDays > 0 && remaining > 1 && dose <= MAX_BID_DOSE) {
    options.push({
      letter: "B", name: "BID",
      schedule: `${original}, two per day on ${bid.feasible ? `${bid.bidDays} day(s)` : "every treatment day"}`,
      endDate: bid.endDate, tumourBedDifference: bid.tumourBedDifference,
    });
  }
  if (adjusted !== result.unchanged) {
    options.push({
      letter: "D", name: "Dose adjustment",
      schedule: `${adjusted.fractions} fx of ${fixed(adjusted.dosePerFraction)} Gy`,
      endDate: adjusted.endDate, tumourBedDifference: adjusted.tumourBedDifference,
    });
  }
  if (added && added.fractions > remaining) {
    options.push({
      letter: "A", name: "Add fractions",
      schedule: `${added.fractions} fx of ${fixed(dose)} Gy (+${added.fractions - remaining})`,
      endDate: added.endDate, tumourBedDifference: added.tumourBedDifference,
    });
  }
  return options;
}

export function describeDelay(endDate: Day, plannedEndDate: Day): string {
  const days = endDate - plannedEndDate;
  if (days === 0) return "On time";
  return `${Math.abs(days)} day(s) ${days > 0 ? "later" : "earlier"}`;
}

export function signedBed(difference: number): string {
  if (Math.abs(difference) < 0.005) return "0.00";
  return `${difference > 0 ? "+" : ""}${fixed(difference)}`;
}

/** Change against the prescribed value, for example "-3.7%". It is the same in BED and in EQD2. */
export function signedPercent(value: number, prescribed: number): string {
  if (prescribed <= 0) return "–"; // more repopulation than dose: a percentage would mean nothing
  const percent = (value / prescribed - 1) * 100;
  if (Math.abs(percent) < 0.05) return "0.0%";
  return `${percent > 0 ? "+" : ""}${fixed(percent, 1)}%`;
}

/** Rows of the end date table: the course without compensation, then each option. Empty without options. */
export function endDateRows(inputs: CourseInputs, result: InterruptionResult) {
  const options = listOptions(inputs, result);
  if (options.length === 0) return [];
  const { unchanged } = result;
  const none = {
    letter: null, name: "No compensation",
    schedule: `${unchanged.fractions} fx of ${fixed(unchanged.dosePerFraction)} Gy`,
    endDate: unchanged.endDate, tumourBedDifference: unchanged.tumourBedDifference,
  };
  return [none, ...options].map((o) => ({
    ...o, delay: describeDelay(o.endDate, result.plannedEndDate), bed: signedBed(o.tumourBedDifference),
  }));
}
