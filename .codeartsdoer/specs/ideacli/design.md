# **1. 实现模型**

## **1.1 上下文视图**

ideacli 作为终端 CLI 工具，处于用户与 TradingView 网站之间的桥梁位置。用户通过终端执行命令（可选指定 `--author` 参数），ideacli 负责从 TradingView 获取数据并格式化输出到终端。

```
┌─────────────┐      ┌──────────────┐      ┌──────────────────────┐
│  CLI 用户    │─────▶│   ideacli    │─────▶│  TradingView 网站    │
│  (终端)      │◀─────│  (Node.js)   │◀─────│  (HTML 嵌入 JSON)   │
└─────────────┘      └──────────────┘      └──────────────────────┘
       │                     │                       │
       │                     │                       │
       ▼                     ▼                       ▼
┌─────────────┐      ┌──────────────┐      ┌──────────────────────┐
│ 系统默认浏览器│      │  终端 stdout  │      │  作者主页 (验证用)   │
│ (点击超链接)  │      │  (格式化输出) │      │  /u/<author>/       │
└─────────────┘      └──────────────┘      └──────────────────────┘
```

**关键上下文交互**：
1. CLI 用户执行 `ideacli` 命令（可选 `--author <username>`） → ideacli 启动抓取流程
2. ideacli → TradingView Ideas 页面：通过 HTTP 请求获取 HTML 页面，从嵌入的 JSON 数据中提取 Ideas 列表
3. 当指定 `--author` 时，ideacli → TradingView 作者主页：验证作者是否存在（检查 SSR 数据中的 `username` 字段）
4. 当指定 `--author` 时，ideacli → TradingView Ideas 页面（多页）：从全局 Ideas 页面按 `authorName` 过滤，支持多页获取和去重
5. TradingView → ideacli：返回 HTML 页面（内含嵌入的 JSON 数据）
6. ideacli → 终端 stdout：输出 OSC8 格式化的可点击超链接列表
7. 用户点击超链接 → 系统默认浏览器打开目标 URL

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
│  数据抓取编排 · 作者过滤 · 结果排序 · 数据校验      │
└────────┬───────────────────────────┬─────────────┘
         │                           │
         ▼                           ▼
┌─────────────────────┐  ┌──────────────────────────┐
│    数据获取层         │  │     终端输出层            │
│ (src/fetcher/)       │  │  (src/formatter/)        │
│ HTTP 请求 · HTML 获取 │  │  OSC8 超链接 · 格式化    │
│ 嵌入 JSON 解析       │  │  降级处理 · 列表渲染      │
│ 作者验证 · 作者过滤   │  │  时间格式化              │
│ 代理支持 · 重试策略   │  │                          │
└─────────────────────┘  └──────────────────────────┘
         │                           │
         ▼                           ▼
┌─────────────────────┐  ┌──────────────────────────┐
│   外部依赖           │  │    终端能力检测            │
│  (undici + ProxyAgent)│  │  (src/terminal/)         │
└─────────────────────┘  └──────────────────────────┘
```

**模块职责概览**：

| 模块 | 职责 | 关键输出 |
|------|------|----------|
| CLI 入口层 | 解析命令行参数（含 `--author`）、编排整体流程、全局错误捕获 | 进程退出码 |
| 业务逻辑层 | 编排抓取→解析→过滤→格式化→输出流程，数据排序与校验 | `TradingIdea[]` |
| 数据获取层 | HTTP 请求 HTML 页面、解析嵌入 JSON 数据、作者验证、作者过滤、多页获取去重、代理支持、重试 | 原始 Ideas 数据 |
| 终端输出层 | OSC8 超链接构造、列表格式化、时间格式化、降级输出 | 格式化文本到 stdout |
| 终端能力检测 | 检测终端是否支持 OSC8、color rendering 能力 | 支持能力标志 |

## **1.3 实现设计文档**

### **1.3.1 数据抓取方案**

**方案选型：HTML 页面嵌入 JSON 数据提取**

经技术调研，TradingView 的内部 API（如 `POST /api/v1/ideas/list/`）返回 403 Forbidden，无法直接调用。因此采用 HTML 页面解析方案：从 TradingView 页面的 `<script>` 标签中提取嵌入的 JSON 数据。

**数据获取流程**：

1. 请求 `https://www.tradingview.com/ideas/` 获取完整 HTML
2. 使用 cheerio 解析 HTML，遍历 `<script>` 标签
3. 定位包含 `"ideas"` 和 `"items"` 关键字的 `<script>` 内容
4. 解析 JSON，从 `data[key].data.data.ideas.data.items` 路径提取 Ideas 列表
5. 映射每个 item 的 `name`（标题）、`user.username`（作者）、`date_timestamp`（时间戳）、`chart_url`（详情 URL）

