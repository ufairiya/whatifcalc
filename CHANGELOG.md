# Changelog

All changes to this project are logged here per the project's change-log convention:
added code, changed code (with the original file's line number), and deleted code
(with the original file's line number).

## 2026-08-18 — Initial build

### /home/subash/whatifcalc/_routes.json (new file, 5 lines)
+ Full file created. Scopes Cloudflare Pages Functions invocation to `/`, `/index.html`,
  and `/api/*` — every other asset is served as a static file with zero Worker invocation.

### /home/subash/whatifcalc/wrangler.toml (new file, 3 lines)
+ Full file created. `pages_build_output_dir = "."`, `compatibility_date = "2026-08-18"`.

### /home/subash/whatifcalc/package.json (new file, 11 lines)
+ Full file created. `wrangler` devDependency, `dev` script running `wrangler pages dev .`.

### /home/subash/whatifcalc/functions/_lib/quote.js (new file, ~260 lines)
+ Full file created. Shared fetch + validate + compute module used by both
  `functions/api/quote.js` and `functions/_middleware.js`. Exports:
  `normalizeTicker`, `parseAmount`, `parseStartDate`, `fetchYahooChart`, `toSeries`,
  `getSeries`, `findStartPoint`, `computeInvestment`, `decimateSeries`, `getQuote`.
  Sets a browser `User-Agent` header on every Yahoo Finance request (required — Yahoo
  returns 429 on any request without one, verified live) and retries `query2` after
  `query1` fails. Uses `adjclose` (dividend- and split-adjusted) as the return-driving
  field, not `close`. No Stooq fallback — Stooq's CSV endpoint is behind a JS/SHA-256
  proof-of-work bot challenge, not just missing CORS headers (verified live), so it was
  deliberately excluded rather than silently mishandled.

### /home/subash/whatifcalc/functions/api/quote.js (new file, ~26 lines)
+ Full file created. `GET /api/quote?t=&amt=&d=` — thin HTTP wrapper around `getQuote`,
  maps error codes to HTTP status (400 validation, 404 not-found, 503 upstream-down),
  `Cache-Control: public, max-age=300`.

### /home/subash/whatifcalc/functions/_middleware.js (new file, ~65 lines)
+ Full file created. Intercepts `/` and `/index.html`. When `t`/`amt`/`d` query params
  are present, computes the result server-side and uses `HTMLRewriter` to rewrite the
  existing `<title>`, `og:title`, `og:description`, `twitter:title`, `twitter:description`
  tags with the real result, so shared links render a personalized preview for crawlers
  (which never execute JS). Enhancement-only: any compute failure passes the original
  shell through unmodified so the page can never break.

### /home/subash/whatifcalc/index.html (new file, ~75 lines)
+ Full file created. Single canonical document serving both the interactive calculator
  and shareable results. `<head>` ships all OG/Twitter tags with generic default content
  (a prerequisite for `_middleware.js`'s `HTMLRewriter` — it can only rewrite tags that
  already exist, not insert new ones). Body has four states toggled by `app.js`: the
  input form, a loading state, the result view (headline, big value, return, chart,
  share button), and an error state.

### /home/subash/whatifcalc/style.css (new file, ~200 lines)
+ Full file created. Mobile-first, no framework, dark theme with a green accent, single
  centered card layout, footer branding anchored to the bottom of the viewport.

### /home/subash/whatifcalc/app.js (new file, ~215 lines)
+ Full file created. Client logic: reads `t`/`amt`/`d` from `location.search` on load to
  render a shared-link result directly; on form submit, validates client-side, calls
  `/api/quote`, `history.pushState`s the query string onto `/` so the address bar becomes
  the shareable URL, and renders the result card + Chart.js line chart. Share button
  copies the current URL via `navigator.clipboard` with an `execCommand` fallback.

### /home/subash/whatifcalc/vendor/chart.umd.min.js (new file, vendored)
+ Chart.js 4.4.4 UMD build, vendored from `cdn.jsdelivr.net/npm/chart.js@4.4.4` so the
  app has no third-party runtime dependency and `wrangler pages dev` works offline.

### /home/subash/whatifcalc/favicon.svg (new file, 4 lines)
+ Full file created. Simple dark rounded-square mark with a green upward line chart glyph.

### /home/subash/whatifcalc/og-image.png (new file, 1200x630 PNG)
+ Static branded share-card image (dark gradient background, upward chart line, title,
  and `whatifcalc` wordmark), rendered from a source SVG via ImageMagick. Used as the
  default `og:image`/`twitter:image` for v1 — dynamic per-result OG images are an
  explicit v2 idea, not built now.

### /home/subash/whatifcalc/tasks/todo.md (new file)
+ Build checklist mirroring the approved plan's phases.

### /home/subash/whatifcalc/tasks/lessons.md (new file)
+ Started empty; will be updated after any correction from the user, per the
  self-improvement-loop convention.

## 2026-08-18 — Fix: unknown ticker misclassified as UPSTREAM_UNAVAILABLE

Found during local verification (`wrangler pages dev`): a syntactically valid but
nonexistent ticker (`ZZZZZ`) returned `UPSTREAM_UNAVAILABLE` (503) instead of
`TICKER_NOT_FOUND` (404). Root cause: Yahoo Finance returns its `chart.result: null`
"not found" body under HTTP 404, not HTTP 200 as originally assumed and coded — so
`fetchYahooChart` was rejecting the response as a host failure before ever parsing the
body that actually explained why.

### functions/_lib/quote.js (lines 65-68)
- Removed:
  ```
  if (!res.ok) {
    lastError = new Error(`${host} responded ${res.status}`);
    continue;
  }
  ```
+ Added:
  ```
  // Yahoo returns an unknown ticker's `chart.result: null` body under HTTP 404, not 200
  // (verified live) — so the body must be parsed before deciding this host "failed".
  // A non-429/404/200 status (5xx etc.) has no useful body and is a real host failure.
  if (!res.ok && res.status !== 404) {
    lastError = new Error(`${host} responded ${res.status}`);
    continue;
  }
  ```

Also removed the now-inaccurate comment above the `json.chart.result` null-check
(previously claimed the not-found shape was "HTTP 200 with chart.result === null" —
that was wrong; the real trigger for parsing is now the corrected status guard above it).

### /home/subash/whatifcalc/.gitignore (new file, 2 lines)
+ Full file created. Excludes `node_modules/` and `.wrangler/` (local dev cache/state
  generated by running `wrangler pages dev`, not a project deliverable).

## 2026-08-18 — Deployed to Cloudflare Pages

Live at https://whatifcalc.pages.dev (project name `whatifcalc`, account
`008d3300cfa3e14010b609bbc655f2ce`), deployed via `wrangler pages deploy .`. Verified
against the live URL: happy-path API, not-found ticker (404, not misclassified),
default vs. dynamic OG tag injection, bad-ticker-in-URL still serving a 200 page with
default tags, static assets bypassing the Function (`style.css`, `og-image.png`,
`vendor/chart.umd.min.js` all served directly), and a full Playwright browser pass
(form submit, chart render, share-link copy, direct shared-link load, error state) —
all identical to local behavior.

### /home/subash/whatifcalc/wrangler.toml (line 4, added then removed)
+ Briefly added: `account_id = "008d3300cfa3e14010b609bbc655f2ce"`
- Removed same line — Cloudflare Pages config validation rejects `account_id` in
  `wrangler.toml` (that key is Workers-only); the account is instead resolved via the
  `CLOUDFLARE_ACCOUNT_ID` environment variable at deploy time. File is unchanged from
  its original 3 lines.

## 2026-08-19 — Add Indian ticker symbol support (NSE/BSE)

v1 explicitly scoped out non-US/FX tickers (see `tasks/todo.md` Review section,
2026-08-18). Two bugs blocked Indian tickers (`.NS`/`.BO` suffixes): a 10-character
ticker length cap rejected many real NSE symbols once the suffix is included (e.g.
`HINDUNILVR.NS`, `BAJAJFINSV.NS`, `ULTRACEMCO.NS` — all 13 chars), and every currency
value was hardcoded to display as USD regardless of what Yahoo actually returned in
`meta.currency`. No FX conversion added — `amount` is still interpreted in the
ticker's own currency, matching the existing `shares = amount / startPrice` math.

### functions/_lib/quote.js (line 4)
- Removed:
  ```
  const TICKER_RE = /^[A-Z0-9.\-]{1,10}$/;
  ```
+ Added:
  ```
  const TICKER_RE = /^[A-Z0-9.\-]{1,20}$/;
  ```

### app.js (lines 44-46)
- Removed:
  ```
  function formatUsd(n, opts) {
    return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, ...opts });
  }
  ```
+ Added:
  ```
  const CURRENCY_LOCALES = { USD: "en-US", INR: "en-IN" };

  function formatCurrency(n, currency, opts) {
    const locale = CURRENCY_LOCALES[currency] || "en-US";
    return n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0, ...opts });
  }
  ```

### app.js (renderResult, originally lines 58-66)
- Removed:
  ```
  document.getElementById("result-headline").textContent =
    `${formatUsd(data.amount)} invested in ${data.ticker} on ${data.usedStartDate} is worth today`;
  document.getElementById("result-current-value").textContent = formatUsd(data.currentValue, {
    maximumFractionDigits: 2,
  });

  const returnEl = document.getElementById("result-return");
  returnEl.textContent = `${sign}${formatUsd(data.dollarReturn, { maximumFractionDigits: 0 })} (${sign}${data.pctReturn.toFixed(1)}%)`;
  ```
+ Added:
  ```
  document.getElementById("result-headline").textContent =
    `${formatCurrency(data.amount, data.currency)} invested in ${data.ticker} on ${data.usedStartDate} is worth today`;
  document.getElementById("result-current-value").textContent = formatCurrency(data.currentValue, data.currency, {
    maximumFractionDigits: 2,
  });

  const returnEl = document.getElementById("result-return");
  returnEl.textContent = `${sign}${formatCurrency(data.dollarReturn, data.currency, { maximumFractionDigits: 0 })} (${sign}${data.pctReturn.toFixed(1)}%)`;
  ```

### app.js (line 82, renderChart call)
- Removed: `renderChart(data.series);`
+ Added: `renderChart(data.series, data.currency);`

### app.js (line 89, renderChart signature)
- Removed: `function renderChart(series) {`
+ Added: `function renderChart(series, currency) {`

### app.js (line 118, chart y-axis ticks)
- Removed:
  ```
  ticks: { color: "#94a3b8", callback: (v) => formatUsd(v, { maximumFractionDigits: 0 }) },
  ```
+ Added:
  ```
  ticks: { color: "#94a3b8", callback: (v) => formatCurrency(v, currency, { maximumFractionDigits: 0 }) },
  ```

### app.js (line 127, chart tooltip label)
- Removed:
  ```
  label: (item) => formatUsd(item.parsed.y, { maximumFractionDigits: 2 }),
  ```
+ Added:
  ```
  label: (item) => formatCurrency(item.parsed.y, currency, { maximumFractionDigits: 2 }),
  ```

### functions/_middleware.js (lines 22-24)
- Removed:
  ```
  function formatUsd(n) {
    return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }
  ```
+ Added:
  ```
  const CURRENCY_LOCALES = { USD: "en-US", INR: "en-IN" };

  function formatCurrency(n, currency) {
    const locale = CURRENCY_LOCALES[currency] || "en-US";
    return n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0 });
  }
  ```

### functions/_middleware.js (lines 49-52)
- Removed:
  ```
  const { ticker, amount, currentValue, pctReturn, asOfDate } = result.data;
  const sign = pctReturn >= 0 ? "+" : "";
  const title = `$${formatUsd(amount)} in ${ticker} → $${formatUsd(currentValue)} (${sign}${pctReturn.toFixed(1)}%)`;
  const description = `See what $${formatUsd(amount)} invested in ${ticker} would be worth today. As of ${asOfDate}.`;
  ```
+ Added:
  ```
  const { ticker, amount, currentValue, pctReturn, asOfDate, currency } = result.data;
  const sign = pctReturn >= 0 ? "+" : "";
  const title = `${formatCurrency(amount, currency)} in ${ticker} → ${formatCurrency(currentValue, currency)} (${sign}${pctReturn.toFixed(1)}%)`;
  const description = `See what ${formatCurrency(amount, currency)} invested in ${ticker} would be worth today. As of ${asOfDate}.`;
  ```

### index.html (line 37)
- Removed:
  ```
  <input id="ticker" name="ticker" type="text" placeholder="AAPL" autocomplete="off" autocapitalize="characters" required>
  ```
+ Added:
  ```
  <input id="ticker" name="ticker" type="text" placeholder="AAPL or RELIANCE.NS" autocomplete="off" autocapitalize="characters" required>
  ```

### index.html (line 39)
- Removed: `<label for="amount">Investment amount (USD)</label>`
+ Added: `<label for="amount">Investment amount</label>`

Verified locally via `wrangler pages dev .`: `RELIANCE.NS` and `HINDUNILVR.NS`
(13 chars, previously rejected as `INVALID_TICKER` under the old 10-char cap) both
return `200` with `"currency":"INR"`; `AAPL` unchanged (`"currency":"USD"`); a
21-character ticker is still correctly rejected. Confirmed via Playwright (mobile
viewport) that the result headline/value/return and the Chart.js axis/tooltip all
render `₹` for Indian tickers and `$` for US tickers, with no console errors, and
that the shared-link OG `<title>` also reflects the correct currency symbol.

## 2026-08-19 — Deployed to Cloudflare Pages

Deployed via `wrangler pages deploy . --project-name=whatifcalc`, live at
https://whatifcalc.pages.dev (project `whatifcalc`, account
`008d3300cfa3e14010b609bbc655f2ce`). Auth hit the same account-list permission gap
documented above ("Cloudflare API tokens for wrangler need Account Settings:Read...")
— worked around by supplying `CLOUDFLARE_ACCOUNT_ID` directly rather than fixing the
token's scopes, per that lesson's recommended path (b).

