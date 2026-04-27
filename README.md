# ideacli

A lightweight CLI tool to fetch the latest Trading Ideas from [TradingView](https://www.tradingview.com/ideas/).

## Features

- Fetch the latest Trading Ideas from TradingView Ideas page
- OSC8 hyperlinks — click titles and authors to open in your browser directly (on supported terminals)
- Automatic fallback to plain text output on terminals without OSC8 support
- Proxy support via `HTTP_PROXY` / `HTTPS_PROXY` environment variables
- Cross-platform: Windows, macOS, Linux

## Installation

### From Source

```bash
git clone https://github.com/<your-username>/ideacli.git
cd ideacli
npm install
npm run build
```

Then run with:

```bash
node dist/main.js
```

### Global Install (npm link)

```bash
npm install
npm run build
npm link
ideacli
```

### Standalone Executable (Windows)

A pre-built `ideacli.exe` is available in `dist/`. No Node.js installation required.

## Usage

```bash
ideacli [options]
```

### Options

| Option        | Short | Description                                        | Default |
|---------------|-------|----------------------------------------------------|---------|
| `--count`     | `-c`  | Number of ideas to fetch (1–20)                    | `5`     |
| `--no-link`   |       | Disable OSC8 hyperlinks, use plain text output     | `false` |
| `--version`   | `-V`  | Display version number                             |         |
| `--help`      | `-h`  | Display help                                       |         |

### Examples

```bash
# Fetch 5 latest ideas (default)
ideacli

# Fetch 3 latest ideas
ideacli --count 3

# Plain text output (no clickable links)
ideacli --no-link
```

### Output Format

**With OSC8 support** (iTerm2, WezTerm, Windows Terminal, etc.):

```
Latest Trading Ideas from TradingView:

1. BTC/USD - Potential Breakout  by TradingMaster · 3 hours ago
```

Title and author are clickable hyperlinks — click to open in your default browser.

**Without OSC8 support** (or `--no-link`):

```
Latest Trading Ideas from TradingView:

1. BTC/USD - Potential Breakout
   https://www.tradingview.com/chart/BTCUSD/...
   by TradingMaster (https://www.tradingview.com/u/TradingMaster/) · 3 hours ago
```

### Time Format

| Condition           | Format          | Example        |
|---------------------|-----------------|----------------|
| Published today     | `x hours ago`   | `3 hours ago`  |
| Published earlier   | `Month Day`     | `Apr 25`       |

## Proxy Configuration

`ideacli` respects standard proxy environment variables:

```bash
export HTTPS_PROXY=http://192.168.1.16:10808
export HTTP_PROXY=http://192.168.1.16:10808
ideacli
```

## Project Structure

```
ideacli/
├── src/
│   ├── cli/main.ts            # CLI entry point
│   ├── core/ideaService.ts    # Business logic orchestration
│   ├── errors/index.ts        # Custom error classes
│   ├── fetcher/
│   │   ├── apiFetcher.ts      # TradingView API fetcher (primary)
│   │   ├── domFetcher.ts      # DOM parsing fetcher (fallback)
│   │   ├── proxy.ts           # Proxy agent support
│   │   └── retry.ts           # Exponential backoff retry
│   ├── formatter/
│   │   ├── ideaFormatter.ts   # Ideas list formatting
│   │   └── timeFormatter.ts   # Time formatting
│   ├── terminal/
│   │   ├── detector.ts        # Terminal capability detection
│   │   └── osc8.ts            # OSC8 hyperlink construction
│   └── types/index.ts         # Type definitions
├── tests/                     # Unit tests
├── dist/                      # Build output
└── package.json
```

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch mode
npm run dev

# Run tests
npm run test

# Type check
npx tsc --noEmit
```

## Tech Stack

- **Runtime**: Node.js >= 18
- **Language**: TypeScript
- **HTTP Client**: undici (with proxy support)
- **HTML Parser**: cheerio
- **CLI Framework**: commander
- **Terminal Colors**: picocolors
- **Build Tool**: tsup
- **Test Framework**: vitest

## Error Handling

| Exit Code | Meaning          |
|-----------|------------------|
| 0         | Success          |
| 1         | General error    |
| 2         | Network error    |
| 3         | Parsing error    |

Error messages are written to `stderr`; normal output goes to `stdout`.

## License

MIT
