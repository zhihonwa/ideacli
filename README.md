# ideacli

A lightweight CLI tool to fetch the latest Trading Ideas from [TradingView](https://www.tradingview.com/ideas/).

## Features

- Fetch the latest Trading Ideas from TradingView Ideas page
- Filter ideas by **author** (`--author`) or **symbol** (`--symbol`)
- Fetch forex news (`--news`)
- Fetch interest rates for 8 major currencies (`--interestRate`)
- OSC8 hyperlinks — click titles and authors to open in your browser directly (on supported terminals)
- Automatic fallback to plain text output on terminals without OSC8 support
- Proxy support via `HTTP_PROXY` / `HTTPS_PROXY` environment variables
- Cross-platform: Windows, macOS, Linux
- Standalone Windows `.exe` executable

## Installation

### From Source

```bash
git clone https://github.com/zhihonwa/ideacli.git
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

#### Download from GitHub Release

Pre-built `ideacli.exe` is available from [GitHub Releases](https://github.com/zhihonwa/ideacli/releases). No Node.js installation required.

#### Build Locally

To compile a standalone Windows `.exe`:

```bash
# 1. Install dependencies
npm install

# 2. Build TypeScript to JavaScript
npm run build

# 3. Compile to standalone .exe (requires @yao-pkg/pkg@6.19.0)
npm run build:exe

# Or manually:
npx @yao-pkg/pkg@6.19.0 dist/main.js --target node18-win-x64 --output ideacli.exe
```

**Requirements**:
- Node.js 18+ (for building)
- `@yao-pkg/pkg@6.19.0` (pinned version with overrides for into-stream)
- `cheerio@1.0.0` (pinned version for pkg compatibility)
- `overrides.into-stream: 6.0.0` (fixes ESM compatibility issue)

**Troubleshooting**:

If compilation fails with `ERR_REQUIRE_ESM`:
```bash
# The package.json should have overrides to fix into-stream ESM issue
"overrides": {
  "@yao-pkg/pkg": {
    "into-stream": "6.0.0"
  }
}
# Then reinstall dependencies
rm -rf node_modules package-lock.json
npm install
```

If compilation fails with `NASM not found`:
```bash
# Use cached Node.js binaries (should work with pkg@6.19.0)
# Or install NASM: https://www.nasm.us/
```

If exe throws `ReferenceError: File is not defined`:
```bash
# Ensure cheerio is pinned to 1.0.0
npm install cheerio@1.0.0 --save-exact
npm run build:exe
```

## Usage

```bash
ideacli [options]
```

### Options

| Option           | Short | Description                                           | Default |
|------------------|-------|-------------------------------------------------------|---------|
| `--author`       | `-a`  | Fetch ideas by a specific author                      |         |
| `--symbol`       | `-s`  | Fetch ideas for a specific symbol                     |         |
| `--news`         | `-n`  | Fetch forex news from TradingView                     |         |
| `--interestRate` | `-i`  | Fetch interest rates for 8 major currencies           |         |
| `--count`        | `-c`  | Number of ideas to fetch (1–20)                       | `5`     |
| `--no-link`      |       | Disable OSC8 hyperlinks, use plain text output        | `false` |
| `--version`      | `-V`  | Display version number                                |         |
| `--help`         | `-h`  | Display help                                          |         |

> `--author`, `--symbol`, `--news`, and `--interestRate` are mutually exclusive — use only one at a time.

### Examples

```bash
# Fetch 5 latest ideas (default)
ideacli

# Fetch 3 latest ideas
ideacli --count 3

# Fetch ideas by author
ideacli --author David_Perk
ideacli -a David_Perk -c 3

# Fetch ideas for a symbol
ideacli --symbol EURUSD
ideacli -s XAUUSD -c 10

# Fetch forex news
ideacli --news
ideacli -n

# Fetch interest rates for 8 major currencies (USD, EUR, GBP, JPY, AUD, NZD, CAD, CHF)
ideacli --interestRate
ideacli -i

# Plain text output (no clickable links)
ideacli --no-link

# Combine symbol with count and no-link
ideacli -s BTCUSDT -c 5 --no-link
```

### Output Format

**Interest Rates** (`--interestRate`):

```
Interest Rates for Major Currencies:

Name    Rate nextRelease
AUD     4.35    26/06/16
USD     3.75    26/06/18
...
```

Output is sorted by rate (descending). Dates are in `DD/MM/YY` format.

**With OSC8 support** (iTerm2, WezTerm, Windows Terminal, etc.):

```
Latest Trading Ideas from TradingView:

1. BTC/USD - Potential Breakout  by TradingMaster · 3hrs
```

Title and author are clickable hyperlinks — click to open in your default browser.

**Without OSC8 support** (or `--no-link`):

```
Latest Trading Ideas from TradingView:

1. BTC/USD - Potential Breakout
   https://www.tradingview.com/chart/BTCUSD/...
   by TradingMaster (https://www.tradingview.com/u/TradingMaster/) · 3hrs
```

### Time Format

| Condition           | Format   | Example  |
|---------------------|----------|----------|
| Less than 1 hour    | `xhrs`   | `2hrs`   |
| Less than 24 hours  | `xhr`    | `1hr`    |
| 1 day or more       | `xdays`  | `3days`  |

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
│   │   ├── authorFetcher.ts   # Author ideas fetcher (API)
│   │   ├── symbolFetcher.ts   # Symbol ideas fetcher (API)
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

## Release

Push a `v*` tag to trigger the GitHub Actions release workflow:

```bash
git tag v1.0.2
git push origin v1.0.2
```

This will automatically build, compile the `.exe`, and create a GitHub Release with artifacts.

## Tech Stack

- **Runtime**: Node.js >= 18
- **Language**: TypeScript
- **HTTP Client**: undici (with proxy support)
- **HTML Parser**: cheerio
- **CLI Framework**: commander
- **Terminal Colors**: picocolors
- **Build Tool**: tsup
- **Test Framework**: vitest
- **Package**: @yao-pkg/pkg (Windows .exe)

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