**嵌入 JSON 数据结构**（从 HTML 页面提取）：

```typescript
interface EmbeddedIdeaItem {
  name: string;             // Idea 标题
  user: {
    username: string;       // 作者用户名
  };
  date_timestamp: number;   // Unix 时间戳（秒）
  chart_url: string;        // 详情页 URL
}
```

**数据提取路径**：`JSON → data[key].data.data.ideas.data.items → EmbeddedIdeaItem[]`

**DOM 解析 fallback 方案**：

若嵌入 JSON 提取失败，降级为 DOM 元素解析：
1. 选择器 `div.tv-card` 匹配 Idea 卡片
2. `a.tv-card__title` 提取标题和详情 URL
3. `a.tv-card__author-name` 提取作者名
4. `span.tv-card__time[data-timestamp]` 提取发布时间戳

### **1.3.2 --author 作者过滤方案**

**方案概述**：指定 `--author <username>` 时，从全局 Ideas 页面获取数据并按作者名过滤，而非直接从作者主页 API 获取数据。

**方案决策理由**：
- TradingView 内部 API 返回 403，无法直接按作者查询
- 作者主页 HTML 中虽然包含 Ideas 数据，但结构和全局页面一致，且需要额外解析逻辑
- 从全局 Ideas 页面按 `authorName` 字段过滤更为可靠和简洁

**完整流程**：

1. **作者验证**：访问 `https://www.tradingview.com/u/<authorName>/` 检查作者是否存在
   - HTTP 404 → 抛出 `ParsingError`：`Author "<authorName>" not found on TradingView.`
   - 非 200 响应 → 抛出 `NetworkError`
   - 解析作者主页 SSR 数据：在 `<script>` 标签中查找包含 `"username"` 和 `"statistics"` 的 JSON，验证 `ssrData.username` 字段存在
   - SSR 数据中无 `username` → 抛出 `ParsingError`：作者不存在

2. **多页获取与过滤**：从全局 `/ideas/` 页面逐页获取数据，按 `authorName` 过滤
   - 每页默认 24 条数据
   - 最多获取 `MAX_PAGES_FOR_AUTHOR`（5）页
   - 使用 `Set<detailUrl>` 对结果去重，避免重复
   - 每页提取后立即按 `authorName` 过滤，累加到结果集
   - 当结果数量 ≥ `count` 时提前终止

3. **结果排序与截取**：按 `publishedTimestamp` 降序排序，截取前 `count` 条

4. **空结果处理**：若过滤后无任何结果，抛出 `ParsingError`：`No ideas found for author "<authorName>".`

**作者验证 SSR 数据提取**：

```typescript
// 从作者主页 HTML 中查找 SSR 数据验证作者存在
author$("script").each((_i, el) => {
  const content = author$(el).html() || "";
  if (content.includes('"username"') && content.includes('"statistics"')) {
    const data = JSON.parse(content);
    for (const key of Object.keys(data)) {
      if (data[key]?.ssrData?.username) {
        authorExists = true;
        return;
      }
    }
  }
});
```

