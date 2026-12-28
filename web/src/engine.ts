/**
 * Calculation engine for unscheduled radiotherapy interruptions. Port of engine.py.
 *
 * Implements the method of Appendix B of the RCR guideline "The timely delivery of
 * radical radiotherapy", 4th edition (2019). Overall treatment time (T) is the number of
 * days between the first and the last fraction: 35 daily fractions starting on a Monday
 * give T = 46.
 *
 * Courses on alternate days are the one addition: engine.py does not have them.
 *
 * Operations keep the order of the Python code, so that both give the same numbers.
 */
import { weekday, type Day } from "./dates";
import { fixed } from "./format";

export const MAX_BID_DOSE = 2.2; // Gy per fraction, RCR Section 5.2
const BED_TOLERANCE = 1e-9; // Gy. Smaller differences are floating-point rounding, not a loss of BED

type Days = ReadonlySet<Day>;
type Weekdays = ReadonlySet<number>;
const NO_REST: Weekdays = new Set();

export interface CourseInputs {
  totalDose: number;
  totalFractions: number;
  deliveredFractions: number;
  startDate: Day | null;
  lastFractionDate: Day;
  restartDate: Day;
  tumourAb: number;
  kFactor: number;
  tDelay: number;
  normalAb: number;
  restWeekdays: Weekdays;
  plannedHolidays: Days; // already allowed for in the original plan
  unplannedHolidays: Days; // closures the original plan did not include
  treatOnRestDays: boolean; // use rest days (weekends) after the gap
  fractionsPerDay: 1 | 2; // prescribed schedule: once or twice daily (BID)
  alternateDays: boolean; // one fraction at a time, with at least one free day between fractions
}

/** A way of finishing the course after the gap at the prescribed fractions per day. */
export interface ScheduleOption {
  fractions: number;
  dosePerFraction: number;
  endDate: Day;
  overallTime: number;
  tumourBed: number;
  tumourBedDifference: number; // against the prescribed tumour BED
  normalBed: number; // whole course: before plus after the gap
  normalBedExcessPct: number; // against the prescribed whole-course BED
}

/** Finishing by the original end date with at most two fractions per day (one on alternate days). */
export interface BidOption {
  availableDays: number;
  bidDays: number; // days that need a second fraction; always 0 for courses already BID or on alternate days
  feasible: boolean;
  endDate: Day; // if not feasible, the earliest finish with two fractions on every treatment day
  tumourBedDifference: number;
}

/** Using rest days (weekends) to finish by the original end date, at the prescribed daily rate. */
export interface RestDayOption {
  restDaysUsed: number;
  feasible: boolean;
  endDate: Day; // if not feasible, the earliest finish treating every day
  tumourBedDifference: number;
}

export interface InterruptionResult {
  plannedEndDate: Day;
  plannedOverallTime: number;
  missedDays: number;
  ottExtension: number;
  prescribedTumourBed: number;
  prescribedNormalBed: number;
  deliveredTumourBed: number;
  deliveredNormalBed: number;
  unchanged: ScheduleOption;
  doseAdjustment: ScheduleOption; // the same object as `unchanged` when no change is needed
  addedFractions: ScheduleOption | null; // null: adding fractions cannot restore the BED
  bid: BidOption;
  restDayTreatment: RestDayOption | null; // null: not needed, or rest days are already in use
}

export const dosePerFraction = (inputs: CourseInputs) => inputs.totalDose / inputs.totalFractions;
export const remainingFractions = (inputs: CourseInputs) => inputs.totalFractions - inputs.deliveredFractions;
const allClosures = (inputs: CourseInputs): Days => new Set([...inputs.plannedHolidays, ...inputs.unplannedHolidays]);
/** Least number of calendar days from one treatment day to the next. */
const spacing = (inputs: CourseInputs) => (inputs.alternateDays ? 2 : 1);
const restAfterGap = (inputs: CourseInputs): Weekdays => (inputs.treatOnRestDays ? NO_REST : inputs.restWeekdays);

/** Eq(A): BED of well-spaced fractions, without repopulation. */
export const physicalBed = (fractions: number, dose: number, alphaBeta: number) =>
  fractions * dose * (1 + dose / alphaBeta);

/** Repopulation term of Eq(B). */
export const repopulationLoss = (overallTime: number, kFactor: number, tDelay: number) =>
  kFactor * Math.max(0, overallTime - tDelay);

/** Dose per fraction for which `fractions` fractions deliver `bed` under Eq(A). */
export const doseForBed = (bed: number, fractions: number, alphaBeta: number) =>
  (alphaBeta / 2) * (Math.sqrt(1 + (4 * bed) / (fractions * alphaBeta)) - 1);

