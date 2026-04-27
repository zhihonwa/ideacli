import type { TradingIdea } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { retryRequest } from "./retry.js";
import { formatPublishTime } from "../formatter/timeFormatter.js";
import { getDispatcher } from "./proxy.js";
import { fetch } from "undici";
import * as cheerio from "cheerio";

const IDEAS_URL = "https://www.tradingview.com/ideas/";
const REQUEST_TIMEOUT_MS = 15_000;

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

async function fetchPageHtml(): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(IDEAS_URL, {
      headers: DEFAULT_HEADERS,
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });

    if (response.status !== 200) {
      throw new NetworkError(
        `Network error: TradingView returned HTTP ${response.status}`,
      );
    }

    return await response.text();
  } finally {
    clearTimeout(timeoutId);
  }
}

interface RawIdeaData {
  title: string;
  authorName: string;
  publishedTimestamp: number;
  detailUrl: string;
}

function extractFromEmbeddedJson($: cheerio.CheerioAPI, count: number): RawIdeaData[] | null {
  let result: RawIdeaData[] | null = null;

  $("script").each((_i, el) => {
    if (result) return;
    const content = $(el).html() || "";
    if (!content.includes('"ideas"') || !content.includes('"items"')) return;

    try {
      const data = JSON.parse(content);
      for (const key of Object.keys(data)) {
        const items = data[key]?.data?.data?.ideas?.data?.items;
        if (!Array.isArray(items)) continue;

        result = items.slice(0, count).map((item: any) => ({
          title: item.name ?? "",
          authorName: item.user?.username ?? "",
          publishedTimestamp: item.date_timestamp ?? 0,
          detailUrl: item.chart_url ?? "",
        }));
        return;
      }
    } catch {
      // ignore parse errors, try next script
    }
  });

  return result;
}

function extractFromDom($: cheerio.CheerioAPI, count: number): RawIdeaData[] | null {
  const cards = $("div.tv-card");
  if (cards.length === 0) return null;

  const results: RawIdeaData[] = [];

  cards.slice(0, count).each((_i, el) => {
    const titleEl = $(el).find("a.tv-card__title");
    const title = titleEl.text().trim();
    const detailUrl = titleEl.attr("href") ? `https://www.tradingview.com${titleEl.attr("href")}` : "";

    const authorEl = $(el).find("a.tv-card__author-name");
    const authorName = authorEl.text().trim();

    const timeEl = $(el).find("span.tv-card__time");
    const timeText = timeEl.attr("data-timestamp");
    const publishedTimestamp = timeText ? parseInt(timeText, 10) : 0;

    results.push({ title, authorName, publishedTimestamp, detailUrl });
  });

  return results.length > 0 ? results : null;
}

function extractIdeas(html: string, count: number): TradingIdea[] {
  const $ = cheerio.load(html);

  let rawData = extractFromEmbeddedJson($, count);
  if (!rawData) {
    rawData = extractFromDom($, count);
  }

  if (!rawData || rawData.length === 0) {
    throw new ParsingError("Parsing error: Unable to extract data from TradingView page.");
  }

  return rawData
    .filter((item) => item.title && item.authorName && item.detailUrl)
    .map((item, index) => {
      const publishedAt = new Date(item.publishedTimestamp * 1000);
      return {
        index: index + 1,
        title: item.title,
        authorName: item.authorName,
        authorUrl: `https://www.tradingview.com/u/${item.authorName}/`,
        publishedAt,
        publishedTime: formatPublishTime(publishedAt),
        detailUrl: item.detailUrl,
      } satisfies TradingIdea;
    });
}

export async function fetchIdeas(count: number = 5): Promise<TradingIdea[]> {
  const html = await retryRequest(() => fetchPageHtml());
  return extractIdeas(html, count);
}