### **1.3.3 代理支持方案**

**方案选型**：通过 undici `ProxyAgent` 读取环境变量配置代理

**支持的代理环境变量**（按优先级排列）：
1. `HTTPS_PROXY`
2. `https_proxy`
3. `HTTP_PROXY`
4. `http_proxy`

**实现方式**：
- 使用 undici 的 `ProxyAgent` 构造代理调度器
- 无代理配置时使用默认 `Agent`
- 调度器全局缓存，避免重复创建
- 在所有 HTTP 请求中通过 `dispatcher` 选项注入

```typescript
function getDispatcher(): ProxyAgent | Agent {
  const proxyUrl = process.env.HTTPS_PROXY ?? process.env.https_proxy
    ?? process.env.HTTP_PROXY ?? process.env.http_proxy;
  return proxyUrl ? new ProxyAgent(proxyUrl) : new Agent();
}
```

### **1.3.4 终端格式化输出方案**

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
   by TradingMaster · 3hrs
```

**支持 OSC8 的输出格式**：

```
1. [BTC/USD - Potential Breakout]  by [TradingMaster] · 3hrs
```

其中方括号内容为可点击超链接（实际显示为带下划线的彩色文本）。

### **1.3.5 CLI 入口设计**

**命令格式**：

```bash
ideacli [options]
```

**支持的选项**：

| 选项 | 简写 | 类型 | 默认值 | 说明 |
|------|------|------|--------|------|
| `--author` | `-a` | string | — | 指定作者用户名，获取该作者的 Trading Ideas |
| `--count` | `-c` | number | 5 | 抓取的 Idea 数量（1-20） |
| `--no-link` | | boolean | false | 禁用 OSC8 超链接，使用纯文本输出 |
| `--help` | `-h` | | | 显示帮助信息 |
| `--version` | `-v` | | | 显示版本号 |

> **注意**：`--author` 选项接受一个必填的 `<username>` 参数。指定时从全局 Ideas 页面获取数据并按作者名过滤；未指定时行为与原有版本一致。

**流程编排**：

```
main()
  ├── 解析 CLI 参数（author, count, no-link）
  ├── 检测终端 OSC8 支持能力
  ├── 判断是否指定 --author
  │     ├── 指定 --author
  │     │     ├── 验证作者是否存在（访问作者主页检查 SSR 数据）
  │     │     ├── 从全局 Ideas 页面逐页获取数据
  │     │     ├── 按 authorName 过滤并去重
  │     │     └── 返回该作者的 TradingIdea[]
  │     └── 未指定 --author
  │           ├── 尝试嵌入 JSON 提取方案获取数据
  │           ├── 若提取失败 → 降级到 DOM 解析方案
  │           └── 返回 TradingIdea[]
  ├── 排序、校验数据完整性、截取 count 条
  ├── 调用 formatter.formatIdeas(ideas, osc8Supported, noLink)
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

### **1.3.6 错误处理方案**

**语义化退出码**：

| 退出码 | 含义 | 触发场景 |
|--------|------|----------|
| 0 | 成功 | 正常获取并输出数据 |
| 1 | 通用错误 | 未知异常、参数错误 |
| 2 | 网络错误 | DNS 解析失败、连接超时、HTTP 非 2xx 响应 |
| 3 | 解析错误 | 嵌入 JSON 解析失败、DOM 解析失败、字段缺失、作者不存在 |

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
- 请求超时：设置 15 秒超时
- 重试策略：最多重试 2 次（总共最多 3 次请求），使用指数退避
- HTTP 状态码处理：404（作者不存在）→ `ParsingError`；其他 4xx/5xx → `NetworkError`

**解析错误处理**：
- 嵌入 JSON 中缺少预期字段时抛出 `ParsingError`
- DOM 结构变化导致选择器匹配失败时抛出 `ParsingError`
- 作者主页 SSR 数据中无 `username` 字段时抛出 `ParsingError`
- 所有解析错误输出到 stderr，包含具体错误信息

