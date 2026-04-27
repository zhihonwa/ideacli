# **1. 实现模型**

## **1.1 上下文视图**

ideacli 作为终端 CLI 工具，处于用户与 TradingView 网站之间的桥梁位置。用户通过终端执行命令，ideacli 负责从 TradingView 获取数据并格式化输出到终端。

```
┌─────────────┐      ┌──────────────┐      ┌──────────────────────┐
│  CLI 用户    │─────▶│   ideacli    │─────▶│  TradingView 网站    │
│  (终端)      │◀─────│  (Node.js)   │◀─────│  ( Ideas API )      │
└─────────────┘      └──────────────┘      └──────────────────────┘
       │                     │
       │                     │
       ▼                     ▼
┌─────────────┐      ┌──────────────┐
│ 系统默认浏览器│      │  终端 stdout  │
│ (点击超链接)  │      │  (格式化输出) │
└─────────────┘      └──────────────┘
```

**关键上下文交互**：
1. CLI 用户执行 `ideacli` 命令 → ideacli 启动抓取流程
2. ideacli → TradingView：通过 HTTP 请求调用内部 API 获取 Ideas 列表数据
3. TradingView → ideacli：返回 JSON 格式的 Ideas 列表数据
4. ideacli → 终端 stdout：输出 OSC8 格式化的可点击超链接列表
5. 用户点击超链接 → 系统默认浏览器打开目标 URL

## **1.2 服务/组件总体架构**

ideacli 采用分层架构，从上到下分为 CLI 入口层、业务逻辑层、数据获取层和终端输出层：

```
┌──────────────────────────────────────────────────┐
│                  CLI 入口层                       │
│              (bin/ideacli.ts)                     │
│  命令行参数解析 · 流程编排 · 错误处理入口          │
└────────────────────┬─────────────────────────────┘
                     │
                     ▼
┌──────────────────────────────────────────────────┐
│                 业务逻辑层                        │
│            (src/core/ideaService.ts)              │
│  数据抓取编排 · 结果排序 · 数据完整性校验           │
└────────┬───────────────────────────┬─────────────┘
         │                           │
         ▼                           ▼
┌─────────────────────┐  ┌──────────────────────────┐
│    数据获取层         │  │     终端输出层            │
│ (src/fetcher/)       │  │  (src/formatter/)        │
│ HTTP 请求 · API 调用  │  │  OSC8 超链接 · 格式化    │
│ 重试策略 · 响应解析   │  │  降级处理 · 列表渲染      │
└─────────────────────┘  └──────────────────────────┘
         │                           │
         ▼                           ▼
┌─────────────────────┐  ┌──────────────────────────┐
│   外部依赖           │  │    终端能力检测            │
│  (undici/node-fetch) │  │  (src/terminal/)         │
└─────────────────────┘  └──────────────────────────┘
```

**模块职责概览**：

| 模块 | 职责 | 关键输出 |
|------|------|----------|
| CLI 入口层 | 解析命令行参数、编排整体流程、全局错误捕获 | 进程退出码 |
| 业务逻辑层 | 编排抓取→解析→格式化→输出流程，数据排序与校验 | `TradingIdea[]` |
| 数据获取层 | 构造 API 请求、发送 HTTP 请求、解析 JSON 响应、重试 | 原始 Ideas 数据 |
| 终端输出层 | OSC8 超链接构造、列表格式化、降级输出 | 格式化文本到 stdout |
| 终端能力检测 | 检测终端是否支持 OSC8、 colorending 能力 | 支持能力标志 |

## **1.3 实现设计文档**

### **1.3.1 数据抓取方案**

**方案选型：调用 TradingView 内部 API**

经技术调研，TradingView Ideas 页面采用前端渲染，数据通过内部 GraphQL/REST API 加载。直接调用其内部 API 比解析 DOM 更高效、更稳定。

**API 端点分析**：

TradingView Ideas 列表数据的内部 API 端点为：

```
POST https://www.tradingview.com/api/v1/ideas/list/
```

**请求构造**：

```typescript
interface IdeasListRequest {
  sort: "recent" | "popular" | "discussed";  // 排序方式
  page: number;                                // 页码，从 1 开始
  perPage: number;                             // 每页条数
  category?: string;                           // 可选：分类过滤
}
```

**请求示例**：

