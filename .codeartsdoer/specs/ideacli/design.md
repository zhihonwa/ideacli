# **1. 实现模型**

## **1.1 上下文视图**

ideacli 作为终端 CLI 工具，处于用户与 TradingView 网站之间的桥梁位置。用户通过终端执行命令（可选指定 `--author`、`--symbol` 或 `--news` 参数），ideacli 负责从 TradingView 获取数据并格式化输出到终端。

```
┌─────────────┐      ┌──────────────┐      ┌──────────────────────┐
│  CLI 用户    │─────▶│   ideacli    │─────▶│  TradingView 网站    │
│  (终端)      │◀─────│  (Node.js)   │◀─────│  (API + HTML)        │
└─────────────┘      └──────────────┘      └──────────────────────┘
       │                     │                       │
       │                     │                       │
       ▼                     ▼                       ▼
┌─────────────┐      ┌──────────────┐      ┌──────────────────────┐
│ 系统默认浏览器│      │  终端 stdout  │      │  TradingView API     │
│ (点击超链接)  │      │  (格式化输出) │      │  /api/v1/ideas/      │
└─────────────┘      └──────────────┘      └──────────────────────┘
```

**关键上下文交互**：
1. CLI 用户执行 `ideacli` 命令（可选 `--author <username>`、`--symbol <symbolname>` 或 `--news`） → ideacli 启动抓取流程
2. 当指定 `--news` 时，ideacli → TradingView News Flow 页面：请求 `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex` 获取外汇新闻列表
3. 当指定 `--symbol` 时，ideacli → TradingView API：调用 `GET /api/v1/ideas/?sort=recent&symbol=<symbolName>` 获取该 symbol 的 Ideas
4. 当指定 `--author` 时，ideacli → TradingView API：调用 `GET /api/v1/ideas/?by=<authorName>` 获取该作者的 Ideas
5. 默认（无 `--author` / `--symbol` / `--news`）时，ideacli → TradingView API：调用 `POST /api/v1/ideas/list/` 获取全局最新 Ideas；若 API 失败则降级到 HTML 嵌入 JSON 提取方案
6. HTML 嵌入 JSON 降级方案：ideacli → TradingView Ideas 页面 → 解析 `<script>` 标签中嵌入的 JSON 数据
7. TradingView → ideacli：返回 JSON API 响应或 HTML 页面
8. ideacli → 终端 stdout：输出 OSC8 格式化的可点击超链接列表
9. 用户点击超链接 → 系统默认浏览器打开目标 URL

## **1.2 服务/组件总体架构**

ideacli 采用分层架构，从上到下分为 CLI 入口层、业务逻辑层、数据获取层和终端输出层：

```
┌──────────────────────────────────────────────────┐
│                  CLI 入口层                       │
│              (src/cli/main.ts)                    │
│  命令行参数解析 · 流程编排 · 参数互斥校验 · 错误处理│
└────────────────────┬─────────────────────────────┘
                     │
                     ▼
┌──────────────────────────────────────────────────┐
│                 业务逻辑层                        │
│            (src/core/ideaService.ts)              │
│  数据抓取编排 · 优先级分发 · 结果排序 · 数据校验    │
└────────┬───────────────────────────┬─────────────┘
         │                           │
         ▼                           ▼
┌─────────────────────┐  ┌──────────────────────────┐
│    数据获取层         │  │     终端输出层            │
│ (src/fetcher/)       │  │  (src/formatter/)        │
│ API 请求 · HTML 获取  │  │  OSC8 超链接 · 格式化    │
│ 嵌入 JSON 解析       │  │  降级处理 · 列表渲染      │
│ 代理支持 · 重试策略   │  │  时间格式化              │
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
| CLI 入口层 | 解析命令行参数（含 `--author`、`--symbol`、`--news`）、编排整体流程、参数互斥校验、全局错误捕获 | 进程退出码 |
| 业务逻辑层 | 编排抓取→解析→格式化→输出流程，按优先级分发（news → symbol → author → 默认），数据排序与校验 | `TradingIdea[]` 或 `ForexNews[]` |
| 数据获取层 | API 请求获取 Ideas（全局/按作者/按 symbol）、News Flow 页面获取与解析、HTML 页面嵌入 JSON 解析（降级方案）、代理支持、重试 | 原始 Ideas/News 数据 |
| 终端输出层 | OSC8 超链接构造、列表格式化、时间格式化、降级输出 | 格式化文本到 stdout |
| 终端能力检测 | 检测终端是否支持 OSC8、color rendering 能力 | 支持能力标志 |

## **1.3 实现设计文档**

### **1.3.1 数据抓取方案**

**方案选型：TradingView 内部 API 优先 + HTML 嵌入 JSON 降级**

经技术调研，TradingView 提供以下可用的内部 API 端点：

| 场景 | API 端点 | HTTP 方法 | 说明 |
|------|----------|-----------|------|
| 全局最新 Ideas | `POST /api/v1/ideas/list/` | POST | 请求体 `{ sort: "recent", page: 1, perPage: count }`，当前可能返回 403 |
| 按作者查询 | `GET /api/v1/ideas/?by=<authorName>&page=1&per_page=<count>&locale=en` | GET | 返回该作者的 Ideas JSON |
| 按 symbol 查询 | `GET /api/v1/ideas/?sort=recent&symbol=<symbolName>&page=1&per_page=<count>&locale=en` | GET | 返回该 symbol 的 Ideas JSON |
| 顶级外汇新闻 | `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex` | GET（HTML 页面） | News Flow 页面，需解析嵌入 JSON 或 DOM 提取新闻列表 |

**全局 Ideas 获取流程（双方案降级）**：

1. **首选方案**：调用 `POST /api/v1/ideas/list/` API
2. 若 API 返回 403 或其他错误 → **降级到 HTML 嵌入 JSON 提取方案**：
   - 请求 `https://www.tradingview.com/ideas/` 获取完整 HTML
   - 使用 cheerio 解析 HTML，遍历 `<script>` 标签
   - 定位包含 `"ideas"` 和 `"items"` 关键字的 `<script>` 内容
   - 解析 JSON，从 `data[key].data.data.ideas.data.items` 路径提取 Ideas 列表
   - 若嵌入 JSON 提取失败，降级为 DOM 元素解析（选择器匹配卡片元素）

**按作者/symbol 获取流程（纯 API 方案）**：

- `--author` 和 `--symbol` 场景均通过 TradingView API 的 `GET /api/v1/ideas/` 端点查询
- API 请求携带标准浏览器 User-Agent 和 Referer 头，模拟浏览器访问
- 无需解析 HTML 页面，直接从 JSON 响应中提取数据

