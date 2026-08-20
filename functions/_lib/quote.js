// Shared fetch + validate + compute logic, used by both functions/api/quote.js
// (JSON for the live client) and functions/_middleware.js (OG tags for crawlers).

const TICKER_RE = /^[A-Z0-9.\-&]{1,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const YAHOO_HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
const FETCH_TIMEOUT_MS = 4000;
const CACHE_TTL_SECONDS = 600; // 10 min

export function normalizeTicker(raw) {
  if (typeof raw !== "string") return { ok: false, error: "INVALID_TICKER" };
  const ticker = raw.trim().toUpperCase();
  if (!TICKER_RE.test(ticker)) return { ok: false, error: "INVALID_TICKER" };
  return { ok: true, ticker };
}

export function parseAmount(raw) {
  if (raw === null || raw === undefined || raw === "") return { ok: false, error: "INVALID_AMOUNT" };
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) {
    return { ok: false, error: "INVALID_AMOUNT" };
  }
  return { ok: true, amount: Math.round(amount * 100) / 100 };
}

export function parseStartDate(raw, today) {
  if (typeof raw !== "string" || !DATE_RE.test(raw)) return { ok: false, error: "INVALID_DATE" };
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return { ok: false, error: "INVALID_DATE" };
  const floor = new Date("1970-01-01T00:00:00Z");
  const cap = today ?? new Date();
  if (date < floor || date > cap) return { ok: false, error: "INVALID_DATE" };
  return { ok: true, date: raw };
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Fetches the raw Yahoo chart.result[0] for a ticker starting at period1 (unix seconds)
// through now. Requires a browser-like User-Agent — verified live: Yahoo returns 429 on
// every request without one, on both query1 and query2.
export async function fetchYahooChart(ticker, period1Unix) {
  const period2Unix = Math.floor(Date.now() / 1000);
  let lastError = null;

  for (const host of YAHOO_HOSTS) {
    const url =
      `https://${host}/v8/finance/chart/${encodeURIComponent(ticker)}` +
      `?interval=1d&period1=${period1Unix}&period2=${period2Unix}`;
    try {
      const res = await fetchWithTimeout(
        url,
        { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
        FETCH_TIMEOUT_MS
      );
      // Yahoo returns an unknown ticker's `chart.result: null` body under HTTP 404, not 200
      // (verified live) — so the body must be parsed before deciding this host "failed".
      // A non-429/404/200 status (5xx etc.) has no useful body and is a real host failure.
      if (!res.ok && res.status !== 404) {
        lastError = new Error(`${host} responded ${res.status}`);
        continue;
      }
      const json = await res.json();
      if (!json?.chart?.result?.[0]) {
        const err = new Error(json?.chart?.error?.description || "symbol not found");
        err.code = "TICKER_NOT_FOUND";
        throw err;
      }
      return json.chart.result[0];
    } catch (err) {
      if (err.code === "TICKER_NOT_FOUND") throw err;
      lastError = err;
    }
  }

  const err = new Error(lastError ? lastError.message : "Yahoo Finance unavailable");
  err.code = "UPSTREAM_UNAVAILABLE";
  throw err;
}

// Zips timestamps with adjclose, drops any bar with a null adjclose (the newest bar is
// frequently null mid-session — verified live), maps timestamps to YYYY-MM-DD UTC dates.
// Daily bars are stamped ~13:30 UTC (market open), never near UTC midnight, so this mapping
// is safe from off-by-one day drift.
export function toSeries(chartResult) {
  const timestamps = chartResult.timestamp || [];
  const adjcloseArr = chartResult.indicators?.adjclose?.[0]?.adjclose || [];
  const series = [];
  for (let i = 0; i < timestamps.length; i++) {
    const adjclose = adjcloseArr[i];
    if (adjclose === null || adjclose === undefined) continue;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    series.push({ date, adjclose });
  }
  const meta = chartResult.meta || {};
  return {
    series,
    meta: {
      firstTradeDate: meta.firstTradeDate ?? null,
      currency: meta.currency ?? "USD",
      longName: meta.longName ?? meta.symbol ?? "",
      exchangeName: meta.exchangeName ?? "",
      symbol: meta.symbol ?? "",
    },
  };
}

// Cache-API-backed fetch of a ticker's full series from startDate to now. Cache key
// deliberately excludes `amount` — the network layer never needs to know it.
export async function getSeries(ticker, startDateStr, env) {
  const cache = caches.default;
  const cacheKey = new Request(`https://cache.internal/series/${ticker}/${startDateStr}`);

  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();

  const period1Unix = Math.floor(new Date(`${startDateStr}T00:00:00Z`).getTime() / 1000);
  const chartResult = await fetchYahooChart(ticker, period1Unix);
  const result = toSeries(chartResult);

  const response = new Response(JSON.stringify(result), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
  // Cache write is fire-and-forget from the caller's perspective; awaiting keeps behavior
  // deterministic in tests without needing waitUntil plumbed through.
  await cache.put(cacheKey, response.clone());
  return result;
}

const INDIAN_EXCHANGE_SUFFIXES = [".NS", ".BO"];

// NSE/BSE list companies by their bare trading symbol (e.g. `RELIANCE`, `TCS`);
// `.NS`/`.BO` is Yahoo's own disambiguation suffix, not the exchange's. If a ticker
// with no exchange already specified (no dot) isn't found as typed, retry as NSE
// then BSE before giving up.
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

// Finds the nearest trading day on or after requestedStartDate. Clamps to the series'
// first entry (and flags startDateAdjusted) when the request predates firstTradeDate —
// verified against real pre/post-IPO tickers (e.g. ARM's firstTradeDate is 2023-09-14).
export function findStartPoint(series, requestedStartDate, firstTradeDate) {
  if (series.length === 0) {
    const err = new Error("no trading data available");
    err.code = "TICKER_NOT_FOUND";
    throw err;
  }

  let startDateAdjusted = false;
  let effectiveStart = requestedStartDate;

  if (firstTradeDate) {
    const firstTradeStr = new Date(firstTradeDate * 1000).toISOString().slice(0, 10);
    if (requestedStartDate < firstTradeStr) {
      effectiveStart = firstTradeStr;
      startDateAdjusted = true;
    }
  }

  const startEntry = series.find((point) => point.date >= effectiveStart);
  if (!startEntry) {
    // Requested date is more recent than any available bar (e.g. today, pre-close).
    // Fall back to the last available entry for both start and asOf → 0% return.
    const last = series[series.length - 1];
    return { startEntry: last, startDateAdjusted: true, usedStartDate: last.date, insufficientHistory: true };
  }

  return { startEntry, startDateAdjusted, usedStartDate: startEntry.date, insufficientHistory: false };
}

export function computeInvestment(series, startEntry, amount) {
  const asOf = series[series.length - 1]; // toSeries already filtered nulls
  const shares = amount / startEntry.adjclose;
  const currentValue = shares * asOf.adjclose;
  const dollarReturn = currentValue - amount;
  const pctReturn = (dollarReturn / amount) * 100;
  return {
    shares,
    startValue: amount,
    currentValue,
    dollarReturn,
    pctReturn,
    asOfDate: asOf.date,
    currentPrice: asOf.adjclose,
    startPrice: startEntry.adjclose,
  };
}

// Uniform-stride sample for the chart payload only — a decades-long daily series is
// ~7,500 points, too much to ship/render on a mobile chart. Always keeps first/last exact.
export function decimateSeries(series, startEntry, amount, maxPoints = 500) {
  const startIdx = series.indexOf(startEntry);
  const trimmed = series.slice(startIdx);
  if (trimmed.length <= maxPoints) {
    return trimmed.map((p) => ({ date: p.date, value: (amount / startEntry.adjclose) * p.adjclose }));
  }
  const stride = (trimmed.length - 1) / (maxPoints - 1);
  const shares = amount / startEntry.adjclose;
  const out = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = i === maxPoints - 1 ? trimmed.length - 1 : Math.round(i * stride);
    out.push({ date: trimmed[idx].date, value: shares * trimmed[idx].adjclose });
  }
  return out;
}

export async function getQuote({ ticker: rawTicker, amount: rawAmount, startDate: rawStartDate }, env, opts = {}) {
  const { includeSeries = true } = opts;

  const tickerResult = normalizeTicker(rawTicker);
  if (!tickerResult.ok) return { ok: false, error: { code: tickerResult.error, message: "Invalid ticker symbol." } };

  const amountResult = parseAmount(rawAmount);
  if (!amountResult.ok)
    return { ok: false, error: { code: amountResult.error, message: "Invalid investment amount." } };

  const dateResult = parseStartDate(rawStartDate);
  if (!dateResult.ok) return { ok: false, error: { code: dateResult.error, message: "Invalid start date." } };

  const { ticker } = tickerResult;
  const { amount } = amountResult;
  const { date: startDate } = dateResult;

  let resolvedTicker, seriesResult;
  try {
    ({ ticker: resolvedTicker, seriesResult } = await resolveSeries(ticker, startDate, env));
  } catch (err) {
    const code = err.code || "UPSTREAM_UNAVAILABLE";
    return { ok: false, error: { code, message: err.message } };
  }

  const { series, meta } = seriesResult;
  let startPoint;
  try {
    startPoint = findStartPoint(series, startDate, meta.firstTradeDate);
  } catch (err) {
    return { ok: false, error: { code: err.code || "TICKER_NOT_FOUND", message: err.message } };
  }

  const { startEntry, startDateAdjusted, usedStartDate, insufficientHistory } = startPoint;
  const computed = computeInvestment(series, startEntry, amount);

  const data = {
    ticker: resolvedTicker,
    companyName: meta.longName,
    exchange: meta.exchangeName,
    currency: meta.currency,
    requestedStartDate: startDate,
    usedStartDate,
    startDateAdjusted,
    insufficientHistory,
    startPrice: computed.startPrice,
    asOfDate: computed.asOfDate,
    currentPrice: computed.currentPrice,
    amount,
    shares: computed.shares,
    startValue: computed.startValue,
    currentValue: computed.currentValue,
    dollarReturn: computed.dollarReturn,
    pctReturn: computed.pctReturn,
  };

  if (includeSeries) {
    data.series = decimateSeries(series, startEntry, amount);
  }

  return { ok: true, data };
}