```
POST https://www.tradingview.com/api/v1/ideas/list/
Content-Type: application/json

{
  "sort": "recent",
  "page": 1,
  "perPage": 5
}
```

**备选方案：DOM 解析方案**

若内部 API 不可用或被限制，则降级为 HTML 页面解析方案：

1. 请求 `https://www.tradingview.com/ideas/` 获取完整 HTML
2. 使用轻量级 HTML 解析器（如 cheerio）提取嵌入的 JSON 数据（`__NEXT_DATA__` 或类似状态注入脚本）
3. 从中解析出 Ideas 列表

**最终方案决策**：优先采用 API 方案，DOM 解析方案作为 fallback。在运行时先尝试 API 调用，若返回 404/403 或结构不匹配则自动降级到 DOM 解析方案。

### **1.3.2 终端格式化输出方案**

**OSC8 超链接标准实现**：

OSC8（Operating System Command 8）是终端超链接的标准协议，通过 ANSI 转义序列实现：

```
ESC ] 8 ; params ; URI ST <text> ESC ] 8 ; ; ST
```

其中：
- `ESC ] 8 ;` — OSC8 超链接起始标记
- `params` — 链接参数（可为空）
- `URI` — 目标 URL
- `ST` — 字符串终止符（`ESC \` 或 `BEL`即 `\x07`）
- `<text>` — 显示文本
- `ESC ] 8 ; ; ST` — 超链接结束标记

**TypeScript 实现伪代码**：

```typescript
function formatOsc8Link(text: string, url: string): string {
  const OSC = '\x1b]';
  const BEL = '\x07';
  return `${OSC}8;;${url}${BEL}${text}${OSC}8;;${BEL}`;
}
```

**终端支持检测方案**：

通过环境变量组合检测终端 OSC8 支持能力：

```typescript
function detectOsc8Support(): boolean {
  // 1. 检查 VTE_VERSION（GNOME Terminal 等）
  // 2. 检查 TERM_PROGRAM（iTerm2: ≥3.1, WezTerm, Windows Terminal）
  // 3. 检查 COLORTERM=truecolor 作为支持 OSC8 的强信号
  // 4. 检查明确不支持的终端列表（如 screen, tmux < 2.6）
  // 默认保守策略：无法确认支持时返回 false
}
```

**降级输出格式**：

当终端不支持 OSC8 时，采用纯文本格式：

```
1. BTC/USD - Potential Breakout
   https://www.tradingview.com/chart/BTCUSD/...
   by TradingMaster · 3 hours ago
```

**支持 OSC8 的输出格式**：

```
1. [BTC/USD - Potential Breakout]  by [TradingMaster] · 3 hours ago
```

其中方括号内容为可点击超链接（实际显示为带下划线的彩色文本）。

### **1.3.3 CLI 入口设计**

**命令格式**：

```bash
ideacli [options]
```

**支持的选项**：

| 选项 | 简写 | 类型 | 默认值 | 说明 |
|------|------|------|--------|------|
| `--count` | `-c` | number | 5 | 抓取的 Idea 数量（1-20） |
| `--no-link` | | boolean | false | 禁用 OSC8 超链接，使用纯文本输出 |
| `--help` | `-h` | | | 显示帮助信息 |
| `--version` | `-v` | | | 显示版本号 |

> **注意**：根据 spec.md 需求，默认固定展示 5 条。`--count` 选项为扩展预留，默认值 5 确保符合需求。

**流程编排**：

```
main()
  ├── 解析 CLI 参数
  ├── 检测终端 OSC8 支持能力
  ├── 调用 ideaService.fetchIdeas(count)
  │     ├── 尝试 API 方案获取数据
  │     ├── 若 API 失败 → 降级到 DOM 解析方案
  │     └── 返回 TradingIdea[]
  ├── 校验数据完整性
  ├── 调用 formatter.formatIdeas(ideas, osc8Supported)
  ├── 输出到 stdout
  └── exit(0)