**API 请求公共头**：

```typescript
const API_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json",
  "Accept-Language": "en-US,en;q=0.5",
  "Origin": "https://www.tradingview.com",
  "Referer": "https://www.tradingview.com/",
};
```

**API 响应数据结构**：

```typescript
interface ApiIdeaResult {
  id: number;
  name: string;             // Idea 标题
  chart_url: string;        // 详情页 URL
  date_timestamp: number;   // Unix 时间戳（秒）
  user?: {
    username: string;       // 作者用户名
  };
  symbol?: {
    short_name: string;     // symbol 短名称（仅 symbol 查询返回）
  };
}

interface ApiIdeasResponse {
  count: number;
  results: ApiIdeaResult[];
}
```

**嵌入 JSON 数据结构**（HTML 降级方案提取）：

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

**数据提取路径**（HTML 降级方案）：`JSON → data[key].data.data.ideas.data.items → EmbeddedIdeaItem[]`

**DOM 解析 fallback 方案**（HTML 降级方案的进一步降级）：

若嵌入 JSON 提取失败，降级为 DOM 元素解析：
1. 选择器 `div.tv-card` 匹配 Idea 卡片
2. `a.tv-card__title` 提取标题和详情 URL
3. `a.tv-card__author-name` 提取作者名
4. `span.tv-card__time[data-timestamp]` 提取发布时间戳

### **1.3.2 --author 作者 Ideas 获取方案**

**方案选型：TradingView API 直接查询**

指定 `--author <authorName>` 时，通过 TradingView API 按 `by` 参数查询该作者的 Ideas，无需解析 HTML 页面或从全局列表中过滤。

**方案决策理由**：
- TradingView API 提供 `by` 查询参数，可直接按作者获取 Ideas，无需多页遍历过滤
- 纯 HTTP API 方案性能显著优于 HTML 解析+多页过滤方案
- 无需 puppeteer 等浏览器自动化依赖，减少包体积和启动开销
- API 响应为结构化 JSON，解析稳定且字段完整

**API 请求 URL**：

```
GET https://www.tradingview.com/api/v1/ideas/?page=1&per_page=<count>&by=<authorName>&locale=en&q=
```

**完整流程**：

1. **构造 API URL**：根据 `<authorName>` 和 `<count>` 构造请求 URL
2. **发送 HTTP 请求**：使用 undici fetch 发送 GET 请求（携带 API_HEADERS，注入代理调度器，15 秒超时）
   - HTTP 404 → 抛出 `ParsingError`：`Author "<authorName>" not found on TradingView.`
   - 非 200 响应 → 抛出 `NetworkError`
3. **解析 JSON 响应**：将 `ApiIdeasResponse.results` 映射为 `TradingIdea[]`
   - `name` → `title`
   - `user.username` → `authorName`
   - `date_timestamp * 1000` → `publishedAt`（Date 对象）
   - `chart_url` → `detailUrl`
   - `authorUrl` 拼接为 `https://www.tradingview.com/u/${authorName}/`
4. **空结果处理**：若 `results` 为空数组 → 抛出 `ParsingError`：`No ideas found for author "<authorName>".`
5. **排序与截取**：按发布时间降序排序，截取前 `count` 条，重新分配序号

**`authorFetcher.ts` 实现**：

```typescript
// src/fetcher/authorFetcher.ts
export async function fetchIdeasByAuthor(authorName: string, count: number = 5): Promise<TradingIdea[]> {
  const apiUrl = `https://www.tradingview.com/api/v1/ideas/?page=1&per_page=${count}&by=${encodeURIComponent(authorName)}&locale=en&q=`;
  // undici fetch + API_HEADERS + getDispatcher()
  // 404 → ParsingError, 非200 → NetworkError
  // 解析 results → TradingIdea[]
}
```

### **1.3.3 --symbol symbol Ideas 获取方案**

**方案选型：TradingView API 直接查询**

指定 `--symbol <symbolname>` 时，通过 TradingView API 按 `symbol` 参数查询该 symbol 的 Ideas，无需解析 HTML 页面。

**方案决策理由**：
- TradingView API 提供 `symbol` 查询参数，可直接按 symbol 获取 Ideas
- 纯 HTTP API 方案与 authorFetcher 保持一致的架构风格
- 无需 puppeteer，无 HTML 解析，响应快且稳定
- symbol Ideas 数据结构与全局/作者 Ideas 一致，可复用映射逻辑

**API 请求 URL**：

```
GET https://www.tradingview.com/api/v1/ideas/?sort=recent&page=1&per_page=<count>&symbol=<symbolName>&locale=en&q=
```

**完整流程**：

1. **构造 API URL**：根据 `<symbolName>` 和 `<count>` 构造请求 URL
2. **发送 HTTP 请求**：使用 undici fetch 发送 GET 请求（携带 API_HEADERS，注入代理调度器，15 秒超时）
   - HTTP 404 → 抛出 `ParsingError`：`Symbol "<symbolName>" not found on TradingView.`
   - 非 200 响应 → 抛出 `NetworkError`
3. **解析 JSON 响应**：将 `ApiIdeasResponse.results` 映射为 `TradingIdea[]`
   - `name` → `title`
   - `user?.username ?? ""` → `authorName`（symbol Ideas 中作者可能为空）
   - `date_timestamp * 1000` → `publishedAt`（Date 对象）
   - `chart_url` → `detailUrl`
   - `authorUrl` 拼接为 `authorName ? https://www.tradingview.com/u/${authorName}/ : ""`
4. **空结果处理**：若 `results` 为空数组 → 抛出 `ParsingError`：`No ideas found for symbol "<symbolName>".`
5. **排序与截取**：按发布时间降序排序，截取前 `count` 条，重新分配序号

**`symbolFetcher.ts` 实现**：

