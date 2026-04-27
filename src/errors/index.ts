import { ExitCode } from "../types/index.js";

export abstract class IdeaCliError extends Error {
  abstract readonly exitCode: ExitCode;

  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class NetworkError extends IdeaCliError {
  readonly exitCode = ExitCode.NetworkError;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    if (options?.cause) {
      this.cause = options.cause;
    }
  }
}

export class ParsingError extends IdeaCliError {
  readonly exitCode = ExitCode.ParsingError;
  readonly missingFields?: string[];

  constructor(message: string, options?: { missingFields?: string[]; cause?: unknown }) {
    super(message);
    this.missingFields = options?.missingFields;
    if (options?.cause) {
      this.cause = options.cause;
    }
  }
}