```

**全局错误处理**：

```typescript
process.on('uncaughtException', (error) => {
  process.stderr.write(`Unexpected error: ${error.message}\n`);
  process.exit(1);
});
```

### **1.3.4 错误处理方案**

**语义化退出码**：

| 退出码 | 含义 | 触发场景 |
|--------|------|----------|
| 0 | 成功 | 正常获取并输出数据 |
| 1 | 通用错误 | 未知异常、参数错误 |
| 2 | 网络错误 | DNS 解析失败、连接超时、HTTP 非 2xx 响应 |
| 3 | 解析错误 | API 响应结构不匹配、DOM 解析失败、字段缺失 |

**错误分类与处理策略**：

```typescript
enum ExitCode {
  Success = 0,
  GeneralError = 1,
  NetworkError = 2,
  ParsingError = 3,
}
```

**网络错误处理**：

- 请求超时：设置 10 秒超时
- 重试策略：最多重试 2 次（总共最多 3 次请求），使用指数退避（1s, 2s）
- HTTP 状态码处理：4xx/5xx 均视为网络错误

**解析错误处理**：

- API 响应中缺少预期字段时抛出 ParsingError
- DOM 结构变化导致选择器匹配失败时抛出 ParsingError
- 所有解析错误输出到 stderr，包含具体缺失字段信息

**错误消息格式**：

```
Network error: Unable to connect to TradingView.
Parsing error: Unable to extract data from TradingView page.
```

### **1.3.5 构建与分发方案**

**构建工具**：tsup

选择 tsup 的理由：
- 基于 esbuild，构建速度极快
- 零配置支持 TypeScript → JavaScript 编译
- 内置 CLI 入口点（bin）的 shebang 处理
- 自动生成类型声明文件（.d.ts）
- 支持打包为单文件，分发方便

**构建配置要点**：

```typescript
// tsup.config.ts
{
  entry: ['src/cli/main.ts'],
  format: ['esm'],
  target: 'node18',
  splitting: false,
  sourcemap: true,
  clean: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
}
```

**分发方式**：npm 包

通过 `npm install -g ideacli` 全局安装使用。

**package.json 关键配置**：

```json
{
  "name": "ideacli",
  "version": "1.0.0",
  "type": "module",
  "bin": {
    "ideacli": "./dist/main.js"
  },
  "engines": {
    "node": ">=18.0.0"
  },
  "files": ["dist"]
}
```

---

# **2. 接口设计**

## **2.1 总体设计**

模块间采用函数式接口，核心数据在各模块间通过 `TradingIdea` 类型传递。模块间依赖关系如下：

```
main.ts → ideaService.ts → fetcher/apiFetcher.ts
                             ↘ fetcher/domFetcher.ts
       → formatter/ideaFormatter.ts → terminal/osc8.ts
                                     ↘ terminal/detector.ts
```

**依赖注入原则**：数据获取层和终端输出层通过接口抽象，业务逻辑层不直接依赖具体实现，便于测试和替换。

## **2.2 接口清单**

### **2.2.1 TradingIdea 数据类型**

```typescript
interface TradingIdea {
  /** 序号，1 为最新 */
  index: number;
  /** 文章完整标题 */
  title: string;
  /** 作者用户名 */
  authorName: string;
  /** 作者主页 URL */
  authorUrl: string;
  /** 发布时间（已格式化） */
  publishedTime: string;
  /** 文章详情页 URL */
  detailUrl: string;
}
```

### **2.2.2 数据获取接口**

```typescript
interface IdeaFetcher {
  /**
   * 从 TradingView 获取指定数量的 Ideas 列表
   * @param count - 获取数量，默认 5
   * @returns 按发布时间降序排列的 TradingIdea 数组
   * @throws NetworkError - 网络请求失败
   * @throws ParsingError - 响应数据解析失败
   */
  fetchIdeas(count: number): Promise<TradingIdea[]>;
}
```

### **2.2.3 API Fetcher 接口**

```typescript
interface ApiFetcher extends IdeaFetcher {
  /**
   * 构造 API 请求参数
   */
  buildRequestParams(count: number): IdeaApiRequest;
  /**
   * 发送 HTTP 请求并获取原始响应
   */
  sendRequest(params: IdeaApiRequest): Promise<IdeaApiResponse>;
  /**
   * 将 API 响应转换为 TradingIdea 数组
   */
  parseResponse(response: IdeaApiResponse): TradingIdea[];
}
```

### **2.2.4 DOM Fetcher 接口**

```typescript
interface DomFetcher extends IdeaFetcher {
  /**
   * 获取 Ideas 页面 HTML
   */
  fetchPageHtml(): Promise<string>;
  /**
   * 从 HTML 中提取 Ideas 数据
   */
  extractIdeas(html: string, count: number): TradingIdea[];
}
```

### **2.2.5 终端输出接口**

```typescript
interface IdeaFormatter {
  /**
   * 将 TradingIdea 列表格式化为终端输出字符串
   * @param ideas - Ideas 列表
   * @param osc8Supported - 终端是否支持 OSC8
   * @returns 格式化的多行文本
   */
  formatIdeas(ideas: TradingIdea[], osc8Supported: boolean): string;
}