```typescript
// src/fetcher/symbolFetcher.ts
export async function fetchIdeasBySymbol(symbolName: string, count: number = 5): Promise<TradingIdea[]> {
  const apiUrl = `https://www.tradingview.com/api/v1/ideas/?sort=recent&page=1&per_page=${count}&symbol=${encodeURIComponent(symbolName)}&locale=en&q=`;
  // undici fetch + API_HEADERS + getDispatcher()
  // 404 → ParsingError, 非200 → NetworkError
  // 解析 results → TradingIdea[]
}
```

### **1.3.4 --author、--symbol 与 --news 互斥设计**

在 CLI 入口层（`main.ts`）进行互斥校验：

- 若用户同时指定 `--author` 和 `--symbol`，抛出 `ParsingError`：`--author and --symbol are mutually exclusive. Please specify only one.`
- 若用户同时指定 `--news` 和 `--author`，抛出 `ParsingError`：`--news and --author are mutually exclusive. Please specify only one.`
- 若用户同时指定 `--news` 和 `--symbol`，抛出 `ParsingError`：`--news and --symbol are mutually exclusive. Please specify only one.`
- commander 库不支持原生互斥选项，需在 action 回调中手动校验

```typescript
// main.ts 中的互斥校验逻辑
if (options.author && options.symbol) {
  throw new ParsingError("Parsing error: --author and --symbol are mutually exclusive. Please specify only one.");
}
if (options.news && options.author) {
  throw new ParsingError("Parsing error: --news and --author are mutually exclusive. Please specify only one.");
}
if (options.news && options.symbol) {
  throw new ParsingError("Parsing error: --news and --symbol are mutually exclusive. Please specify only one.");
}
```

### **1.3.5 抓取优先级设计**

`ideaService.ts` 中的优先级逻辑：**news → symbol → author → 默认**

```typescript
// ideaService.ts 核心分发逻辑
export async function fetchData(count: number = 5, authorName?: string, symbolName?: string, news?: boolean): Promise<TradingIdea[] | ForexNews[]> {
  // 优先级 1：news
  if (news) {
    const newsItems = await fetchForexNews(count);
    return newsItems;
  }

  // 优先级 2：symbol
  if (symbolName) {
    const ideas = await fetchIdeasBySymbol(symbolName, count);
    return validateAndSort(ideas, count);
  }

  // 优先级 3：author
  if (authorName) {
    const ideas = await fetchIdeasByAuthor(authorName, count);
    return validateAndSort(ideas, count);
  }

  // 优先级 4：默认（API 优先 → DOM 降级）
  try {
    const ideas = await fetchIdeasFromApi(count);
    return validateAndSort(ideas, count);
  } catch {
    const ideas = await fetchIdeasFromDom(count);
    return validateAndSort(ideas, count);
  }
}
```

### **1.3.5.1 --news 外汇新闻获取方案**

**方案选型：News Flow 页面 HTML 获取 + 嵌入 JSON / DOM 解析**

指定 `--news` 时，通过请求 TradingView News Flow 页面获取顶级外汇新闻。由于 TradingView 未提供公开的新闻 API 端点，采用与全局 Ideas DOM 降级方案一致的 HTML 页面解析策略。

**方案决策理由**：
- TradingView 无公开的新闻专用 API，News Flow 页面是唯一数据来源
- 页面结构与 Ideas 页面类似，嵌入 `__NEXT_DATA__` JSON，可复用现有的 HTML 获取 + 嵌入 JSON 解析逻辑
- 无需引入新依赖，cheerio 和 undici 已具备所需能力

**News Flow 页面 URL**：

```
GET https://www.tradingview.com/news-flow/?priority=top_stories&market=forex
```

**完整流程**：

1. **构造请求 URL**：`https://www.tradingview.com/news-flow/?priority=top_stories&market=forex`
2. **发送 HTTP 请求**：使用 undici fetch 发送 GET 请求（携带标准浏览器 User-Agent，注入代理调度器，15 秒超时，带重试）
3. **首选解析：嵌入 JSON 提取**：使用 cheerio 加载 HTML，定位 `<script id="__NEXT_DATA__">` 标签，解析 JSON，从嵌入数据中提取新闻列表
   - 提取字段：`title`（标题）、`source`（来源）、`date_timestamp`（发布时间戳）、`url`（详情页 URL）
4. **降级解析：DOM 元素提取**：若嵌入 JSON 提取失败，降级为 DOM 选择器匹配新闻卡片元素
5. **映射为 `ForexNews[]`**：
   - `name` → `title`
   - `provider` 或 `source_short` → `source`
   - `date_timestamp * 1000` → `publishedAt`（Date 对象）
   - `publishedTime` 由 `TimeFormatter.formatPublishTime()` 生成
   - `url` 或 `chart_url` → `detailUrl`
6. **排序与截取**：按发布时间降序排序，截取前 `count` 条，重新分配序号

**`newsFetcher.ts` 实现**：

```typescript
// src/fetcher/newsFetcher.ts
export async function fetchForexNews(count: number = 5): Promise<ForexNews[]> {
  const newsFlowUrl = "https://www.tradingview.com/news-flow/?priority=top_stories&market=forex";
  // undici fetch + API_HEADERS + getDispatcher() + retryRequest
  // 首选：cheerio 解析 __NEXT_DATA__ 嵌入 JSON → 提取新闻列表
  // 降级：DOM 选择器匹配新闻卡片 → 提取字段
  // 映射为 ForexNews[] → 按时间降序排序 → 截取 count 条
}
```

### **1.3.5.2 --interestRate 利率信息获取方案**

**方案选型：多页面并行获取 + SSR JSON 解析**

指定 `--interestRate` 时，通过请求 8 个 TradingView 经济指标页面并行获取货币利率信息。经技术调研，页面 SSR HTML 中包含结构化 JSON 数据，采用 cheerio 解析 `<script>` 标签提取数据。

**方案决策理由**：
- TradingView 无公开的利率专用 API，经济指标页面是唯一数据来源
- 8 个货币页面可并行请求（Promise.all），提升整体响应速度
- SSR HTML 中嵌入结构化 JSON 数据，包含 `next_release_date`、`instrument_name`、`source2` 等完整字段
- 无需引入新依赖，cheerio 和 undici 已具备所需能力
- 页面 DOM 中利率值以百分比显示（如 3.75%），需结合 SSR JSON 与 DOM 解析

**货币利率页面 URL 映射**：

| 货币 | 页面标识 | TradingView 页面 URL |
|------|----------|----------------------|
| USD | ECONOMICS-USINTR | `https://www.tradingview.com/symbols/ECONOMICS-USINTR/` |
| EUR | ECONOMICS-EUINTR | `https://www.tradingview.com/symbols/ECONOMICS-EUINTR/` |
| JPY | ECONOMICS-JPINTR | `https://www.tradingview.com/symbols/ECONOMICS-JPINTR/` |
| GBP | ECONOMICS-GBINTR | `https://www.tradingview.com/symbols/ECONOMICS-GBINTR/` |
| CHF | ECONOMICS-SEINTR | `https://www.tradingview.com/symbols/ECONOMICS-SEINTR/` |
| AUD | ECONOMICS-AUINTR | `https://www.tradingview.com/symbols/ECONOMICS-AUINTR/` |
| NZD | ECONOMICS-NLINTR | `https://www.tradingview.com/symbols/ECONOMICS-NLINTR/` |
| CAD | ECONOMICS-CAINTR | `https://www.tradingview.com/symbols/ECONOMICS-CAINTR/` |

