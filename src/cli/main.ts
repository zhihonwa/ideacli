import { Command } from "commander";
import { fetchIdeas, fetchNews, fetchRates } from "../core/ideaService.js";
import { formatIdeas } from "../formatter/ideaFormatter.js";
import { formatNews } from "../formatter/newsFormatter.js";
import { formatInterestRates } from "../formatter/interestRateFormatter.js";
import { detectTerminalCapabilities } from "../terminal/detector.js";
import { IdeaCliError, ParsingError, NetworkError } from "../errors/index.js";
import { ExitCode } from "../types/index.js";

const program = new Command();

program
  .name("ideacli")
  .description("Fetch the latest Trading Ideas from TradingView")
  .version("1.0.5")
  .option("-a, --author <username>", "Fetch ideas by a specific author")
  .option("-s, --symbol <symbolname>", "Fetch ideas for a specific symbol")
  .option("-n, --news", "Fetch top forex news")
  .option("-i, --interestRate", "Fetch interest rates for major currencies")
  .option("-c, --count <number>", "Number of items to fetch", "5")
  .option("--no-link", "Disable OSC8 hyperlinks, use plain text output")
  .action(async (options: { author?: string; symbol?: string; news?: boolean; interestRate?: boolean; count: string; link: boolean }) => {
    const exclusiveFlags = [
      options.author && "--author",
      options.symbol && "--symbol",
      options.news && "--news",
      options.interestRate && "--interestRate",
    ].filter(Boolean);
    if (exclusiveFlags.length > 1) {
      throw new ParsingError(`Parsing error: ${exclusiveFlags.join(" and ")} are mutually exclusive. Please specify only one.`);
    }

    const count = Math.max(1, Math.min(20, parseInt(options.count, 10) || 5));
    const capabilities = detectTerminalCapabilities();
    const noLink = !options.link;

    if (options.interestRate) {
      const rates = await fetchRates();
      const output = formatInterestRates(rates);
      process.stdout.write(output + "\n");
      process.exit(ExitCode.Success);
      return;
    }

    if (options.news) {
      const news = await fetchNews(count);
      const output = formatNews(news, capabilities.osc8Supported, noLink);
      process.stdout.write(output + "\n");
      process.exit(ExitCode.Success);
      return;
    }

    const ideas = await fetchIdeas(count, options.author, options.symbol);
    const output = formatIdeas(ideas, capabilities.osc8Supported, noLink);

    process.stdout.write(output + "\n");
    process.exit(ExitCode.Success);
  });

function handleError(error: unknown): never {
  if (error instanceof IdeaCliError) {
    process.stderr.write(`${error.message}\n`);
    process.exit(error.exitCode);
  }

  if (error instanceof Error) {
    process.stderr.write(`Unexpected error: ${error.message}\n`);
    process.exit(ExitCode.GeneralError);
  }

  process.stderr.write(`Unexpected error: ${String(error)}\n`);
  process.exit(ExitCode.GeneralError);
}

process.on("uncaughtException", handleError);
process.on("unhandledRejection", handleError);

program.parse();
