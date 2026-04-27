import type { TerminalCapabilities } from "../types/index.js";

const OSC8_SUPPORTED_TERM_PROGRAMS = new Set([
  "iTerm2",
  "WezTerm",
  "Hyper",
  "vscode",
  "mintty",
]);

const OSC8_UNSUPPORTED_TERMS = new Set(["screen", "tmux"]);

export function supportsOsc8(env: Record<string, string | undefined> = process.env): boolean {
  const termProgram = env.TERM_PROGRAM;
  if (termProgram) {
    if (OSC8_UNSUPPORTED_TERMS.has(env.TERM ?? "")) {
      return false;
    }
    if (termProgram === "iTerm2") {
      const version = env.TERM_PROGRAM_VERSION;
      if (version) {
        const major = parseInt(version.split(".")[0], 10);
        return major >= 3;
      }
      return false;
    }
    if (OSC8_SUPPORTED_TERM_PROGRAMS.has(termProgram)) {
      return true;
    }
  }

  const vteVersion = env.VTE_VERSION;
  if (vteVersion) {
    return parseInt(vteVersion, 10) >= 5100;
  }

  if (env.WT_SESSION) {
    return true;
  }

  return false;
}

export function detectTerminalCapabilities(env: Record<string, string | undefined> = process.env): TerminalCapabilities {
  const osc8Supported = supportsOsc8(env);
  const trueColorSupported = env.COLORTERM === "truecolor" || env.COLORTERM === "24bit";
  const terminalName = env.TERM_PROGRAM ?? (env.WT_SESSION ? "Windows Terminal" : env.TERM ?? "unknown");

  return {
    osc8Supported,
    trueColorSupported,
    terminalName,
  };
}
