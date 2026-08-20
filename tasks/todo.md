# What If I Invested? — Build Checklist

Plan: /home/subash/.claude/plans/vectorized-riding-penguin.md

## Phase 0 — Scaffold & config
- [x] _routes.json (include "/", "/index.html", "/api/*" only)
- [x] wrangler.toml (pages_build_output_dir = ".", compatibility_date)
- [x] package.json (wrangler devDependency, "dev" script)

## Phase 1 — functions/_lib/quote.js
- [x] normalizeTicker / parseAmount / parseStartDate
- [x] fetchYahooChart — UA header required, query1→query2 retry, AbortController timeout
- [x] toSeries — null-adjclose filter, UTC date mapping
- [x] getSeries — Cache API, key excludes `amount`, TTL ~10-15 min
- [x] findStartPoint — nearest-on/after rule, firstTradeDate pre-IPO clamp
- [x] computeInvestment — pure, adjclose-based, defensive null re-check on asOf
- [x] decimateSeries — ~500 pts, preserve first/last
- [x] getQuote orchestrator + typed error codes

## Phase 2 — functions/api/quote.js
- [x] param parsing, error→status mapping, Cache-Control aligned with getSeries TTL

## Phase 3 — functions/_middleware.js
- [x] pathname guard ("/" and "/index.html" only)
- [x] getQuote(includeSeries:false) + HTMLRewriter title/og/twitter rewrite
- [x] pass-through-unchanged on any failure (enhancement-only, never breaks page load)

## Phase 4 — Static frontend
- [x] index.html: OG/Twitter placeholder tags present (prerequisite for Phase 3)
- [x] style.css: mobile-first
- [x] app.js: param detection, fetch, pushState, Chart.js render, share button, loading/error states
- [x] vendor/chart.umd.min.js
- [x] og-image.png (static branded 1200x630)
- [x] favicon.svg

## Phase 5 — Process artifacts
- [x] CHANGELOG.md entries for every file above
- [x] this file, kept checked as work proceeds

## Phase 6 — Local verification (no deploy)
- [x] wrangler pages dev . — smoke test starts clean
- [x] curl /api/quote happy path (AAPL/1000/2010-01-01)
- [x] curl /api/quote edge cases: bad ticker, pre-IPO (ARM/2010-01-01), weekend date, invalid amount, future date
- [x] curl / (no params) vs curl /?t=...&amt=...&d=... — diff og:title lines
- [x] curl /?t=ZZZZZ&amt=1000&d=2020-01-01 — confirmed 200 with DEFAULT og tags (bad-ticker-in-URL never breaks the page)
- [x] confirm _routes.json is honored locally (curled /style.css — served as text/css, untouched by the middleware)
- [x] assert asOfDate in a response is never the null-close bar's date (confirmed against a live null Yahoo bar — Aug 17 close was null, asOfDate correctly fell back to Aug 14)
- [x] manual browser check: mobile viewport (390x844), form → chart → share button — via a Playwright script (form submit, shared-link direct load, error path, all screenshotted)

## Review

Built and verified locally end-to-end; nothing deployed. Summary:

- All 4 core files (`functions/_lib/quote.js`, `functions/api/quote.js`,
  `functions/_middleware.js`, `index.html`+`app.js`+`style.css`) implemented per the
  approved plan.
- One real bug found and fixed during verification: Yahoo returns its not-found body
  under HTTP 404, not 200 as originally assumed — see CHANGELOG.md and
  `tasks/lessons.md` for the fix and the generalized lesson.
- Verified via live browser (Playwright, mobile viewport): form submission → result
  card + Chart.js growth chart → share-link copy → back button clears URL; a shared
  link opened directly renders the correct result; a bad-ticker submission shows a
  friendly error, not a broken page.
- Verified via curl: happy path, bad ticker (404), pre-IPO ticker clamped to first
  trade date, weekend date rolled to next trading day, invalid amount rejected before
  any network call, future date rejected, OG/Twitter tags differ correctly between the
  calculator view and a shared-link view, and a bad ticker in the URL still serves a
  200 page with default (not broken) tags.
- Deliberately out of scope for v1 (documented, not silently missing): Stooq fallback
  (its CSV endpoint is now behind a bot challenge, not just missing CORS headers),
  dynamic per-result OG *images* (title/description are dynamic; the image stays a
  static branded card), deployment to production. Non-US/FX tickers (specifically
  Indian NSE/BSE symbols) were out of scope for v1 but added 2026-08-19 — see below.
