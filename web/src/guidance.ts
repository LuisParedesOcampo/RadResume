/**
 * What the app tells the user about a calculated case. The clinical wording is the one of
 * the Streamlit app (Interruptions.py), and the tests compare both. `**` marks bold text
 * and a line break starts a new paragraph.
 */
import { formatDay, weekday, type Day } from "./dates";
import {
  deliveryMismatch, dosePerFraction, MAX_BID_DOSE, remainingFractions,
  type CourseInputs, type InterruptionResult, type ScheduleOption,
} from "./engine";
import { fixed } from "./format";

export type Kind = "error" | "warning" | "info" | "success";
export interface Message { kind: Kind; text: string }
/** A recovery method: its proposal, if there is one, and what to know about it. */
export interface Method { title?: string; deliver?: string; messages: Message[] }
export type Intent = "radical" | "palliative" | "sabr";

export const CATEGORIES: Record<number, string> = {
  1: "Category 1 (Fast)", 2: "Category 2 (Standard)", 3: "Category 3 (Palliative)",
};

const message = (kind: Kind, text: string): Message => ({ kind, text });

export const LINAC_TRANSFER = {
  title: "Primary RCR Recommendation: Linac Transfer",
  text: "Transfer the patient to a matched machine on the same day or treat on a planned rest day (weekend). "
    + "**If this keeps the original end date, no biological extension (OTT) occurs** and the original prescription "
    + "remains unchanged. If this is not logistically possible, evaluate the calculated options below.",
};

export const LEAST_PREFERRED = "Extends the overall treatment time. Least preferred option.";

/** The last fraction was given on a day without treatment. */
export function restDayWarning(inputs: CourseInputs): Message[] {
  const last = inputs.lastFractionDate;
  const isClosed = inputs.restWeekdays.has(weekday(last)) || inputs.plannedHolidays.has(last)
    || inputs.unplannedHolidays.has(last);
  return isClosed ? [message("warning", `The last fraction date (${formatDay(last)}) is a rest day or holiday. `
    + "Check it, unless the patient was treated that day.")] : [];
}

/** The restart of an alternate-day course right after the last fraction. */
export function alternateDayWarning(inputs: CourseInputs): Message[] {
  return inputs.alternateDays && inputs.restartDate - inputs.lastFractionDate === 1
    ? [message("warning", "The restart date is the day after the last fraction. A course on alternate days leaves at "
      + "least one free day between fractions. Check the dates.")] : [];
}

/** The size of the delay, and dates that do not match the fractions delivered. */
export function delaySummary(inputs: CourseInputs, result: InterruptionResult): Message[] {
  const messages = result.missedDays === 0 && result.ottExtension === 0
    ? [message("success", "No treatment days missed and no extension of the overall treatment time.")]
    : [message("info", `Missed treatment days in this gap: **${result.missedDays}**\n`
      + `Extension of overall treatment time (OTT) if no action is taken: **${result.ottExtension} days** `
      + `(finish ${formatDay(result.unchanged.endDate)} instead of ${formatDay(result.plannedEndDate)})`)];
  const mismatch = deliveryMismatch(inputs);
  if (mismatch > 0) {
    messages.push(message("warning", `There are ${mismatch} more treatment day(s) between the first and last fraction than `
      + "the delivered fractions needed. Check the dates. If sessions were missed earlier in the course, "
      + "their delay is already included in this calculation."));
  } else if (mismatch < 0) {
    messages.push(message("warning", `The delivered fractions need ${-mismatch} more treatment day(s) than there are between the `
      + "first and last fraction. Check the dates and the fractions per day, unless extra fractions "
      + "were given on some days or on rest days."));
  }
  return messages;
}

/**
 * Urgency of the delay (RCR Sections 3.1 to 3.3). Null when there is no delay, and for
 * SABR, because the guideline has no thresholds for it.
 */
