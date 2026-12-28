/** The calendar against the one drawn by calendar_view.py, day by day. */
import { expect, it } from "vitest";
import { buildCalendar, canDraw, MILESTONE_LABELS, STATUS_LABELS } from "../src/calendar-view";
import { formatDay } from "../src/dates";
import { calculate, validate } from "../src/engine";
import { listOptions } from "../src/recovery-options";
import { fixture, toInputs } from "./helpers";

const { cases, notDrawn } = fixture("calendar");

it("draws the same days, colours, labels and letters", () => {
  expect(cases.length).toBeGreaterThan(70);
  for (const c of cases) {
    const inputs = toInputs(c.inputs);
    expect(canDraw(inputs)).toBe(true);
    const result = validate(inputs).length > 0 ? null : calculate(inputs);
    const options = result ? listOptions(inputs, result) : [];
    const calendar = buildCalendar(inputs, result, options);
    expect(calendar.months.map((month) => ({
      title: month.title,
      days: month.weeks.flat().map((cell) => (cell
        ? [String(cell.date), cell.classes.join(" "), cell.label, cell.badge] : ["", "", "", ""])),
    }))).toEqual(c.months);
    expect([
      ...calendar.milestones.map((m) => `${MILESTONE_LABELS[m.name]}: ${formatDay(m.day)}`),
      ...options.map((o) => `${o.name} ends: ${formatDay(o.endDate)}`),
      ...calendar.statuses.map((s) => STATUS_LABELS[s]),
    ]).toEqual(c.key);
    expect(calendar.isCut).toBe(c.cut);
  }
});

it("does not draw dates in the wrong order", () => {
  expect(notDrawn.length).toBeGreaterThan(0);
  for (const c of notDrawn) expect(canDraw(toInputs(c))).toBe(false);
});
