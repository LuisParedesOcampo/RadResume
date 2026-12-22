"""The ways of finishing the course after a gap, side by side.

The calendar, the comparison table and the audit record all use this list, so they
always show the same end dates.
"""
from dataclasses import dataclass
from datetime import date

import engine


@dataclass(frozen=True)
class RecoveryOption:
    letter: str  # marks the end date on the calendar
    name: str
    schedule: str
    end_date: date
    tumour_bed_difference: float  # against the prescribed tumour BED


def list_options(inputs: engine.CourseInputs, result: engine.InterruptionResult) -> list[RecoveryOption]:
    """Options that apply to this course, in the RCR order of preference."""
    remaining = inputs.remaining_fractions
    dose = inputs.dose_per_fraction
    options = []

    rest = result.rest_day_treatment
    if rest:
        schedule = (f"{remaining} fx of {dose:.2f} Gy, using {rest.rest_days_used} rest day(s)" if rest.feasible
                    else f"{remaining} fx of {dose:.2f} Gy, treating every day")
        options.append(RecoveryOption("W", "Weekend / rest-day treatment", schedule, rest.end_date,
                                      rest.tumour_bed_difference))

    bid = result.bid
    if bid.bid_days > 0 and remaining > 1 and dose <= engine.MAX_BID_DOSE:
        schedule = (f"{remaining} fx of {dose:.2f} Gy, two per day on {bid.bid_days} day(s)" if bid.feasible
                    else f"{remaining} fx of {dose:.2f} Gy, two per day on every treatment day")
        options.append(RecoveryOption("B", "BID", schedule, bid.end_date, bid.tumour_bed_difference))

    adjusted = result.dose_adjustment
    if adjusted is not result.unchanged:
        options.append(RecoveryOption("D", "Dose adjustment",
                                      f"{adjusted.fractions} fx of {adjusted.dose_per_fraction:.2f} Gy",
                                      adjusted.end_date, adjusted.tumour_bed_difference))

    added = result.added_fractions
    if added and added.fractions > remaining:
        options.append(RecoveryOption("A", "Add fractions",
                                      f"{added.fractions} fx of {dose:.2f} Gy (+{added.fractions - remaining})",
                                      added.end_date, added.tumour_bed_difference))
    return options


def describe_delay(end_date: date, planned_end_date: date) -> str:
    days = (end_date - planned_end_date).days
    if days == 0:
        return "On time"
    return f"{abs(days)} day(s) {'later' if days > 0 else 'earlier'}"


def signed_bed(difference: float) -> str:
    return "0.00" if abs(difference) < 0.005 else f"{difference:+.2f}"
