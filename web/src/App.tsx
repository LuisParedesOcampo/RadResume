import { Fragment } from "preact";
import { useMemo, useState } from "preact/hooks";
import { AUDIT_FILE_NAME, buildAuditRecord } from "./audit";
import { Calendar } from "./Calendar";
import { Check, Field, Notices, Rich } from "./components";
import { GUIDELINE_URL, RADCOMP_URL, REPOSITORY_URL } from "./config";
import { formatDay, today, toIso } from "./dates";
import {
  calculate, dosePerFraction, eqd2, remainingFractions, validate, type CourseInputs, type InterruptionResult,
} from "./engine";
import { dayHint, initialForm, intentOf, isPalliative, presetFields, readForm, type Form } from "./form";
import { fixed } from "./format";
import {
  addFractionsMethod, alternateDayWarning, bidMethod, CATEGORIES, delaySummary, doseMethod, LEAST_PREFERRED, LINAC_TRANSFER, palliativePlan,
  priorityAlert, restDayWarning, sabrPlan, type Intent, type Method,
} from "./guidance";
import { Holidays } from "./Holidays";
import { ASSUMED, PRESETS } from "./presets";
import { endDateRows, listOptions, signedPercent } from "./recovery-options";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Update = (patch: Partial<Form>) => void;
type Read = ReturnType<typeof readForm>;

/** How well K is supported. Always next to the result, and highlighted when K is assumed. */
function Evidence({ form }: { form: Form }) {
  const preset = PRESETS[form.site];
  const isSuggested = Number(form.kFactor.trim().replace(",", ".")) === preset.kFactor;
  const isAssumed = isSuggested && preset.evidence === ASSUMED;
  return (
    <div class={`notice evidence ${isAssumed ? "warn" : ""}`}>
      <p><b>K = {form.kFactor || "–"} Gy/day</b> · {form.site}</p>
      <p>{isSuggested
        ? <><b>Evidence for K:</b> {preset.evidence}</>
        : <><b>K entered by you.</b> Suggested value: {preset.kFactor} Gy/day ({preset.evidence})</>}</p>
    </div>
  );
}

const TONE = { error: "above", warning: "borderline", info: "none", success: "within" };

function Verdict({ form, read, errors, result }: {
  form: Form; read: Read; errors: string[]; result: InterruptionResult | null;
}) {
  const { inputs } = read;
  if (read.isOnlyDeliveredMissing) {
    return (
      <div class="verdict none">
        <h2>No result yet</h2>
        <p>Enter the number of fractions delivered before the gap to see the result.</p>
      </div>
    );
  }
  if (!inputs || !result) {
    return (
      <div class="verdict none">
        <h2>No result</h2>
        {errors.length > 0 ? errors.map((text) => <p key={text}>{text}</p>)
          : <p>Correct the fields marked in the form to see the result.</p>}
      </div>
    );
  }
  const intent = intentOf(form);
  const extension = result.ottExtension;
  const alert = priorityAlert(extension, form.category, intent);
  const tone = alert ? TONE[alert.kind] : intent === "sabr" ? "none" : "within";
  return (
    <div class={`verdict ${tone}`}>
      <p>Extension of overall treatment time</p>
      <p class="extension"><b>{extension}</b> {extension === 1 ? "day" : "days"}</p>
      {alert && <p><Rich text={alert.text} /></p>}
      <dl>
        <div><dt>Missed treatment days</dt><dd>{result.missedDays}</dd></div>
        <div><dt>Original end date</dt><dd>{formatDay(result.plannedEndDate)}</dd></div>
        <div><dt>If no action is taken</dt><dd>{formatDay(result.unchanged.endDate)}</dd></div>
        {intent !== "sabr" && (
          <div><dt>Tumour BED change</dt><dd>{fixed(result.unchanged.tumourBedDifference)} Gy</dd></div>
        )}
      </dl>
    </div>
  );
}