**错误消息格式**：

```
Network error: TradingView returned HTTP 503
Parsing error: Unable to extract data from TradingView page.
Parsing error: Author "NonExistentUser" not found on TradingView.
Parsing error: No ideas found for author "SomeUser".
```

### **1.3.7 构建与分发方案**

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
main.ts → ideaService.ts → fetcher/domFetcher.ts (fetchIdeas / fetchIdeasByAuthor)
                          ↘ fetcher/apiFetcher.ts (fetchIdeas)
       → formatter/ideaFormatter.ts → terminal/osc8.ts
                                     ↘ terminal/detector.ts
       → fetcher/proxy.ts (getDispatcher)
```

**依赖注入原则**：数据获取层和终端输出层通过接口抽象，业务逻辑层不直接依赖具体实现，便于测试和替换。

## **2.2 接口清单**

### **2.2.1 TradingIdea 数据类型**

```typescript
interface TradingIdea {
  /** 序号，1 为最新 */
  readonly index: number;
  /** 文章完整标题 */
  readonly title: string;
  /** 作者用户名 */
  readonly authorName: string;
  /** 作者主页 URL */
  readonly authorUrl: string;
  /** 发布时间（Date 对象，用于排序） */
  readonly publishedAt: Date;
  /** 发布时间（已格式化为显示文本） */
  readonly publishedTime: string;
  /** 文章详情页 URL */
  readonly detailUrl: string;
}
```

### **2.2.2 业务逻辑接口（ideaService）**

```typescript
/**
 * 获取 Trading Ideas 列表
 * @param count - 获取数量，默认 5
 * @param authorName - 可选作者名，指定时按作者过滤
 * @returns 按发布时间降序排列的 TradingIdea 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 数据解析失败或作者不存在
 */
function fetchIdeas(count?: number, authorName?: string): Promise<TradingIdea[]>;
```

**分支逻辑**：
- `authorName` 有值 → 调用 `domFetcher.fetchIdeasByAuthor(authorName, count)`
- `authorName` 无值 → 先尝试 `apiFetcher.fetchIdeas(count)`，失败后降级到 `domFetcher.fetchIdeas(count)`

### **2.2.3 DOM Fetcher 接口**

```typescript
/**
 * 从全局 Ideas 页面获取 Ideas 列表（嵌入 JSON 提取 + DOM fallback）
 * @param count - 获取数量
 * @returns TradingIdea 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 数据解析失败
 */
function fetchIdeas(count?: number): Promise<TradingIdea[]>;

/**
 * 按作者名过滤获取指定作者的 Ideas 列表
 * @param authorName - 作者用户名
 * @param count - 获取数量，默认 5
 * @returns 该作者的 TradingIdea 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 作者不存在或数据解析失败
 */
function fetchIdeasByAuthor(authorName: string, count?: number): Promise<TradingIdea[]>;
```

**`fetchIdeasByAuthor` 内部流程**：
1. 访问作者主页验证作者存在（HTTP 404 → `ParsingError`，SSR 数据无 username → `ParsingError`）
2. 从全局 Ideas 页面逐页获取数据（最多 5 页），按 `authorName` 过滤
3. 使用 `Set<detailUrl>` 去重
4. 结果数 ≥ count 时提前终止
5. 按时间降序排序，截取前 count 条

### **2.2.4 API Fetcher 接口**

```typescript
/**
 * 通过 TradingView 内部 API 获取 Ideas 列表（备用方案）
 * @param count - 获取数量
 * @returns TradingIdea 数组
 * @throws NetworkError - API 请求失败（当前返回 403）
 */
function fetchIdeas(count?: number): Promise<TradingIdea[]>;
```

> **注意**：由于 TradingView API 返回 403，当前此接口作为备用方案保留，实际使用 DOM Fetcher 方案。

### **2.2.5 代理调度器接口**

```typescript
/**
 * 获取 HTTP 请求调度器（代理或默认）
 * 读取 HTTPS_PROXY/HTTP_PROXY 环境变量配置代理
 * @returns undici ProxyAgent 或 Agent 实例
 */