interface Osc8LinkFormatter {
  /**
   * 构造 OSC8 超链接字符串
   * @param text - 显示文本
   * @param url - 目标 URL
   * @returns OSC8 格式的超链接字符串
   */
  formatLink(text: string, url: string): string;
}

interface TerminalDetector {
  /**
   * 检测当前终端是否支持 OSC8 超链接
   */
  supportsOsc8(): boolean;
}
```

### **2.2.6 时间格式化接口**

```typescript
interface TimeFormatter {
  /**
   * 将发布时间格式化为显示文本
   * - 当天发布：显示 "x hours ago"
   * - 非当天发布：显示 "Mon DD" 格式（如 "Apr 25"）
   * @param date - 发布时间
   * @returns 格式化后的时间文本
   */
  formatPublishTime(date: Date): string;
}
```

---

# **4. 数据模型**

## **4.1 设计目标**

1. **类型安全**：所有数据结构使用 TypeScript 严格类型定义，禁止使用 `any`
2. **不可变性**：核心数据类型 `TradingIdea` 一旦创建不可修改，使用 `readonly` 修饰符
3. **验证完备**：所有从外部获取的数据必须经过校验后才可构造为领域对象
4. **序列化无关**：数据模型不依赖特定序列化格式，与 API 响应结构解耦

## **4.2 模型实现**

### **4.2.1 核心领域模型**

```typescript
/** Trading Idea 核心数据模型 */
interface TradingIdea {
  readonly index: number;
  readonly title: string;
  readonly authorName: string;
  readonly authorUrl: string;
  readonly publishedTime: string;
  readonly detailUrl: string;
}
```

**字段约束**：

| 字段 | 类型 | 约束 | 派生规则 |
|------|------|------|----------|
| `index` | `number` | 1 ≤ value ≤ 5，整数 | 按时间降序分配 |
| `title` | `string` | 非空，不可截断 | 直接取源数据 |
| `authorName` | `string` | 非空 | 直接取源数据 |
| `authorUrl` | `string` | 非空，有效 HTTPS URL | `https://www.tradingview.com/u/${authorName}/` |
| `publishedTime` | `string` | 非空 | 由 `TimeFormatter.formatPublishTime()` 生成 |
| `detailUrl` | `string` | 非空，有效 HTTPS URL | 直接取源数据 |

### **4.2.2 API 请求/响应模型**

```typescript
/** API 请求参数 */
interface IdeaApiRequest {
  sort: "recent";
  page: number;
  perPage: number;
}

/** API 响应结构（预估） */
interface IdeaApiResponse {
  results: Array<{
    id: string;
    title: string;
    author: {
      username: string;
    };
    published: number;  // Unix 时间戳
    url: string;
  }>;
  total: number;
}

/** DOM 解析中间模型 */
interface RawIdeaData {
  title: string;
  authorName: string;
  publishedTimestamp: number;
  detailUrl: string;
}
```

### **4.2.3 错误模型**

```typescript
/** 自定义错误基类 */
abstract class IdeaCliError extends Error {
  abstract readonly exitCode: ExitCode;
}

/** 网络错误 */
class NetworkError extends IdeaCliError {
  readonly exitCode = ExitCode.NetworkError;
  constructor(message: string, readonly cause?: Error) {
    super(message);
  }
}

/** 解析错误 */
class ParsingError extends IdeaCliError {
  readonly exitCode = ExitCode.ParsingError;
  constructor(message: string, readonly missingFields?: string[]) {
    super(message);
  }
}

/** 退出码枚举 */
enum ExitCode {
  Success = 0,
  GeneralError = 1,
  NetworkError = 2,
  ParsingError = 3,
}
```

### **4.2.4 终端能力模型**

