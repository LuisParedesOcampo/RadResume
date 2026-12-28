/** Month calendars of the course, the interruption and the restart. Port of calendar_view.py. */
import { formatDay, toIso, weekday, type Day } from "./dates";
import {
  deliveredTreatmentDays, missedTreatmentDays, remainingFractions, remainingTreatmentDays, type CourseInputs, type InterruptionResult,
} from "./engine";
import type { RecoveryOption } from "./recovery-options";

/** What happens on a day (background colour). */
export type Status = "treated" | "missed" | "remaining" | "extra" | "closed";
/** Key dates (solid cells and outlines). Text accompanies every colour. */
export type Milestone = "first" | "last" | "restart" | "planned-end" | "new-end";

export const STATUS_LABELS: Record<Status, string> = {
  treated: "Treated before the gap",
  missed: "Missed treatment day",
  remaining: "Remaining treatment day",
  extra: "Extra day if fractions are added",
  closed: "No treatment (rest day or holiday)",
};

export const MILESTONE_LABELS: Record<Milestone, string> = {
  first: "First fraction",
  last: "Last fraction before the interruption",
  restart: "Restart",
  "planned-end": "Original end date",
  "new-end": "End date without compensation",
};

export const MAX_MONTHS = 12;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"];

export interface DayCell {
  day: Day;
  date: number; // day of the month
  classes: string[];
  label: string; // what the day is, in words. Empty for days outside the course
  badge: string; // letters of the recovery options that end on this day
}
export interface CalendarModel {
  months: { title: string; weeks: (DayCell | null)[][] }[]; // null: a day of another month
  milestones: { name: Milestone; day: Day }[];
  statuses: Status[]; // the ones used, for the key
  isCut: boolean; // the course is longer than MAX_MONTHS
}

/** Whether the dates are in an order that can be drawn. */
export const canDraw = (inputs: CourseInputs): boolean =>
  inputs.startDate !== null && inputs.startDate <= inputs.lastFractionDate
  && inputs.lastFractionDate < inputs.restartDate;

/**
 * Status of every day from the first fraction to the end of the course. Without a result
 * (invalid inputs) it stops at the restart date.
 */
export function dayStatuses(inputs: CourseInputs, result: InterruptionResult | null): Map<Day, Status> {
  const treated = new Set(deliveredTreatmentDays(inputs));
  const remaining = new Set(result ? remainingTreatmentDays(inputs, remainingFractions(inputs)) : []);
  const missed = new Set(missedTreatmentDays(inputs));
  const end = Math.max(inputs.restartDate, ...remaining);

  const statuses = new Map<Day, Status>();
  for (let day = inputs.startDate!; day <= end; day++) {
    if (day <= inputs.lastFractionDate) {
      statuses.set(day, treated.has(day) ? "treated" : "closed");
    } else if (day < inputs.restartDate) {
      statuses.set(day, missed.has(day) ? "missed" : "closed");
    } else {
      statuses.set(day, remaining.has(day) ? "remaining" : "closed");
    }
  }
  return statuses;
}

/** The calendars and their key. The inputs must pass `canDraw`. */
export function buildCalendar(
  inputs: CourseInputs, result: InterruptionResult | null, options: RecoveryOption[],
): CalendarModel {
  const statuses = dayStatuses(inputs, result);
  if (result?.addedFractions && options.some((o) => o.letter === "A")) {
    for (const day of remainingTreatmentDays(inputs, result.addedFractions.fractions)) {
      if (!statuses.has(day)) statuses.set(day, "extra");
    }
  }
  const milestones: CalendarModel["milestones"] = [
    { name: "first", day: inputs.startDate! },
    { name: "last", day: inputs.lastFractionDate },
    { name: "restart", day: inputs.restartDate },
  ];
  if (result) {
    milestones.push({ name: "planned-end", day: result.plannedEndDate }, { name: "new-end", day: result.unchanged.endDate });
  }

  const cell = (day: Day): DayCell => {
    const names = milestones.filter((m) => m.day === day).map((m) => m.name);
    const ending = options.filter((o) => o.endDate === day);
    const status = statuses.get(day);
    const labels = [...names.map((name) => MILESTONE_LABELS[name]), ...ending.map((o) => `${o.name} ends`)];
    if (labels.length === 0 && status) {
      labels.push(status === "closed" && inputs.alternateDays ? "No treatment" : STATUS_LABELS[status]);
    }
    const classes: string[] = [status ?? "outside", ...names];
    // A date that already has an outline of its own keeps it and only gets the letter.
    if (ending.length > 0 && !names.includes("planned-end") && !names.includes("new-end")) classes.push("option");
    return {
      day, date: Number(toIso(day).slice(8)), classes,
      label: labels.length > 0 ? `${formatDay(day)}: ${labels.join(", ")}` : "",
      badge: ending.map((o) => o.letter).join(""),
    };
  };

  const final = Math.max(...statuses.keys(), ...milestones.map((m) => m.day), ...options.map((o) => o.endDate));
  const months: CalendarModel["months"] = [];
  let first = inputs.startDate! - Number(toIso(inputs.startDate!).slice(8)) + 1;
  while (first <= final && months.length < MAX_MONTHS) {
    const [year, month] = toIso(first).split("-").map(Number);
    const next = Date.UTC(year, month, 1) / 86_400_000;
    const weeks: (DayCell | null)[][] = [];
    for (let monday = first - weekday(first); monday < next; monday += 7) {
      weeks.push(Array.from({ length: 7 }, (_, i) => {
        const day = monday + i;
        return day >= first && day < next ? cell(day) : null;
      }));
    }
    months.push({ title: `${MONTHS[month - 1]} ${year}`, weeks });
    first = next;
  }

  const used = new Set(statuses.values());
  return {
    months, milestones, isCut: first <= final,
    statuses: (Object.keys(STATUS_LABELS) as Status[]).filter((s) => s !== "closed" && used.has(s)),
  };
}
