import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchIdeasBySymbol } from "../src/fetcher/symbolFetcher.js";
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

describe("fetchIdeasBySymbol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns ideas from API response", async () => {
    const mockResults = [
      {
        id: 1,
        name: "EURUSD Buy Setup",
        chart_url: "https://www.tradingview.com/chart/EURUSD/test1/",
        date_timestamp: 1777302509,
        user: { username: "Trader1" },
        symbol: { short_name: "EURUSD" },
      },
      {
        id: 2,
        name: "EURUSD Sell Signal",
        chart_url: "https://www.tradingview.com/chart/EURUSD/test2/",
        date_timestamp: 1777216109,
        user: { username: "Trader2" },
        symbol: { short_name: "EURUSD" },
      },
    ];

    mockFetch.mockResolvedValue(mockApiResponse(mockResults));

    const ideas = await fetchIdeasBySymbol("EURUSD", 5);

    expect(ideas).toHaveLength(2);
    expect(ideas[0].title).toBe("EURUSD Buy Setup");
    expect(ideas[0].authorName).toBe("Trader1");
    expect(ideas[0].index).toBe(1);
    expect(ideas[1].index).toBe(2);
    expect(ideas[0].detailUrl).toContain("chart/EURUSD");
  });

  it("respects count parameter", async () => {
    const mockResults = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      name: `Idea ${i + 1}`,
      chart_url: `https://www.tradingview.com/chart/XAUUSD/test${i}/`,
      date_timestamp: 1777302509 - i * 86400,
      user: { username: "Author" },
      symbol: { short_name: "XAUUSD" },
    }));

    mockFetch.mockResolvedValue(mockApiResponse(mockResults));

    const ideas = await fetchIdeasBySymbol("XAUUSD", 3);
    expect(ideas).toHaveLength(3);
  });

  it("throws ParsingError when no ideas found", async () => {
    mockFetch.mockResolvedValue(mockApiResponse([], 0));

    await expect(fetchIdeasBySymbol("UNKNOWNSYM", 5)).rejects.toThrow(ParsingError);
    await expect(fetchIdeasBySymbol("UNKNOWNSYM", 5)).rejects.toThrow('No ideas found');
  });

  it("throws NetworkError on non-200 status", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ detail: "Server Error" }),
    });

    await expect(fetchIdeasBySymbol("EURUSD", 5)).rejects.toThrow(NetworkError);
  });

  it("throws ParsingError on 404 status", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: "Not found" }),
    });

    await expect(fetchIdeasBySymbol("NOTFOUND", 5)).rejects.toThrow(ParsingError);
    await expect(fetchIdeasBySymbol("NOTFOUND", 5)).rejects.toThrow('not found');
  });

  it("uses correct API URL with symbol parameter", async () => {
    mockFetch.mockResolvedValue(mockApiResponse([]));

    try {
      await fetchIdeasBySymbol("XAUUSD", 5);
    } catch {}

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("symbol=XAUUSD"),
      expect.any(Object)
    );
  });

  it("handles missing user gracefully", async () => {
    const mockResults = [
      {
        id: 1,
        name: "Test Idea",
        chart_url: "https://www.tradingview.com/chart/SYM/test1/",
        date_timestamp: 1777302509,
        symbol: { short_name: "SYM" },
      },
    ];

    mockFetch.mockResolvedValue(mockApiResponse(mockResults));

    const ideas = await fetchIdeasBySymbol("SYM", 5);
    expect(ideas).toHaveLength(1);
    expect(ideas[0].authorName).toBe("");
    expect(ideas[0].authorUrl).toBe("");
  });
});