```typescript
/** 终端能力检测结果 */
interface TerminalCapabilities {
  /** 是否支持 OSC8 超链接 */
  readonly osc8Supported: boolean;
  /** 是否支持真彩色（24bit） */
  readonly trueColorSupported: boolean;
  /** 终端名称标识 */
  readonly terminalName: string;
}
```

---

# **5. 架构补充设计**

## **5.1 依赖库选型**

| 用途 | 库名 | 版本 | 选型理由 |
|------|------|------|----------|
| HTTP 客户端 | `undici` | ^6.x | Node.js 官方推荐，内置 Fetch API 兼容层，性能优于 node-fetch，无外部依赖 |
| HTML 解析（DOM fallback） | `cheerio` | ^1.0 | 轻量级 HTML 解析器，jQuery 兼容 API，适用于服务端 DOM 解析 |
| CLI 参数解析 | `commander` | ^12.x | 成熟稳定，TypeScript 支持完善，自动生成帮助信息 |
| 终端颜色/样式 | `picocolors` | ^1.x | 极轻量（<1KB），运行时零依赖，比 chalk 更小 |
| 构建工具 | `tsup` | ^8.x | 基于 esbuild 极速构建，内置 shebang 处理和类型声明生成 |
| 类型检查 | `typescript` | ^5.x | 项目语言基础 |
| 测试框架 | `vitest` | ^2.x | 与 esbuild 生态兼容，速度快，API 兼容 Jest |

## **5.2 项目目录结构**

```
ideacli/
├── src/
│   ├── cli/
│   │   └── main.ts              # CLI 入口：参数解析、流程编排、全局错误处理
│   ├── core/
│   │   └── ideaService.ts       # 业务逻辑：抓取编排、排序、数据校验
│   ├── fetcher/
│   │   ├── apiFetcher.ts        # API 方案：构造请求、发送 HTTP、解析 JSON 响应
│   │   ├── domFetcher.ts        # DOM 方案：获取 HTML、解析页面提取数据
│   │   └── retry.ts             # 重试策略：指数退避、最大重试次数控制
│   ├── formatter/
│   │   ├── ideaFormatter.ts     # 列表格式化：组装序号、标题、作者、时间
│   │   └── timeFormatter.ts     # 时间格式化：当天/非当天格式转换
│   ├── terminal/
│   │   ├── osc8.ts              # OSC8 超链接：构造 ANSI 转义序列
│   │   └── detector.ts          # 终端检测：判断 OSC8 支持能力
│   ├── types/
│   │   └── index.ts             # 类型定义：TradingIdea、错误类型、枚举
│   └── errors/
│       └── index.ts             # 错误类：NetworkError、ParsingError
├── tests/
│   ├── apiFetcher.test.ts
│   ├── domFetcher.test.ts
│   ├── ideaFormatter.test.ts
│   ├── timeFormatter.test.ts
│   ├── osc8.test.ts
│   └── detector.test.ts
├── dist/                        # 构建输出（gitignore）
├── package.json
├── tsconfig.json
├── tsup.config.ts
├── vitest.config.ts
├── .gitignore
└── README.md
```

## **5.3 关键实现流程图**

### **5.3.1 主流程**

```
┌─────────────┐
│  解析 CLI 参数 │
└──────┬──────┘
       │
       ▼
┌─────────────────┐
│ 检测终端 OSC8 能力│
└──────┬──────────┘
       │
       ▼
┌──────────────────────────────┐
│  尝试 API 方案获取数据         │
│  (apiFetcher.fetchIdeas(5))  │
└──────┬───────────────────────┘
       │
       ├── 成功 ──▶ ┌───────────────────┐
       │            │ 校验数据完整性      │
       │            └────────┬──────────┘
       │                     │
       └── 失败 ──▶ ┌───────────────────────┐
                    │ 降级：DOM 方案获取数据   │
                    │ (domFetcher.fetchIdeas) │
                    └────────┬──────────────┘
                             │
                    ┌────────┴────────┐
                    │ 成功             │ 失败
                    ▼                  ▼
             ┌──────────┐    ┌──────────────────┐
             │ 校验数据  │    │ stderr 输出错误信息│
             └────┬─────┘    │ exit(ParsingError)│
                  │          └──────────────────┘
                  ▼
┌──────────────────────────────────┐
│  格式化输出                       │
│  (ideaFormatter.formatIdeas)     │
│  根据 OSC8 支持情况选择渲染方式    │
└──────┬───────────────────────────┘
       │
       ▼
┌─────────────────┐
│  输出到 stdout    │
└──────┬──────────┘
       │
       ▼
┌────────────┐
│  exit(0)    │
└────────────┘
```

