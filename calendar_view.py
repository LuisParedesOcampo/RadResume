"""Month calendars that show the course, the interruption and the restart.

Streamlit cannot mark days inside its date picker, so this builds a small HTML
calendar to show next to the date fields.
"""
import calendar
from datetime import date, timedelta

import engine
from recovery_options import RecoveryOption

# What happens on a day (background colour).
TREATED = "treated"
MISSED = "missed"
REMAINING = "remaining"
EXTRA = "extra"
CLOSED = "closed"

STATUS_LABELS = {
    TREATED: "Treated before the gap",
    MISSED: "Missed treatment day",
    REMAINING: "Remaining treatment day",
    EXTRA: "Extra day if fractions are added",
    CLOSED: "No treatment (rest day or holiday)",
}

# Key dates (solid cells and outlines). Text accompanies every colour.
MILESTONE_LABELS = {
    "first": "First fraction",
    "last": "Last fraction before the interruption",
    "restart": "Restart",
    "planned-end": "Original end date",
    "new-end": "End date without compensation",
}

MAX_MONTHS = 12

STYLE = (
    "<style>"
    ".rr-cal{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px;margin:4px 0 12px;"
    "align-items:start}"
    ".rr-cal table,.rr-cal tr,.rr-cal th,.rr-cal td{border:none!important;background:none;padding:0}"
    ".rr-cal table{width:100%;max-width:260px;border-collapse:separate;border-spacing:2px;table-layout:fixed;margin:0}"
    ".rr-cal caption{caption-side:top;font-weight:600;font-size:.9rem;text-align:left;padding:0 0 4px;color:inherit}"
    ".rr-cal th{font-size:.7rem;font-weight:400;opacity:.7;text-align:center}"
    ".rr-day{display:block;position:relative;box-sizing:border-box;height:26px;line-height:22px;border:2px solid transparent;"
    "border-radius:6px;text-align:center;font-size:.8rem}"
    ".rr-key .rr-day{display:inline-block;width:26px;margin-right:8px;flex:none}"
    ".rr-treated{background:rgba(46,125,50,.28)}"
    ".rr-missed{background:rgba(230,81,0,.32);text-decoration:line-through}"
    ".rr-remaining{background:rgba(21,101,192,.28)}"
    ".rr-extra{background:rgba(21,101,192,.12)}"
    ".rr-closed{opacity:.45}"
    ".rr-outside{opacity:.25}"
    ".rr-first{background:#2e7d32;color:#fff;font-weight:700;opacity:1}"
    ".rr-last{background:#c62828;color:#fff;font-weight:700;opacity:1}"
    ".rr-restart{background:#1565c0;color:#fff;font-weight:700;opacity:1}"
    ".rr-planned-end{border:2px dashed currentColor;opacity:1}"
    ".rr-new-end{border:2px solid currentColor;opacity:1}"
    ".rr-option{border:2px solid #8e24aa;opacity:1}"
    ".rr-badge{position:absolute;top:-8px;right:-5px;padding:0 3px;border-radius:5px;background:#8e24aa;color:#fff;"
    "font-size:.6rem;font-weight:700;line-height:12px;letter-spacing:1px}"
    ".rr-key{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px 16px;font-size:.8rem;"
    "margin-bottom:12px}"
    ".rr-key div{display:flex;align-items:center}"
    "</style>"
)


def day_statuses(inputs: engine.CourseInputs, result: engine.InterruptionResult | None) -> dict[date, str]:
    """Status of every day from the first fraction to the end of the course.

    Without a result (incomplete or invalid inputs) it stops at the restart date.
    """
    treated = set(engine.delivered_treatment_days(inputs))
    remaining = set(engine.remaining_treatment_days(inputs, inputs.remaining_fractions)) if result else set()
    end = max(inputs.restart_date, *remaining) if remaining else inputs.restart_date

    statuses = {}
    for offset in range((end - inputs.start_date).days + 1):
        day = inputs.start_date + timedelta(days=offset)
        if day <= inputs.last_fraction_date:
            statuses[day] = TREATED if day in treated else CLOSED
        elif day < inputs.restart_date:
            is_planned = day.weekday() not in inputs.rest_weekdays and day not in inputs.planned_holidays
            statuses[day] = MISSED if is_planned else CLOSED
        else:
            statuses[day] = REMAINING if day in remaining else CLOSED
    return statuses


