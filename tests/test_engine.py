"""Engine tests. Expected values come from the worked examples in RCR Appendix B
(70 Gy / 35 fractions / 46 days, K = 0.9 Gy/day, T_delay = 28 days)."""
from dataclasses import replace
from datetime import date, timedelta

import pytest

import engine

MONDAY = date(2026, 1, 5)


def day(week, weekday):
    """Date in a given treatment week (1-based); weekday 0 is Monday."""
    return MONDAY + timedelta(weeks=week - 1, days=weekday)


def rcr_case(delivered, last, restart, **changes):
    inputs = engine.CourseInputs(
        total_dose=70.0, total_fractions=35, delivered_fractions=delivered,
        start_date=MONDAY, last_fraction_date=last, restart_date=restart,
        tumour_ab=10.0, k_factor=0.9, t_delay=28, normal_ab=3.0,
    )
    return replace(inputs, **changes)


# --- RCR worked examples ---------------------------------------------------

def test_prescribed_schedule():
    result = engine.calculate(rcr_case(10, day(2, 4), day(3, 0)))
    assert result.planned_overall_time == 46
    assert result.prescribed_tumour_bed == pytest.approx(67.8)
    assert result.prescribed_normal_bed == pytest.approx(116.7, abs=0.05)
    assert result.ott_extension == 0
    assert result.dose_adjustment is result.unchanged


def test_example_1_third_week_lost():
    inputs = rcr_case(10, day(2, 4), day(4, 0))
    bid = engine.calculate(inputs).bid
    assert (bid.available_days, bid.bid_days, bid.feasible) == (20, 5, True)

    # 26 days including weekends: the 25 fractions fit without BID.
    weekend = engine.calculate(replace(inputs, treat_on_rest_days=True))
    assert (weekend.bid.available_days, weekend.bid.bid_days) == (26, 0)
    assert weekend.ott_extension == 0


def test_example_2_sixth_week_lost():
    inputs = rcr_case(25, day(5, 4), day(7, 0))
    bid = engine.calculate(inputs).bid
    assert (bid.available_days, bid.bid_days, bid.feasible) == (5, 5, True)

    # Using the weekend before: seven days, twice daily on three of them.
    weekend = engine.calculate(replace(inputs, restart_date=day(6, 5), treat_on_rest_days=True))
    assert (weekend.bid.available_days, weekend.bid.bid_days) == (7, 3)


def test_example_3_seventh_week_lost_monday_restart():
    result = engine.calculate(rcr_case(30, day(6, 4), day(8, 0)))
    assert result.ott_extension == 7
    assert result.unchanged.tumour_bed == pytest.approx(61.5)
    assert not result.bid.feasible


def test_example_3_seventh_week_lost_weekend_restart():
    result = engine.calculate(rcr_case(30, day(6, 4), day(7, 5), treat_on_rest_days=True))
    adjusted = result.dose_adjustment
    assert result.ott_extension == 5
    assert adjusted.fractions == 5
    assert adjusted.dose_per_fraction == pytest.approx(2.62, abs=0.005)
    assert adjusted.overall_time == 51
    assert adjusted.tumour_bed == pytest.approx(67.8)
    assert adjusted.normal_bed_excess_pct == pytest.approx(6.7, abs=0.1)


def test_example_4_sixth_and_seventh_weeks_lost():
    adjusted = engine.calculate(rcr_case(25, day(5, 4), day(8, 0))).dose_adjustment
    assert adjusted.fractions == 10
    assert adjusted.dose_per_fraction == pytest.approx(2.85, abs=0.005)
    assert adjusted.overall_time == 60
    assert adjusted.normal_bed == pytest.approx(138.9, abs=0.2)
    assert adjusted.normal_bed_excess_pct == pytest.approx(19, abs=0.2)


# --- Calendar --------------------------------------------------------------

def test_one_missed_day_pushes_a_friday_finish_to_monday():
    result = engine.calculate(rcr_case(31, day(7, 0), day(7, 2)))
    assert result.missed_days == 1
    assert result.ott_extension == 3


def test_midweek_start_reaches_an_eighth_week():
    start = day(1, 3)
    result = engine.calculate(rcr_case(2, day(1, 4), day(2, 0), start_date=start))
    assert result.planned_end_date == day(8, 2)
    assert result.planned_overall_time == 48


def test_unplanned_holiday_is_a_missed_session():
    monday = frozenset({day(7, 0)})
    result = engine.calculate(rcr_case(30, day(6, 4), day(7, 1), unplanned_holidays=monday))
    assert (result.missed_days, result.ott_extension, result.bid.bid_days) == (1, 3, 1)


def test_planned_holiday_is_not_a_delay():
    monday = frozenset({day(7, 0)})
    result = engine.calculate(rcr_case(30, day(6, 4), day(7, 1), planned_holidays=monday))
    assert (result.missed_days, result.ott_extension, result.bid.bid_days) == (0, 0, 0)


def test_future_unplanned_holiday_reduces_available_days():
    result = engine.calculate(rcr_case(25, day(5, 4), day(6, 1), unplanned_holidays=frozenset({day(7, 4)})))
    assert (result.bid.available_days, result.bid.bid_days) == (8, 2)


def test_earlier_missed_days_are_part_of_the_extension():
    # 24 fractions by the end of week 5: one session was already missed.
    inputs = rcr_case(24, day(5, 4), day(6, 1))
    assert engine.delivery_mismatch(inputs) == 1
    result = engine.calculate(inputs)
    assert result.missed_days == 1
    assert result.bid.bid_days == 2


