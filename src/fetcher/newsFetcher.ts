import type { ForexNews } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { formatPublishTime } from "../formatter/timeFormatter.js";
import { fetch } from "undici";
import { getDispatcher } from "./proxy.js";

const REQUEST_TIMEOUT_MS = 15_000;

const API_URL = "https://news-mediator.tradingview.com/news-flow/v2/news?filter=lang%3Aen&filter=market%3Aforex&filter=priority%3Atop_stories&client=screener&streaming=true&user_prostatus=non_pro";

const API_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json",
  "Accept-Language": "en-US,en;q=0.5",
  "Origin": "https://www.tradingview.com",
  "Referer": "https://www.tradingview.com/news-flow/",
};

interface ApiNewsItem {
  id: string;
  title: string;
  published: number;
  storyPath: string;
  provider?: {
    id: string;
    name: string;
  };
  relatedSymbols?: Array<{
    symbol: string;
  }>;
}

interface ApiNewsResponse {
  items: ApiNewsItem[];
}

export async function fetchForexNews(count: number = 10): Promise<ForexNews[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(API_URL, {
      headers: API_HEADERS,
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });

    if (response.status !== 200) {
      throw new NetworkError(`Network error: News API returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as ApiNewsResponse;

    if (!data.items || data.items.length === 0) {
      throw new ParsingError("Parsing error: No forex news found on TradingView.");
    }

    return data.items.slice(0, count).map((item, index) => {
      const publishedAt = new Date(item.published * 1000);
      return {
        index: index + 1,
        title: item.title,
        source: item.provider?.name ?? "TradingView",
        publishedTime: formatPublishTime(publishedAt),
        detailUrl: `https://www.tradingview.com${item.storyPath}`,
      } satisfies ForexNews;
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
