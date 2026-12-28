import { useState } from "preact/hooks";
import { Field } from "./components";
import { formatDay, parseDay } from "./dates";
import { readHoliday, type Form } from "./form";

/** One list of holidays. A date can only be in one of the two lists. */
export function Holidays({ id, title, hint, planned, form, update }: {
  id: string; title: string; hint: string; planned: boolean; form: Form; update: (patch: Partial<Form>) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dates = form.holidays.filter((h) => h.planned === planned).map((h) => h.date).sort();

  const add = () => {
    const problem = readHoliday(text, form).error;
    setError(problem);
    if (problem !== null) return;
    update({ holidays: [...form.holidays, { date: text, planned }] });
    setText("");
  };
  return (
    <div class="holidays">
      <Field id={id} type="date" label={title} value={text} error={error}
        onChange={(value) => { setText(value); setError(null); }}>
        <p class="hint">{hint}</p>
      </Field>
      <button type="button" onClick={add} aria-label={`Add to: ${title}`}>Add holiday</button>
      {dates.length > 0 && (
        <ul>
          {dates.map((date) => (
            <li key={date}>
              {formatDay(parseDay(date)!)}{" "}
              <button type="button" class="link" aria-label={`Remove ${formatDay(parseDay(date)!)}`}
                onClick={() => update({ holidays: form.holidays.filter((h) => h.date !== date) })}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
