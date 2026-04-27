import { describe, it, expect } from "vitest";
import { formatPublishTime } from "../src/formatter/timeFormatter.js";

describe("TimeFormatter", () => {
  it("formats today's date as 'Xhrs'", () => {
    const now = new Date("2025-04-27T12:00:00Z");
    const threeHoursAgo = new Date("2025-04-27T09:00:00Z");
    expect(formatPublishTime(threeHoursAgo, now)).toBe("3hrs");
  });

  it("formats 1 hour as '1hr'", () => {
    const now = new Date("2025-04-27T12:00:00Z");
    const oneHourAgo = new Date("2025-04-27T11:00:00Z");
    expect(formatPublishTime(oneHourAgo, now)).toBe("1hr");
  });

  it("formats non-today date as 'Xdays'", () => {
    const now = new Date("2025-04-27T12:00:00Z");
    const apr25 = new Date("2025-04-25T08:00:00Z");
    expect(formatPublishTime(apr25, now)).toBe("2days");
  });

  it("formats 1 day as '1day'", () => {
    const now = new Date("2025-04-27T12:00:00Z");
    const yesterday = new Date("2025-04-26T10:00:00Z");
    expect(formatPublishTime(yesterday, now)).toBe("1day");
  });

  it("formats date across month boundary", () => {
    const now = new Date("2025-04-05T12:00:00Z");
    const mar30 = new Date("2025-03-30T10:00:00Z");
    expect(formatPublishTime(mar30, now)).toBe("6days");
  });

  it("formats 0 hours as '0hrs'", () => {
    const now = new Date("2025-04-27T12:00:00Z");
    const justNow = new Date("2025-04-27T12:00:00Z");
    expect(formatPublishTime(justNow, now)).toBe("0hrs");
  });
});