/** The same effect as a dose in 2 Gy fractions, for a BED with or without repopulation. */
export const eqd2 = (bed: number, alphaBeta: number) => bed / (1 + 2 / alphaBeta);

/** The first `count` treatment days on or after `first`, at least `interval` days apart. */
export function treatmentDates(
  first: Day, count: number, restWeekdays: Weekdays, closures: Days, interval = 1,
): Day[] {
  if (restWeekdays.size >= 7) throw new Error("At least one weekday must be a treatment day.");
  const dates: Day[] = [];
  for (let day = first; dates.length < count; day++) {
    if (restWeekdays.has(weekday(day)) || closures.has(day)) continue;
    dates.push(day);
    day += interval - 1;
  }
  return dates;
}

/** Treatment days needed to deliver `fractions`. */
export const daysFor = (fractions: number, fractionsPerDay: number) => Math.ceil(fractions / fractionsPerDay);

/**
 * First fraction date if every treatment day up to `lastFraction` was used.
 * `lastFraction` itself always counts, even when it falls on a rest day.
 * On alternate days it is the latest possible date: Tue-Thu-Mon and Wed-Fri-Mon both end on a Monday.
 */
export function suggestStartDate(
  lastFraction: Day, delivered: number, fractionsPerDay: number, restWeekdays: Weekdays, closures: Days, interval = 1,
): Day | null {
  if (restWeekdays.size >= 7) return null;
  let day = lastFraction;
  for (let i = 1; i < daysFor(delivered, fractionsPerDay); i++) {
    day -= interval;
    while (restWeekdays.has(weekday(day)) || closures.has(day)) day--;
  }
  return day;
}

/**
 * Last fraction date if every treatment day from `firstFraction` was used.
 * `firstFraction` itself always counts, even when it falls on a rest day.
 */
export function suggestLastDate(
  firstFraction: Day, delivered: number, fractionsPerDay: number, restWeekdays: Weekdays, closures: Days, interval = 1,
): Day | null {
  if (restWeekdays.size >= 7) return null;
  const later = treatmentDates(
    firstFraction + interval, daysFor(delivered, fractionsPerDay) - 1, restWeekdays, closures, interval);
  return later.at(-1) ?? firstFraction;
}

/** Treatment days from `first` to `last`, both included, at least `interval` days apart. */
function treatmentDaysBetween(first: Day, last: Day, restWeekdays: Weekdays, closures: Days, interval = 1): Day[] {
  const days: Day[] = [];
  for (let day = first; day <= last; day++) {
    if (restWeekdays.has(weekday(day)) || closures.has(day)) continue;
    days.push(day);
    day += interval - 1;
  }
  return days;
}

/** Reasons why the inputs cannot be calculated. Empty when they are usable. */
export function validate(inputs: CourseInputs): string[] {
  const errors: string[] = [];
  if (inputs.startDate === null) {
    errors.push("Enter the date of the first fraction. It is needed to work out the overall treatment time.");
  } else if (inputs.startDate > inputs.lastFractionDate) {
    errors.push("The first fraction cannot be later than the last fraction delivered.");
  } else if (inputs.deliveredFractions > inputs.fractionsPerDay && inputs.startDate === inputs.lastFractionDate) {
    errors.push("The first and last fractions have the same date, but more fractions were delivered than fit in one day.");
  }
  if (inputs.restartDate <= inputs.lastFractionDate) {
    errors.push("The restart date must be after the last fraction delivered.");
  }
  if (inputs.deliveredFractions > inputs.totalFractions) {
    errors.push("Fractions already delivered cannot exceed the total number of fractions.");
  } else if (inputs.deliveredFractions === inputs.totalFractions) {
    errors.push("All fractions have been delivered, so there is no remaining treatment to adjust.");
  }
  if (inputs.restWeekdays.size >= 7) errors.push("At least one weekday must be a treatment day.");
  if (allClosures(inputs).has(inputs.restartDate)) {
    errors.push("The restart date is marked as a holiday.");
  } else if (inputs.restWeekdays.has(weekday(inputs.restartDate)) && !inputs.treatOnRestDays) {
    errors.push("The restart date is a rest day. Choose a treatment day, or allow treatment on rest days after the gap.");
  }
  return errors;
}

/**
 * Treatment days from the first to the last fraction. Those two dates always count:
 * a fraction was given, even if it was a rest day. On alternate days the pattern
 * is counted from the first fraction, whatever weekday that was.
 */
