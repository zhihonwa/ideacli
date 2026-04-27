import { Command } from "commander";
import { fetchIdeas } from "../core/ideaService.js";
import { formatIdeas } from "../formatter/ideaFormatter.js";
import { detectTerminalCapabilities } from "../terminal/detector.js";
import { IdeaCliError, NetworkError, ParsingError } from "../errors/index.js";
import { ExitCode } from "../types/index.js";

const program = new Command();

program
  .name("ideacli")
  .description("Fetch the latest Trading Ideas from TradingView")
  .version("1.0.0")
  .option("-a, --author <username>", "Fetch ideas by a specific author")
  .option("-c, --count <number>", "Number of ideas to fetch", "5")
  .option("--no-link", "Disable OSC8 hyperlinks, use plain text output")
  .action(async (options: { author?: string; count: string; link: boolean }) => {
    const count = Math.max(1, Math.min(20, parseInt(options.count, 10) || 5));
    const capabilities = detectTerminalCapabilities();
    const noLink = !options.link;

    const ideas = await fetchIdeas(count, options.author);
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
