import { describe, it, expect } from "vitest";
import { supportsOsc8, detectTerminalCapabilities } from "../src/terminal/detector.js";

describe("TerminalDetector", () => {
  it("supports iTerm2 >= 3.1", () => {
    expect(supportsOsc8({ TERM_PROGRAM: "iTerm2", TERM_PROGRAM_VERSION: "3.1.0" })).toBe(true);
    expect(supportsOsc8({ TERM_PROGRAM: "iTerm2", TERM_PROGRAM_VERSION: "3.3.9" })).toBe(true);
  });

  it("does not support iTerm2 < 3", () => {
    expect(supportsOsc8({ TERM_PROGRAM: "iTerm2", TERM_PROGRAM_VERSION: "2.9.0" })).toBe(false);
  });

  it("supports WezTerm", () => {
    expect(supportsOsc8({ TERM_PROGRAM: "WezTerm" })).toBe(true);
  });

  it("supports Windows Terminal (WT_SESSION)", () => {
    expect(supportsOsc8({ WT_SESSION: "some-id" })).toBe(true);
  });

  it("supports VTE >= 5100 (GNOME Terminal)", () => {
    expect(supportsOsc8({ VTE_VERSION: "5100" })).toBe(true);
    expect(supportsOsc8({ VTE_VERSION: "6003" })).toBe(true);
  });

  it("does not support VTE < 5100", () => {
    expect(supportsOsc8({ VTE_VERSION: "4999" })).toBe(false);
  });

  it("does not support screen/tmux", () => {
    expect(supportsOsc8({ TERM: "screen", TERM_PROGRAM: "iTerm2", TERM_PROGRAM_VERSION: "3.1.0" })).toBe(false);
    expect(supportsOsc8({ TERM: "tmux", TERM_PROGRAM: "iTerm2", TERM_PROGRAM_VERSION: "3.1.0" })).toBe(false);
  });

  it("returns false for unknown terminals (conservative)", () => {
    expect(supportsOsc8({})).toBe(false);
    expect(supportsOsc8({ TERM: "xterm-256color" })).toBe(false);
  });

  it("detectTerminalCapabilities returns correct structure", () => {
    const caps = detectTerminalCapabilities({ TERM_PROGRAM: "WezTerm", COLORTERM: "truecolor" });
    expect(caps.osc8Supported).toBe(true);
    expect(caps.trueColorSupported).toBe(true);
    expect(caps.terminalName).toBe("WezTerm");
  });
});
