import type { ComponentChildren } from "preact";
import type { Message } from "./guidance";

export function Field(props: {
  id: string; label: string; value: string; unit?: string; error?: string | null; type?: "text" | "date";
  onChange: (value: string) => void; children?: ComponentChildren;
}) {
  const { id, label, value, unit, error, type = "text", onChange, children } = props;
  const input = {
    id, value, autocomplete: "off", "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
    onInput: (e: { currentTarget: HTMLInputElement }) => onChange(e.currentTarget.value),
  } as const;
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <div class={`input ${error ? "invalid" : ""}`}>
        {type === "date" ? <input type="date" {...input} /> : <input type="text" inputMode="decimal" {...input} />}
        {unit && <span>{unit}</span>}
      </div>
      {error && <p class="error" id={`${id}-error`}>{error}</p>}
      {children}
    </div>
  );
}

export function Check(props: {
  id: string; label: string; checked: boolean; disabled?: boolean; hint?: string; onChange: (checked: boolean) => void;
}) {
  const { id, label, checked, disabled, hint, onChange } = props;
  return (
    <div class="check">
      <label>
        <input type="checkbox" id={id} checked={checked} disabled={disabled}
          onChange={(e) => onChange(e.currentTarget.checked)} />
        {label}
      </label>
      {hint && <p class="hint">{hint}</p>}
    </div>
  );
}

/** Text where `**` marks bold and a line break starts a new line. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <span key={i} class="line">
          {line.split("**").map((part, j) => (j % 2 ? <b key={j}>{part}</b> : part))}
        </span>
      ))}
    </>
  );
}

const NOTICE = { error: "bad", warning: "warn", info: "", success: "good" };

export function Notices({ messages }: { messages: Message[] }) {
  return <>{messages.map((m) => <p key={m.text} class={`notice ${NOTICE[m.kind]}`}><Rich text={m.text} /></p>)}</>;
}