**SSR JSON 数据字段**（经探索验证）：

| SSR JSON 字段 | 数据类型 | 示例值 | 用途 |
|---------------|----------|--------|------|
| `next_release_date` | Unix 时间戳（秒） | 1781719200 → 2026-06-18 | 下次发布日期 |
| `last_release_date` | Unix 时间戳（秒） | - | 上次发布日期 |
| `reference_last_period` | 字符串 | "29 Apr 2026" | 参考周期 |
| `all_time_high` | 浮点数 | - | 历史最高利率 |
| `all_time_low` | 浮点数 | - | 历史最低利率 |
| `instrument_name` | 字符串 | "United States Interest Rate" | 工具全名 |
| `source2` | 字符串 | "Federal Reserve" | 数据来源机构 |

**当前利率值获取**：
- 当前利率在 DOM 中以百分比显示（如 `3.75%`）
- 需通过 cheerio 选择器定位利率数值元素并提取
- SSR JSON 中可能包含 `last_close` 或类似字段，需验证后确定

**完整流程**：

1. **构造 8 个请求 URL**：根据上述映射表构造 8 个页面请求 URL
2. **并行发送 HTTP 请求**：使用 undici fetch 并行发送 8 个 GET 请求（携带标准浏览器 User-Agent，注入代理调度器，15 秒超时，带重试）
3. **解析每个页面**：
   - 使用 cheerio 加载 HTML
   - 首选解析：定位包含 SSR JSON 的 `<script>` 标签，解析 JSON 提取 `next_release_date`、`instrument_name`、`source2` 等字段
   - 辅助解析：使用 DOM 选择器提取当前利率百分比（如 `div.tv-symbol-price-quote__value`）
   - 数据合并：将 SSR JSON 字段与 DOM 提取的利率值合并
4. **映射为 `InterestRate`**：
   - `currency` → `name`（从 URL 路径提取，如 ECONOMICS-USINTR → USD）
   - `DOM 利率元素` → `rate`（去除百分号，保留如 "3.75"）
   - `next_release_date` → `nextRelease`（Unix 时间戳格式化为 YY/MM/DD）
   - 缺失字段填充为 "N/A"
5. **排序**：按利率数值降序排序（rate 从高到低）
6. **格式化输出**：构造表格格式输出（Name, Rate, nextRelease）

**SSR JSON 解析路径**：
- 遍历所有 `<script>` 标签，查找包含 `next_release_date` 和 `instrument_name` 的 JSON 内容
- 解析 JSON 后，从根对象递归搜索目标字段
- 数据提取路径示例：`JSON → data[key].next_release_date` / `data[key].instrument_name`

**`interestRateFetcher.ts` 实现**：

```typescript
// src/fetcher/interestRateFetcher.ts
import * as cheerio from "cheerio";

const CURRENCY_PAGE_MAP = {
  USD: "ECONOMICS-USINTR",
  EUR: "ECONOMICS-EUINTR",
  JPY: "ECONOMICS-JPINTR",
  GBP: "ECONOMICS-GBINTR",
  CHF: "ECONOMICS-SEINTR",
  AUD: "ECONOMICS-AUINTR",
  NZD: "ECONOMICS-NLINTR",
  CAD: "ECONOMICS-CAINTR",
} as const;

interface SsrInterestRateData {
  next_release_date?: number;      // Unix 时间戳（秒）
  last_release_date?: number;
  reference_last_period?: string;
  all_time_high?: number;
  all_time_low?: number;
  instrument_name?: string;
  source2?: string;
}

export async function fetchInterestRates(): Promise<InterestRate[]> {
  // 并行请求 8 个货币页面
  const responses = await Promise.all(
    Object.entries(CURRENCY_PAGE_MAP).map(async ([currency, pageId]) => {
      const url = `https://www.tradingview.com/symbols/${pageId}/`;
      const html = await fetchPageHtml(url);
      const { rate, nextRelease } = parseInterestRatePage(html, currency);
      return { name: currency, rate, nextRelease };
    })
  );
  // 按利率降序排序
  return responses.sort((a, b) => parseFloat(b.rate) - parseFloat(a.rate));
}

function parseInterestRatePage(html: string, currency: string): { rate: string; nextRelease: string } {
  const $ = cheerio.load(html);
  
  // 1. 从 DOM 提取当前利率
  const rateElement = $('div.tv-symbol-price-quote__value').first();
  const rateText = rateElement.text().trim(); // "3.75%"
  const rate = rateText.replace('%', '').trim() || "N/A";
  
  // 2. 从 SSR JSON 提取 next_release_date
  let nextRelease = "N/A";
  $('script').each((_, script) => {
    const content = $(script).html() || '';
    if (content.includes('next_release_date') && content.includes('instrument_name')) {
      try {
        const json = JSON.parse(content);
        const ssrData = extractSsrData(json);
        if (ssrData.next_release_date) {
          const date = new Date(ssrData.next_release_date * 1000);
          nextRelease = formatYYMMDD(date);
        }
      } catch { /* JSON 解析失败，保持 N/A */ }
    }
  });
  
  return { rate, nextRelease };
}

function extractSsrData(json: any): SsrInterestRateData {
  // 递归搜索包含目标字段的对象
  if (json && typeof json === 'object') {
    if ('next_release_date' in json) return json;
    for (const key of Object.keys(json)) {
      const result = extractSsrData(json[key]);
      if (result.next_release_date) return result;
    }
  }
  return {};
}

function formatYYMMDD(date: Date): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}/${mm}/${dd}`;
}
```

**`interestRateFormatter.ts` 实现**：

```typescript
// src/formatter/interestRateFormatter.ts
export function formatInterestRates(rates: InterestRate[]): string {
  const header = "Name    Rate    nextRelease";
  const separator = "------  ------  ------------";
  const lines = rates.map(r => 
    `${r.name.padEnd(6)}  ${r.rate.padEnd(6)}  ${r.nextRelease}`
  );
  return [header, separator, ...lines].join("\n");
}
```

**错误处理**：
- 单个页面请求失败不影响其他页面，使用 `Promise.allSettled` 替代 `Promise.all`（可选）
- 若某货币数据解析失败，该货币的 `rate` 和 `nextRelease` 填充为 "N/A"
- 网络错误按现有 `NetworkError` 处理流程执行

### **1.3.6 代理支持方案**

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

### **1.3.7 终端格式化输出方案**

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

### **1.3.8 CLI 入口设计**

**命令格式**：

```bash
ideacli [options]
```

**支持的选项**：