### **5.3.2 网络请求重试流程**

```
┌────────────┐
│ 发送请求(i) │  i = 0
└──────┬─────┘
       │
       ▼
┌──────────────┐     ┌────────────┐
│ 请求成功？    │──否─▶│ i < 2?     │
└──────┬───────┘     └──────┬─────┘
       │是                  │是          │否
       ▼                    ▼            ▼
┌──────────┐  ┌────────────────┐  ┌──────────────┐
│ 返回响应  │  │ 等待 2^i 秒     │  │ 抛出         │
└──────────┘  │ i++            │  │ NetworkError │
              │ 重新发送请求    │  └──────────────┘
              └────────────────┘
```

## **5.4 发布时间格式化规则**

```typescript
function formatPublishTime(date: Date): string {
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();

  if (isToday) {
    const hoursAgo = Math.floor(
      (now.getTime() - date.getTime()) / (1000 * 60 * 60)
    );
    return `${hoursAgo} hours ago`;
  }

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];
  return `${months[date.getMonth()]} ${date.getDate()}`;
}
```

## **5.5 OSC8 超链接构造规范**

```typescript
const OSC8 = {
  /** OSC8 超链接起始：ESC ] 8 ; params ; URI BEL */
  open(url: string): string {
    return `\x1b]8;;${url}\x07`;
  },
  /** OSC8 超链接结束：ESC ] 8 ; ; BEL */
  close(): string {
    return `\x1b]8;;\x07`;
  },
  /** 构造完整的 OSC8 超链接 */
  link(text: string, url: string): string {
    return `${OSC8.open(url)}${text}${OSC8.close()}`;
  },
};
```

## **5.6 终端 OSC8 支持检测规则**

| 环境变量 | 值 | 支持判定 |
|----------|-----|----------|
| `TERM_PROGRAM` | `iTerm2` | ✅ 支持（版本 ≥ 3.1） |
| `TERM_PROGRAM` | `WezTerm` | ✅ 支持 |
| `TERM_PROGRAM` | `Hyper` | ✅ 支持 |
| `TERM_PROGRAM` | `vscode` | ✅ 支持（集成终端） |
| `TERM_PROGRAM` | `mintty` | ✅ 支持 |
| `VTE_VERSION` | ≥ 5100 | ✅ 支持（GNOME Terminal 等） |
| `WT_SESSION` | 存在 | ✅ 支持（Windows Terminal） |
| `TERM` | `screen` 或 `tmux` | ❌ 不支持（除非 tmux ≥ 2.6） |
| 其他/无法识别 | — | ❌ 保守判定为不支持 |

## **5.7 输出格式示例**

### **支持 OSC8 的输出**

```
Latest Trading Ideas from TradingView:

1. EUR/USD - Bearish Gartley Pattern    by JohnTrader   · 2 hours ago
   ^^^^ 可点击链接 ^^^^                   ^^^ 可点击链接 ^^^

2. Gold Analysis - Key Support Level     by GoldAnalyst  · 5 hours ago

3. SPX500 - Elliott Wave Count          by WaveTrader   · Apr 26

4. BTC Dominance - Alt Season Ahead?    by CryptoMaster · Apr 25

5. NZD/JPY - Bullish Divergence         by FXPro        · Apr 25
```

> 注：标题和作者名称均为 OSC8 可点击超链接，终端中显示为带下划线的彩色文本。

### **不支持 OSC8 的输出（降级）**

```
Latest Trading Ideas from TradingView:

1. EUR/USD - Bearish Gartley Pattern
   https://www.tradingview.com/chart/EURUSD/...
   by JohnTrader (https://www.tradingview.com/u/JohnTrader/) · 2 hours ago

2. Gold Analysis - Key Support Level
   https://www.tradingview.com/chart/GOLD/...
   by GoldAnalyst (https://www.tradingview.com/u/GoldAnalyst/) · 5 hours ago
```

## **5.8 tsconfig.json 配置**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist", "tests"]
}
```