export function priorityAlert(extension: number, category: number, intent: Intent): Message | null {
  if (intent === "sabr") return null;
  if (intent === "palliative") {
    return extension > 7
      ? message("warning", `**RCR Category 3:** Prolongation of ${extension} days exceeds the 7-day threshold. Compensation may be required (RCR Section 3.3). Clinical judgement required — consider hypofractionation options.`)
      : message("success", `**RCR Category 3:** Prolongation of ${extension} days is within acceptable range. No extra compensation strictly required.`);
  }
  if (extension <= 0) return null;
  if (category === 2) {
    if (extension > 5) return message("error", `**RCR CATEGORY 2:** OTT prolongation of **${extension} days** exceeds 5 days. Some form of compensation should be introduced (RCR Section 3.2). Transfer to matched linac is the preferred first option (RCR Section 5.1).`);
    if (extension > 2) return message("warning", `**RCR CATEGORY 2:** OTT prolongation of **${extension} days** exceeds the recommended 2 days. Up to 5 days may not affect outcome, but no safe limit has been established. Avoid further delay and consider compensation (RCR Section 3.2).`);
    return message("info", `**RCR CATEGORY 2:** OTT prolonged by ${extension} day(s), within the recommended 2-day limit. Avoid further delay (RCR Section 3.2).`);
  }
  return extension > 2
    ? message("error", `**RCR PRIORITY ACTION:** OTT prolongation of **${extension} days** exceeds the 2-day standard. Immediate compensation required. Transfer to matched linac is the preferred first option (RCR Section 5.1).`)
    : message("warning", `OTT prolonged by ${extension} day(s). Compensation recommended per RCR guidelines.`);
}

export const palliativePlan = (inputs: CourseInputs) => ({
  title: "Action Plan (Palliative):",
  text: `Complete the original ${remainingFractions(inputs)} pending fractions.`,
});

export const sabrPlan = (inputs: CourseInputs): Message[] => [
  message("error", "**NO DOSE CALCULATION FOR SABR:** There are not enough clinical data to estimate the effect of SABR delays on tumour control, so no dose change is proposed (RCR Section 5.5)."),
  message("info", `**Action:** Resume the remaining ${remainingFractions(inputs)} fraction(s) of ${fixed(dosePerFraction(inputs))} Gy on non-consecutive days. Twice-daily or accelerated treatment is not appropriate. Any other change needs a decision by the clinical team.`),
];

/** Whole-course normal tissue BED against the prescription (RCR Appendix B, Example 3). */
function normalTissueCheck(option: ScheduleOption): Message[] {
  const excess = option.normalBedExcessPct;
  if (excess > 5) return [message("error", `**NORMAL TISSUE TOLERANCE WARNING:** Whole-course normal tissue BED is **${fixed(excess, 1)}%** above the prescribed value. Review with clinical team before prescribing (RCR Appendix B, Step 6).`)];
  if (excess >= 0.05) return [message("warning", `Whole-course normal tissue BED is **${fixed(excess, 1)}%** above the prescribed value. Consider splitting the difference as per RCR Example 3.`)];
  return [];
}

