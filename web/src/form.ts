/** What the user types, and how it becomes the inputs of the engine. */
import { formatDay, parseDay, SATURDAY, SUNDAY, today, toIso, weekday, type Day } from "./dates";
import { suggestStartDate, type CourseInputs } from "./engine";
import { parseNumber } from "./format";
import type { Intent } from "./guidance";
import { PRESETS } from "./presets";

export interface Form {
  site: string;
  category: number;
  tumourAb: string;
  kFactor: string;
  tDelay: string;
  normalAb: string;
  totalDose: string;
  totalFractions: string;
  fractionsPerDay: 1 | 2;
  /** One fraction with at least one free day before the next. */
  alternateDays: boolean;
  delivered: string;
  lastFraction: string;
  restart: string;
  /** Null while the first fraction date is the calculated one. */
  start: string | null;
  treatOnRestDays: boolean;
  restWeekdays: number[];
  /** `planned`: the original plan already allowed for it. */
  holidays: { date: string; planned: boolean }[];
  palliative: boolean;
  sabr: boolean;
}

/** The suggested parameters of a site, as shown in the form. */
export function presetFields(site: string) {
  const preset = PRESETS[site];
  return {
    site, category: preset.category, tumourAb: String(preset.tumourAb),
    kFactor: String(preset.kFactor), tDelay: String(preset.tDelay),
  };
}

export function initialForm(now: Day = today()): Form {
  const isTreatmentDay = (day: Day) => weekday(day) !== SATURDAY && weekday(day) !== SUNDAY;
  let last = now;
  while (!isTreatmentDay(last)) last--;
  let restart = last + 1;
  while (!isTreatmentDay(restart)) restart++;
  return {
    ...presetFields(Object.keys(PRESETS)[0]), normalAb: "3",
    totalDose: "60", totalFractions: "30", fractionsPerDay: 1, alternateDays: false,
    // Left for the user: any default could pass for real data, or exceed a short course.
    delivered: "",
    lastFraction: toIso(last), restart: toIso(restart), start: null,
    treatOnRestDays: false, restWeekdays: [SATURDAY, SUNDAY], holidays: [], palliative: false, sabr: false,
  };
}

/** Category 3 is always palliative. */
export const isPalliative = (form: Form) => form.category === 3 || form.palliative;
export const intentOf = (form: Form): Intent => (isPalliative(form) ? "palliative" : form.sabr ? "sabr" : "radical");

const MIN_DAY = parseDay("2000-01-01")!;
const MAX_DAY = parseDay("2100-12-31")!;
const MAX_FRACTIONS = 200;

function readDate(text: string): { value: Day; error: null } | { value: null; error: string } {
  const day = parseDay(text);
  if (day === null) return { value: null, error: "Enter a date" };
  if (day < MIN_DAY || day > MAX_DAY) return { value: null, error: "Check the year" };
  return { value: day, error: null };
}

/** A date to add to the holidays. */
export function readHoliday(text: string, form: Form) {
  const day = readDate(text);
  if (day.error !== null) return day;
  if (form.holidays.some((h) => h.date === text)) return { value: null, error: "This holiday is already in the list" };
  if (form.restWeekdays.includes(weekday(day.value))) return { value: null, error: "This date is already a rest day" };
  return day;
}

const holidaySet = (form: Form, planned: boolean): Set<Day> =>
  new Set(form.holidays.filter((h) => h.planned === planned).map((h) => parseDay(h.date)!));

/** Every field with its value or its error, and the engine inputs once all of them are valid. */
export function readForm(form: Form) {
  const fractions = { min: 1, max: MAX_FRACTIONS, integer: true };
  const fields = {
    tumourAb: parseNumber(form.tumourAb, { min: 1 }),
    kFactor: parseNumber(form.kFactor, { min: 0 }),
    tDelay: parseNumber(form.tDelay, { min: 0, integer: true }),
    normalAb: parseNumber(form.normalAb, { min: 1 }),
    totalDose: parseNumber(form.totalDose, { min: 0.1 }),
    totalFractions: parseNumber(form.totalFractions, fractions),
    delivered: parseNumber(form.delivered, fractions),
    lastFraction: readDate(form.lastFraction),
    restart: readDate(form.restart),
  };
  const restWeekdays = new Set(form.restWeekdays);
  const plannedHolidays = holidaySet(form, true);
  const unplannedHolidays = holidaySet(form, false);
  const { lastFraction, delivered } = fields;
  const suggestedStart = lastFraction.value === null || delivered.value === null ? null
    : suggestStartDate(lastFraction.value, delivered.value, form.fractionsPerDay, restWeekdays,
      new Set([...plannedHolidays, ...unplannedHolidays]), form.alternateDays ? 2 : 1);
  const start = form.start === null ? { value: suggestedStart, error: null } : readDate(form.start);

  const f = fields;
  const isValid = start.error === null && Object.values(fields).every((field) => field.error === null);
  const inputs: CourseInputs | null = !isValid ? null : {
    totalDose: f.totalDose.value!, totalFractions: f.totalFractions.value!, deliveredFractions: f.delivered.value!,
    startDate: start.value, lastFractionDate: f.lastFraction.value!, restartDate: f.restart.value!,
    tumourAb: f.tumourAb.value!, kFactor: f.kFactor.value!, tDelay: f.tDelay.value!, normalAb: f.normalAb.value!,
    restWeekdays, plannedHolidays, unplannedHolidays,
    treatOnRestDays: form.treatOnRestDays, fractionsPerDay: form.fractionsPerDay, alternateDays: form.alternateDays,
  };

  // Not entered yet is not a mistake, so it is asked for instead of marked as an error.
  const isDeliveredMissing = form.delivered.trim() === "";
  const total = fields.totalFractions.value;
  const deliveredError = isDeliveredMissing ? null
    : delivered.value !== null && total !== null && delivered.value >= total ? `Must be fewer than the ${total} prescribed`
    : delivered.error;
  const isOnlyDeliveredMissing = isDeliveredMissing && start.error === null
    && Object.values(fields).every((field) => field === delivered || field.error === null);
  return { fields, start, suggestedStart, inputs, isDeliveredMissing, isOnlyDeliveredMissing, deliveredError };
}

/** For example "Fri 16 Jan 2026": lets the user check the weekday of a date field. */
export const dayHint = (day: Day | null) => (day === null ? null : formatDay(day));