def milestones(inputs: engine.CourseInputs, result: engine.InterruptionResult | None) -> dict[str, date]:
    dates = {"first": inputs.start_date, "last": inputs.last_fraction_date, "restart": inputs.restart_date}
    if result:
        dates["planned-end"] = result.planned_end_date
        dates["new-end"] = result.unchanged.end_date
    return dates


def can_draw(inputs: engine.CourseInputs) -> bool:
    return (inputs.start_date is not None
            and inputs.start_date <= inputs.last_fraction_date < inputs.restart_date)


def render(inputs: engine.CourseInputs, result: engine.InterruptionResult | None,
           options: list[RecoveryOption] = ()) -> str:
    """HTML for the calendars and their key. The inputs must pass `can_draw`.

    The end date of each recovery option is marked with its letter.
    """
    statuses = day_statuses(inputs, result)
    if any(option.letter == "A" for option in options):
        for day in engine.remaining_treatment_days(inputs, result.added_fractions.fractions):
            statuses.setdefault(day, EXTRA)
    key_dates = milestones(inputs, result)

    months = []
    year, month = inputs.start_date.year, inputs.start_date.month
    final = max(max(statuses), *key_dates.values(), *(option.end_date for option in options))
    while (year, month) <= (final.year, final.month) and len(months) < MAX_MONTHS:
        months.append(_month_table(year, month, statuses, key_dates, options))
        year, month = (year, month + 1) if month < 12 else (year + 1, 1)
    is_cut = (year, month) <= (final.year, final.month)

    key = [
        f'<div><span class="rr-day rr-{name}">{day.day}</span><span>{MILESTONE_LABELS[name]}: '
        f'<b>{day:%a %d %b %Y}</b></span></div>'
        for name, day in key_dates.items()
    ]
    key += [
        f'<div><span class="rr-day rr-option">{option.end_date.day}<span class="rr-badge">{option.letter}</span></span>'
        f'<span>{option.name} ends: <b>{option.end_date:%a %d %b %Y}</b></span></div>'
        for option in options
    ]
    used = set(statuses.values())
    key += [
        f'<div><span class="rr-day rr-{status}">&nbsp;</span><span>{label}</span></div>'
        for status, label in STATUS_LABELS.items() if status in used and status != CLOSED
    ]
    note = f"<p><small>Only the first {MAX_MONTHS} months are shown. Check the dates.</small></p>" if is_cut else ""
    return f'{STYLE}<div class="rr-cal">{"".join(months)}</div>{note}<div class="rr-key">{"".join(key)}</div>'


def _month_table(year: int, month: int, statuses: dict, key_dates: dict, options) -> str:
    header = "".join(f"<th>{name}</th>" for name in ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"))
    rows = "".join(
        "<tr>" + "".join(_day_cell(day, month, statuses, key_dates, options) for day in week) + "</tr>"
        for week in calendar.Calendar().monthdatescalendar(year, month)
    )
    return (f"<table><caption>{date(year, month, 1):%B %Y}</caption>"
            f"<thead><tr>{header}</tr></thead><tbody>{rows}</tbody></table>")


def _day_cell(day: date, month: int, statuses: dict, key_dates: dict, options) -> str:
    if day.month != month:
        return "<td></td>"
    names = [name for name, key_date in key_dates.items() if key_date == day]
    ending = [option for option in options if option.end_date == day]
    classes = ["rr-day"]
    labels = [MILESTONE_LABELS[name] for name in names] + [f"{option.name} ends" for option in ending]
    if day in statuses:
        classes.append(f"rr-{statuses[day]}")
        labels = labels or [STATUS_LABELS[statuses[day]]]
    else:
        classes.append("rr-outside")
    classes += [f"rr-{name}" for name in names]
    badge = ""
    if ending:
        # A date that already has an outline of its own keeps it and only gets the letter.
        if "planned-end" not in names and "new-end" not in names:
            classes.append("rr-option")
        badge = f'<span class="rr-badge">{"".join(option.letter for option in ending)}</span>'
    title = f' title="{day:%a %d %b %Y}: {", ".join(labels)}"' if labels else ""
    return f'<td><span class="{" ".join(classes)}"{title}>{day.day}{badge}</span></td>'
