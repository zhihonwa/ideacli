import { describe, it, expect } from "vitest";
import { open, close, link } from "../src/terminal/osc8.js";

describe("OSC8", () => {
  it("open() returns correct OSC8 start sequence", () => {
    expect(open("https://example.com")).toBe("\x1b]8;;https://example.com\x07");
  });

  it("close() returns correct OSC8 end sequence", () => {
    expect(close()).toBe("\x1b]8;;\x07");
  });

  it("link() returns complete OSC8 hyperlink", () => {
    const result = link("Example", "https://example.com");
    expect(result).toBe("\x1b]8;;https://example.com\x07Example\x1b]8;;\x07");
  });

  it("link() preserves special characters in URL", () => {
    const url = "https://example.com/path?a=1&b=2#c=3";
    const result = link("Test", url);
    expect(result).toContain(url);
  });

  it("link() handles empty text", () => {
    const result = link("", "https://example.com");
    expect(result).toBe("\x1b]8;;https://example.com\x07\x1b]8;;\x07");
  });
});