function getDispatcher(): ProxyAgent | Agent;
```

### **2.2.6 终端输出接口**

```typescript
interface IdeaFormatter {
  /**
   * 将 TradingIdea 列表格式化为终端输出字符串
   * @param ideas - Ideas 列表
   * @param osc8Supported - 终端是否支持 OSC8
   * @param noLink - 是否禁用超链接
   * @returns 格式化的多行文本
   */
  formatIdeas(ideas: TradingIdea[], osc8Supported: boolean, noLink: boolean): string;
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

### **2.2.7 时间格式化接口**

```typescript
interface TimeFormatter {
  /**
   * 将发布时间格式化为显示文本
   * - 24 小时内：显示 "Xhrs" 或 "1hr"
   * - 超过 24 小时：显示 "Xdays" 或 "1day"
   * @param date - 发布时间
   * @param now - 当前时间（可选，便于测试）
   * @returns 格式化后的时间文本
   */
  formatPublishTime(date: Date, now?: Date): string;
}
```

### **2.2.8 重试策略接口**

```typescript
/**
 * 带重试的请求执行器
 * @param requestFn - 请求函数
 * @param maxRetries - 最大重试次数，默认 2
 * @returns 请求结果
 * @throws NetworkError - 重试耗尽后仍失败
 */
function retryRequest<T>(requestFn: () => Promise<T>, maxRetries?: number): Promise<T>;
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
  readonly publishedAt: Date;
  readonly publishedTime: string;
  readonly detailUrl: string;
}
```

**字段约束**：

| 字段 | 类型 | 约束 | 派生规则 |
|------|------|------|----------|
| `index` | `number` | 1 ≤ value ≤ count，整数 | 按时间降序分配 |
| `title` | `string` | 非空，不可截断 | 直接取源数据 `name` |
| `authorName` | `string` | 非空 | 直接取源数据 `user.username` |
| `authorUrl` | `string` | 非空，有效 HTTPS URL | `https://www.tradingview.com/u/${authorName}/` |
| `publishedAt` | `Date` | 非空 | 由 `date_timestamp * 1000` 构造 |
| `publishedTime` | `string` | 非空 | 由 `TimeFormatter.formatPublishTime()` 生成 |
| `detailUrl` | `string` | 非空，有效 HTTPS URL | 直接取源数据 `chart_url` |

### **4.2.2 嵌入 JSON 中间模型**

```typescript
/** 从 HTML 嵌入 JSON 中提取的原始数据 */
interface RawIdeaData {
  /** Idea 标题 */
  title: string;
  /** 作者用户名 */
  authorName: string;
  /** 发布时间 Unix 时间戳（秒） */
  publishedTimestamp: number;
  /** 详情页 URL */
  detailUrl: string;
}
```

### **4.2.3 API 请求/响应模型**

```typescript
/** API 请求参数 */
interface IdeaApiRequest {
  sort: "recent";
  page: number;
  perPage: number;
}

/** API 响应结构（预估，当前返回 403 不可用） */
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
```

### **4.2.4 错误模型**

```typescript
/** 自定义错误基类 */
abstract class IdeaCliError extends Error {
  abstract readonly exitCode: ExitCode;
}

/** 网络错误 */
class NetworkError extends IdeaCliError {
  readonly exitCode = ExitCode.NetworkError;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
  }
}

/** 解析错误 */
class ParsingError extends IdeaCliError {
  readonly exitCode = ExitCode.ParsingError;
  readonly missingFields?: string[];
  constructor(message: string, options?: { missingFields?: string[]; cause?: unknown }) {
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

### **4.2.5 终端能力模型**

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
| HTTP 客户端 | `undici` | ^6.x | Node.js 官方推荐，内置 Fetch API 兼容层，支持 ProxyAgent，性能优于 node-fetch |
| HTML 解析 | `cheerio` | ^1.0 | 轻量级 HTML 解析器，jQuery 兼容 API，适用于嵌入 JSON 提取和 DOM fallback |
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
│   │   └── main.ts              # CLI 入口：参数解析（含 --author）、流程编排、全局错误处理
│   ├── core/
│   │   └── ideaService.ts       # 业务逻辑：抓取编排、作者过滤分发、排序、数据校验
│   ├── fetcher/
│   │   ├── apiFetcher.ts        # API 方案（备用）：构造请求、发送 HTTP、解析 JSON 响应
│   │   ├── domFetcher.ts        # DOM 方案：HTML 获取、嵌入 JSON 提取、DOM fallback、作者验证、作者过滤
│   │   ├── proxy.ts             # 代理支持：ProxyAgent 构建、环境变量读取、调度器缓存
│   │   └── retry.ts             # 重试策略：指数退避、最大重试次数控制
│   ├── formatter/
│   │   ├── ideaFormatter.ts     # 列表格式化：组装序号、标题、作者、时间
│   │   └── timeFormatter.ts     # 时间格式化：Xhrs/Xhr 和 Xdays/Xday 格式
│   ├── terminal/
│   │   ├── osc8.ts              # OSC8 超链接：构造 ANSI 转义序列
│   │   └── detector.ts          # 终端检测：判断 OSC8 支持能力
│   ├── types/
│   │   └── index.ts             # 类型定义：TradingIdea（含 publishedAt）、错误类型、枚举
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

### **5.3.1 主流程（含 --author 分支）**

```
┌─────────────┐
│  解析 CLI 参数 │
│  (author,    │
│   count,     │
│   no-link)   │
└──────┬──────┘
       │
       ▼
┌─────────────────┐
│ 检测终端 OSC8 能力│
└──────┬──────────┘
       │
       ▼
┌──────────────────────┐
│  是否指定 --author?   │
└──────┬───────────────┘
       │                        │
       │ 是                     │ 否
       ▼                        ▼
┌──────────────────────┐  ┌──────────────────────────┐
│  验证作者是否存在      │  │  尝试嵌入 JSON 提取方案   │
│  (访问作者主页         │  │  (domFetcher.fetchIdeas) │
│   检查 SSR 数据)       │  └────────┬───────────────┘
└──────┬───────────────┘           │
       │                           ├── 成功 ──▶ 校验数据
       │ 404/不存在                 │
       ▼                           └── 失败 ──▶ 降级 DOM 解析
┌──────────────────────┐                          │
│ ParsingError:         │                          ▼
│ Author not found      │                   校验数据
└──────────────────────┘
       │
       │ 验证通过
       ▼
┌──────────────────────────────────┐
│  从全局 Ideas 页面逐页获取数据    │
│  按 authorName 过滤并去重         │
│  (最多 5 页，≥ count 时提前终止)  │
└──────┬───────────────────────────┘
       │
       ▼
┌───────────────────┐
│ 校验数据完整性      │
│ 排序 · 截取 count 条│
└────────┬──────────┘
         │
         ▼
┌──────────────────────────────────┐
│  格式化输出                       │
│  (ideaFormatter.formatIdeas)     │
│  根据 OSC8/noLink 选择渲染方式    │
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

### **5.3.2 --author 作者过滤流程**

```
┌─────────────────────────────┐
│  访问作者主页                │
│  /u/<authorName>/           │
└──────┬──────────────────────┘
       │
       ▼
┌──────────────────┐
│  HTTP 状态码？    │
└──────┬───────────┘
       │
       ├── 404 ──▶ ParsingError: Author not found
       │
       ├── 非 200 ──▶ NetworkError
       │
       └── 200 ──▶ 解析 SSR 数据检查 username
                     │
                     ├── 无 username ──▶ ParsingError: Author not found
                     │
                     └── username 存在 ──▶ 继续获取 Ideas
       │
       ▼
┌─────────────────────────────┐
│  page = 0                   │
│  allRawData = []            │
│  seenUrls = Set<>           │
└──────┬──────────────────────┘
       │
       ▼
┌──────────────────────────────┐
│  获取 Ideas 页面 (page)       │
│  提取嵌入 JSON 数据           │
└──────┬───────────────────────┘
       │
       ▼
┌──────────────────────────────────┐
│  按 authorName 过滤              │
│  去重 (seenUrls Set)             │
│  累加到 allRawData               │
└──────┬───────────────────────────┘
       │
       ▼
┌───────────────────────────┐
│  allRawData.length ≥ count │
│  或 page ≥ MAX_PAGES?     │
└──────┬────────────────────┘
       │
       ├── 否 ──▶ page++ → 继续获取下一页
       │
       └── 是 ──▶ 排序 · 截取 → 返回结果
```

### **5.3.3 网络请求重试流程**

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

时间格式化采用简洁的 Xhrs/Xhr 和 Xdays/Xday 格式：

```typescript
function formatPublishTime(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffHours < 24) {
    const h = Math.max(0, diffHours);
    return `${h}hr${h === 1 ? '' : 's'}`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}day${diffDays === 1 ? '' : 's'}`;
}
```

**格式化示例**：

| 距今时间 | 输出格式 |
|----------|----------|
| 0 小时 | `0hrs` |
| 1 小时 | `1hr` |
| 3 小时 | `3hrs` |
| 24 小时 | `1day` |
| 72 小时 | `3days` |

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

1. EUR/USD - Bearish Gartley Pattern    by JohnTrader   · 2hrs
   ^^^^ 可点击链接 ^^^^                   ^^^ 可点击链接 ^^^

2. Gold Analysis - Key Support Level     by GoldAnalyst  · 5hrs

3. SPX500 - Elliott Wave Count          by WaveTrader   · 1day

4. BTC Dominance - Alt Season Ahead?    by CryptoMaster · 3days

5. NZD/JPY - Bullish Divergence         by FXPro        · 5days
```