export function deliveredTreatmentDays(inputs: CourseInputs): Day[] {
  const closures = allClosures(inputs);
  const { startDate, lastFractionDate: last } = inputs;
  if (startDate === last) return [last];
  const interval = spacing(inputs);
  return [startDate!, ...treatmentDaysBetween(startDate! + interval, last - interval, inputs.restWeekdays, closures, interval), last];
}

/** Days of the gap on which the original plan had a fraction. */
export const missedTreatmentDays = (inputs: CourseInputs): Day[] =>
  treatmentDaysBetween(inputs.lastFractionDate + spacing(inputs), inputs.restartDate - 1, inputs.restWeekdays,
    inputs.plannedHolidays, spacing(inputs));

/** Treatment days after the gap for `fractions` fractions, at the prescribed rate. */
export const remainingTreatmentDays = (inputs: CourseInputs, fractions: number): Day[] =>
  treatmentDates(inputs.restartDate, daysFor(fractions, inputs.fractionsPerDay), restAfterGap(inputs), allClosures(inputs),
    spacing(inputs));

/**
 * Treatment days from first to last fraction, minus the days the fractions needed.
 * Known holidays are not treatment days. Positive: earlier sessions were already missed.
 * Negative: more fractions than fit, for example because of earlier extra treatment.
 */
export const deliveryMismatch = (inputs: CourseInputs): number =>
  deliveredTreatmentDays(inputs).length - daysFor(inputs.deliveredFractions, inputs.fractionsPerDay);

export function calculate(inputs: CourseInputs): InterruptionResult {
  const errors = validate(inputs);
  if (errors.length > 0) throw new Error(errors.join(" "));

  const { tumourAb, normalAb, kFactor, tDelay, deliveredFractions, totalFractions, restartDate } = inputs;
  const startDate = inputs.startDate!;
  const perDay = inputs.fractionsPerDay;
  const dose = dosePerFraction(inputs);
  const remaining = remainingFractions(inputs);
  const closures = allClosures(inputs);

  const plannedEnd = treatmentDates(
    startDate, daysFor(totalFractions, perDay), inputs.restWeekdays, inputs.plannedHolidays, spacing(inputs),
  ).at(-1)!;
  const plannedTime = plannedEnd - startDate;

  const deliveredTumour = physicalBed(deliveredFractions, dose, tumourAb);
  const deliveredNormal = physicalBed(deliveredFractions, dose, normalAb);
  const targetTumour = physicalBed(totalFractions, dose, tumourAb) - repopulationLoss(plannedTime, kFactor, tDelay);
  const targetNormal = physicalBed(totalFractions, dose, normalAb);

  // The added-fractions search stops at one more full course.
  const maximum = remaining + totalFractions;
  const postGapDates = remainingTreatmentDays(inputs, maximum);

  const option = (fractions: number, fractionDose: number): ScheduleOption => {
    const endDate = postGapDates[daysFor(fractions, perDay) - 1];
    const overallTime = endDate - startDate;
    const tumourBed = deliveredTumour + physicalBed(fractions, fractionDose, tumourAb)
      - repopulationLoss(overallTime, kFactor, tDelay);
    const normalBed = deliveredNormal + physicalBed(fractions, fractionDose, normalAb);
    return {
      fractions, dosePerFraction: fractionDose, endDate, overallTime, tumourBed, normalBed,
      tumourBedDifference: tumourBed - targetTumour,
      normalBedExcessPct: (normalBed / targetNormal - 1) * 100,
    };
  };

  const unchanged = option(remaining, dose);

  // Same number of fractions, higher dose per fraction. Never propose a lower dose.
  let doseAdjustment = unchanged;
  if (unchanged.tumourBedDifference < -BED_TOLERANCE) {
    const needed = physicalBed(remaining, dose, tumourAb) - unchanged.tumourBedDifference;
    doseAdjustment = option(remaining, doseForBed(needed, remaining, tumourAb));
  }

  /** Tumour BED against the prescribed one if the original fractions finish on `end`. */
  const unchangedDoseDifference = (end: Day) =>
    repopulationLoss(plannedTime, kFactor, tDelay) - repopulationLoss(end - startDate, kFactor, tDelay);

  const availableDays = treatmentDaysBetween(
    restartDate, plannedEnd, restAfterGap(inputs), closures, spacing(inputs)).length;
  // A second fraction on the same day would undo the free day of an alternate-day course.
  const canAddSecond = perDay === 1 && !inputs.alternateDays;
  const bidDays = canAddSecond ? Math.max(0, remaining - availableDays) : 0;
  const bidFeasible = remaining <= (inputs.alternateDays ? 1 : 2) * availableDays;
  let bidEnd: Day;
  if (!canAddSecond || bidDays === 0) bidEnd = unchanged.endDate;
  else if (bidFeasible) bidEnd = postGapDates[availableDays - 1];
  else bidEnd = postGapDates[daysFor(remaining, 2) - 1];

  const restDayDates = datesUsingRestDays(inputs, plannedEnd);
  const restDaysUsed = restDayDates.filter((day) => restAfterGap(inputs).has(weekday(day))).length;
  const restDayEnd = restDayDates.at(-1)!;

  return {
    plannedEndDate: plannedEnd,
    plannedOverallTime: plannedTime,
    missedDays: missedTreatmentDays(inputs).length,
    ottExtension: Math.max(0, unchanged.overallTime - plannedTime),
    prescribedTumourBed: targetTumour,
    prescribedNormalBed: targetNormal,
    deliveredTumourBed: deliveredTumour,
    deliveredNormalBed: deliveredNormal,
    unchanged,
    doseAdjustment,
    addedFractions: closestAddedFractions(option, remaining, maximum, dose),
    bid: {
      availableDays, bidDays, feasible: bidFeasible, endDate: bidEnd,
      tumourBedDifference: unchangedDoseDifference(bidEnd),
    },
    restDayTreatment: restDaysUsed === 0 ? null : {
      restDaysUsed, feasible: restDayEnd <= plannedEnd, endDate: restDayEnd,
      tumourBedDifference: unchangedDoseDifference(restDayEnd),
    },
  };
}

