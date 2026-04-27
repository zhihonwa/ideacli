import { describe, it, expect } from "vitest";
import { formatIdeas } from "../src/formatter/ideaFormatter.js";
import type { TradingIdea } from "../src/types/index.js";

const mockIdeas: TradingIdea[] = [
  {
    index: 1,
    title: "BTC/USD - Potential Breakout",
    authorName: "TradingMaster",
    authorUrl: "https://www.tradingview.com/u/TradingMaster/",
    publishedAt: new Date("2025-04-27T09:00:00Z"),
    publishedTime: "3 hours ago",
    detailUrl: "https://www.tradingview.com/chart/BTCUSD/12345/",
  },
  {
    index: 2,
    title: "ETH Analysis - Bullish Trend",
    authorName: "CryptoAnalyst",
    authorUrl: "https://www.tradingview.com/u/CryptoAnalyst/",
    publishedAt: new Date("2025-04-27T06:00:00Z"),
    publishedTime: "6 hours ago",
    detailUrl: "https://www.tradingview.com/chart/ETHUSD/67890/",
  },
];

describe("IdeaFormatter", () => {
  it("formats with OSC8 links when supported", () => {
    const output = formatIdeas(mockIdeas, true);
    expect(output).toContain("\x1b]8;;");
    expect(output).toContain("BTC/USD - Potential Breakout");
    expect(output).toContain("TradingMaster");
  });

  it("formats with plain text when OSC8 not supported", () => {
    const output = formatIdeas(mockIdeas, false);
    expect(output).not.toContain("\x1b]8;;");
    expect(output).toContain("BTC/USD - Potential Breakout");
    expect(output).toContain("https://www.tradingview.com/chart/BTCUSD/12345/");
    expect(output).toContain("TradingMaster");
  });

  it("formats with plain text when --no-link is set", () => {
    const output = formatIdeas(mockIdeas, true, true);
    expect(output).not.toContain("\x1b]8;;");
  });

  it("includes header line", () => {
    const output = formatIdeas(mockIdeas, true);
    expect(output).toContain("Latest Trading Ideas from TradingView:");
  });

  it("does not truncate titles", () => {
    const longTitle = "A".repeat(200);
    const idea: TradingIdea = {
      index: 1,
      title: longTitle,
      authorName: "Author",
      authorUrl: "https://www.tradingview.com/u/Author/",
      publishedAt: new Date(),
      publishedTime: "1 hours ago",
      detailUrl: "https://www.tradingview.com/chart/X/1/",
    };
    const output = formatIdeas([idea], true);
    expect(output).toContain(longTitle);
  });

  it("handles empty list", () => {
    const output = formatIdeas([], true);
    expect(output).toContain("Latest Trading Ideas from TradingView:");
  });
});
