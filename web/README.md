# RadResume web app

<https://radresume.pages.dev/>

RadResume as a static web app: TypeScript, Preact and Vite. All calculations run in the browser. For educational and research use only; not a medical device.

The Streamlit app in the repository root is the reference until this version is validated.

## Run

```bash
cd web
npm install
npm run dev      # local server
npm test         # tests
npm run build    # production files in web/dist
```

## Agreement with the Python version

`scripts/export_reference.py` exports data and results from the Python code, and the web tests compare against them:

- `src/data/presets.json`: suggested parameters, evidence and sources, taken from `presets.py`. Do not edit it by hand.
- `src/data/presets-review.json`: date of the last literature review of those values, shown with the table on the page. Change it only after a real review, even if no value changes.
- `tests/fixtures/engine.json`: results of `engine.py` and `recovery_options.py` for the four worked examples of RCR Appendix B, calendar edge cases (weekends, holidays, new year, leap day, twice-daily courses) and 500 random cases.
- `tests/fixtures/calendar.json`: every day drawn by `calendar_view.py`, with its colours, labels and letters, and the key of the calendar.
- `tests/fixtures/app.json`: messages, tables and audit record of the Streamlit app for 100 cases, compared word by word (without emojis).

Courses on alternate days exist only in the website. `tests/alternate-days.test.ts` checks them against courses worked out by hand and against the once-daily engine with Tuesday and Thursday as rest days, which gives the same Monday, Wednesday, Friday course.

After changing the Python code, run this from the repository root and commit the result. GitHub Actions fails if the files are out of date.

```bash
python web/scripts/export_reference.py
```

## Deploy on Cloudflare Pages

The site is published at <https://radresume.pages.dev/> by the Cloudflare Pages project `radresume`, connected to this repository. Every push to `main` publishes it. Build settings of the project:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |

## Search engines and AI assistants

The calculator needs JavaScript, which many crawlers do not run. The build therefore writes the "About RadResume" section and the footer (`src/about.ts`) into `index.html` as plain HTML. Its table of suggested values comes from `src/data/presets.json`. The title, description, preview image and structured data are in `index.html`, and `public/` has `robots.txt` and `sitemap.xml`. If the address of the site changes, update it in those files and in `src/config.ts`.

## Security

`public/_headers` sets the security headers used by Cloudflare. The page can only load code from itself and Google Analytics, and can only connect to them, so adding any other external service requires adding its address there.

Visits to the published address are counted with Google Analytics (`ANALYTICS_ID` and `ANALYTICS_HOST` in `src/config.ts`). Previews, forks and local runs are not counted, and nothing entered in the form is sent. Everything in `web/` is public once published.
