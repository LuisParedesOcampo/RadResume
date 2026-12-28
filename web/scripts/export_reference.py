"""
Exports what the web app takes from the Python version of RadResume:

- src/data/presets.json          suggested parameters and their sources, from presets.py
- tests/fixtures/engine.json     results of the calculation engine (engine.py, recovery_options.py)
- tests/fixtures/calendar.json  days and key drawn by calendar_view.py
- tests/fixtures/app.json        texts, tables and audit record of the Streamlit app (Interruptions.py)

The web tests compare the TypeScript results with these files.

    python web/scripts/export_reference.py           # regenerate
    python web/scripts/export_reference.py --check   # fail if they are out of date
"""
import json
import logging
import multiprocessing
import random
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, replace
from datetime import date, timedelta
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
ROOT = WEB.parent
sys.path.insert(0, str(ROOT))

import calendar_view  # noqa: E402
import engine  # noqa: E402
import presets  # noqa: E402
import recovery_options  # noqa: E402

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
WEEKEND = frozenset({engine.SATURDAY, engine.SUNDAY})
MONDAY = date(2026, 1, 5)


class Rng:
    """Only uses random(), whose sequence is stable across Python versions."""

    def __init__(self, seed):
        self._random = random.Random(seed).random

    def pick(self, items):
        return items[int(self._random() * len(items))]

    def integer(self, low, high):
        return low + int(self._random() * (high - low + 1))

    def chance(self, probability):
        return self._random() < probability


# --- Cases -----------------------------------------------------------------

def day(week, weekday):
    """Date in a given week of the RCR example course (1-based); weekday 0 is Monday."""
    return MONDAY + timedelta(weeks=week - 1, days=weekday)


def rcr(delivered, last, restart, **changes):
    """The course of the worked examples of RCR Appendix B: 70 Gy, 35 fractions, 46 days."""
    inputs = engine.CourseInputs(
        total_dose=70.0, total_fractions=35, delivered_fractions=delivered,
        start_date=MONDAY, last_fraction_date=last, restart_date=restart,
        tumour_ab=10.0, k_factor=0.9, t_delay=28, normal_ab=3.0)
    return replace(inputs, **changes)


def suggested(inputs):
    """The same case, starting on the date the app calculates."""
    return replace(inputs, start_date=engine.suggest_start_date(
        inputs.last_fraction_date, inputs.delivered_fractions, inputs.fractions_per_day,
        inputs.rest_weekdays, inputs.planned_holidays | inputs.unplanned_holidays))


