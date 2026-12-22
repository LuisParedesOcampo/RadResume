"""End dates of the recovery options. Planned course: 5 January to 20 February 2026."""
from dataclasses import replace

import pytest

import engine
from recovery_options import describe_delay, list_options, signed_bed
from tests.test_engine import day, rcr_case


def options_for(inputs):
    return {o.letter: o for o in list_options(inputs, engine.calculate(inputs))}


def test_one_week_gap_can_be_recovered_on_time():
    # 10 delivered, week 3 lost: 25 fractions left for the 20 treatment days of weeks 4 to 7.
    options = options_for(rcr_case(10, day(2, 4), day(4, 0)))
    assert list(options) == ["W", "B", "D", "A"]
    for letter in "WB":
        assert options[letter].end_date == day(7, 4)
        assert options[letter].tumour_bed_difference == 0
    assert "using 5 rest day(s)" in options["W"].schedule
    assert "two per day on 5 day(s)" in options["B"].schedule
    assert options["D"].end_date == day(8, 4)
    assert options["A"].end_date > day(8, 4)


def test_late_gap_gives_the_earliest_end_dates():
    # RCR Example 4: 10 fractions left on Monday of week 8, after the original end date.
    options = options_for(rcr_case(25, day(5, 4), day(8, 0)))
    assert options["B"].end_date == day(8, 4)
    assert options["W"].end_date == day(9, 2)
    assert options["D"].end_date == day(9, 4)
    # 7 and 12 days later than planned, at 0.9 Gy per day.
    assert options["B"].tumour_bed_difference == pytest.approx(-7 * 0.9)
    assert options["W"].tumour_bed_difference == pytest.approx(-12 * 0.9)


def test_closed_last_day_moves_the_bid_end_date():
    inputs = rcr_case(10, day(2, 4), day(4, 0), unplanned_holidays=frozenset({day(7, 4)}))
    options = options_for(inputs)
    assert options["B"].end_date == day(7, 3)
    assert options["W"].end_date == day(7, 3)


def test_options_that_do_not_apply_are_left_out():
    gap = rcr_case(10, day(2, 4), day(4, 0))
    assert "B" not in options_for(replace(gap, total_dose=35 * 2.5))  # above 2.2 Gy per fraction
    assert "W" not in options_for(replace(gap, treat_on_rest_days=True))
    assert "B" not in options_for(replace(gap, fractions_per_day=2, last_fraction_date=day(1, 4),
                                          restart_date=day(2, 2)))
    assert options_for(rcr_case(10, day(2, 4), day(3, 0))) == {}  # no gap


def test_no_dose_change_without_repopulation():
    assert list(options_for(rcr_case(10, day(2, 4), day(4, 0), k_factor=0.0))) == ["W", "B"]


def test_wording():
    assert describe_delay(day(7, 4), day(7, 4)) == "On time"
    assert describe_delay(day(8, 0), day(7, 4)) == "3 day(s) later"
    assert describe_delay(day(7, 3), day(7, 4)) == "1 day(s) earlier"
    assert signed_bed(-0.001) == "0.00"
    assert signed_bed(-3.6) == "-3.60"