| 选项 | 简写 | 类型 | 默认值 | 说明 |
|------|------|------|--------|------|
| `--interestRate` | `-i` | boolean | false | 获取外汇市场 8 大货币利率信息（布尔标志，无需参数值） |
| `--news` | `-n` | boolean | false | 获取顶级外汇新闻（布尔标志，无需参数值） |
| `--author` | `-a` | string | — | 指定作者用户名，通过 API 获取该作者的 Trading Ideas |
| `--symbol` | `-s` | string | — | 指定 symbol 名称，通过 API 获取该 symbol 的 Trading Ideas |
| `--count` | `-c` | number | 5 | 抓取的条数（1-20），对 --interestRate 不生效 |
| `--no-link` | | boolean | false | 禁用 OSC8 超链接，使用纯文本输出，对 --interestRate 不生效 |
| `--help` | `-h` | | | 显示帮助信息 |
| `--version` | `-v` | | | 显示版本号（1.0.5） |

> **注意**：
> - `--interestRate` 选项为布尔标志，无需参数值。指定时从 TradingView 经济指标页面获取 8 种货币利率信息。
> - `--news` 选项为布尔标志，无需参数值。指定时从 News Flow 页面获取顶级外汇新闻。
> - `--author` 选项接受一个必填的 `<username>` 参数。指定时通过 API `GET /api/v1/ideas/?by=<username>` 查询；未指定时行为与原有版本一致。
> - `--symbol` 选项接受一个必填的 `<symbolname>` 参数。指定时通过 API `GET /api/v1/ideas/?symbol=<symbolname>` 查询。
> - `--interestRate`、`--news`、`--author`、`--symbol` 四者互斥，不可同时指定。
> - 抓取优先级：`--interestRate` > `--news` > `--symbol` > `--author` > 默认。

**流程编排**：

```
main()
  ├── 解析 CLI 参数（interestRate, news, author, symbol, count, no-link）
  ├── 校验 --interestRate、--news、--author、--symbol 互斥
  ├── 检测终端 OSC8 支持能力
  ├── 调用 ideaService.fetchData(count, author, symbol, news, interestRate)
  │     ├── 指定 --interestRate
  │     │     ├── interestRateFetcher → 并行 GET 8 个经济指标页面
  │     │     ├── 首选：嵌入 JSON 提取（current_value, next_release）
  │     │     ├── 降级：DOM 解析
  │     │     ├── 按利率降序排序
  │     │     └── 返回 InterestRate[]
  │     ├── 指定 --news
  │     │     ├── newsFetcher → GET /news-flow/?priority=top_stories&market=forex
  │     │     ├── 首选：嵌入 JSON 提取
  │     │     ├── 降级：DOM 解析
  │     │     └── 返回 ForexNews[]
  │     ├── 指定 --symbol
  │     │     ├── authorFetcher → API GET /api/v1/ideas/?symbol=<name>
  │     │     └── 返回 TradingIdea[]
  │     ├── 指定 --author
  │     │     ├── authorFetcher → API GET /api/v1/ideas/?by=<name>
  │     │     └── 返回 TradingIdea[]
  │     └── 默认
  │           ├── 尝试 apiFetcher → POST /api/v1/ideas/list/
  │           ├── 若失败 → 降级到 domFetcher → HTML 嵌入 JSON 提取
  │           └── 返回 TradingIdea[]
  ├── 排序、校验数据完整性、截取 count 条（interestRate 固定 8 条）
  ├── 调用 formatter.formatInterestRates / formatNews / formatIdeas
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

### **1.3.9 错误处理方案**

**语义化退出码**：

| 退出码 | 含义 | 触发场景 |
|--------|------|----------|
| 0 | 成功 | 正常获取并输出数据 |
| 1 | 通用错误 | 未知异常、参数错误（含互斥参数） |
| 2 | 网络错误 | DNS 解析失败、连接超时、HTTP 非 2xx 响应 |
| 3 | 解析错误 | API 响应解析失败、嵌入 JSON 解析失败、DOM 解析失败、字段缺失、作者不存在、symbol 不存在、无匹配 Ideas |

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
- 重试策略（仅全局 Ideas 获取）：最多重试 2 次（总共最多 3 次请求），使用指数退避
- HTTP 状态码处理：404 → `ParsingError`；其他 4xx/5xx → `NetworkError`

**解析错误处理**：
- API 响应中 `results` 为空或缺失时抛出 `ParsingError`
- 嵌入 JSON 中缺少预期字段时抛出 `ParsingError`
- DOM 结构变化导致选择器匹配失败时抛出 `ParsingError`
- 所有解析错误输出到 stderr，包含具体错误信息

**错误消息格式**：

```
Network error: TradingView API returned HTTP 503
Parsing error: Unable to extract data from TradingView page.
Parsing error: Author "NonExistentUser" not found on TradingView.
Parsing error: No ideas found for author "SomeUser".
Parsing error: Symbol "INVALID-SYMBOL" not found on TradingView.
Parsing error: No ideas found for symbol "INVALID-SYMBOL".
Parsing error: --author and --symbol are mutually exclusive. Please specify only one.
Parsing error: --news and --author are mutually exclusive. Please specify only one.
Parsing error: --news and --symbol are mutually exclusive. Please specify only one.
Parsing error: --interestRate and --author are mutually exclusive. Please specify only one.
Parsing error: --interestRate and --symbol are mutually exclusive. Please specify only one.
Parsing error: --interestRate and --news are mutually exclusive. Please specify only one.
Parsing error: Unable to extract data from news flow page.
Parsing error: Unable to extract interest rate data from TradingView page.
```

### **1.3.10 构建与分发方案**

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
  "version": "1.0.5",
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

**.exe 编译方案**：@yao-pkg/pkg

使用 `@yao-pkg/pkg` 将 Node.js 应用编译为独立可执行文件：

- 编译目标：`node22-win-x64`
- 输出文件：`ideacli.exe`
- 确保 `.exe` 可独立运行，无需 Node.js 运行时
- 选择 `@yao-pkg/pkg` 的理由：Vercel pkg 的社区维护分支，支持 Node.js 22，修复了原版 pkg 的多个兼容性问题

---

# **2. 接口设计**

## **2.1 总体设计**

模块间采用函数式接口，核心数据在各模块间通过 `TradingIdea` 类型传递。模块间依赖关系如下：

```
main.ts → ideaService.ts → fetcher/newsFetcher.ts (fetchForexNews — News Flow HTML 解析)
                          ↘ fetcher/authorFetcher.ts (fetchIdeasByAuthor — API 查询)
                          ↘ fetcher/symbolFetcher.ts (fetchIdeasBySymbol — API 查询)
                          ↘ fetcher/apiFetcher.ts (fetchIdeas — POST API，全局 Ideas)
                          ↘ fetcher/domFetcher.ts (fetchIdeas — HTML 降级方案)
       → formatter/ideaFormatter.ts → terminal/osc8.ts
       → formatter/newsFormatter.ts → terminal/osc8.ts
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