Re-verified against the live URL: `RELIANCE.NS` and `HINDUNILVR.NS` both return
`currency: "INR"`, `AAPL` unchanged at `currency: "USD"`, and the shared-link OG
`<title>` for `RELIANCE.NS` renders `₹1,000 in RELIANCE.NS → ₹6,932 (+593.2%)` —
identical behavior to local. No file changes in this entry; deploy only.

## 2026-08-19 — Resolve bare NSE/BSE ticker symbols automatically

User reported "Indian ticker not working" after the above change, then clarified:
*"I WANT TO USE THE TICKER SYMBOLS AS PER NATIONAL STOCK EXCHANGE AND BOMBAY STOCK
EXCHANGE."* `.NS`/`.BO` is Yahoo Finance's own suffix, not how NSE/BSE label their
own symbols — a bare symbol like `RELIANCE` or `TCS` (the ticker exactly as the
exchange lists it) returned `TICKER_NOT_FOUND`. Fixed by retrying a bare (no-dot)
ticker as NSE then BSE before giving up, so the exchange is resolved automatically.

### functions/_lib/quote.js (line 4)
- Removed: `const TICKER_RE = /^[A-Z0-9.\-]{1,20}$/;`
+ Added: `const TICKER_RE = /^[A-Z0-9.\-&]{1,20}$/;`
  (widened to allow `&` — real NSE/BSE symbols use it, e.g. `M&M` for Mahindra &
  Mahindra; safe since the ticker is only ever rendered via `textContent` and passed
  through `encodeURIComponent` before hitting Yahoo's URL.)

### functions/_lib/quote.js (new function, inserted before `findStartPoint`, originally line 142)
+ Added:
  ```
  const INDIAN_EXCHANGE_SUFFIXES = [".NS", ".BO"];

  // NSE/BSE list companies by their bare trading symbol (e.g. `RELIANCE`, `TCS`);
  // `.NS`/`.BO` is Yahoo's own disambiguation suffix, not the exchange's. If a
  // ticker with no exchange already specified (no dot) isn't found as typed, retry
  // as NSE then BSE before giving up.
  export async function resolveSeries(ticker, startDateStr, env) {
    try {
      return { ticker, seriesResult: await getSeries(ticker, startDateStr, env) };
    } catch (err) {
      if (err.code !== "TICKER_NOT_FOUND" || ticker.includes(".")) throw err;
      for (const suffix of INDIAN_EXCHANGE_SUFFIXES) {
        const candidate = `${ticker}${suffix}`;
        try {
          return { ticker: candidate, seriesResult: await getSeries(candidate, startDateStr, env) };
        } catch (suffixErr) {
          if (suffixErr.code !== "TICKER_NOT_FOUND") throw suffixErr;
        }
      }
      throw err;
    }
  }
  ```

### functions/_lib/quote.js (getQuote, originally lines 227-233)
- Removed:
  ```
  let seriesResult;
  try {
    seriesResult = await getSeries(ticker, startDate, env);
  } catch (err) {
    const code = err.code || "UPSTREAM_UNAVAILABLE";
    return { ok: false, error: { code, message: err.message } };
  }
  ```
+ Added:
  ```
  let resolvedTicker, seriesResult;
  try {
    ({ ticker: resolvedTicker, seriesResult } = await resolveSeries(ticker, startDate, env));
  } catch (err) {
    const code = err.code || "UPSTREAM_UNAVAILABLE";
    return { ok: false, error: { code, message: err.message } };
  }
  ```

### functions/_lib/quote.js (getQuote data object, originally line 247)
- Removed: `ticker,`
+ Added: `ticker: resolvedTicker,`
  (so the response — and everything downstream that reads `data.ticker`, i.e. the
  `app.js` headline and the `_middleware.js` OG tags — shows the resolved symbol,
  e.g. `RELIANCE.NS` when the user typed `RELIANCE`.)

### index.html (line 37)
- Removed: `placeholder="AAPL or RELIANCE.NS"`
+ Added: `placeholder="AAPL, RELIANCE, TCS"`

Verified locally (`wrangler pages dev .`) and then against production
(https://whatifcalc.pages.dev) via curl: `RELIANCE`, `TCS`, `SBIN` (bare) all resolve
to their `.NS` symbol with `currency: "INR"`; `M&M` (bare, tests the widened regex)
resolves to `M&M.NS`; `INFY` (a real NYSE-listed ADR) correctly stays bare in `USD` —
confirming the NSE/BSE fallback never overrides an already-valid direct match;
`ZZZZZ` (garbage) still correctly returns `TICKER_NOT_FOUND`; `AAPL` and the
already-suffixed `RELIANCE.NS` are unaffected. Browser-level (Playwright) re-check
for this specific change was blocked by repeated Chromium crashes in this sandbox
unrelated to the app (it crashed even navigating to `/` with no ticker involved) —
relied on the exhaustive curl verification above plus the prior entry's already-
confirmed browser rendering of `data.ticker`/`data.currency` (unchanged in this
entry) instead.

Deployed via `wrangler pages deploy . --project-name=whatifcalc`, live at
https://whatifcalc.pages.dev.

## 2026-09-07 — Google Search Console verification

### /home/subash/whatifcalc/google581a8f003d3e1a60.html (new file, 1 line)
+ Full file created. Contents: `google-site-verification: google581a8f003d3e1a60.html`.
  HTML-file verification token required by Google Search Console to confirm domain
  ownership for `whatifcalc.pages.dev`. Committed and pushed to `origin/master` so it
  is served at the site root once Cloudflare Pages redeploys, allowing Google to fetch
  it for validation.
