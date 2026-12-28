/** The audit record: the same text as the one downloaded from the Streamlit app. */
import { toIso, type Day } from "./dates";
import {
  dosePerFraction, MAX_BID_DOSE, remainingFractions, type CourseInputs, type InterruptionResult,
} from "./engine";
import { fixed } from "./format";
import { CATEGORIES, type Intent } from "./guidance";
import { PRESETS } from "./presets";
import { describeDelay, listOptions, signedBed } from "./recovery-options";

export const AUDIT_FILE_NAME = "RadResume_Audit_Record.txt";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const LINE = "=".repeat(50);

export interface AuditCase {
  inputs: CourseInputs;
  result: InterruptionResult;
  intent: Intent;
  site: string;
  category: number;
  isStartEntered: boolean; // the first fraction date was typed, not calculated
  isLastCalculated?: boolean; // the last fraction date was calculated from the first one
  today: Day;
}

/** A decimal value as Python prints it: 10 is "10.0". */
const decimal = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const listDates = (days: ReadonlySet<Day>) => [...days].sort((a, b) => a - b).map(toIso).join(", ") || "none";

function plan({ inputs, result, intent }: AuditCase): string {
  const remaining = remainingFractions(inputs);
  if (intent === "palliative") {
    return `ACTION PLAN (PALLIATIVE)
[ ] Complete the original ${remaining} pending fractions
[ ] Other: _______________________`;
  }
  if (intent === "sabr") {
    return `ACTION PLAN (SABR)
No dose calculation: insufficient clinical data (RCR §5.5)
[ ] Resume the remaining ${remaining} fraction(s) on non-consecutive days
[ ] Other: _______________________`;
  }

  const { bid, doseAdjustment: adjusted, addedFractions: added } = result;
  const dose = dosePerFraction(inputs);
  let bidLine = "not available for this case";
  if (bid.feasible && bid.bidDays === 0) bidLine = "not required";
  else if (bid.feasible && dose <= MAX_BID_DOSE) bidLine = `${bid.bidDays} BID day(s), ≥6 h interval, ending ${toIso(bid.endDate)}`;
  const addedLine = added
    ? `${added.fractions} fx of ${fixed(dose)} Gy, ending ${toIso(added.endDate)}` : "cannot restore the tumour BED";

  const endDates = listOptions(inputs, result).map((o) =>
    `${o.name.padEnd(28)}: ${toIso(o.endDate)} (${describeDelay(o.endDate, result.plannedEndDate)}, `
    + `tumour BED ${signedBed(o.tumourBedDifference)} Gy) — ${o.schedule}\n`);
  return `${endDates.length > 0 ? `POSSIBLE END DATES\n${endDates.join("")}\n` : ""}COMPENSATION SELECTED (complete one)
[ ] Linac transfer / weekend — no biological change required
[ ] BID scheduling — ${bidLine}
[ ] Dose adjustment — ${adjusted.fractions} fx of ${fixed(adjusted.dosePerFraction)} Gy, ending ${toIso(adjusted.endDate)}
[ ] Add fractions   — ${addedLine}`;
}

export function buildAuditRecord(auditCase: AuditCase): string {
  const { inputs, result, site, category, isStartEntered, isLastCalculated, today } = auditCase;
  const preset = PRESETS[site];
  const isEdited = category !== preset.category || inputs.tumourAb !== preset.tumourAb
    || inputs.kFactor !== preset.kFactor || inputs.tDelay !== preset.tDelay;
  const restDays = WEEKDAYS.filter((_, day) => inputs.restWeekdays.has(day)).join(", ") || "none";

  return `RadResume — RCR Interruption Audit Record
${LINE}
Date of calculation : ${toIso(today)}
Case reference      : [COMPLETE BEFORE FILING]

TREATMENT PROTOCOL
Protocol selected   : ${site}
RCR Category        : ${category} — ${CATEGORIES[category]}
Tumour α/β          : ${decimal(inputs.tumourAb)} Gy
K factor            : ${decimal(inputs.kFactor)} Gy/day
T_delay             : ${inputs.tDelay} days
Normal tissue α/β   : ${decimal(inputs.normalAb)} Gy
Parameter values    : ${isEdited ? "Edited by the user" : "Suggested preset"}
Evidence for preset K : ${preset.evidence}

ORIGINAL PRESCRIPTION
Total dose          : ${decimal(inputs.totalDose)} Gy
Total fractions     : ${inputs.totalFractions} fx
Dose per fraction   : ${fixed(dosePerFraction(inputs))} Gy
Fractions per day   : ${inputs.fractionsPerDay}${inputs.alternateDays ? ", on alternate days (at least one free day between fractions)" : ""}
Prescribed tumour BED        : ${fixed(result.prescribedTumourBed)} Gy
Prescribed normal tissue BED : ${fixed(result.prescribedNormalBed)} Gy
Planned end date    : ${toIso(result.plannedEndDate)}
Planned OTT         : ${result.plannedOverallTime} days

INTERRUPTION DETAILS
First fraction date : ${toIso(inputs.startDate!)} (${isStartEntered ? "entered by the user" : "calculated from the last fraction"})
Last fraction date  : ${toIso(inputs.lastFractionDate)}${isLastCalculated ? " (calculated from the first fraction)" : ""}
Planned restart     : ${toIso(inputs.restartDate)}
Calendar gap        : ${inputs.restartDate - inputs.lastFractionDate} days
Fractions delivered : ${inputs.deliveredFractions} / ${inputs.totalFractions}
Missed treatment days : ${result.missedDays}
OTT extension       : ${result.ottExtension} days if no action is taken
Rest days           : ${restDays}
Treat on rest days after gap : ${inputs.treatOnRestDays ? "Yes" : "No"}
Planned holidays    : ${listDates(inputs.plannedHolidays)}
Unplanned holidays  : ${listDates(inputs.unplannedHolidays)}
Pre-gap tumour BED (before repopulation) : ${fixed(result.deliveredTumourBed)} Gy
Pre-gap normal tissue BED    : ${fixed(result.deliveredNormalBed)} Gy
Remaining normal tissue BED  : ${fixed(result.prescribedNormalBed - result.deliveredNormalBed)} Gy

${plan(auditCase)}

CLINICAL GOVERNANCE CHECKLIST (RCR Section 7)
[ ] Transfer to matched linac evaluated first (RCR §5.1)
[ ] Normal tissue BED verified within tolerance (RCR App. B)
[ ] Patient informed and re-consent obtained if required (RCR §7.2)
[ ] IR(ME)R 2017 compliance — change authorised by prescribing practitioner
[ ] Entered in departmental interruption registry (RCR §6.5)

Prescribing Oncologist : _______________________
Medical Physicist      : _______________________
Date authorised        : _______________________
${LINE}
Generated by RadResume | For clinical use verify independently.
`;
}