### **2.2.1.1 ForexNews 数据类型**

```typescript
interface ForexNews {
  /** 序号，1 为最新 */
  readonly index: number;
  /** 新闻完整标题 */
  readonly title: string;
  /** 新闻来源名称（如 Reuters、Bloomberg） */
  readonly source: string;
  /** 发布时间（Date 对象，用于排序） */
  readonly publishedAt: Date;
  /** 发布时间（已格式化为显示文本） */
  readonly publishedTime: string;
  /** 新闻详情页 URL */
  readonly detailUrl: string;
}
```

### **2.2.2 业务逻辑接口（ideaService）**

```typescript
/**
 * 获取数据列表（Trading Ideas 或 Forex News）
 * @param count - 获取数量，默认 5
 * @param authorName - 可选作者名，指定时通过 API 按 `by` 参数查询
 * @param symbolName - 可选 symbol 名，指定时通过 API 按 `symbol` 参数查询
 * @param news - 可选新闻标志，指定时获取顶级外汇新闻
 * @returns 按发布时间降序排列的 TradingIdea 或 ForexNews 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 数据解析失败、作者不存在、symbol 不存在或互斥参数
 *
 * 优先级：news > symbolName > authorName > 默认（API → DOM 降级）
 */
function fetchData(count?: number, authorName?: string, symbolName?: string, news?: boolean): Promise<TradingIdea[] | ForexNews[]>;
```

**分支逻辑**：
- `news` 为 true → 调用 `newsFetcher.fetchForexNews(count)` — News Flow HTML 页面解析
- `symbolName` 有值 → 调用 `symbolFetcher.fetchIdeasBySymbol(symbolName, count)` — API `GET /api/v1/ideas/?symbol=<name>`
- `authorName` 有值 → 调用 `authorFetcher.fetchIdeasByAuthor(authorName, count)` — API `GET /api/v1/ideas/?by=<name>`
- 均无值 → 先尝试 `apiFetcher.fetchIdeas(count)`（POST API），失败后降级到 `domFetcher.fetchIdeas(count)`（HTML 嵌入 JSON）

### **2.2.3 Author Fetcher 接口**

```typescript
/**
 * 按作者名通过 API 获取指定作者的 Ideas 列表
 * API: GET /api/v1/ideas/?by=<authorName>&page=1&per_page=<count>&locale=en
 * @param authorName - 作者用户名
 * @param count - 获取数量，默认 5
 * @returns 该作者的 TradingIdea 数组
 * @throws NetworkError - 网络请求失败（非 200 响应）
 * @throws ParsingError - 作者不存在（404）或无 Ideas 结果
 */
function fetchIdeasByAuthor(authorName: string, count?: number): Promise<TradingIdea[]>;
```

**`fetchIdeasByAuthor` 内部流程**：
1. 构造 API URL：`/api/v1/ideas/?by=<authorName>&page=1&per_page=<count>&locale=en&q=`
2. undici fetch GET 请求（携带 API_HEADERS，注入 getDispatcher()，15 秒超时）
3. HTTP 404 → `ParsingError`：`Author "<authorName>" not found on TradingView.`
4. 非 200 → `NetworkError`
5. 解析 JSON 响应 `results`，映射为 `TradingIdea[]`
6. `results` 为空 → `ParsingError`：`No ideas found for author "<authorName>".`

### **2.2.4 Symbol Fetcher 接口**

```typescript
/**
 * 按 symbol 名称通过 API 获取指定 symbol 的 Ideas 列表
 * API: GET /api/v1/ideas/?sort=recent&symbol=<symbolName>&page=1&per_page=<count>&locale=en
 * @param symbolName - symbol 名称（如 "NASDAQ-AAPL"）
 * @param count - 获取数量，默认 5
 * @returns 该 symbol 的 TradingIdea 数组
 * @throws NetworkError - 网络请求失败（非 200 响应）
 * @throws ParsingError - symbol 不存在（404）或无 Ideas 结果
 */
function fetchIdeasBySymbol(symbolName: string, count?: number): Promise<TradingIdea[]>;
```

**`fetchIdeasBySymbol` 内部流程**：
1. 构造 API URL：`/api/v1/ideas/?sort=recent&symbol=<symbolName>&page=1&per_page=<count>&locale=en&q=`
2. undici fetch GET 请求（携带 API_HEADERS，注入 getDispatcher()，15 秒超时）
3. HTTP 404 → `ParsingError`：`Symbol "<symbolName>" not found on TradingView.`
4. 非 200 → `NetworkError`
5. 解析 JSON 响应 `results`，映射为 `TradingIdea[]`
6. `results` 为空 → `ParsingError`：`No ideas found for symbol "<symbolName>".`

### **2.2.4.1 News Fetcher 接口**

```typescript
/**
 * 获取顶级外汇新闻列表
 * 数据来源：https://www.tradingview.com/news-flow/?priority=top_stories&market=forex
 * @param count - 获取数量，默认 5
 * @returns 按发布时间降序排列的 ForexNews 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 页面解析失败
 */
function fetchForexNews(count?: number): Promise<ForexNews[]>;
```

**`fetchForexNews` 内部流程**：
1. 构造请求 URL：`https://www.tradingview.com/news-flow/?priority=top_stories&market=forex`
2. undici fetch GET 请求（携带 API_HEADERS，注入 getDispatcher()，15 秒超时，带重试）
3. 首选：使用 cheerio 解析 HTML，提取 `<script id="__NEXT_DATA__">` 嵌入 JSON 中的新闻列表
4. 降级：若嵌入 JSON 提取失败，使用 DOM 选择器匹配新闻卡片元素
5. 映射为 `ForexNews[]`（title, source, publishedAt, publishedTime, detailUrl）
6. 按发布时间降序排序，截取前 `count` 条，重新分配序号
7. 提取失败 → `ParsingError`：`Unable to extract data from news flow page.`

### **2.2.5 API Fetcher 接口（全局 Ideas，备用方案）**

```typescript
/**
 * 通过 TradingView 内部 POST API 获取全局最新 Ideas 列表（首选方案）
 * API: POST /api/v1/ideas/list/
 * @param count - 获取数量
 * @returns TradingIdea 数组
 * @throws NetworkError - API 请求失败（当前可能返回 403）
 */
function fetchIdeas(count?: number): Promise<TradingIdea[]>;
```