- Nothing left open from the approved plan. Next step, if wanted, is a deploy decision
  (Cloudflare Pages account, custom domain, and swapping the placeholder `/og-image.png`
  absolute-URL assumption for the real production domain).

## Phase 7 — Deployed (2026-08-18)

- [x] Cloudflare API token created and authenticated (see tasks/lessons.md for the
      account-permission and account_id gotchas hit along the way)
- [x] `wrangler pages project create whatifcalc`
- [x] `wrangler pages deploy .` — live at https://whatifcalc.pages.dev
- [x] Full verification suite re-run against the live URL (API happy/error paths, OG
      tag injection default vs. dynamic vs. bad-ticker-in-URL, static asset bypass,
      Playwright browser pass) — all identical to local behavior

**Live URL**: https://whatifcalc.pages.dev

**Known follow-ups, not yet done**: no custom domain attached (using the default
`*.pages.dev` URL per your choice); the Cloudflare API token used for this deploy is
sitting in this conversation's transcript since this environment couldn't do OAuth
login or use a hidden-input prompt — worth rotating it in the dashboard if that's a
concern.

## Phase 8 — Indian ticker symbol support (2026-08-19)

- [x] `functions/_lib/quote.js`: raise `TICKER_RE` max length 10 → 20 (many NSE
      symbols exceed 10 chars once `.NS` is included, e.g. `HINDUNILVR.NS`)
- [x] `app.js`: `formatUsd` → currency-aware `formatCurrency` (USD/INR locale map),
      threaded through `renderResult` and `renderChart` (headline, value, return,
      chart y-axis ticks, chart tooltip)
- [x] `functions/_middleware.js`: same currency-aware formatter for OG/Twitter
      title+description, using `result.data.currency` instead of a hardcoded `$`
- [x] `index.html`: ticker placeholder hints `.NS` format; amount label no longer
      claims a fixed "(USD)" currency
- [x] Verified locally (`wrangler pages dev .`): `RELIANCE.NS` and `HINDUNILVR.NS`
      (previously `INVALID_TICKER` under the old cap) both return `200` with
      `currency: "INR"`; `AAPL` unchanged; 21-char ticker still rejected
- [x] Verified in-browser via Playwright (mobile viewport): `₹` renders correctly in
      headline/value/return/chart for Indian tickers, `$` unchanged for US tickers,
      no console errors
- [x] CHANGELOG.md entry added

No FX conversion — `amount` is entered/interpreted in the ticker's own currency
(unchanged calculator semantics). No company-name-to-ticker search/autocomplete —
out of scope, ticker symbol input only.

- [x] Deployed to production: `wrangler pages deploy .` → live at
      https://whatifcalc.pages.dev, re-verified against the live URL (see
      CHANGELOG.md 2026-08-19 "Deployed to Cloudflare Pages" entry)

## Phase 9 — Bare NSE/BSE ticker resolution (2026-08-19)

User clarified they want to type tickers exactly as NSE/BSE list them (`RELIANCE`,
`TCS`, `SBIN`), not Yahoo's `.NS`/`.BO` suffix convention.

- [x] `functions/_lib/quote.js`: `TICKER_RE` widened to allow `&` (real symbols like
      `M&M` need it)
- [x] `functions/_lib/quote.js`: new `resolveSeries()` — bare (no-dot) ticker that
      fails direct lookup retries as `.NS` then `.BO` before giving up; `getQuote`
      now echoes the resolved ticker (e.g. `RELIANCE` → `RELIANCE.NS`) in the response
- [x] `index.html`: placeholder updated to `AAPL, RELIANCE, TCS`
- [x] Verified via curl, locally and against production: `RELIANCE`/`TCS`/`SBIN`
      (bare) → resolve to `.NS`, `INR`; `M&M` (bare) → resolves, tests widened regex;
      `INFY` (real NYSE ADR) → stays bare, `USD`, confirming the fallback doesn't
      override an already-valid direct match; `ZZZZZ` → still `TICKER_NOT_FOUND`;
      `AAPL`, `RELIANCE.NS` → unaffected
- [ ] Browser-level (Playwright) verification not completed for this specific
      change — blocked by repeated Chromium crashes in this sandbox unrelated to the
      app (crashed even on plain page loads with no ticker involved). Backend logic
      is exhaustively curl-verified; the frontend rendering path (`data.ticker`/
      `data.currency` → headline/chart) was already confirmed working in the browser
      for the prior change and is unchanged here. Worth a manual spot-check in a real
      browser when convenient.
- [x] CHANGELOG.md entry added
- [x] Deployed to production, re-verified against https://whatifcalc.pages.dev
