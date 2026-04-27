import type { TradingIdea, IdeaApiRequest, IdeaApiResponse } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { retryRequest } from "./retry.js";
import { formatPublishTime } from "../formatter/timeFormatter.js";
import { getDispatcher } from "./proxy.js";
import { fetch } from "undici";

const API_URL = "https://www.tradingview.com/api/v1/ideas/list/";
const REQUEST_TIMEOUT_MS = 15_000;

const DEFAULT_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json",
};

function buildRequestParams(count: number): IdeaApiRequest {
  return {
    sort: "recent",
    page: 1,
    perPage: count,
  };
}

async function sendRequest(params: IdeaApiRequest): Promise<IdeaApiResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: DEFAULT_HEADERS,
      body: JSON.stringify(params),
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });

    if (response.status !== 200) {
      throw new NetworkError(
        `Network error: TradingView API returned HTTP ${response.status}`,
      );
    }

    const json = await response.json() as IdeaApiResponse;
    return json;
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseResponse(response: IdeaApiResponse): TradingIdea[] {
  if (!response.results || !Array.isArray(response.results)) {
    throw new ParsingError("Parsing error: Unable to extract data from TradingView page.", {
      missingFields: ["results"],
    });
  }

  return response.results.map((item, index) => {
    if (!item.title || !item.author?.username || !item.url) {
      throw new ParsingError("Parsing error: Unable to extract data from TradingView page.", {
        missingFields: [
          !item.title ? "title" : undefined,
          !item.author?.username ? "author.username" : undefined,
          !item.url ? "url" : undefined,
        ].filter(Boolean) as string[],
      });
    }

    const authorName = item.author.username;
    const publishedAt = new Date(item.published * 1000);

    return {
      index: index + 1,
      title: item.title,
      authorName,
      authorUrl: `https://www.tradingview.com/u/${authorName}/`,
      publishedAt,
      publishedTime: formatPublishTime(publishedAt),
      detailUrl: `https://www.tradingview.com${item.url}`,
    } satisfies TradingIdea;
  });
}

export async function fetchIdeas(count: number = 5): Promise<TradingIdea[]> {
  const params = buildRequestParams(count);
  const response = await retryRequest(() => sendRequest(params));
  return parseResponse(response);
}
