import type { ForexNews } from "../types/index.js";
import { link } from "../terminal/osc8.js";
import pc from "picocolors";

export function formatNews(news: ForexNews[], osc8Supported: boolean, noLink: boolean = false): string {
  const useOsc8 = osc8Supported && !noLink;
  const lines: string[] = [];

  lines.push(pc.bold("Top Forex News from TradingView:"));
  lines.push("");

  for (const item of news) {
    if (useOsc8) {
      const titleLink = link(pc.cyan(item.title), item.detailUrl);
      lines.push(`${item.index}. ${titleLink}  by ${item.source} · ${item.publishedTime}`);
    } else {
      lines.push(`${item.index}. ${item.title}`);
      lines.push(`   ${item.detailUrl}`);
      lines.push(`   by ${item.source} · ${item.publishedTime}`);
    }
  }

  lines.push("");

  return lines.join("\n");
}
