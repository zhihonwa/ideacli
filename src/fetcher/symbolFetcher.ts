import type { TradingIdea } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { formatPublishTime } from "../formatter/timeFormatter.js";
import { fetch } from "undici";
import { getDispatcher } from "./proxy.js";

const REQUEST_TIMEOUT_MS = 15_000;

const API_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json",
  "Accept-Language": "en-US,en;q=0.5",
  "Origin": "https://www.tradingview.com",
  "Referer": "https://www.tradingview.com/",
};

interface ApiIdeaResult {
  id: number;
  name: string;
  chart_url: string;
  date_timestamp: number;
  user?: {
    username: string;
  };
  symbol?: {
    short_name: string;
  };
}

interface ApiIdeasResponse {
  count: number;
  results: ApiIdeaResult[];
}

export async function fetchIdeasBySymbol(symbolName: string, count: number = 5): Promise<TradingIdea[]> {
  const apiUrl = `https://www.tradingview.com/api/v1/ideas/?sort=recent&page=1&per_page=${count}&symbol=${encodeURIComponent(symbolName)}&locale=en&q=`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      headers: API_HEADERS,
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });

    if (response.status === 404) {
      throw new ParsingError(`Parsing error: Symbol "${symbolName}" not found on TradingView.`);
    }
    if (response.status !== 200) {
      throw new NetworkError(`Network error: TradingView API returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as ApiIdeasResponse;

    if (!data.results || data.results.length === 0) {
      throw new ParsingError(`Parsing error: No ideas found for symbol "${symbolName}".`);
    }

    return data.results.slice(0, count).map((item, index) => {
      const publishedAt = new Date(item.date_timestamp * 1000);
      const authorName = item.user?.username ?? "";
      return {
        index: index + 1,
        title: item.name,
        authorName,
        authorUrl: authorName ? `https://www.tradingview.com/u/${authorName}/` : "",
        publishedAt,
        publishedTime: formatPublishTime(publishedAt),
        detailUrl: item.chart_url,
      } satisfies TradingIdea;
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
