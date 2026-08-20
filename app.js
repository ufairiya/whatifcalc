(function () {
  "use strict";

  const views = {
    form: document.getElementById("form-view"),
    result: document.getElementById("result-view"),
    loading: document.getElementById("loading-view"),
    error: document.getElementById("error-view"),
  };

  const form = document.getElementById("quote-form");
  const tickerInput = document.getElementById("ticker");
  const amountInput = document.getElementById("amount");
  const dateInput = document.getElementById("date");
  const formError = document.getElementById("form-error");
  const errorMessage = document.getElementById("error-message");
  const backBtn = document.getElementById("back-btn");
  const errorRetryBtn = document.getElementById("error-retry-btn");
  const shareBtn = document.getElementById("share-btn");
  const shareFeedback = document.getElementById("share-feedback");

  // Date input can't select today or the future — a "start date" needs at least one
  // closed trading session behind it.
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  dateInput.max = yesterday.toISOString().slice(0, 10);

  let chart = null;

  const ERROR_MESSAGES = {
    INVALID_TICKER: "That doesn't look like a valid ticker symbol.",
    INVALID_AMOUNT: "Enter a valid investment amount.",
    INVALID_DATE: "Enter a valid start date (not in the future).",
    TICKER_NOT_FOUND: "We couldn't find that ticker. Double-check the symbol and try again.",
    UPSTREAM_UNAVAILABLE: "We're temporarily unable to fetch market data. Please try again in a moment.",
  };

  function showView(name) {
    for (const key of Object.keys(views)) {
      views[key].hidden = key !== name;
    }
  }

  const CURRENCY_LOCALES = { USD: "en-US", INR: "en-IN" };

  function formatCurrency(n, currency, opts) {
    const locale = CURRENCY_LOCALES[currency] || "en-US";
    return n.toLocaleString(locale, { style: "currency", currency, maximumFractionDigits: 0, ...opts });
  }

  function paramsFromLocation() {
    const search = new URLSearchParams(location.search);
    const t = search.get("t");
    const amt = search.get("amt");
    const d = search.get("d");
    if (!t || !amt || !d) return null;
    return { ticker: t, amount: amt, date: d };
  }

  function renderResult(data) {
    const sign = data.pctReturn >= 0 ? "+" : "";
    document.getElementById("result-headline").textContent =
      `${formatCurrency(data.amount, data.currency)} invested in ${data.ticker} on ${data.usedStartDate} is worth today`;
    document.getElementById("result-current-value").textContent = formatCurrency(data.currentValue, data.currency, {
      maximumFractionDigits: 2,
    });

    const returnEl = document.getElementById("result-return");
    returnEl.textContent = `${sign}${formatCurrency(data.dollarReturn, data.currency, { maximumFractionDigits: 0 })} (${sign}${data.pctReturn.toFixed(1)}%)`;
    returnEl.classList.toggle("positive", data.pctReturn >= 0);
    returnEl.classList.toggle("negative", data.pctReturn < 0);

    const noteEl = document.getElementById("result-note");
    const notes = [];
    if (data.startDateAdjusted && !data.insufficientHistory) {
      notes.push(`${data.ticker} wasn't trading yet on your chosen date — using its first available session, ${data.usedStartDate}, instead.`);
    }
    if (data.insufficientHistory) {
      notes.push("No trading session has closed yet for that date, so this compares the same price to itself.");
    }
    notes.push(`As of ${data.asOfDate}. Assumes dividends reinvested.`);
    noteEl.textContent = notes.join(" ");
    noteEl.hidden = false;

    renderChart(data.series, data.currency);
    showView("result");
  }

  function renderChart(series, currency) {
    const ctx = document.getElementById("growth-chart").getContext("2d");
    const labels = series.map((p) => p.date);
    const values = series.map((p) => p.value);

    if (chart) chart.destroy();
    chart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            data: values,
            borderColor: "#34d399",
            backgroundColor: "rgba(52, 211, 153, 0.12)",
            fill: true,
            pointRadius: 0,
            borderWidth: 2,
            tension: 0.15,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
          x: { display: false },
          y: {
            ticks: { color: "#94a3b8", callback: (v) => formatCurrency(v, currency, { maximumFractionDigits: 0 }) },
            grid: { color: "rgba(148, 163, 184, 0.1)" },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => labels[items[0].dataIndex],
              label: (item) => formatCurrency(item.parsed.y, currency, { maximumFractionDigits: 2 }),
            },
          },
        },
      },
    });
  }

  async function runQuote({ ticker, amount, date }, { pushToHistory }) {
    showView("loading");

    const query = new URLSearchParams({ t: ticker, amt: amount, d: date });
    if (pushToHistory) {
      history.pushState({}, "", `/?${query.toString()}`);
    }

    try {
      const res = await fetch(`/api/quote?${query.toString()}`);
      const body = await res.json();
      if (!body.ok) {
        errorMessage.textContent = ERROR_MESSAGES[body.error.code] || "Something went wrong. Please try again.";
        showView("error");
        return;
      }
      renderResult(body.data);
    } catch {
      errorMessage.textContent = ERROR_MESSAGES.UPSTREAM_UNAVAILABLE;
      showView("error");
    }
  }

  function resetToForm() {
    history.pushState({}, "", "/");
    formError.hidden = true;
    showView("form");
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const ticker = tickerInput.value.trim();
    const amount = amountInput.value;
    const date = dateInput.value;

    if (!ticker || !amount || Number(amount) <= 0 || !date) {
      formError.textContent = "Fill in a ticker, a positive amount, and a start date.";
      formError.hidden = false;
      return;
    }
    formError.hidden = true;
    runQuote({ ticker, amount, date }, { pushToHistory: true });
  });

  backBtn.addEventListener("click", resetToForm);
  errorRetryBtn.addEventListener("click", resetToForm);

  shareBtn.addEventListener("click", async () => {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = url;
      tmp.style.position = "fixed";
      tmp.style.opacity = "0";
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      document.body.removeChild(tmp);
    }
    shareFeedback.textContent = "Link copied!";
    shareFeedback.hidden = false;
    setTimeout(() => {
      shareFeedback.hidden = true;
    }, 2000);
  });

  window.addEventListener("popstate", () => {
    const params = paramsFromLocation();
    if (params) {
      runQuote(params, { pushToHistory: false });
    } else {
      showView("form");
    }
  });

  const initialParams = paramsFromLocation();
  if (initialParams) {
    tickerInput.value = initialParams.ticker;
    amountInput.value = initialParams.amount;
    dateInput.value = initialParams.date;
    runQuote(initialParams, { pushToHistory: false });
  } else {
    showView("form");
  }
})();
