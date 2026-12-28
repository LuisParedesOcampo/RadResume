import { readFileSync } from "node:fs";
import { parseDay, type Day } from "../src/dates";
import type { CourseInputs } from "../src/engine";

/** Reference data written by scripts/export_reference.py. */
export const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

export function day(text: string): Day {
  const value = parseDay(text);
  if (value === null) throw new Error(`Not a date: ${text}`);
  return value;
}

/** CourseInputs as exported from Python. */
export const toInputs = (i: any): CourseInputs => ({
  totalDose: i.total_dose, totalFractions: i.total_fractions, deliveredFractions: i.delivered_fractions,
  startDate: i.start_date === null ? null : day(i.start_date),
  lastFractionDate: day(i.last_fraction_date), restartDate: day(i.restart_date),
  tumourAb: i.tumour_ab, kFactor: i.k_factor, tDelay: i.t_delay, normalAb: i.normal_ab,
  restWeekdays: new Set(i.rest_weekdays),
  plannedHolidays: new Set(i.planned_holidays.map(day)), unplannedHolidays: new Set(i.unplanned_holidays.map(day)),
  treatOnRestDays: i.treat_on_rest_days, fractionsPerDay: i.fractions_per_day,
  alternateDays: false, // not in engine.py
});
