"""Calculation engine for unscheduled radiotherapy interruptions.

Implements the method of Appendix B of the RCR guideline "The timely delivery of
radical radiotherapy", 4th edition (2019). This module has no user interface code,
so every number shown by the app can be tested on its own.

Overall treatment time (T) is the number of days between the first and the last
fraction, as in the guideline: 35 daily fractions starting on a Monday give T = 46.
"""
import math
from dataclasses import dataclass
from datetime import date, timedelta

SATURDAY, SUNDAY = 5, 6
ONE_DAY = timedelta(days=1)


@dataclass(frozen=True)
class CourseInputs:
    total_dose: float
    total_fractions: int
    delivered_fractions: int
    start_date: date | None
    last_fraction_date: date
    restart_date: date
    tumour_ab: float
    k_factor: float
    t_delay: int
    normal_ab: float
    rest_weekdays: frozenset = frozenset({SATURDAY, SUNDAY})
    planned_holidays: frozenset = frozenset()  # already allowed for in the original plan
    unplanned_holidays: frozenset = frozenset()  # closures the original plan did not include
    treat_on_rest_days: bool = False  # use rest days (weekends) after the gap
    fractions_per_day: int = 1  # prescribed schedule: 1, or 2 for twice-daily (BID) courses

    @property
    def dose_per_fraction(self) -> float:
        return self.total_dose / self.total_fractions

    @property
    def remaining_fractions(self) -> int:
        return self.total_fractions - self.delivered_fractions


@dataclass(frozen=True)
class ScheduleOption:
    """A way of finishing the course after the gap at the prescribed fractions per day."""
    fractions: int
    dose_per_fraction: float
    end_date: date
    overall_time: int
    tumour_bed: float
    tumour_bed_difference: float  # against the prescribed tumour BED
    normal_bed: float  # whole course: before plus after the gap
    normal_bed_excess_pct: float  # against the prescribed whole-course BED


@dataclass(frozen=True)
class BidOption:
    """Finishing by the original end date with at most two fractions per day."""
    available_days: int
    bid_days: int  # days that need a second fraction; always 0 for courses already BID
    feasible: bool


@dataclass(frozen=True)
class InterruptionResult:
    planned_end_date: date
    planned_overall_time: int
    missed_days: int
    ott_extension: int
    prescribed_tumour_bed: float
    prescribed_normal_bed: float
    delivered_tumour_bed: float
    delivered_normal_bed: float
    unchanged: ScheduleOption
    dose_adjustment: ScheduleOption
    added_fractions: ScheduleOption | None  # None: adding fractions cannot restore the BED
    bid: BidOption


def physical_bed(fractions: int, dose: float, alpha_beta: float) -> float:
    """Eq(A): BED of well-spaced fractions, without repopulation."""
    return fractions * dose * (1 + dose / alpha_beta)


def repopulation_loss(overall_time: int, k_factor: float, t_delay: int) -> float:
    """Repopulation term of Eq(B)."""
    return k_factor * max(0, overall_time - t_delay)


def dose_for_bed(bed: float, fractions: int, alpha_beta: float) -> float:
    """Dose per fraction for which `fractions` fractions deliver `bed` under Eq(A)."""
    return alpha_beta / 2 * (math.sqrt(1 + 4 * bed / (fractions * alpha_beta)) - 1)


def treatment_dates(first: date, count: int, rest_weekdays, closures) -> list[date]:
    """The first `count` treatment days on or after `first`, one fraction per day."""
    if len(set(rest_weekdays)) >= 7:
        raise ValueError("At least one weekday must be a treatment day.")
    dates = []
    day = first
    while len(dates) < count:
        if day.weekday() not in rest_weekdays and day not in closures:
            dates.append(day)
        day += ONE_DAY
    return dates


def days_for(fractions: int, fractions_per_day: int) -> int:
    """Treatment days needed to deliver `fractions`."""
    return math.ceil(fractions / fractions_per_day)


