"""Interface tests: they run the real Streamlit app without a browser."""
from datetime import date
from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

APP = str(Path(__file__).parent.parent / "Interruptions.py")


def field(elements, label):
    return next(e for e in elements if e.label == label)


@pytest.fixture
def app():
    return AppTest.from_file(APP, default_timeout=30).run()


def enter_example_4(app):
    field(app.number_input, "Total Prescribed Dose (Gy)").set_value(70.0)
    field(app.number_input, "Total number of fractions").set_value(35)
    field(app.number_input, "Fractions already delivered").set_value(25)
    field(app.date_input, "Date of first fraction delivered").set_value(date(2026, 1, 5))
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 2, 6))
    field(app.date_input, "Expected restart date").set_value(date(2026, 2, 23))
    return app.run()


def calculate(app):
    field(app.button, "CALCULATE NEW PRESCRIPTION").click().run()
    assert not app.exception
    return app


def page_text(app):
    return "\n".join(e.value for kind in ("markdown", "subheader", "error", "warning", "info", "success")
                     for e in getattr(app, kind))


def test_the_web_version_is_linked(app):
    assert "https://radresume.pages.dev/" in app.info[0].value


def test_example_4_on_screen(app):
    text = page_text(calculate(enter_example_4(app)))
    assert "Deliver: 10 fx of 2.85 Gy" in text
    assert "Not feasible" in text


def test_changing_the_total_keeps_the_delivered_fractions(app):
    field(app.number_input, "Fractions already delivered").set_value(25).run()
    field(app.number_input, "Total number of fractions").set_value(35).run()
    assert field(app.number_input, "Fractions already delivered").value == 25


def test_results_survive_a_rerun(app):
    # Pressing the download button reruns the script.
    calculate(enter_example_4(app)).run()
    assert "Compensation Options" in page_text(app)


def test_results_are_hidden_when_an_input_changes(app):
    calculate(enter_example_4(app))
    field(app.number_input, "Fractions already delivered").set_value(24).run()
    text = page_text(app)
    assert "Compensation Options" not in text
    assert "Press calculate again" in text


def start_value(app):
    return field(app.date_input, "Date of first fraction delivered").value


def test_first_fraction_date_is_calculated(app):
    # 10 fractions delivered by Friday 11 December 2026.
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 12, 11)).run()
    assert start_value(app) == date(2026, 11, 30)
    field(app.selectbox, "Prescribed fractions per day").set_value("2 (twice daily, BID)").run()
    assert start_value(app) == date(2026, 12, 7)
    field(app.selectbox, "Prescribed fractions per day").set_value("1 (once daily)").run()
    field(app.multiselect, "Holidays already included in the original plan").set_value([date(2026, 12, 8)]).run()
    assert start_value(app) == date(2026, 11, 27)


def test_entered_first_fraction_date_is_kept_until_reset(app):
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 12, 11)).run()
    field(app.date_input, "Date of first fraction delivered").set_value(date(2026, 11, 26)).run()
    field(app.number_input, "Fractions already delivered").set_value(9).run()
    assert start_value(app) == date(2026, 11, 26)
    assert "more treatment day(s)" in page_text(app)
    field(app.button, "Use calculated date").click().run()
    assert start_value(app) == date(2026, 12, 1)
    assert "more treatment day(s)" not in page_text(app)


def test_clearing_the_first_fraction_date_recalculates_it(app):
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 12, 11)).run()
    field(app.date_input, "Date of first fraction delivered").set_value(date(2026, 11, 26)).run()
    field(app.date_input, "Date of first fraction delivered").set_value(None).run()
    assert start_value(app) == date(2026, 11, 30)


def test_twice_daily_course(app):
    field(app.selectbox, "Prescribed fractions per day").set_value("2 (twice daily, BID)")
    field(app.number_input, "Total Prescribed Dose (Gy)").set_value(45.0)
    field(app.number_input, "Fractions already delivered").set_value(20)
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 1, 16))
    field(app.date_input, "Expected restart date").set_value(date(2026, 1, 26))
    text = page_text(calculate(app.run()))
    assert start_value(app) == date(2026, 1, 5)
    assert "already given twice daily" in text
    assert "Two fractions per treatment day" in text