/**
 * Treatment days after the gap, with only the rest days needed to finish by `plannedEnd`.
 * If every rest day is still not enough, all of them are used until the course is complete.
 */
function datesUsingRestDays(inputs: CourseInputs, plannedEnd: Day): Day[] {
  const closures = allClosures(inputs);
  const needed = daysFor(remainingFractions(inputs), inputs.fractionsPerDay);
  const everyDay = treatmentDates(inputs.restartDate, needed, NO_REST, closures, spacing(inputs));
  if (everyDay.at(-1)! > plannedEnd) return everyDay;

  const openDays = treatmentDaysBetween(inputs.restartDate, plannedEnd, NO_REST, closures);
  if (inputs.alternateDays) return fewestRestDays(openDays, needed, inputs.restWeekdays);
  const workingDays = openDays.filter((day) => !inputs.restWeekdays.has(weekday(day)));
  const restDays = openDays.filter((day) => inputs.restWeekdays.has(weekday(day)));
  return [...workingDays.slice(0, needed), ...restDays.slice(0, Math.max(0, needed - workingDays.length))]
    .sort((a, b) => a - b);
}

/** `count` of the `openDays`, never two in a row, with as few rest days as possible and then the earliest end. */
function fewestRestDays(openDays: Day[], count: number, restWeekdays: Weekdays): Day[] {
  type Plan = { days: Day[]; restDays: number };
  // best[n]: the best n days among those seen so far. `previous` is the same without the last day seen.
  let best: (Plan | undefined)[] = [{ days: [], restDays: 0 }];
  let previous = best;
  let lastDay = -Infinity;
  for (const day of openDays) {
    const earlier = day - lastDay >= 2 ? best : previous;
    const next = [...best];
    for (let n = 1; n <= count; n++) {
      const before = earlier[n - 1];
      if (!before) break;
      const restDays = before.restDays + (restWeekdays.has(weekday(day)) ? 1 : 0);
      if (!best[n] || restDays < best[n]!.restDays) next[n] = { days: [...before.days, day], restDays };
    }
    previous = best;
    best = next;
    lastDay = day;
  }
  return best[count]!.days;
}

/**
 * Whole number of fractions whose tumour BED lands closest to the prescribed one. Each
 * added fraction also adds its own days of repopulation. The search stops at the first
 * schedule that reaches the target; ties go to the smaller number of fractions.
 */
function closestAddedFractions(
  option: (fractions: number, dose: number) => ScheduleOption, remaining: number, maximum: number, dose: number,
): ScheduleOption | null {
  const gap = (o: ScheduleOption) => Number(fixed(Math.abs(o.tumourBedDifference), 6));
  let best: ScheduleOption | null = null;
  for (let fractions = remaining; fractions <= maximum; fractions++) {
    const candidate = option(fractions, dose);
    if (best === null || gap(candidate) < gap(best)) best = candidate;
    if (candidate.tumourBedDifference >= -BED_TOLERANCE) return best;
  }
  return null;
}