# --- Options ---------------------------------------------------------------

@pytest.mark.parametrize("remaining, feasible", [(2, True), (3, False)])
def test_bid_needs_enough_days(remaining, feasible):
    result = engine.calculate(rcr_case(35 - remaining, day(7, 4 - remaining), day(7, 4)))
    assert result.bid.available_days == 1
    assert result.bid.feasible is feasible


@pytest.mark.parametrize("delivered", range(2, 35))
def test_no_delay_means_no_dose_change(delivered):
    # The BED before and after the gap can differ from the planned one by rounding alone.
    days = engine.treatment_dates(MONDAY, delivered + 1, {engine.SATURDAY, engine.SUNDAY}, set())
    result = engine.calculate(rcr_case(delivered, days[-2], days[-1]))
    assert result.ott_extension == 0
    assert result.dose_adjustment is result.unchanged


def test_added_fractions_pay_for_their_own_days():
    added = engine.calculate(rcr_case(30, day(6, 4), day(8, 0))).added_fractions
    assert added.fractions == 10
    assert added.end_date == day(9, 4)
    assert added.overall_time == 60
    assert added.tumour_bed == pytest.approx(40 * 2.4 - 0.9 * (60 - 28))


def test_added_fractions_that_cannot_help():
    result = engine.calculate(rcr_case(30, day(6, 4), day(8, 0), k_factor=3.0))
    assert result.added_fractions is None


def test_no_repopulation_means_no_dose_increase():
    result = engine.calculate(rcr_case(25, day(5, 4), day(8, 0), k_factor=0.0))
    assert result.dose_adjustment is result.unchanged
    assert result.added_fractions.fractions == 10


@pytest.mark.parametrize("changes", [
    {"start_date": None},
    {"start_date": day(6, 0)},
    {"start_date": day(5, 4)},
    {"restart_date": day(5, 4)},
    {"restart_date": day(7, 5)},
    {"delivered_fractions": 35},
    {"delivered_fractions": 36},
    {"rest_weekdays": frozenset(range(7))},
    {"unplanned_holidays": frozenset({day(7, 0)})},
])
def test_unusable_inputs_are_rejected(changes):
    inputs = rcr_case(25, day(5, 4), day(7, 0), **changes)
    assert engine.validate(inputs)
    with pytest.raises(ValueError):
        engine.calculate(inputs)


# --- Suggested first fraction date and twice-daily courses -----------------

@pytest.mark.parametrize("last, delivered, per_day, closures, expected", [
    (day(2, 4), 10, 1, frozenset(), day(1, 0)),
    (day(2, 4), 10, 1, frozenset({day(2, 1)}), day(1, 0) - timedelta(days=3)),
    (day(2, 4), 20, 2, frozenset(), day(1, 0)),
    (day(2, 4), 19, 2, frozenset(), day(1, 0)),
    (day(2, 4), 1, 1, frozenset(), day(2, 4)),
    (day(1, 5), 2, 1, frozenset(), day(1, 4)),  # last fraction given on a Saturday
])
def test_suggested_start_date(last, delivered, per_day, closures, expected):
    weekend = {engine.SATURDAY, engine.SUNDAY}
    assert engine.suggest_start_date(last, delivered, per_day, weekend, closures) == expected


def test_suggested_start_date_fits_the_fractions_delivered():
    for delivered in range(1, 35):
        for per_day in (1, 2):
            last = day(8, 2)
            start = engine.suggest_start_date(last, delivered, per_day, {engine.SATURDAY, engine.SUNDAY}, frozenset())
            inputs = rcr_case(delivered, last, day(8, 3), start_date=start, fractions_per_day=per_day)
            assert engine.delivery_mismatch(inputs) == 0


def test_suggested_start_date_without_treatment_days():
    assert engine.suggest_start_date(day(2, 4), 10, 1, set(range(7)), frozenset()) is None


def test_known_holiday_before_the_gap_is_not_a_mismatch():
    holiday = frozenset({day(2, 1)})
    inputs = rcr_case(9, day(2, 4), day(3, 0), unplanned_holidays=holiday)
    assert engine.delivery_mismatch(inputs) == 0
    assert engine.calculate(inputs).bid.bid_days == 1


def test_twice_daily_schedule():
    # 45 Gy in 30 fractions twice daily: 15 treatment days, first to last day 18 apart.
    inputs = rcr_case(20, day(2, 4), day(4, 0), total_dose=45.0, total_fractions=30, fractions_per_day=2)
    result = engine.calculate(inputs)
    assert result.planned_overall_time == 18
    assert result.ott_extension == 7
    assert result.unchanged.end_date == day(4, 4)
    assert not result.bid.feasible
    on_time = engine.calculate(replace(inputs, restart_date=day(3, 0)))
    assert on_time.bid.feasible and on_time.bid.bid_days == 0


def test_last_fraction_on_a_rest_day_matches_its_suggested_start():
    saturday = day(1, 5)
    start = engine.suggest_start_date(saturday, 5, 1, {engine.SATURDAY, engine.SUNDAY}, frozenset())
    assert start == day(1, 1)
    inputs = rcr_case(5, saturday, day(2, 2), start_date=start)
    assert engine.delivery_mismatch(inputs) == 0
