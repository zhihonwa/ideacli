import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchIdeasByAuthor } from "../src/fetcher/authorFetcher.js";
import { ParsingError, NetworkError } from "../src/errors/index.js";

vi.mock("undici", () => ({
  fetch: vi.fn(),
}));

vi.mock("../src/fetcher/proxy.js", () => ({
  getDispatcher: vi.fn(() => undefined),
}));

import { fetch } from "undici";

const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>;

const mockApiResponse = (results: any[] = [], count = 1000) => ({
  ok: true,
  status: 200,
  json: async () => ({ count, results }),
  text: async () => JSON.stringify({ count, results }),
});

describe("fetchIdeasByAuthor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns ideas from API response", async () => {
    const mockResults = [
      {
        id: 1,
        name: "Test Idea 1",
        chart_url: "https://www.tradingview.com/chart/EURUSD/test1/",
        date_timestamp: 1777302509,
        user: { username: "David_Perk" },
      },
      {
        id: 2,
        name: "Test Idea 2",
        chart_url: "https://www.tradingview.com/chart/XAUUSD/test2/",
        date_timestamp: 1777216109,
        user: { username: "David_Perk" },
      },
    ];

    mockFetch.mockResolvedValue(mockApiResponse(mockResults));

    const ideas = await fetchIdeasByAuthor("David_Perk", 5);

    expect(ideas).toHaveLength(2);
    expect(ideas[0].title).toBe("Test Idea 1");
    expect(ideas[0].authorName).toBe("David_Perk");
    expect(ideas[0].index).toBe(1);
    expect(ideas[1].index).toBe(2);
    expect(ideas[0].detailUrl).toContain("chart/EURUSD");
  });

  it("respects count parameter", async () => {
    const mockResults = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      name: `Idea ${i + 1}`,
      chart_url: `https://www.tradingview.com/chart/SYM/test${i}/`,
      date_timestamp: 1777302509 - i * 86400,
      user: { username: "Author" },
    }));

    mockFetch.mockResolvedValue(mockApiResponse(mockResults));

    const ideas = await fetchIdeasByAuthor("Author", 3);
    expect(ideas).toHaveLength(3);
  });

  it("throws ParsingError when no ideas found", async () => {
    mockFetch.mockResolvedValue(mockApiResponse([], 0));

    await expect(fetchIdeasByAuthor("UnknownAuthor", 5)).rejects.toThrow(ParsingError);
    await expect(fetchIdeasByAuthor("UnknownAuthor", 5)).rejects.toThrow('No ideas found');
  });

  it("throws NetworkError on non-200 status", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ detail: "Server Error" }),
    });

    await expect(fetchIdeasByAuthor("Author", 5)).rejects.toThrow(NetworkError);
  });

  it("throws ParsingError on 404 status", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: "Not found" }),
    });

    await expect(fetchIdeasByAuthor("NotFound", 5)).rejects.toThrow(ParsingError);
    await expect(fetchIdeasByAuthor("NotFound", 5)).rejects.toThrow('not found');
  });

  it("uses correct API URL with by parameter", async () => {
    mockFetch.mockResolvedValue(mockApiResponse([]));

    try {
      await fetchIdeasByAuthor("David_Perk", 5);
    } catch {}

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("by=David_Perk"),
      expect.any(Object)
    );
  });
});