def test_holidays_can_be_marked(app):
    enter_example_4(app)
    field(app.multiselect, "Holidays NOT included in the original plan").set_value([date(2026, 2, 24)])
    text = page_text(calculate(app.run()))
    assert "finishing Mon 09 Mar 2026" in text


def test_every_day_as_rest_day_does_not_crash(app):
    enter_example_4(app)
    field(app.multiselect, "Standard machine rest days").set_value(
        ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])
    assert "At least one weekday must be a treatment day" in page_text(calculate(app.run()))


def test_palliative_course(app):
    app.sidebar.selectbox[0].select("Palliative Intent (Category 3)").run()
    text = page_text(calculate(enter_example_4(app)))
    assert "Action Plan (Palliative)" in text


def enter_delay(app, site, restart):
    """50 Gy / 25 fractions; 10 delivered by Friday 16 January, finishing 6 February."""
    app.sidebar.selectbox[0].select(site).run()
    field(app.number_input, "Total Prescribed Dose (Gy)").set_value(50.0)
    field(app.number_input, "Total number of fractions").set_value(25)
    field(app.date_input, "Date of first fraction delivered").set_value(date(2026, 1, 5))
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 1, 16))
    field(app.date_input, "Expected restart date").set_value(restart)
    return calculate(app.run())


@pytest.mark.parametrize("restart, kind, message", [
    (date(2026, 1, 20), "warning", "OTT prolongation of **3 days**"),
    (date(2026, 1, 22), "warning", "Avoid further delay and consider compensation"),
    (date(2026, 1, 23), "error", "Some form of compensation should be introduced"),
])
def test_category_2_alerts(app, restart, kind, message):
    enter_delay(app, "Breast", restart)
    assert any(message in e.value for e in getattr(app, kind))
    assert "Immediate compensation required" not in page_text(app)


def test_category_1_alert_is_unchanged(app):
    enter_delay(app, "Bladder", date(2026, 1, 20))
    assert "Immediate compensation required" in page_text(app)


def test_sabr_gets_no_dose_calculation(app):
    field(app.checkbox, "SABR / SRS Treatment").check()
    text = page_text(calculate(enter_example_4(app)))
    assert "NO DOSE CALCULATION FOR SABR" in text
    assert "non-consecutive days" in text
    for hidden in ("Deliver:", "Total remaining:", "Dose adjustment", "PRIORITY ACTION"):
        assert hidden not in text


def test_every_preset_loads_and_stays_editable(app):
    from presets import PRESETS
    for name, preset in PRESETS.items():
        app.sidebar.selectbox[0].select(name).run()
        assert not app.exception
        assert field(app.number_input, "K Factor (Gy/day)").value == preset.k_factor
        assert field(app.number_input, "T_delay (Days)").value == preset.t_delay
    app.sidebar.selectbox[0].select("Prostate").run()
    field(app.number_input, "K Factor (Gy/day)").set_value(0.3).run()
    assert field(app.number_input, "K Factor (Gy/day)").value == 0.3
    assert any("Edited" in c.value for c in app.caption)


def test_calendar_and_rest_day_warning(app):
    # 5 fractions ending on a Saturday: the calculated date must not trigger a mismatch warning.
    field(app.number_input, "Fractions already delivered").set_value(5)
    field(app.date_input, "Date of last fraction delivered").set_value(date(2026, 12, 12))
    field(app.date_input, "Expected restart date").set_value(date(2026, 12, 23)).run()
    text = page_text(app)
    assert start_value(app) == date(2026, 12, 8)
    assert "Tue 08 Dec 2026: First fraction" in text
    assert "is a rest day or holiday" in text
    assert "more treatment day(s) than there are" not in text


def test_end_dates_are_compared(app):
    text = page_text(calculate(enter_example_4(app))).replace("\N{NO-BREAK SPACE}", " ")
    assert "Possible end dates" in text
    assert "| **B** · BID | 10 fx of 2.00 Gy, two per day on every treatment day | **Fri 27 Feb 2026** | 7 day(s) later | -6.30 |" in text
    assert "BID ends: <b>Fri 27 Feb 2026</b>" in text
    field(app.checkbox, "SABR / SRS Treatment").check().run()
    text = page_text(calculate(app))
    assert "Possible end dates" not in text
    assert "BID ends" not in text
