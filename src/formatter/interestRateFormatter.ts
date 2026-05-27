import type { InterestRate } from "../types/index.js";

export function formatInterestRates(rates: InterestRate[]): string {
  const lines: string[] = [];

  const nameWidth = 4;
  const rateWidth = 8;
  const releaseWidth = 12;

  const header = "Name".padEnd(nameWidth) + "Rate".padStart(rateWidth) + "nextRelease".padStart(releaseWidth);
  lines.push(header);

  for (const rate of rates) {
    const nameStr = rate.name.padEnd(nameWidth);
    const rateStr = rate.rate.toFixed(2).padStart(rateWidth);
    const releaseStr = rate.nextRelease.padStart(releaseWidth);
    lines.push(nameStr + rateStr + releaseStr);
  }

  return lines.join("\n");
}
