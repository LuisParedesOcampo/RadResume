from collections import Counter
from dataclasses import replace
from datetime import date

import calendar_view as view
import engine
import recovery_options
from tests.test_engine import day, rcr_case

EXAMPLE_4 = rcr_case(25, day(5, 4), day(8, 0))


def test_days_match_the_calculation():
    result = engine.calculate(EXAMPLE_4)
    statuses = view.day_statuses(EXAMPLE_4, result)
    count = Counter(statuses.values())
    assert count[view.TREATED] == EXAMPLE_4.delivered_fractions
    assert count[view.MISSED] == result.missed_days == 10
    assert count[view.REMAINING] == EXAMPLE_4.remaining_fractions
    assert max(statuses) == result.unchanged.end_date


def test_holidays_and_weekends():
    planned, unplanned = day(6, 0), day(6, 1)
    inputs = replace(EXAMPLE_4, planned_holidays=frozenset({planned}), unplanned_holidays=frozenset({unplanned}))
    statuses = view.day_statuses(inputs, engine.calculate(inputs))
    assert statuses[planned] == view.CLOSED
    assert statuses[unplanned] == view.MISSED
    assert statuses[day(6, 5)] == view.CLOSED


def test_key_dates_are_marked():
    html = view.render(EXAMPLE_4, engine.calculate(EXAMPLE_4))
    for text in ("January 2026", "February 2026", "March 2026",
                 "Mon 05 Jan 2026: First fraction",
                 "Fri 06 Feb 2026: Last fraction before the interruption",
                 "Mon 23 Feb 2026: Restart",
                 "Fri 20 Feb 2026: Original end date",
                 "Fri 06 Mar 2026: End date without compensation"):
        assert text in html
    assert "\n" not in html  # a blank line would end the HTML block in Markdown


def test_incomplete_inputs_still_show_the_gap():
    inputs = replace(EXAMPLE_4, delivered_fractions=35)
    html = view.render(inputs, None)
    assert "Restart" in html
    assert "without compensation" not in html


def test_dates_that_cannot_be_drawn():
    assert view.can_draw(EXAMPLE_4)
    assert not view.can_draw(replace(EXAMPLE_4, start_date=None))
    assert not view.can_draw(replace(EXAMPLE_4, restart_date=EXAMPLE_4.last_fraction_date))


def test_a_mistyped_year_does_not_draw_decades():
    inputs = replace(EXAMPLE_4, restart_date=date(2062, 2, 23))
    html = view.render(inputs, engine.calculate(inputs))
    assert html.count("<table>") == view.MAX_MONTHS
    assert "Only the first 12 months" in html


def test_option_end_dates_are_marked():
    result = engine.calculate(EXAMPLE_4)
    options = recovery_options.list_options(EXAMPLE_4, result)
    html = view.render(EXAMPLE_4, result, options)
    for option in options:
        assert f"{option.name} ends: <b>{option.end_date:%a %d %b %Y}</b>" in html
        assert f'>{option.letter}</span>' in html
    assert "Fri 06 Mar 2026: End date without compensation, Dose adjustment ends" in html
    assert "Extra day if fractions are added" in html
    assert "Extra day" not in view.render(EXAMPLE_4, result)
