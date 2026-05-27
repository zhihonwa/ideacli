import type { InterestRate } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { fetch } from "undici";
import { getDispatcher } from "./proxy.js";
import * as cheerio from "cheerio";

const REQUEST_TIMEOUT_MS = 15_000;

const CURRENCY_PAGES: Array<{ name: string; symbol: string }> = [
  { name: "USD", symbol: "ECONOMICS-USINTR" },
  { name: "EUR", symbol: "ECONOMICS-EUINTR" },
  { name: "JPY", symbol: "ECONOMICS-JPINTR" },
  { name: "GBP", symbol: "ECONOMICS-GBINTR" },
  { name: "CHF", symbol: "ECONOMICS-SEINTR" },
  { name: "AUD", symbol: "ECONOMICS-AUINTR" },
  { name: "NZD", symbol: "ECONOMICS-NLINTR" },
  { name: "CAD", symbol: "ECONOMICS-CAINTR" },
];

const REQUEST_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

interface SsrData {
  next_release_date?: number;
  daily_bar_close?: number;
}

function formatNextRelease(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}/${mm}/${dd}`;
}

function extractSsrData(html: string): SsrData | null {
  const $ = cheerio.load(html);
  const scripts = $("script").toArray();

  let nextRelease: number | undefined;

  for (const script of scripts) {
    const content = $(script).html() || "";
    if (!content.includes("daily_bar_close") && !content.includes("next_release_date")) continue;

    try {
      const data = JSON.parse(content);
      for (const key of Object.keys(data)) {
        const val = data[key];
        if (val && typeof val === "object" && val.data && val.data.symbol) {
          const symbol = val.data.symbol;
          if (symbol.next_release_date) {
            nextRelease = symbol.next_release_date;
          }
        }
      }
    } catch {}
  }

  const dailyBarMatch = html.match(/"name"\s*:\s*"daily_bar_close"[^}]*"value"\s*:\s*([\d.]+)/);
  const nextReleaseMatch = html.match(/"next_release_date"\s*:\s*(\d+)/);

  const dailyBar = dailyBarMatch ? parseFloat(dailyBarMatch[1]) : undefined;
  const nextRel = nextRelease ?? (nextReleaseMatch ? parseInt(nextReleaseMatch[1], 10) : undefined);

  if (dailyBar === undefined) {
    return null;
  }

  return {
    daily_bar_close: dailyBar,
    next_release_date: nextRel,
  };
}

async function fetchInterestRateForCurrency(currency: { name: string; symbol: string }): Promise<{ name: string; rate: number; nextRelease: string } | null> {
  const url = `https://www.tradingview.com/symbols/${currency.symbol}/`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });

    if (response.status !== 200) {
      return null;
    }

    const html = await response.text();
    const ssrData = extractSsrData(html);

    if (!ssrData || ssrData.daily_bar_close === undefined) {
      return null;
    }

    return {
      name: currency.name,
      rate: ssrData.daily_bar_close,
      nextRelease: ssrData.next_release_date ? formatNextRelease(ssrData.next_release_date) : "N/A",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchInterestRates(): Promise<InterestRate[]> {
  const results = await Promise.all(CURRENCY_PAGES.map(fetchInterestRateForCurrency));

  const validResults = results.filter((r): r is NonNullable<typeof r> => r !== null);

  if (validResults.length === 0) {
    throw new ParsingError("Parsing error: Unable to fetch interest rate data from TradingView.");
  }

  const sorted = validResults.sort((a, b) => b.rate - a.rate);

  return sorted.map((item, index) => ({
    index: index + 1,
    name: item.name,
    rate: item.rate,
    nextRelease: item.nextRelease,
  }));
}