def named_cases():
    christmas = frozenset({date(2026, 12, 25), date(2027, 1, 1)})
    year_end = suggested(rcr(15, date(2026, 12, 23), date(2027, 1, 4)))
    twice_daily = rcr(20, day(2, 4), day(4, 0), total_dose=45.0, total_fractions=30, fractions_per_day=2)
    return {
        "RCR example 1: third week lost": rcr(10, day(2, 4), day(4, 0)),
        "RCR example 1: with weekends": rcr(10, day(2, 4), day(4, 0), treat_on_rest_days=True),
        "RCR example 2: sixth week lost": rcr(25, day(5, 4), day(7, 0)),
        "RCR example 2: weekend restart": rcr(25, day(5, 4), day(6, 5), treat_on_rest_days=True),
        "RCR example 3: seventh week lost, Monday restart": rcr(30, day(6, 4), day(8, 0)),
        "RCR example 3: seventh week lost, weekend restart": rcr(30, day(6, 4), day(7, 5), treat_on_rest_days=True),
        "RCR example 4: sixth and seventh weeks lost": rcr(25, day(5, 4), day(8, 0)),
        "no gap": rcr(10, day(2, 4), day(3, 0)),
        "one day missed, Friday finish moves to Monday": rcr(31, day(7, 0), day(7, 2)),
        "last fraction on a Saturday": suggested(rcr(5, day(1, 5), day(2, 2))),
        "restart on a Saturday without weekend treatment": rcr(10, day(2, 4), day(3, 5)),
        "restart on a Sunday with weekend treatment": rcr(10, day(2, 4), day(3, 6), treat_on_rest_days=True),
        "Friday and Saturday as rest days": suggested(rcr(10, day(2, 3), day(3, 3), rest_weekdays=frozenset({4, 5}))),
        "treatment every day of the week": suggested(rcr(10, day(2, 4), day(3, 3), rest_weekdays=frozenset())),
        "holiday in the gap, planned": rcr(30, day(6, 4), day(7, 1), planned_holidays=frozenset({day(7, 0)})),
        "holiday in the gap, unplanned": rcr(30, day(6, 4), day(7, 1), unplanned_holidays=frozenset({day(7, 0)})),
        "holiday after the restart": rcr(25, day(5, 4), day(6, 1), unplanned_holidays=frozenset({day(7, 4)})),
        "holiday before the gap": suggested(rcr(9, day(2, 4), day(3, 1), unplanned_holidays=frozenset({day(2, 1)}))),
        "restart on a holiday": rcr(25, day(5, 4), day(7, 0), unplanned_holidays=frozenset({day(7, 0)})),
        "across the new year": year_end,
        "across the new year, planned holidays": suggested(replace(year_end, planned_holidays=christmas)),
        "across the new year, unplanned holidays": suggested(replace(year_end, unplanned_holidays=christmas)),
        "leap day": suggested(rcr(12, date(2028, 2, 25), date(2028, 3, 6))),
        "daylight saving change": suggested(rcr(12, date(2026, 3, 27), date(2026, 4, 2))),
        "twice daily": twice_daily,
        "twice daily, on time": replace(twice_daily, restart_date=day(3, 0)),
        "twice daily, odd number of fractions": suggested(replace(twice_daily, delivered_fractions=13)),
        "twice daily, with weekends": replace(twice_daily, treat_on_rest_days=True),
        "dose too high for BID": rcr(10, day(2, 4), day(4, 0), total_dose=87.5),
        "no repopulation": rcr(25, day(5, 4), day(8, 0), k_factor=0.0),
        "added fractions cannot help": rcr(30, day(6, 4), day(8, 0), k_factor=3.0),
        "earlier sessions already missed": rcr(24, day(5, 4), day(6, 1)),
        "more fractions than days": rcr(12, day(2, 4), day(4, 0)),
        "one fraction left": rcr(34, day(7, 3), day(8, 1)),
        "all fractions delivered": rcr(35, day(7, 4), day(8, 0)),
        "too many fractions delivered": rcr(36, day(7, 4), day(8, 0)),
        "no first fraction date": rcr(10, day(2, 4), day(4, 0), start_date=None),
        "first fraction after the last": rcr(10, day(2, 4), day(4, 0), start_date=day(3, 0)),
        "all fractions on the same day": rcr(10, day(2, 4), day(4, 0), start_date=day(2, 4)),
        "restart before the last fraction": rcr(10, day(2, 4), day(2, 3)),
        "no treatment weekday": rcr(10, day(2, 4), day(4, 0), rest_weekdays=frozenset(range(7))),
    }


def random_case(rng):
    preset = rng.pick(list(presets.PRESETS.values()))
    fractions = rng.pick([5, 15, 16, 20, 25, 28, 30, 33, 35, 39])
    per_day = rng.pick([1, 1, 1, 2])
    rest = rng.pick([WEEKEND, WEEKEND, WEEKEND, WEEKEND, frozenset({6}), frozenset({4, 5}), frozenset()])
    last = date(2026, 1, 1) + timedelta(days=rng.integer(0, 1100))
    if not rng.chance(0.1):
        while last.weekday() in rest:
            last -= timedelta(days=1)
    weekends = rng.chance(0.2)
    restart = last + timedelta(days=rng.pick([1, 2, 3, 4, 5, 7, 8, 10, 14, 21]))
    if not weekends:
        while restart.weekday() in rest:
            restart += timedelta(days=1)

    def holidays():
        return frozenset(d for d in (last + timedelta(days=rng.integer(-20, 40)) for _ in range(rng.pick([0, 0, 1, 3])))
                         if d not in (last, restart) and d.weekday() not in rest)

    planned = holidays()
    inputs = engine.CourseInputs(
        total_dose=round(fractions * rng.pick([1.5, 1.8, 2.0, 2.0, 2.12, 2.2, 2.5, 2.67, 3.0]), 2),
        total_fractions=fractions, delivered_fractions=rng.integer(1, fractions - 1),
        start_date=None, last_fraction_date=last, restart_date=restart,
        tumour_ab=preset.tumour_ab, k_factor=preset.k_factor, t_delay=preset.t_delay,
        normal_ab=rng.pick([2.0, 3.0, 3.0, 3.5]), rest_weekdays=rest, planned_holidays=planned,
        unplanned_holidays=holidays() - planned, treat_on_rest_days=weekends, fractions_per_day=per_day)
    inputs = suggested(inputs)
    if rng.chance(0.2):  # sessions missed earlier in the course
        inputs = replace(inputs, start_date=inputs.start_date - timedelta(days=rng.integer(1, 5)))
    return inputs


