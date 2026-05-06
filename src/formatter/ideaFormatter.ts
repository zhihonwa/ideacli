import type { TradingIdea } from "../types/index.js";
import { link } from "../terminal/osc8.js";
import pc from "picocolors";

export function formatIdeas(ideas: TradingIdea[], osc8Supported: boolean, noLink: boolean = false): string {
  const useOsc8 = osc8Supported && !noLink;
  const lines: string[] = [];

  lines.push(pc.bold("Latest Trading Ideas from TradingView:"));
  lines.push("");

  for (const idea of ideas) {
    if (useOsc8) {
      const titleLink = link(pc.cyan(idea.title), idea.detailUrl);
      const authorLink = link(pc.green(idea.authorName), idea.authorUrl);
      lines.push(`${idea.index}. ${titleLink}  by ${authorLink} · ${idea.publishedTime}`);
    } else {
      lines.push(`${idea.index}. ${idea.title}`);
      lines.push(`   ${idea.detailUrl}`);
      lines.push(`   by ${idea.authorName} (${idea.authorUrl}) · ${idea.publishedTime}`);
    }
  }

  lines.push("");

  return lines.join("\n");
}