function Settings({ form, read, update }: { form: Form; read: Read; update: Update }) {
  const preset = PRESETS[form.site];
  const { fields } = read;
  const isEdited = form.category !== preset.category || fields.tumourAb.value !== preset.tumourAb
    || fields.kFactor.value !== preset.kFactor || fields.tDelay.value !== preset.tDelay;
  return (
    <section aria-label="Radiobiological settings">
      <h2>Radiobiological settings</h2>
      <div class="grid">
        <div class="field double">
          <label for="site">Treatment site / intent</label>
          <select id="site" value={form.site} onChange={(e) => update(presetFields(e.currentTarget.value))}>
            {Object.keys(PRESETS).map((name) => <option key={name}>{name}</option>)}
          </select>
          <p class="hint">Loads suggested values from the literature. You can edit all of them.</p>
        </div>
        <div class="field">
          <label for="category">RCR category</label>
          <select id="category" value={form.category} onChange={(e) => update({ category: Number(e.currentTarget.value) })}>
            {Object.entries(CATEGORIES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </div>
      </div>
      <div class="grid four">
        <Field id="tumour-ab" label="Tumour α/β" unit="Gy" value={form.tumourAb} error={fields.tumourAb.error}
          onChange={(tumourAb) => update({ tumourAb })} />
        <Field id="k-factor" label="K factor" unit="Gy/day" value={form.kFactor} error={fields.kFactor.error}
          onChange={(kFactor) => update({ kFactor })} />
        <Field id="t-delay" label="T_delay" unit="days" value={form.tDelay} error={fields.tDelay.error}
          onChange={(tDelay) => update({ tDelay })} />
        <Field id="normal-ab" label="Normal tissue α/β" unit="Gy" value={form.normalAb} error={fields.normalAb.error}
          onChange={(normalAb) => update({ normalAb })} />
      </div>
      {isEdited && (
        <p class="hint">
          <b>Edited:</b> these values differ from the suggested ones.{" "}
          <button type="button" class="link" onClick={() => update(presetFields(form.site))}>Use suggested values</button>
        </p>
      )}
      <details>
        <summary>Where these values come from</summary>
        <p><b>Evidence for K:</b> {preset.evidence}</p>
        <p>{preset.basis}</p>
        {preset.sources.length > 0 && (
          <ul>
            {preset.sources.map((s) => (
              <li key={s.url}><a href={s.url} target="_blank" rel="noopener">{s.label}</a></li>
            ))}
          </ul>
        )}
        <p class="hint">
          K is a BED loss per day. Publications often report it as dose in 2 Gy fractions (EQD2):
          K = EQD2 loss × (1 + 2 / (α/β)).
        </p>
      </details>
    </section>
  );
}

/** Where the first and last fraction dates come from, and what to check about them. */
function DatesNote({ form, read, update }: { form: Form; read: Read; update: Update }) {
  const { lastFraction, isLastCalculated, areBothEntered, isDeliveredMissing, isLastInFuture, mismatch } = read;
  const calculateFirst = () => update({ start: null });
  const calculateLast = () => update({ lastFraction: null });
  if (areBothEntered) {
    return (
      <>
        <p class="hint">
          Both dates entered by you.{" "}
          <button type="button" class="link" onClick={calculateFirst}>Calculate the first date</button>{" "}
          <button type="button" class="link" onClick={calculateLast}>Calculate the last date</button>
        </p>
        {mismatch !== 0 && (
          <p class="notice warn">
            {mismatch > 0
              ? `${mismatch} treatment day(s) between these dates have no fraction.`
              : `The fractions delivered need ${-mismatch} more treatment day(s) than there are between these dates.`}
            {" "}The dates you entered are used.
          </p>
        )}
      </>
    );
  }
  if (isLastCalculated) {
    return (
      <>
        <p class="hint">
          {isDeliveredMissing
            ? "The last fraction date is calculated once you enter the fractions delivered."
            : "Last fraction date calculated from the first one. If sessions were missed before this gap, enter the real date."}
          {" "}<button type="button" class="link" onClick={calculateFirst}>Calculate the first date instead</button>
        </p>
        {isLastInFuture && (
          <p class="notice warn">
            The calculated last fraction ({formatDay(lastFraction.value!)}) is later than today. Check the first date and
            the fractions delivered.
          </p>
        )}
      </>
    );
  }
  return (
    <p class="hint">
      {form.lastFraction === null
        && `Enter the first or the last fraction date, and the other one is calculated. Until then, the last one is ${formatDay(lastFraction.value!)}. `}
      {isDeliveredMissing ? "The first fraction date is calculated once you enter the fractions delivered."
        : form.alternateDays
        ? "The first fraction date shown is the latest possible one. The course may have started earlier, for example on a Tuesday instead of a Wednesday, so check it against the treatment record."
        : "First fraction date calculated from the last one. If sessions were missed before this gap, enter the real date."}
    </p>
  );
}

function CourseForm({ form, read, update }: { form: Form; read: Read; update: Update }) {
  const { fields, start, lastFraction, inputs, isDeliveredMissing, deliveredError } = read;
  const dose = fields.totalDose.value !== null && fields.totalFractions.value !== null
    ? fields.totalDose.value / fields.totalFractions.value : null;
  const toggleRestDay = (day: number, isRest: boolean) =>
    update({ restWeekdays: isRest ? [...form.restWeekdays, day] : form.restWeekdays.filter((d) => d !== day) });
  return (
    <>
      <section aria-label="Original prescription">
        <h2>Original prescription</h2>
        <div class="grid">
          <Field id="total-dose" label="Total prescribed dose" unit="Gy" value={form.totalDose}
            error={fields.totalDose.error} onChange={(totalDose) => update({ totalDose })}>
            <p class="hint">Dose per fraction: {dose === null ? "–" : `${fixed(dose)} Gy`}</p>
          </Field>
          <Field id="total-fractions" label="Total number of fractions" value={form.totalFractions}
            error={fields.totalFractions.error} onChange={(totalFractions) => update({ totalFractions })} />
          <div class="field">
            <label for="per-day">Prescribed fractions per day</label>
            <select id="per-day" value={form.alternateDays ? "alternate" : form.fractionsPerDay}
              onChange={({ currentTarget: { value } }) =>
                update({ fractionsPerDay: value === "2" ? 2 : 1, alternateDays: value === "alternate" })}>
              <option value="1">1 (once daily)</option>
              <option value="2">2 (twice daily, BID)</option>
              <option value="alternate">1 on alternate days</option>
            </select>
            {form.alternateDays && (
              <p class="hint">At least one free day between fractions. Rest days and holidays are skipped.</p>
            )}
          </div>
        </div>
        <div class="checks">
          <Check id="palliative" label="Palliative intent" checked={isPalliative(form)} disabled={form.category === 3}
            onChange={(palliative) => update({ palliative })} />
          <Check id="sabr" label="SABR / SRS treatment" checked={form.sabr} onChange={(sabr) => update({ sabr })} />
        </div>
      </section>

      <section aria-label="Interruption">
        <h2>Interruption</h2>
        <div class="grid four">
          <Field id="delivered" label="Fractions delivered" value={form.delivered} error={deliveredError}
            onChange={(delivered) => update({ delivered })}>
            {isDeliveredMissing && <p class="hint">Enter the fractions given before the gap.</p>}
          </Field>
          <Field id="last-fraction" type="date" label="Last fraction delivered" error={lastFraction.error}
            value={form.lastFraction ?? (lastFraction.value === null ? "" : toIso(lastFraction.value))}
            onChange={(value) => update({ lastFraction: value })}>
            <p class="hint">{dayHint(lastFraction.value)}</p>
          </Field>
          <Field id="restart" type="date" label="Expected restart" value={form.restart}
            error={fields.restart.error} onChange={(restart) => update({ restart })}>
            <p class="hint">{dayHint(fields.restart.value)}</p>
          </Field>
          <Field id="start" type="date" label="First fraction delivered" error={start.error}
            value={form.start ?? (start.value === null ? "" : toIso(start.value))}
            onChange={(value) => update({ start: value })}>
            <p class="hint">{dayHint(start.value)}</p>
          </Field>
        </div>
        <DatesNote form={form} read={read} update={update} />
        <Check id="weekends" label="Treat on rest days (weekends) after the gap" checked={form.treatOnRestDays}
          hint={form.alternateDays
            ? "Counts weekends as treatment days from the restart date, and keeps the free day between fractions."
            : "Uses every day from the restart date, including weekends, until the course is complete."}
          onChange={(treatOnRestDays) => update({ treatOnRestDays })} />
        <details>
          <summary>Standard machine rest days</summary>
          <div class="checks">
            {WEEKDAYS.map((name, day) => (
              <Check key={name} id={`rest-${day}`} label={name} checked={form.restWeekdays.includes(day)}
                onChange={(isRest) => toggleRestDay(day, isRest)} />
            ))}
          </div>
        </details>
        <div class="grid">
          <Holidays id="unplanned-holiday" planned={false} form={form} update={update}
            title="Holidays NOT included in the original plan"
            hint="Closed days that interrupt the prescribed schedule. They count as missed days (RCR Section 4.1.2)." />
          <Holidays id="planned-holiday" planned form={form} update={update}
            title="Holidays already included in the original plan"
            hint="Closed days the prescribed schedule already allowed for. They are not a delay." />
        </div>
        {inputs && <Notices messages={[...restDayWarning(inputs), ...alternateDayWarning(inputs)]} />}
      </section>
    </>
  );
}

/** One colour per option, the same in its card and in the tables. They identify the option, they do not rate it. */
const OPTION_COLORS = { W: "#14743a", B: "#0069a5", D: "#693cc3", A: "#b35300" };

function MethodCard({ letter, name, method, children }: {
  letter: keyof typeof OPTION_COLORS; name: string; method: Method; children?: preact.ComponentChildren;
}) {
  return (
    <article style={{ "--course": OPTION_COLORS[letter] }}>
      <h3><span class="badge">{letter}</span> {name}</h3>
      {method.title && <p>{method.title}</p>}
      {children}
      {method.deliver && <p class="deliver">{method.deliver}</p>}
      <Notices messages={method.messages} />
    </article>
  );
}

function EndDates({ inputs, result }: { inputs: CourseInputs; result: InterruptionResult }) {
  const rows = endDateRows(inputs, result);
  if (rows.length === 0) return null;
  return (
    <section aria-label="Possible end dates">
      <h2>Possible end dates</h2>
      <p>Original end date: <b>{formatDay(result.plannedEndDate)}</b></p>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Option</th><th scope="col">Treatment after the gap</th><th scope="col">Finishes</th>
              <th scope="col">vs plan</th><th scope="col">Tumour BED vs plan (Gy)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} style={row.letter ? { "--course": OPTION_COLORS[row.letter] } : undefined}>
                <th scope="row">{row.letter && <span class="badge">{row.letter}</span>} {row.name}</th>
                <td>{row.schedule}</td><td class="date"><b>{formatDay(row.endDate)}</b></td>
                <td>{row.delay}</td><td>{row.bed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="hint">
        The letters mark each end date on the calendar. A negative BED difference means the option does not fully recover the delay. Options that cannot be used here
        are explained below.
      </p>
    </section>
  );
}

function Compensation({ inputs, result, intent }: { inputs: CourseInputs; result: InterruptionResult; intent: Intent }) {
  if (intent === "palliative") {
    const plan = palliativePlan(inputs);
    return (
      <section aria-label="Compensation options">
        <h2>{plan.title}</h2>
        <p class="deliver">{plan.text}</p>
      </section>
    );
  }
  if (intent === "sabr") {
    return (
      <section aria-label="Compensation options">
        <h2>Compensation options</h2>
        <Notices messages={sabrPlan(inputs)} />
      </section>
    );
  }
  const added = addFractionsMethod(inputs, result);
  return (
    <>
      <EndDates inputs={inputs} result={result} />
      <section aria-label="Compensation options">
        <h2>Compensation options, in RCR order of preference</h2>
        <article style={{ "--course": OPTION_COLORS.W }}>
          <h3>{LINAC_TRANSFER.title}</h3>
          <p><Rich text={LINAC_TRANSFER.text} /></p>
        </article>
        <MethodCard letter="B" name="BID scheduling" method={bidMethod(inputs, result)} />
        <MethodCard letter="D" name="Exact dose adjustment" method={doseMethod(inputs, result)} />
        <MethodCard letter="A" name="Add fractions" method={added}>
          {added.title && (
            <>
              <p>{LEAST_PREFERRED}</p>
              <p>
                Original fractions pending: <b>{remainingFractions(inputs)}</b><br />
                Extra fractions to add: <b>+{added.extra}</b>
              </p>
            </>
          )}
        </MethodCard>
      </section>
    </>
  );
}

function BedTable({ inputs, result, intent }: { inputs: CourseInputs; result: InterruptionResult; intent: Intent }) {
  const rows = [
    { letter: null, name: "No compensation", ...result.unchanged },
    ...(intent === "radical" ? [{ letter: "D" as const, name: "Dose adjustment", ...result.doseAdjustment }] : []),
    ...(intent === "radical" && result.addedFractions ? [{ letter: "A" as const, name: "Add fractions", ...result.addedFractions }] : []),
  ];
  const { prescribedTumourBed: tumour, prescribedNormalBed: normal } = result;
  return (
    <section aria-label="Biologically effective dose">
      <h2>BED and EQD2 of the whole course</h2>
      <div class="scroll">
        <table class="doses">
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>Option</th><th scope="col" rowSpan={2}>T (days)</th>
              <th scope="colgroup" colSpan={3} class="group tissue tumour">Tumour <span>(α/β = {inputs.tumourAb} Gy)</span></th>
              <th scope="colgroup" colSpan={3} class="group tissue">Normal tissue <span>(α/β = {inputs.normalAb} Gy)</span></th>
            </tr>
            <tr>
              {["tumour", "normal"].map((tissue) => (
                <Fragment key={tissue}>
                  <th scope="col" class="group">BED (Gy)</th><th scope="col">EQD2 (Gy)</th><th scope="col">Change</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr class="prescribed">
              <th scope="row">
                <b>Prescribed</b>
                <span class="hint">{inputs.totalFractions} × {fixed(dosePerFraction(inputs))} Gy</span>
                <span class="hint">Ends {formatDay(result.plannedEndDate)}</span>
              </th>
              <td>{result.plannedOverallTime}</td>
              <td class="group">{fixed(tumour, 3)}</td><td>{fixed(eqd2(tumour, inputs.tumourAb))}</td><td>–</td>
              <td class="group">{fixed(normal, 3)}</td><td>{fixed(eqd2(normal, inputs.normalAb))}</td><td>–</td>
            </tr>
            {rows.map((row) => (
              <tr key={row.name} style={row.letter ? { "--course": OPTION_COLORS[row.letter] } : undefined}>
                <th scope="row">
                  {row.letter && <><span class="badge">{row.letter}</span>{" "}</>}<b>{row.name}</b>
                  <span class="hint">{row.fractions} × {fixed(row.dosePerFraction)} Gy after gap</span>
                  <span class="hint">Ends {formatDay(row.endDate)}</span>
                </th>
                <td>{row.overallTime}</td>
                <td class="group">{fixed(row.tumourBed, 3)}</td><td>{fixed(eqd2(row.tumourBed, inputs.tumourAb))}</td>
                <td><b>{signedPercent(row.tumourBed, tumour)}</b></td>
                <td class="group">{fixed(row.normalBed, 3)}</td><td>{fixed(eqd2(row.normalBed, inputs.normalAb))}</td>
                <td><b>{signedPercent(row.normalBed, normal)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="hint">
        Tumour repopulation: K = {inputs.kFactor} Gy/day, T_delay = {inputs.tDelay} days.
      </p>
      <p class="hint">
        EQD2 = BED / (1 + 2 / (α/β)). Tumour values include the loss from repopulation. Change is the difference
        from the prescription in %, and is the same for BED and EQD2.
      </p>
      <p class="hint">
        Before the gap: {inputs.deliveredFractions} × {fixed(dosePerFraction(inputs))} Gy, tumour
        BED {fixed(result.deliveredTumourBed, 3)} Gy (before repopulation) and normal tissue
        BED {fixed(result.deliveredNormalBed, 3)} Gy. Normal tissue BED remaining from the
        prescription: {fixed(result.prescribedNormalBed - result.deliveredNormalBed, 3)} Gy.
      </p>
    </section>
  );
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function AuditRecord({ form, read, inputs, result, intent }: {
  form: Form; read: Read; inputs: CourseInputs; result: InterruptionResult; intent: Intent;
}) {
  const record = buildAuditRecord({
    inputs, result, intent, site: form.site, category: form.category, isStartEntered: form.start !== null,
    isLastCalculated: read.isLastCalculated, today: today(),
  });
  return (
    <section aria-label="Audit record">
      <h2>Audit record</h2>
      <p class="hint">
        All the parameters, dates and options of this calculation, with the governance checklist of RCR Section 7. The
        file is created in your browser. Complete the case reference before filing.
      </p>
      <p><button type="button" class="primary" onClick={() => download(record, AUDIT_FILE_NAME)}>Download audit record (TXT)</button></p>
      <details>
        <summary>See the record</summary>
        <pre class="scroll">{record}</pre>
      </details>
    </section>
  );
}

export function App() {
  const [form, setForm] = useState<Form>(() => initialForm());
  const update: Update = (patch) => setForm((f) => ({ ...f, ...patch }));
  const read = useMemo(() => readForm(form), [form]);
  const { inputs } = read;
  const errors = useMemo(() => (inputs ? validate(inputs) : []), [inputs]);
  const result = useMemo(() => (inputs && errors.length === 0 ? calculate(inputs) : null), [inputs, errors]);
  const intent = intentOf(form);
  // Palliative and SABR courses have no calculated recovery options.
  const options = useMemo(() => (inputs && result && intent === "radical" ? listOptions(inputs, result) : []),
    [inputs, result, intent]);

  return (
    <>
      <header>
        <h1>RadResume</h1>
        <p>Radiotherapy interruptions and dose compensation</p>
        <p class="sister">
          Re-irradiation or comparing schedules? <a href={RADCOMP_URL} target="_blank" rel="noopener">Open RadComp</a>
        </p>
        <nav>
          <a class="button" href={GUIDELINE_URL} target="_blank" rel="noopener">RCR guideline</a>
        </nav>
      </header>

      <main>
        <p class="intro">
          Calculates the dose compensation required when a radiotherapy course is interrupted by machine breakdown,
          patient illness or any unplanned event, based on RCR guidelines for the management of unscheduled treatment
          interruptions, Fourth edition (2019).
        </p>
        <Settings form={form} read={read} update={update} />
        <CourseForm form={form} read={read} update={update} />
        <aside>
          <div aria-live="polite"><Verdict form={form} read={read} errors={errors} result={result} /></div>
          {intent !== "sabr" && <Evidence form={form} />}
        </aside>
        {inputs && <Calendar inputs={inputs} result={result} options={options} />}
        {inputs && result && (
          <>
            <section aria-label="Delay"><Notices messages={delaySummary(inputs, result)} /></section>
            <Compensation inputs={inputs} result={result} intent={intent} />
            {intent !== "sabr" && <BedTable inputs={inputs} result={result} intent={intent} />}
            <AuditRecord form={form} read={read} inputs={inputs} result={result} intent={intent} />
          </>
        )}
      </main>

      <footer>
        <p>
          <b>Notice:</b> This software is intended for <b>educational and research purposes only</b>. It is not a
          medical device and has not been cleared by any regulatory body (FDA, CE, etc.) for clinical use.
        </p>
        <p>
          <b>Responsibility:</b> The user assumes all responsibility for the interpretation and clinical application of
          the results provided by this tool.
        </p>
        <p>
          <b>Verification:</b> Calculations must be independently verified by a certified Medical Physicist or Radiation
          Oncologist before any clinical decision.
        </p>
        <p>
          <b>Schedule:</b> Any change to fractionation or dose schedule must be authorised and justified by the
          prescribing practitioner, in accordance with IR(ME)R 2017 (RCR Section 7.2).
        </p>
        <p>
          <b>Liability:</b> The developers of RadResume shall not be held liable for any damages, clinical errors, or
          consequences arising from the use or misuse of this software.
        </p>
        <p><i>By using this application, you acknowledge and agree to these terms.</i></p>
        <p>
          All calculations run in your browser. The cases you enter are not sent or stored anywhere. Visits are
          counted with Google Analytics. Developed by{" "}
          <a href="https://www.linkedin.com/in/lfparedes1/" target="_blank" rel="noopener">Luis Fernando Paredes</a>,
          clinical medical physicist. <a href={REPOSITORY_URL} target="_blank" rel="noopener">Source code</a>
        </p>
      </footer>
    </>
  );
}
