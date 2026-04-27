import type { TradingIdea } from "../types/index.js";
import { fetchIdeas as fetchIdeasFromApi } from "../fetcher/apiFetcher.js";
import { fetchIdeas as fetchIdeasFromDom } from "../fetcher/domFetcher.js";
import { fetchIdeasByAuthor } from "../fetcher/authorFetcher.js";

export async function fetchIdeas(count: number = 5, authorName?: string): Promise<TradingIdea[]> {
  if (authorName) {
    const ideas = await fetchIdeasByAuthor(authorName, count);
    const result = validateAndSort(ideas, count);
    return result;
  }

  try {
    const ideas = await fetchIdeasFromApi(count);
    return validateAndSort(ideas, count);
  } catch {
    const ideas = await fetchIdeasFromDom(count);
    return validateAndSort(ideas, count);
  }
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
