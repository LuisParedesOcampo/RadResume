# RadResume web app

RadResume as a static web app: TypeScript, Preact and Vite. All calculations run in the browser. For educational and research use only; not a medical device.

Work in progress. The Streamlit app in the repository root is the reference until this version is validated. Still missing here: audit record.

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
- `tests/fixtures/engine.json`: results of `engine.py` and `recovery_options.py` for the four worked examples of RCR Appendix B, calendar edge cases (weekends, holidays, new year, leap day, twice-daily courses) and 500 random cases.
- `tests/fixtures/calendar.json`: every day drawn by `calendar_view.py`, with its colours, labels and letters, and the key of the calendar.
- `tests/fixtures/app.json`: messages and tables displayed by the Streamlit app for 100 cases, compared word by word (without emojis).

After changing the Python code, run this from the repository root and commit the result. GitHub Actions fails if the files are out of date.

```bash
python web/scripts/export_reference.py
```

## Security

`public/_headers` sets the security headers used by Cloudflare. The page can only load code from itself and only connect to itself, so nothing entered in the form can be sent elsewhere. Everything in `web/` is public once published.
