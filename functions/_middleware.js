import { getQuote } from "./_lib/quote.js";

class TextSetter {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setInnerContent(this.value);
  }
}

class AttrSetter {
  constructor(attr, value) {
    this.attr = attr;
    this.value = value;
  }
  element(el) {
    el.setAttribute(this.attr, this.value);
  }
}

const CURRENCY_LOCALES = { USD: "en-US", INR: "en-IN" };

function formatCurrency(n, currency) {
  const locale = CURRENCY_LOCALES[currency] || "en-US";
  return n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0 });
}

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url);

  // Defensive guard even though _routes.json should already scope invocation to these paths.
  if (url.pathname !== "/" && url.pathname !== "/index.html") {
    return next();
  }

  const response = await next();

  const t = url.searchParams.get("t");
  const amt = url.searchParams.get("amt");
  const d = url.searchParams.get("d");
  if (!t || !amt || !d) return response; // calculator view — default tags stand

  let result;
  try {
    result = await getQuote({ ticker: t, amount: amt, startDate: d }, env, { includeSeries: false });
  } catch {
    return response; // enhancement-only: never let a compute failure break the page
  }
  if (!result.ok) return response;

  const { ticker, amount, currentValue, pctReturn, asOfDate, currency } = result.data;
  const sign = pctReturn >= 0 ? "+" : "";
  const title = `${formatCurrency(amount, currency)} in ${ticker} → ${formatCurrency(currentValue, currency)} (${sign}${pctReturn.toFixed(1)}%)`;
  const description = `See what ${formatCurrency(amount, currency)} invested in ${ticker} would be worth today. As of ${asOfDate}.`;

  return new HTMLRewriter()
    .on("title", new TextSetter(title))
    .on('meta[property="og:title"]', new AttrSetter("content", title))
    .on('meta[property="og:description"]', new AttrSetter("content", description))
    .on('meta[name="twitter:title"]', new AttrSetter("content", title))
    .on('meta[name="twitter:description"]', new AttrSetter("content", description))
    .transform(response);
}
