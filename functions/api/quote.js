import { getQuote } from "../_lib/quote.js";

const STATUS_BY_CODE = {
  INVALID_TICKER: 400,
  INVALID_AMOUNT: 400,
  INVALID_DATE: 400,
  TICKER_NOT_FOUND: 404,
  UPSTREAM_UNAVAILABLE: 503,
};

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const params = {
    ticker: url.searchParams.get("t"),
    amount: url.searchParams.get("amt"),
    startDate: url.searchParams.get("d"),
  };

  const result = await getQuote(params, env, { includeSeries: true });

  if (!result.ok) {
    const status = STATUS_BY_CODE[result.error.code] ?? 500;
    return Response.json(result, { status });
  }

  return Response.json(result, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