> **注意**：由于 TradingView POST API 可能返回 403，当前此接口作为全局 Ideas 的首选方案保留，失败时降级到 DOM Fetcher。

### **2.2.6 DOM Fetcher 接口（全局 Ideas，降级方案）**

```typescript
/**
 * 从全局 Ideas 页面获取 Ideas 列表（嵌入 JSON 提取 + DOM fallback）
 * @param count - 获取数量
 * @returns TradingIdea 数组
 * @throws NetworkError - 网络请求失败
 * @throws ParsingError - 数据解析失败
 */
function fetchIdeas(count?: number): Promise<TradingIdea[]>;
```

### **2.2.7 代理调度器接口**

```typescript
/**
 * 获取 HTTP 请求调度器（代理或默认）
 * 读取 HTTPS_PROXY/HTTP_PROXY 环境变量配置代理
 * @returns undici ProxyAgent 或 Agent 实例
 */
function getDispatcher(): ProxyAgent | Agent;
```

### **2.2.8 终端输出接口**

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

### **2.2.8.1 News Formatter 接口**

```typescript
interface NewsFormatter {
  /**
   * 将 ForexNews 列表格式化为终端输出字符串
   * @param news - 新闻列表
   * @param osc8Supported - 终端是否支持 OSC8
   * @param noLink - 是否禁用超链接
   * @returns 格式化的多行文本
   */
  formatNews(news: ForexNews[], osc8Supported: boolean, noLink: boolean): string;
}
```

**输出格式**（OSC8 模式）：

```
Top Forex News:

1. [USD Rises as Fed Signals Rate Hold]  Reuters · 2hrs
2. [EUR/USD Breaks Key Support]           Bloomberg · 5hrs
3. [BOJ Keeps Policy Unchanged]           ForexLive · 1day
```

**降级格式**（不支持 OSC8）：

```
Top Forex News:

1. USD Rises as Fed Signals Rate Hold
   https://www.tradingview.com/news/...
   Reuters · 2hrs
```

### **2.2.9 时间格式化接口**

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

### **2.2.10 重试策略接口**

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
2. **不可变性**：核心数据类型 `TradingIdea` 和 `ForexNews` 一旦创建不可修改，使用 `readonly` 修饰符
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
| `authorName` | `string` | 非空（全局/作者场景）；symbol 场景可为空 | 取源数据 `user.username`，symbol 场景 fallback 为空串 |
| `authorUrl` | `string` | 非空（全局/作者场景）；symbol 场景可为空 | `https://www.tradingview.com/u/${authorName}/` |
| `publishedAt` | `Date` | 非空 | 由 `date_timestamp * 1000` 构造 |
| `publishedTime` | `string` | 非空 | 由 `TimeFormatter.formatPublishTime()` 生成 |
| `detailUrl` | `string` | 非空，有效 HTTPS URL | 直接取源数据 `chart_url` |

### **4.2.1.1 ForexNews 核心领域模型**

```typescript
/** Forex News 核心数据模型 */
interface ForexNews {
  readonly index: number;
  readonly title: string;
  readonly source: string;
  readonly publishedAt: Date;
  readonly publishedTime: string;
  readonly detailUrl: string;
}
```

**字段约束**：

| 字段 | 类型 | 约束 | 派生规则 |
|------|------|------|----------|
| `index` | `number` | 1 ≤ value ≤ count，整数 | 按时间降序分配 |
| `title` | `string` | 非空，不可截断 | 直接取源数据 `name` 或 `title` |
| `source` | `string` | 非空 | 取源数据 `provider` 或 `source_short`，fallback 为 "TradingView" |
| `publishedAt` | `Date` | 非空 | 由 `date_timestamp * 1000` 构造 |
| `publishedTime` | `string` | 非空 | 由 `TimeFormatter.formatPublishTime()` 生成 |
| `detailUrl` | `string` | 非空，有效 HTTPS URL | 直接取源数据 `url` 或 `chart_url` |

### **4.2.2 API 响应中间模型**

```typescript
/** TradingView API 单条 Idea 结果 */
interface ApiIdeaResult {
  id: number;
  name: string;             // Idea 标题
  chart_url: string;        // 详情页 URL
  date_timestamp: number;   // Unix 时间戳（秒）
  user?: {
    username: string;       // 作者用户名
  };
  symbol?: {
    short_name: string;     // symbol 短名称（仅 symbol 查询返回）
  };
}

/** TradingView API Ideas 列表响应 */
interface ApiIdeasResponse {
  count: number;
  results: ApiIdeaResult[];
}
```

### **4.2.3 嵌入 JSON 中间模型（HTML 降级方案）**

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

### **4.2.4 API 请求/响应模型（POST API，全局 Ideas 备用）**

```typescript
/** API 请求参数 */
interface IdeaApiRequest {
  sort: "recent";
  page: number;
  perPage: number;
}

/** API 响应结构（POST /api/v1/ideas/list/，当前可能返回 403） */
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

### **4.2.5 错误模型**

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

### **4.2.6 终端能力模型**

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
| .exe 编译 | `@yao-pkg/pkg` | latest | Vercel pkg 社区维护分支，支持 Node.js 22，修复原版 pkg 兼容性问题 |

## **5.2 项目目录结构**

```
ideacli/
├── src/
│   ├── cli/
│   │   └── main.ts              # CLI 入口：参数解析（含 --author / --symbol / --news）、互斥校验、流程编排、全局错误处理
│   ├── core/
│   │   └── ideaService.ts       # 业务逻辑：优先级分发（news→symbol→author→默认）、排序、数据校验
│   ├── fetcher/
│   │   ├── apiFetcher.ts        # 全局 Ideas POST API 方案（首选）：构造请求、发送 HTTP、解析 JSON 响应
│   │   ├── authorFetcher.ts     # 作者 Ideas GET API 方案：按 by 参数查询指定作者的 Ideas
│   │   ├── symbolFetcher.ts     # Symbol Ideas GET API 方案：按 symbol 参数查询指定 symbol 的 Ideas
│   │   ├── newsFetcher.ts       # 外汇新闻 News Flow 方案：HTML 页面获取 + 嵌入 JSON 提取 + DOM fallback
│   │   ├── domFetcher.ts        # 全局 Ideas HTML 降级方案：嵌入 JSON 提取、DOM fallback
│   │   ├── proxy.ts             # 代理支持：ProxyAgent 构建、环境变量读取、调度器缓存
│   │   └── retry.ts             # 重试策略：指数退避、最大重试次数控制
│   ├── formatter/
│   │   ├── ideaFormatter.ts     # Ideas 列表格式化：组装序号、标题、作者、时间
│   │   ├── newsFormatter.ts     # 新闻列表格式化：组装序号、标题、来源、时间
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
│   ├── authorFetcher.test.ts
│   ├── symbolFetcher.test.ts
│   ├── newsFetcher.test.ts
│   ├── domFetcher.test.ts
│   ├── ideaFormatter.test.ts
│   ├── newsFormatter.test.ts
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