export function bidMethod(inputs: CourseInputs, result: InterruptionResult): Method {
  const { bid } = result;
  const remaining = remainingFractions(inputs);
  const dose = dosePerFraction(inputs);
  const planned = formatDay(result.plannedEndDate);
  const only = (kind: Kind, text: string): Method => ({ messages: [message(kind, text)] });

  if (inputs.alternateDays) {
    return bid.feasible
      ? only("success", "The remaining fractions fit before the original end date on alternate days. BID scheduling is not required.")
      : only("info", `**Not offered for alternate-day courses:** two fractions on the same day would remove the free day between fractions. ${remaining} fractions remain, and ${bid.availableDays} fit on alternate days until the original end date (${planned}). Evaluate the other options.`);
  }
  if (inputs.fractionsPerDay === 2) {
    return bid.feasible
      ? only("success", "The remaining fractions fit before the original end date at the prescribed two fractions per day.")
      : only("error", `**NOT AVAILABLE:** This course is already given twice daily, and ${remaining} fractions do not fit in the ${bid.availableDays} treatment day(s) left until the original end date (${planned}). Consider treating on rest days or evaluate the other options.`);
  }
  if (dose > MAX_BID_DOSE) return only("error", `**BID NOT RECOMMENDED:** Current fraction size is ${fixed(dose)} Gy, exceeding the RCR limit of 2.2 Gy for twice-daily treatment (RCR 4th Ed., Section 5.2). Risk of incomplete repair.`);
  if (bid.bidDays === 0) return only("success", "The remaining fractions fit before the original end date with one fraction per day. BID scheduling is not required.");
  if (!bid.feasible) return only("error", `**Not feasible:** ${remaining} fractions remain, but only ${bid.availableDays} treatment day(s) are left until the original end date (${planned}). Two fractions per day would deliver at most ${2 * bid.availableDays} by then, and would finish the course on ${formatDay(bid.endDate)} at the earliest. Evaluate the other options.`);
  return {
    title: "Acceleration Protocol: BID",
    deliver: `Deliver: ${bid.bidDays} BID day(s)`,
    messages: [message("info", `**Action:** Deliver the remaining ${remaining} fractions on the ${bid.availableDays} treatment day(s) left until the original end date (${planned}). Give two fractions on **${bid.bidDays}** of those days, finishing ${formatDay(bid.endDate)}. Minimum 6-hour interval required (RCR Section 5.2).`)],
  };
}

const finishing = (inputs: CourseInputs, result: InterruptionResult, end: Day, time: number) =>
  `${inputs.alternateDays ? "One fraction on alternate days" : `${inputs.fractionsPerDay === 1 ? "One fraction" : "Two fractions"} per treatment day`}, finishing ${formatDay(end)}. `
  + `Overall treatment time: ${time} days (prescribed: ${result.plannedOverallTime}).`;

export function doseMethod(inputs: CourseInputs, result: InterruptionResult): Method {
  const adjusted = result.doseAdjustment;
  if (adjusted === result.unchanged) {
    return { messages: [message("success", "No loss of tumour BED. The original dose per fraction can be kept.")] };
  }
  const messages = [message("info", finishing(inputs, result, adjusted.endDate, adjusted.overallTime))];
  if (adjusted.dosePerFraction > 2.5) {
    messages.push(message("warning", `**Caution:** Proposed fraction dose is ${fixed(adjusted.dosePerFraction)} Gy. RCR Example 3 warns this may significantly increase late normal tissue effects.`));
  }
  return {
    title: "Precision Protocol: Adjust Dose",
    deliver: `Deliver: ${adjusted.fractions} fx of ${fixed(adjusted.dosePerFraction)} Gy`,
    messages: [...messages, ...normalTissueCheck(adjusted)],
  };
}

function describeTumourDifference(option: ScheduleOption): string {
  const difference = option.tumourBedDifference;
  if (Math.abs(difference) < 0.005) return "Tumour BED matches the prescribed value.";
  return `Tumour BED **${difference > 0 ? "excess" : "deficit"}: ${fixed(Math.abs(difference))} Gy**.`;
}

export function addFractionsMethod(inputs: CourseInputs, result: InterruptionResult): Method & { extra?: number } {
  const added = result.addedFractions;
  if (!added) {
    return { messages: [message("error", "**Not achievable:** Adding fractions of the original size cannot restore the tumour BED, because each extra day loses as much as it gains. Evaluate the other options.")] };
  }
  return {
    title: "Standard Protocol: Add Fractions",
    deliver: `Total remaining: ${added.fractions} fx of ${fixed(dosePerFraction(inputs))} Gy`,
    extra: added.fractions - remainingFractions(inputs),
    messages: [
      message("info", `${finishing(inputs, result, added.endDate, added.overallTime)}\n`
        + `Closest whole number of fractions. ${describeTumourDifference(added)}`),
      ...normalTissueCheck(added),
    ],
  };
}