# --- Export ----------------------------------------------------------------

def plain(value):
    """Dates, sets and dataclasses as JSON values."""
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, (set, frozenset)):
        return sorted(plain(item) for item in value)
    if isinstance(value, (list, tuple)):
        return [plain(item) for item in value]
    return value.isoformat() if isinstance(value, date) else value


def export_presets():
    return {
        "assumed": presets.ASSUMED,
        "presets": {
            name: {"category": p.category, "tumourAb": p.tumour_ab, "kFactor": p.k_factor, "tDelay": p.t_delay,
                   "evidence": p.evidence, "basis": p.basis, "sources": [asdict(s) for s in p.sources]}
            for name, p in presets.PRESETS.items()
        },
    }


def engine_case(name, inputs):
    errors = engine.validate(inputs)
    case = {
        "name": name,
        "inputs": plain(asdict(inputs)),
        "errors": errors,
        "suggestedStart": plain(suggested(inputs).start_date),
    }
    if not errors:
        result = engine.calculate(inputs)
        case["mismatch"] = engine.delivery_mismatch(inputs)
        case["result"] = plain(asdict(result))
        case["doseUnchanged"] = result.dose_adjustment is result.unchanged
        case["options"] = [
            plain(asdict(o)) | {"delay": recovery_options.describe_delay(o.end_date, result.planned_end_date),
                                "signed": recovery_options.signed_bed(o.tumour_bed_difference)}
            for o in recovery_options.list_options(inputs, result)
        ]
    return case


def export_engine():
    rng = Rng(20261228)
    cases = [engine_case(name, inputs) for name, inputs in named_cases().items()]
    cases += [engine_case(f"random {i}", random_case(rng)) for i in range(500)]
    return {"cases": cases}


def calendar_case(inputs):
    """Every day of the calendar, read from the HTML drawn by the Streamlit app."""
    result = None if engine.validate(inputs) else engine.calculate(inputs)
    options = recovery_options.list_options(inputs, result) if result else []
    html = calendar_view.render(inputs, result, options)
    calendars, key = html.split('<div class="rr-key">')
    months = []
    for table in calendars.split("<table>")[1:]:
        cells = re.findall(r'<td>(?:<span class="([^"]*)"(?: title="([^"]*)")?>(\d+)'
                           r'(?:<span class="rr-badge">(\w+)</span>)?</span>)?</td>', table)
        months.append({
            "title": re.search(r"<caption>(.*?)</caption>", table)[1],
            "days": [[number, classes.replace("rr-day ", "").replace("rr-", ""), title, badge]
                     for classes, title, number, badge in cells],
        })
    return {
        "inputs": plain(asdict(inputs)),
        "months": months,
        "key": [clean(row) for row in re.findall(r"<span>(.*?)</span></div>", key)],
        "cut": "months are shown" in html,
    }


def export_calendar():
    rng = Rng(12)
    cases = [*named_cases().values(), *(random_case(rng) for _ in range(40)),
             rcr(25, day(5, 4), date(2062, 2, 23))]  # mistyped year
    return {"cases": [calendar_case(c) for c in cases if calendar_view.can_draw(c)],
            "notDrawn": [plain(asdict(c)) for c in cases if not calendar_view.can_draw(c)]}


def app_cases():
    """Site, intent and dates of the cases run in the real Streamlit app."""
    rng = Rng(7)
    cases = [("Head & Neck (SCC)", "radical", inputs) for inputs in named_cases().values()
             if inputs.start_date is not None]
    for i in range(60):
        intent = ("palliative", "sabr")[i % 2] if i % 6 < 2 else "radical"
        inputs = random_case(rng)
        site = next(name for name, p in presets.PRESETS.items()
                    if (p.tumour_ab, p.k_factor, p.t_delay) == (inputs.tumour_ab, inputs.k_factor, inputs.t_delay))
        cases.append((site, intent, inputs))
    return cases


def clean(text):
    """Text as shown, without emojis, HTML tags or indentation."""
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2139\uFE0F\u20E3]+ ?", "", text)
    text = text.replace("\N{NO-BREAK SPACE}", " ")
    return re.sub(r"[ \t]+", " ", re.sub(r"\s*\n\s*", "\n", text)).strip()