### **5.3.1 主流程（含 --symbol / --author 优先级分发）**

```
┌─────────────────┐
│  解析 CLI 参数    │
│  (author,       │
│   symbol,       │
│   count,        │
│   no-link)      │
└──────┬──────────┘
       │
       ▼
┌──────────────────────┐
│ --author 与 --symbol │
│     互斥校验          │
└──────┬───────────────┘
       │
       ▼
┌─────────────────┐
│ 检测终端 OSC8 能力│
└──────┬──────────┘
       │
       ▼
┌──────────────────────┐
│  是否指定 --symbol?  │
└──────┬───────────────┘
       │                        │
       │ 是                     │ 否
       ▼                        ▼
┌──────────────────────┐  ┌──────────────────────┐
│  API GET              │  │  是否指定 --author?  │
│  /api/v1/ideas/       │  └──────┬───────────────┘
│  ?symbol=<name>       │         │                        │
└──────┬───────────────┘         │ 是                     │ 否
       │                          ▼                        ▼
       │                 ┌──────────────────────┐  ┌──────────────────────┐
       │                 │  API GET              │  │  尝试 POST API       │
       │                 │  /api/v1/ideas/       │  │  /api/v1/ideas/list/ │
       │                 │  ?by=<name>           │  └────────┬─────────────┘
       │                 └──────┬───────────────┘           │
       │                        │                           ├── 成功 ──▶ 校验数据
       │                        │                           │
       │                        │                           └── 失败 ──▶ HTML 降级方案
       │                        │                                        │
       │                        │                                        ▼
       │                        │                                 嵌入 JSON 提取
       │                        │                                 │
       │                        │                                 └── 失败 → DOM 解析
       │                        │                                          │
       ▼                        ▼                                          ▼
┌───────────────────┐  ┌───────────────────┐                     校验数据
│ 校验数据完整性      │  │ 校验数据完整性      │
│ 排序 · 截取 count 条│  │ 排序 · 截取 count 条│
└────────┬──────────┘  └────────┬──────────┘
         │                      │
         └──────────┬───────────┘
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

### **5.3.2 --author API 查询流程**

```
┌─────────────────────────────────────────────┐
│  构造 API URL                                │
│  /api/v1/ideas/?by=<authorName>              │
│  &page=1&per_page=<count>&locale=en&q=      │
└──────┬──────────────────────────────────────┘
       │
       ▼
┌──────────────┐
│  发送 GET 请求 │
│  (undici fetch│
│   + API_HEADERS│
│   + dispatcher)│
└──────┬────────┘
       │
       ▼
┌──────────────────┐
│  HTTP 状态码？    │
└──────┬───────────┘
       │
       ├── 404 ──▶ ParsingError: Author "<name>" not found
       │
       ├── 非 200 ──▶ NetworkError
       │
       └── 200 ──▶ 解析 JSON 响应
                     │
                     ▼
              ┌──────────────┐
              │ results 为空？│
              └──────┬───────┘
                     │
                     ├── 是 ──▶ ParsingError: No ideas found for author
                     │
                     └── 否 ──▶ 映射 results → TradingIdea[]
                                 │
                                 ▼
                          排序 · 截取 → 返回结果
```

### **5.3.3 --symbol API 查询流程**

```
┌─────────────────────────────────────────────┐
│  构造 API URL                                │
│  /api/v1/ideas/?sort=recent                  │
│  &symbol=<symbolName>                        │
│  &page=1&per_page=<count>&locale=en&q=      │
└──────┬──────────────────────────────────────┘
       │
       ▼
┌──────────────┐
│  发送 GET 请求 │
│  (undici fetch│
│   + API_HEADERS│
│   + dispatcher)│
└──────┬────────┘
       │
       ▼
┌──────────────────┐
│  HTTP 状态码？    │
└──────┬───────────┘
       │
       ├── 404 ──▶ ParsingError: Symbol "<name>" not found
       │
       ├── 非 200 ──▶ NetworkError
       │
       └── 200 ──▶ 解析 JSON 响应
                     │
                     ▼
              ┌──────────────┐
              │ results 为空？│
              └──────┬───────┘
                     │
                     ├── 是 ──▶ ParsingError: No ideas found for symbol
                     │
                     └── 否 ──▶ 映射 results → TradingIdea[]
                                 │
                                 ▼
                          排序 · 截取 → 返回结果
```

### **5.3.4 网络请求重试流程**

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

### **指定 --symbol 的输出**

```
Latest Trading Ideas for NASDAQ-AAPL:

1. AAPL - Earnings Play Setup           by TechAnalyst   · 1hr
2. AAPL - Support Level Analysis        by SwingTrader   · 3hrs
3. Apple - Cup and Handle Pattern       by ChartMaster   · 8hrs
4. AAPL - RSI Divergence Signal         by ProTrader     · 1day
5. AAPL - Fibonacci Retracement         by WaveAnalyst   · 2days
```

### **指定 --news 的输出（OSC8 模式）**

```
Top Forex News:

1. USD Rises as Fed Signals Rate Hold        Reuters    · 2hrs
2. EUR/USD Breaks Key Support Level          Bloomberg  · 5hrs
3. BOJ Keeps Monetary Policy Unchanged       ForexLive  · 1day
4. GBP Surges on Strong Employment Data      CNBC       · 2days
5. AUD/USD Drops on China Concerns           Investing  · 3days
```

> 注：标题为 OSC8 可点击超链接，来源为纯文本。

### **指定 --news 的输出（降级模式）**

```
Top Forex News:

1. USD Rises as Fed Signals Rate Hold
   https://www.tradingview.com/news/...
   Reuters · 2hrs

2. EUR/USD Breaks Key Support Level
   https://www.tradingview.com/news/...
   Bloomberg · 5hrs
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
- 所有 HTTP 请求（API 请求、HTML 页面获取）均通过 `dispatcher` 选项注入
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

## **5.10 .exe 编译配置**

使用 `@yao-pkg/pkg` 编译为 Windows 可执行文件：

```bash
npx @yao-pkg/pkg . --target node22-win-x64 --output ideacli.exe
```

- **编译工具**：`@yao-pkg/pkg`（Vercel pkg 社区维护分支）
- **编译目标**：`node22-win-x64`
- **输出文件**：`ideacli.exe`
- **运行要求**：无需 Node.js 运行时，可独立执行