def suggest_start_date(last_fraction: date, delivered: int, fractions_per_day: int,
                       rest_weekdays, closures) -> date | None:
    """First fraction date if every treatment day up to `last_fraction` was used.

    `last_fraction` itself always counts, even when it falls on a rest day.
    """
    if len(set(rest_weekdays)) >= 7:
        return None
    day = last_fraction
    for _ in range(days_for(delivered, fractions_per_day) - 1):
        day -= ONE_DAY
        while day.weekday() in rest_weekdays or day in closures:
            day -= ONE_DAY
    return day


def count_treatment_days(first: date, last: date, rest_weekdays, closures) -> int:
    """Number of treatment days from `first` to `last`, both included."""
    return sum(
        1
        for offset in range((last - first).days + 1)
        if (first + timedelta(days=offset)).weekday() not in rest_weekdays
        and first + timedelta(days=offset) not in closures
    )


def validate(inputs: CourseInputs) -> list[str]:
    """Reasons why the inputs cannot be calculated. Empty when they are usable."""
    errors = []
    if inputs.start_date is None:
        errors.append("Enter the date of the first fraction. It is needed to work out the overall treatment time.")
    elif inputs.start_date > inputs.last_fraction_date:
        errors.append("The first fraction cannot be later than the last fraction delivered.")
    elif (inputs.delivered_fractions > inputs.fractions_per_day
          and inputs.start_date == inputs.last_fraction_date):
        errors.append("The first and last fractions have the same date, but more fractions were delivered "
                      "than fit in one day.")
    if inputs.restart_date <= inputs.last_fraction_date:
        errors.append("The restart date must be after the last fraction delivered.")
    if inputs.delivered_fractions > inputs.total_fractions:
        errors.append("Fractions already delivered cannot exceed the total number of fractions.")
    elif inputs.delivered_fractions == inputs.total_fractions:
        errors.append("All fractions have been delivered, so there is no remaining treatment to adjust.")
    if len(inputs.rest_weekdays) >= 7:
        errors.append("At least one weekday must be a treatment day.")
    if inputs.restart_date in inputs.planned_holidays | inputs.unplanned_holidays:
        errors.append("The restart date is marked as a holiday.")
    elif inputs.restart_date.weekday() in inputs.rest_weekdays and not inputs.treat_on_rest_days:
        errors.append("The restart date is a rest day. Choose a treatment day, or allow treatment on rest days after the gap.")
    return errors


def delivered_treatment_days(inputs: CourseInputs) -> list[date]:
    """Treatment days from the first to the last fraction.

    Those two dates always count: a fraction was given, even if it was a rest day.
    """
    closures = inputs.planned_holidays | inputs.unplanned_holidays
    days = (inputs.start_date + timedelta(days=offset)
            for offset in range((inputs.last_fraction_date - inputs.start_date).days + 1))
    return [
        day for day in days
        if day in (inputs.start_date, inputs.last_fraction_date)
        or (day.weekday() not in inputs.rest_weekdays and day not in closures)
    ]


def remaining_treatment_days(inputs: CourseInputs, fractions: int) -> list[date]:
    """Treatment days after the gap for `fractions` fractions, at the prescribed rate."""
    rest_weekdays = frozenset() if inputs.treat_on_rest_days else inputs.rest_weekdays
    return treatment_dates(
        inputs.restart_date, days_for(fractions, inputs.fractions_per_day), rest_weekdays,
        inputs.planned_holidays | inputs.unplanned_holidays,
    )


def delivery_mismatch(inputs: CourseInputs) -> int:
    """Treatment days from first to last fraction, minus the days the fractions needed.

    Known holidays are not treatment days. Positive: earlier sessions were already
    missed. Negative: more fractions than fit, for example because of earlier extra
    twice-daily or weekend treatment.
    """
    return len(delivered_treatment_days(inputs)) - days_for(inputs.delivered_fractions, inputs.fractions_per_day)