def run_app(case):
    """What the Streamlit app displays for a case, after pressing calculate."""
    logging.disable(logging.WARNING)
    import streamlit
    from streamlit.testing.v1 import AppTest
    records = []
    streamlit.download_button = lambda **kwargs: records.append(kwargs["data"])
    site, intent, inputs = case

    def field(elements, label):
        return next(e for e in elements if e.label == label)

    at = AppTest.from_file(str(ROOT / "Interruptions.py"), default_timeout=60).run()
    at.sidebar.selectbox[0].select(site).run()
    for label, value in {
        "Total Prescribed Dose (Gy)": inputs.total_dose, "Total number of fractions": inputs.total_fractions,
        "Fractions already delivered": inputs.delivered_fractions, "Tumour α/β (Gy)": inputs.tumour_ab,
        "K Factor (Gy/day)": inputs.k_factor, "T_delay (Days)": inputs.t_delay,
        "Normal Tissue α/β (Gy)": inputs.normal_ab,
    }.items():
        field(at.number_input, label).set_value(value)
    field(at.selectbox, "Prescribed fractions per day").select_index(inputs.fractions_per_day - 1)
    field(at.multiselect, "Standard machine rest days").set_value([WEEKDAYS[i] for i in sorted(inputs.rest_weekdays)])
    field(at.checkbox, "Treat on rest days (weekends) after the gap").set_value(inputs.treat_on_rest_days)
    if intent != "radical" and not field(at.checkbox, "Palliative intent").disabled:
        field(at.checkbox, "Palliative intent" if intent == "palliative" else "SABR / SRS Treatment").check()
    at.session_state["start_date"] = inputs.start_date
    at.session_state["start_date_edited"] = inputs != suggested(inputs)
    at.session_state["last_fraction_date"] = inputs.last_fraction_date
    at.session_state["restart_date"] = inputs.restart_date
    at.run()  # the dates decide which holidays can be chosen
    field(at.multiselect, "Holidays already included in the original plan").set_value(sorted(inputs.planned_holidays))
    field(at.multiselect, "Holidays NOT included in the original plan").set_value(sorted(inputs.unplanned_holidays))
    field(at.button, "CALCULATE NEW PRESCRIPTION").click().run()
    if at.exception:
        raise RuntimeError(f"{case}: {at.exception}")

    markdown = [m.value for m in at.main.markdown]
    table = next((m for m in markdown if "Possible end dates" in m), "")
    return {
        "site": site,
        "category": field(at.number_input, "RCR Category").value,
        "intent": "palliative" if field(at.checkbox, "Palliative intent").value else intent,
        "inputs": plain(asdict(inputs)),
        "messages": {kind: [clean(e.value) for e in getattr(at.main, kind)][2 if kind == "info" else 0:]  # web notice and app intro
                     for kind in ("error", "warning", "info", "success")},
        "boxes": [clean(m) for m in markdown if "<h4" in m],
        "record": re.sub(r"(Date of calculation : ).*", r"\g<1>2026-12-28", records[-1]) if records else None,
        "startEntered": at.session_state["start_date_edited"],
        "endDates": [[clean(cell).replace("**", "") for cell in line.strip("| ").split(" | ")]
                     for line in table.splitlines() if line.startswith("| ")][2:],
    }


def export_app():
    # AppTest replaces __main__, so the workers need functions from an importable module
    import export_reference as worker
    with ProcessPoolExecutor(mp_context=multiprocessing.get_context("spawn")) as pool:
        return {"cases": list(pool.map(worker.run_app, app_cases(), chunksize=4))}


def main():
    outputs = {
        WEB / "src/data/presets.json": (export_presets(), 2),
        WEB / "tests/fixtures/engine.json": (export_engine(), None),
        WEB / "tests/fixtures/calendar.json": (export_calendar(), None),
        WEB / "tests/fixtures/app.json": (export_app(), None),
    }
    stale = []
    for path, (data, indent) in outputs.items():
        text = json.dumps(data, ensure_ascii=False, indent=indent) + "\n"
        if "--check" in sys.argv:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                stale.append(str(path.relative_to(ROOT)))
        else:
            path.write_text(text, encoding="utf-8")
    if stale:
        sys.exit("Out of date, run python web/scripts/export_reference.py: " + ", ".join(stale))


if __name__ == "__main__":
    main()
