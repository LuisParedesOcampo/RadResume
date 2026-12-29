import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { aboutHtml } from "../src/about";
import { ANALYTICS_HOST } from "../src/config";
import { calculate } from "../src/engine";
import { LAST_REVIEWED, PRESETS } from "../src/presets";
import { day } from "./helpers";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the worked example matches the engine", () => {
  // 20 fractions from Monday 5 January 2026, then one week without treatment
  const result = calculate({
    totalDose: 70, totalFractions: 35, deliveredFractions: 20, startDate: day("2026-01-05"),
    lastFractionDate: day("2026-01-30"), restartDate: day("2026-02-09"), tumourAb: 10, kFactor: 0.9, tDelay: 28,
    normalAb: 3, restWeekdays: new Set([5, 6]), plannedHolidays: new Set(), unplannedHolidays: new Set(),
    treatOnRestDays: false, fractionsPerDay: 1, alternateDays: false,
  });
  expect(result.plannedOverallTime).toBe(46);
  expect(result.ottExtension).toBe(7);
  expect(result.prescribedTumourBed).toBeCloseTo(67.8);
  expect(result.unchanged.tumourBedDifference).toBeCloseTo(-6.3);
  expect(result.unchanged.tumourBed).toBeCloseTo(61.5);
});

test("every suggested site is listed, without the custom entry", () => {
  expect(aboutHtml().match(/<tr><th scope="row">/g)).toHaveLength(Object.keys(PRESETS).length - 1);
});

test("the table shows the date of the last literature review", () => {
  expect(new Date(`${LAST_REVIEWED}T00:00:00Z`).toISOString().slice(0, 10)).toBe(LAST_REVIEWED);
  const [, shown] = aboutHtml().match(new RegExp(`<time datetime="${LAST_REVIEWED}">(.*?)</time>`))!;
  expect(shown).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
});

test("the page has the place for the text, and one public address everywhere", () => {
  const url = `https://${ANALYTICS_HOST}/`;
  const html = read("index.html");
  expect(html).toMatch(/<!-- about:.*?-->/);
  expect(html).toContain(`<link rel="canonical" href="${url}" />`);
  expect(JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]).url).toBe(url);
  expect(read("public/sitemap.xml")).toContain(`<loc>${url}</loc>`);
  expect(read("public/robots.txt")).toContain(`Sitemap: ${url}sitemap.xml`);
});