def calculate(inputs: CourseInputs) -> InterruptionResult:
    errors = validate(inputs)
    if errors:
        raise ValueError(" ".join(errors))

    dose = inputs.dose_per_fraction
    remaining = inputs.remaining_fractions
    per_day = inputs.fractions_per_day
    closures = inputs.planned_holidays | inputs.unplanned_holidays
    rest_after_gap = frozenset() if inputs.treat_on_rest_days else inputs.rest_weekdays

    planned_end = treatment_dates(
        inputs.start_date, days_for(inputs.total_fractions, per_day), inputs.rest_weekdays, inputs.planned_holidays
    )[-1]
    planned_time = (planned_end - inputs.start_date).days

    delivered_tumour = physical_bed(inputs.delivered_fractions, dose, inputs.tumour_ab)
    delivered_normal = physical_bed(inputs.delivered_fractions, dose, inputs.normal_ab)
    target_tumour = physical_bed(inputs.total_fractions, dose, inputs.tumour_ab) - repopulation_loss(
        planned_time, inputs.k_factor, inputs.t_delay
    )
    target_normal = physical_bed(inputs.total_fractions, dose, inputs.normal_ab)

    # The added-fractions search stops at one more full course.
    maximum = remaining + inputs.total_fractions
    post_gap_dates = remaining_treatment_days(inputs, maximum)

    def option(fractions: int, fraction_dose: float) -> ScheduleOption:
        end = post_gap_dates[days_for(fractions, per_day) - 1]
        time = (end - inputs.start_date).days
        tumour = (
            delivered_tumour
            + physical_bed(fractions, fraction_dose, inputs.tumour_ab)
            - repopulation_loss(time, inputs.k_factor, inputs.t_delay)
        )
        normal = delivered_normal + physical_bed(fractions, fraction_dose, inputs.normal_ab)
        return ScheduleOption(
            fractions=fractions,
            dose_per_fraction=fraction_dose,
            end_date=end,
            overall_time=time,
            tumour_bed=tumour,
            tumour_bed_difference=tumour - target_tumour,
            normal_bed=normal,
            normal_bed_excess_pct=(normal / target_normal - 1) * 100,
        )

    unchanged = option(remaining, dose)

    # Same number of fractions, higher dose per fraction. Never propose a lower dose.
    if unchanged.tumour_bed_difference < 0:
        needed = physical_bed(remaining, dose, inputs.tumour_ab) - unchanged.tumour_bed_difference
        adjusted = option(remaining, dose_for_bed(needed, remaining, inputs.tumour_ab))
    else:
        adjusted = unchanged

    missed = count_treatment_days(
        inputs.last_fraction_date + ONE_DAY,
        inputs.restart_date - ONE_DAY,
        inputs.rest_weekdays,
        inputs.planned_holidays,
    )

    available = count_treatment_days(inputs.restart_date, planned_end, rest_after_gap, closures)
    bid = BidOption(
        available_days=available,
        bid_days=max(0, remaining - available) if per_day == 1 else 0,
        feasible=remaining <= 2 * available,
    )

    return InterruptionResult(
        planned_end_date=planned_end,
        planned_overall_time=planned_time,
        missed_days=missed,
        ott_extension=max(0, unchanged.overall_time - planned_time),
        prescribed_tumour_bed=target_tumour,
        prescribed_normal_bed=target_normal,
        delivered_tumour_bed=delivered_tumour,
        delivered_normal_bed=delivered_normal,
        unchanged=unchanged,
        dose_adjustment=adjusted,
        added_fractions=_closest_added_fractions(option, remaining, maximum, dose),
        bid=bid,
    )


def _closest_added_fractions(option, remaining: int, maximum: int, dose: float) -> ScheduleOption | None:
    """Whole number of fractions whose tumour BED lands closest to the prescribed one.

    Each added fraction also adds its own days of repopulation. The search stops at the
    first schedule that reaches the target; ties go to the smaller number of fractions.
    """
    best = None
    for fractions in range(remaining, maximum + 1):
        candidate = option(fractions, dose)
        gap = round(abs(candidate.tumour_bed_difference), 6)
        if best is None or gap < round(abs(best.tumour_bed_difference), 6):
            best = candidate
        if candidate.tumour_bed_difference >= -1e-9:
            return best
    return None
