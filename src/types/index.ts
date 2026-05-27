export interface TradingIdea {
  readonly index: number;
  readonly title: string;
  readonly authorName: string;
  readonly authorUrl: string;
  readonly publishedAt: Date;
  readonly publishedTime: string;
  readonly detailUrl: string;
}

export interface ForexNews {
  readonly index: number;
  readonly title: string;
  readonly source: string;
  readonly publishedTime: string;
  readonly detailUrl: string;
}

export interface InterestRate {
  readonly index: number;
  readonly name: string;
  readonly rate: number;
  readonly nextRelease: string;
}

export interface IdeaApiRequest {
  sort: string;
  page: number;
  perPage: number;
}

export interface IdeaApiResponse {
  results: Array<{
    id: number;
    title: string;
    author: { username: string };
    published: number;
    url: string;
  }>;
  total: number;
}

export interface TerminalCapabilities {
  osc8Supported: boolean;
  trueColorSupported: boolean;
  terminalName: string;
}

export enum ExitCode {
  Success = 0,
  GeneralError = 1,
  NetworkError = 2,
  ParsingError = 3,
}
