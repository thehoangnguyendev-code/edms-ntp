# Public URL regression evidence

- `verify_migration.py`: uses the existing local `eqms-postgres` container, clones
  **schema only** into a uniquely named disposable DB, exercises V890, and drops
  only that disposable DB. It works before/after the real V890 rollout. Run from
  any directory with Python. It never writes to the source database.
- `migration_results.json`: actual PostgreSQL results.
- `browser_fixture`: real production router adapter with tiny fixture screens.
  HTTP lookup/record responses are mocked by Playwright; these are not tests of
  domain authorization.
- To reproduce the Chrome fixture, start Vite from project root:
  `node eqms/node_modules/vite/bin/vite.js --config eqms-backend/docs/validation/evidence/public_urls_2026_11_29/browser_fixture/config.mjs --host 127.0.0.1 --port 4188 --strictPort`.
  Run `node .../check-browser.cjs` with Playwright available (or set
  `PLAYWRIGHT_MODULE` to its installed module path). No dependency installation is
  performed by the script. `browser_results.json` records desktop/tablet/mobile.
- `runtime_results.json`: real backend HTTP checks, observed Flyway migration,
  checksum agreement and the read-only signed-in Chrome observation.
- No passwords, credentials, cookies, auth tokens, domain payloads or user-record
  data dumps are saved. The live browser evidence records only the document
  number/address and confirmation that the normal view loaded.