> 注：标题和作者名称均为 OSC8 可点击超链接，终端中显示为带下划线的彩色文本。

### **指定 --author 的输出**

```
Latest Trading Ideas by JohnTrader:

1. EUR/USD - Bearish Gartley Pattern    · 2hrs
2. GBP/JPY - Momentum Setup             · 8hrs
3. AUD/USD - Trend Continuation         · 1day
4. USD/CAD - Reversal Pattern           · 2days
5. NZD/USD - Breakout Alert             · 4days
```

### **不支持 OSC8 的输出（降级）**

```
Latest Trading Ideas from TradingView:

1. EUR/USD - Bearish Gartley Pattern
   https://www.tradingview.com/chart/EURUSD/...
   by JohnTrader (https://www.tradingview.com/u/JohnTrader/) · 2hrs

2. Gold Analysis - Key Support Level
   https://www.tradingview.com/chart/GOLD/...
   by GoldAnalyst (https://www.tradingview.com/u/GoldAnalyst/) · 5hrs
```

## **5.8 代理支持设计**

| 配置项 | 值 | 说明 |
|--------|-----|------|
| `HTTPS_PROXY` | `http://proxy:port` | HTTPS 代理（最高优先级） |
| `https_proxy` | `http://proxy:port` | HTTPS 代理（小写变体） |
| `HTTP_PROXY` | `http://proxy:port` | HTTP 代理 |
| `http_proxy` | `http://proxy:port` | HTTP 代理（小写变体） |

- 调度器全局缓存，进程生命周期内仅创建一次
- 所有 HTTP 请求（全局 Ideas 页面、作者主页验证）均通过 `dispatcher` 选项注入
- 使用 undici 原生 `ProxyAgent`，无需额外依赖

## **5.9 tsconfig.json 配置**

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
