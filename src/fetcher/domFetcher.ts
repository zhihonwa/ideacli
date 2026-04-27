import type { TradingIdea } from "../types/index.js";
import { ParsingError, NetworkError } from "../errors/index.js";
import { retryRequest } from "./retry.js";
import { formatPublishTime } from "../formatter/timeFormatter.js";
import { getDispatcher } from "./proxy.js";
import { fetch } from "undici";
import * as cheerio from "cheerio";

const IDEAS_URL = "https://www.tradingview.com/ideas/";
const REQUEST_TIMEOUT_MS = 15_000;

const IDEA_CATEGORIES = [
  "",
  "technical-analysis",
  "forex",
  "crypto",
  "stocks",
  "commodities",
  "indices",
  "bonds",
];

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

async function fetchPageHtml(url: string = IDEAS_URL): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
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

function extractAllFromEmbeddedJson(html: string): RawIdeaData[] {
  const $ = cheerio.load(html);
  let result: RawIdeaData[] = [];

  $("script").each((_i, el) => {
    if (result.length > 0) return;
    const content = $(el).html() || "";
    if (!content.includes('"ideas"') || !content.includes('"items"')) return;

    try {
      const data = JSON.parse(content);
      for (const key of Object.keys(data)) {
        const items = data[key]?.data?.data?.ideas?.data?.items;
        if (!Array.isArray(items)) continue;

        result = items.map((item: any) => ({
          title: item.name ?? "",
          authorName: item.user?.username ?? "",
          publishedTimestamp: item.date_timestamp ?? 0,
          detailUrl: item.chart_url ?? "",
        }));
        return;
      }
    } catch {
      // ignore
    }
  });

  return result;
}

function extractFromDom(html: string, count: number): RawIdeaData[] | null {
  const $ = cheerio.load(html);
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

function rawToTradingIdeas(rawData: RawIdeaData[]): TradingIdea[] {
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
  let rawData = extractAllFromEmbeddedJson(html);

  if (rawData.length === 0) {
    rawData = extractFromDom(html, count) ?? [];
  }

  if (rawData.length === 0) {
    throw new ParsingError("Parsing error: Unable to extract data from TradingView page.");
  }

  return rawToTradingIdeas(rawData.slice(0, count));
}

export async function fetchIdeasByAuthor(authorName: string, count: number = 5): Promise<TradingIdea[]> {
  // Verify the author page exists (no retry for 404)
  const authorUrl = `https://www.tradingview.com/u/${authorName}/`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let authorResponse;
  try {
    authorResponse = await fetch(authorUrl, {
      headers: DEFAULT_HEADERS,
      signal: controller.signal,
      dispatcher: getDispatcher(),
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (authorResponse.status === 404) {
    throw new ParsingError(`Parsing error: Author "${authorName}" not found on TradingView.`);
  }
  if (authorResponse.status !== 200) {
    throw new NetworkError(`Network error: TradingView returned HTTP ${authorResponse.status}`);
  }

  const authorHtml = await authorResponse.text();
  const author$ = cheerio.load(authorHtml);

  let authorExists = false;
  author$("script").each((_i, el) => {
    const content = author$(el).html() || "";
    if (content.includes('"username"') && content.includes('"statistics"')) {
      try {
        const data = JSON.parse(content);
        for (const key of Object.keys(data)) {
          if (data[key]?.ssrData?.username) {
            authorExists = true;
            return;
          }
        }
      } catch {}
    }
  });

  if (!authorExists) {
    throw new ParsingError(`Parsing error: Author "${authorName}" not found on TradingView.`);
  }

  // Fetch ideas from category pages and filter by author
  const allRawData: RawIdeaData[] = [];
  const seenUrls = new Set<string>();

  for (const cat of IDEA_CATEGORIES) {
    const url = cat === "" ? IDEAS_URL : `${IDEAS_URL}${cat}/`;
    try {
      const html = await retryRequest(() => fetchPageHtml(url));
      const pageData = extractAllFromEmbeddedJson(html);

      const authorItems = pageData.filter((item) => item.authorName === authorName && !seenUrls.has(item.detailUrl));
      for (const item of authorItems) {
        seenUrls.add(item.detailUrl);
      }
      allRawData.push(...authorItems);
    } catch {
      // continue to next category on error
    }

    if (allRawData.length >= count) break;
  }

  if (allRawData.length === 0) {
    throw new ParsingError(`Parsing error: No ideas found for author "${authorName}" in recent listings. The author may not have recent public ideas, or they may not appear in the latest page data.`);
  }

  allRawData.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);

  return rawToTradingIdeas(allRawData.slice(0, count));
}
