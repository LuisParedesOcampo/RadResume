/**
 * Text about RadResume that is written into index.html when the site is built, so that search
 * engines and AI assistants can read it without running the calculator. It is also shown to
 * visitors, below the calculator. The table comes from the same presets the calculator uses.
 */
import { GUIDELINE_URL, REPOSITORY_URL } from "./config";
import { LAST_REVIEWED, PRESETS } from "./presets";

const escape = (text: string | number) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const link = (url: string, text: string) => `<a href="${escape(url)}" target="_blank" rel="noopener">${escape(text)}</a>`;
const question = (title: string, body: string) =>
  `<details>\n<summary><h3>${title}</h3></summary>\n${body.trim()}\n</details>`;

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The custom entry of the calculator is only a starting point, not values for a site. */
const CUSTOM = "Custom Configuration";
const presetRows = () => Object.entries(PRESETS).filter(([site]) => site !== CUSTOM).map(([site, p]) =>
  `<tr><th scope="row">${escape(site)}</th><td>${p.category}</td><td>${p.tumourAb}</td><td>${p.kFactor}</td>`
  + `<td>${p.tDelay}</td><td>${escape(p.evidence)}</td>`
  + `<td>${p.sources.map((s) => link(s.url, s.label)).join("; ") || "–"}</td></tr>`).join("\n");

export const aboutHtml = () => `
<section id="about" aria-labelledby="about-title">
<h2 id="about-title">About RadResume</h2>
<p>RadResume is a free online calculator for medical physicists and radiation oncologists. When a radiotherapy course is
interrupted and fractions are missed, it calculates the extension of the overall treatment time, the loss of tumour BED
from repopulation, and the options to compensate for the gap. It follows the Royal College of Radiologists (RCR)
${link(GUIDELINE_URL, "guidelines for the management of unscheduled treatment interruptions, fourth edition (2019)")}.</p>
${question("How is the effect of a treatment interruption calculated?", `
<p>With the biologically effective dose (BED) and a repopulation term, as in Appendix B of the RCR guideline. For n
fractions of dose d and an overall treatment time T:</p>
<p class="formula">BED = n × d × (1 + d / (α/β)) − K × (T − T_delay)</p>
<p>K is the BED lost per day to tumour repopulation, and T_delay is the day on which repopulation starts. The K term
only applies when T is longer than T_delay, and it is not used for normal tissue. T is counted in days from the
first to the last fraction.</p>
<p>For example, 70 Gy in 35 daily fractions starting on a Monday takes 46 days. With α/β = 10 Gy, K = 0.9 Gy/day and
T_delay = 28 days, the tumour BED is 67.8 Gy. If the course finishes 7 days late, the tumour BED falls by 6.3 Gy, to
61.5 Gy.</p>`)}
${question("What are the options to compensate for missed fractions?", `
<p>RadResume shows them in the RCR order of preference:</p>
<ol>
<li><b>Transfer to a matched linac, or treat on a rest day (weekend).</b> If the original end date is kept, the
prescription does not change.</li>
<li><b>Two fractions per day (BID)</b>, at least 6 hours apart. Not recommended above 2.2 Gy per fraction.</li>
<li><b>Higher dose per fraction</b> in the remaining fractions.</li>
<li><b>Additional fractions.</b> The least preferred option, because it extends the overall treatment time.</li>
</ol>
<p>It compares the end date and the tumour BED of the options. For the dose adjustment and the added fractions, it also
shows the BED and EQD2 of normal tissue.</p>`)}
${question("What are the RCR patient categories?", `
<ul>
<li><b>Category 1.</b> Fast-growing tumours treated with radical intent. The overall treatment time must not be
prolonged by more than 2 days.</li>
<li><b>Category 2.</b> Slower-growing tumours treated with radical intent. A prolongation of more than 2 days is
not advised. 5 days may not always be harmful, but no safe limit has been established.</li>
<li><b>Category 3.</b> Palliative intent. Compensation may be needed, particularly for interruptions of more than 7 days.</li>
</ul>`)}
${question("Which K, T_delay and α/β values does it suggest?", `
<p>These are starting values, not recommendations, and all of them can be edited. The RCR guideline only gives K and
T_delay for head and neck. The last columns show how well each K is supported and its sources.</p>
<p><b>Last literature review:</b> <time datetime="${LAST_REVIEWED}">${longDate(LAST_REVIEWED)}</time>. The published
evidence for these values is reviewed every month.</p>
<div class="scroll"><table class="presets">
<thead><tr><th scope="col">Treatment site</th><th scope="col">RCR category</th><th scope="col">Tumour α/β (Gy)</th>
<th scope="col">K (Gy/day, BED)</th><th scope="col">T_delay (days)</th><th scope="col">Evidence for K</th>
<th scope="col">Sources</th></tr></thead>
<tbody>
${presetRows()}
</tbody></table></div>`)}
${question("Does it work for SABR, twice-daily or alternate-day treatments?", `
<p>It calculates once-daily, twice-daily (BID) and alternate-day courses, with rest days and holidays. For SABR and
SRS it shows the delay but does not propose a dose change, because there are not enough clinical data (RCR Section 5.5).</p>`)}
${question("Can I save or file the result?", `
<p>Yes. Each calculation can be downloaded as a text audit record with its parameters, dates and options. All
calculations run in your browser, and the cases you enter are not sent or stored anywhere.</p>`)}
${question("Is it free? Can I use it for clinical decisions?", `
<p>RadResume is free, needs no account, and its ${link(REPOSITORY_URL, "source code")} is public. It is for educational
and research use only and is not a medical device. A certified Medical Physicist or Radiation Oncologist must
independently verify any result before a clinical decision.</p>`)}
</section>
<footer>
<p><b>Notice:</b> This software is intended for <b>educational and research purposes only</b>. It is not a
medical device and has not been cleared by any regulatory body (FDA, CE, etc.) for clinical use.</p>
<p><b>Responsibility:</b> The user assumes all responsibility for the interpretation and clinical application of
the results provided by this tool.</p>
<p><b>Verification:</b> Calculations must be independently verified by a certified Medical Physicist or Radiation
Oncologist before any clinical decision.</p>
<p><b>Schedule:</b> Any change to fractionation or dose schedule must be authorised and justified by the
prescribing practitioner, in accordance with IR(ME)R 2017 (RCR Section 7.2).</p>
<p><b>Liability:</b> The developers of RadResume shall not be held liable for any damages, clinical errors, or
consequences arising from the use or misuse of this software.</p>
<p><i>By using this application, you acknowledge and agree to these terms.</i></p>
<p>All calculations run in your browser. The cases you enter are not sent or stored anywhere. Visits are
counted with Google Analytics. Developed by ${link("https://www.linkedin.com/in/lfparedes1/", "Luis Fernando Paredes")},
clinical medical physicist. ${link(REPOSITORY_URL, "Source code")}</p>
</footer>`;
