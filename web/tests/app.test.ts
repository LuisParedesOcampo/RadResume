/** Texts and tables of the web app against those displayed by the Streamlit app. */
import { expect, it } from "vitest";
import { buildAuditRecord } from "../src/audit";
import { formatDay } from "../src/dates";
import { calculate, remainingFractions, validate } from "../src/engine";
import * as guidance from "../src/guidance";
import { endDateRows } from "../src/recovery-options";
import { day, fixture, toInputs } from "./helpers";

const { cases } = fixture("app");
const oneLine = (text: string) => text.replace(/\*\*/g, "").replace(/\s+/g, " ");

it("covers every kind of case", () => {
  expect(cases.length).toBe(100);
  for (const intent of ["radical", "palliative", "sabr"]) {
    expect(cases.some((c: any) => c.intent === intent)).toBe(true);
  }
});

it.each<[string, any]>(cases.map((c: any, i: number) => [`${i}: ${c.site}, ${c.intent}`, c]))("%s", (_, c) => {
  const inputs = toInputs(c.inputs);
  const messages = guidance.restDayWarning(inputs);
  const boxes: string[] = [];
  const errors = validate(inputs);
  let rows: string[][] = [];

  if (errors.length > 0) {
    expect(c.record).toBeNull();
    messages.push(...errors.map((text) => ({ kind: "error" as const, text })));
  } else {
    const result = calculate(inputs);
    messages.push(...guidance.delaySummary(inputs, result));
    expect(buildAuditRecord({
      inputs, result, intent: c.intent, site: c.site, category: c.category, isStartEntered: c.startEntered,
      today: day("2026-12-28"),
    })).toBe(c.record);
    const alert = guidance.priorityAlert(result.ottExtension, c.category, c.intent);
    if (alert) messages.push(alert);
    if (c.intent === "palliative") {
      const plan = guidance.palliativePlan(inputs);
      boxes.push(`${plan.title} ${plan.text}`);
    } else if (c.intent === "sabr") {
      messages.push(...guidance.sabrPlan(inputs));
    } else {
      boxes.push(`${guidance.LINAC_TRANSFER.title} ${guidance.LINAC_TRANSFER.text}`);
      const methods = [guidance.bidMethod(inputs, result), guidance.doseMethod(inputs, result)];
      const added = guidance.addFractionsMethod(inputs, result);
      for (const m of [...methods, added]) messages.push(...m.messages);
      for (const m of methods) if (m.title) boxes.push(`${m.title} ${m.deliver}`);
      if (added.title) {
        boxes.push(`${added.title} ${guidance.LEAST_PREFERRED} Original fractions pending: ${remainingFractions(inputs)} `
          + `Extra fractions to add: +${added.extra} ${added.deliver}`);
      }
      rows = endDateRows(inputs, result).map((r) => [
        r.letter ? `${r.letter} · ${r.name}` : r.name, r.schedule, formatDay(r.endDate), r.delay, r.bed]);
    }
  }

  for (const kind of ["error", "warning", "info", "success"] as const) {
    expect(messages.filter((m) => m.kind === kind).map((m) => m.text), kind).toEqual(c.messages[kind]);
  }
  expect(boxes.map(oneLine)).toEqual(c.boxes.map(oneLine));
  expect(rows).toEqual(c.endDates);
});
