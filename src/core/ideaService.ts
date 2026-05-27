import type { TradingIdea, ForexNews, InterestRate } from "../types/index.js";
import { fetchIdeas as fetchIdeasFromApi } from "../fetcher/apiFetcher.js";
import { fetchIdeas as fetchIdeasFromDom } from "../fetcher/domFetcher.js";
import { fetchIdeasByAuthor } from "../fetcher/authorFetcher.js";
import { fetchIdeasBySymbol } from "../fetcher/symbolFetcher.js";
import { fetchForexNews } from "../fetcher/newsFetcher.js";
import { fetchInterestRates } from "../fetcher/interestRateFetcher.js";

export async function fetchIdeas(count: number = 5, authorName?: string, symbolName?: string): Promise<TradingIdea[]> {
  if (symbolName) {
    const ideas = await fetchIdeasBySymbol(symbolName, count);
    return validateAndSort(ideas, count);
  }

  if (authorName) {
    const ideas = await fetchIdeasByAuthor(authorName, count);
    return validateAndSort(ideas, count);
  }

  try {
    const ideas = await fetchIdeasFromApi(count);
    return validateAndSort(ideas, count);
  } catch {
    const ideas = await fetchIdeasFromDom(count);
    return validateAndSort(ideas, count);
  }
}

export async function fetchNews(count: number = 10): Promise<ForexNews[]> {
  return fetchForexNews(count);
}

export async function fetchRates(): Promise<InterestRate[]> {
  return fetchInterestRates();
}

function validateAndSort(ideas: TradingIdea[], count: number): TradingIdea[] {
  const sorted = ideas
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, count);

  return sorted.map((idea, index) => ({
    ...idea,
    index: index + 1,
  }));
}
