import { buildCalendar, canDraw, MAX_MONTHS, MILESTONE_LABELS, STATUS_LABELS } from "./calendar-view";
import { formatDay, toIso } from "./dates";
import type { CourseInputs, InterruptionResult } from "./engine";
import type { RecoveryOption } from "./recovery-options";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const dayOfMonth = (day: number) => Number(toIso(day).slice(8));

export function Calendar({ inputs, result, options }: {
  inputs: CourseInputs; result: InterruptionResult | null; options: RecoveryOption[];
}) {
  if (!canDraw(inputs)) return null;
  const { months, milestones, statuses, isCut } = buildCalendar(inputs, result, options);
  return (
    <section aria-label="Calendar">
      <h2>Calendar</h2>
      <div class="calendar">
        {months.map((month) => (
          <table key={month.title}>
            <caption>{month.title}</caption>
            <thead><tr>{WEEKDAYS.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {month.weeks.map((week, i) => (
                <tr key={i}>
                  {week.map((cell, j) => (
                    <td key={j}>
                      {cell && (
                        <span class={`day ${cell.classes.join(" ")}`} title={cell.label || undefined}>
                          {cell.date}
                          {cell.badge && <span class="letter">{cell.badge}</span>}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
      {isCut && <p class="hint">Only the first {MAX_MONTHS} months are shown. Check the dates.</p>}
      <ul class="key">
        {milestones.map(({ name, day }) => (
          <li key={name}>
            <span class={`day ${name}`} aria-hidden="true">{dayOfMonth(day)}</span>
            <span>{MILESTONE_LABELS[name]}: <b>{formatDay(day)}</b></span>
          </li>
        ))}
        {options.map((o) => (
          <li key={o.letter}>
            <span class="day option" aria-hidden="true">{dayOfMonth(o.endDate)}<span class="letter">{o.letter}</span></span>
            <span>{o.name} ends: <b>{formatDay(o.endDate)}</b></span>
          </li>
        ))}
        {statuses.map((status) => (
          <li key={status}><span class={`day ${status}`} aria-hidden="true" /><span>{STATUS_LABELS[status]}</span></li>
        ))}
      </ul>
    </section>
  );
}
