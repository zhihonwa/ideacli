# ideacli 编码实施任务列表

> 基于 spec.md 需求规格与 design.md 技术设计生成
> 项目：ideacli — 軽量级 CLI 工具，提取 TradingView Ideas 栏目最新发帖信息
> 更新时间：2026-05-07 — 新增 --news 外汇新闻功能，增量更新任务列表

---

## 1. 项目初始化与基础配置

- [x] 初始化 package.json，配置项目元信息：name 为 `ideacli`，version 为 `1.0.2`，type 为 `module`，engines 为 `node >= 18.0.0`，bin 指向 `./dist/main.js`，files 为 `["dist"]`
- [x] 安装运行时依赖：`undici`（^6.x）、`cheerio`（^1.0）、`commander`（^12.x）、`picocolors`（^1.x）
- [x] 安装开发依赖：`typescript`（^5.x）、`tsup`（^8.x）、`vitest`（^2.x）、`@types/node`
- [x] 创建 tsconfig.json，配置 target 为 `ES2022`，module 为 `ESNext`，moduleResolution 为 `bundler`，strict 为 true，outDir 为 `./dist`，rootDir 为 `./src`
- [x] 创建 tsup.config.ts，配置 entry 为 `src/cli/main.ts`，format 为 `["esm"]`，target 为 `node18`，sourcemap 为 true，banner 添加 shebang `#!/usr/bin/env node`
- [x] 创建 vitest.config.ts，配置测试环境与路径别名
- [x] 创建 .gitignore，忽略 node_modules、dist、*.tsbuildinfo
- [x] 创建项目目录结构：`src/cli/`、`src/core/`、`src/fetcher/`、`src/formatter/`、`src/terminal/`、`src/types/`、`src/errors/`、`tests/`

**验收标准**：`npm install` 无报错；`npx tsc --noEmit` 类型检查通过；项目目录结构与 design.md 5.2 节一致

---

## 2. 类型定义与错误模型

- [x] 创建 `src/types/index.ts`，定义核心数据类型：
  - `TradingIdea` 接口（readonly index, title, authorName, authorUrl, publishedAt, publishedTime, detailUrl）
  - `IdeaApiRequest` 接口（sort, page, perPage）
  - `IdeaApiResponse` 接口（results 数组含 id/title/author/published/url，total）
  - `RawIdeaData` 接口（title, authorName, publishedTimestamp, detailUrl）
  - `TerminalCapabilities` 接口（osc8Supported, trueColorSupported, terminalName）
  - `ExitCode` 枚举（Success=0, GeneralError=1, NetworkError=2, ParsingError=3）
- [x] 创建 `src/errors/index.ts`，定义自定义错误类：
  - `IdeaCliError` 抽象基类（继承 Error，抽象属性 exitCode）
  - `NetworkError` 类（继承 IdeaCliError，exitCode 为 NetworkError，包含可选 cause 属性）
  - `ParsingError` 类（继承 IdeaCliError，exitCode 为 ParsingError，包含可选 missingFields 属性）

**验收标准**：类型文件无 TypeScript 编译错误；所有字段 readonly 修饰；Error 类继承链正确；ExitCode 枚举值与 spec.md 4.4 节一致

---

## 3. 终端能力检测模块

- [x] 创建 `src/terminal/detector.ts`，实现 `TerminalDetector` 接口的 `supportsOsc8()` 方法：
  - 检查 `TERM_PROGRAM` 环境变量：iTerm2（版本≥3.1）、WezTerm、Hyper、vscode、mintty 判定为支持
  - 检查 `VTE_VERSION` 环境变量：≥5100 判定为支持
  - 检查 `WT_SESSION` 环境变量：存在则判定为支持（Windows Terminal）
  - 检查 `TERM` 环境变量：screen 或 tmux 判定为不支持
  - 默认保守策略：无法确认支持时返回 false
- [x] 实现 `detectTerminalCapabilities()` 函数，返回 `TerminalCapabilities` 对象（含 osc8Supported、trueColorSupported、terminalName）

**验收标准**：在各种终端环境变量组合下返回正确的支持判定；保守策略下未知终端返回 false；Windows Terminal、iTerm2、GNOME Terminal 等主流终端正确识别

**依赖**：任务 2（类型定义）

---

## 4. OSC8 超链接模块

- [x] 创建 `src/terminal/osc8.ts`，实现 `Osc8LinkFormatter` 接口：
  - `open(url: string)` 方法：返回 `\x1b]8;;${url}\x07`（OSC8 起始序列）
  - `close()` 方法：返回 `\x1b]8;;\x07`（OSC8 结束序列）
  - `link(text: string, url: string)` 方法：组合 open + text + close 构造完整超链接
- [x] 确保 OSC8 转义序列严格符合 ANSI 标准（ESC ] 8 ; params ; URI BEL）

**验收标准**：生成的 OSC8 序列格式正确；link() 函数输出包含完整的打开-文本-关闭序列；特殊字符（含 URL 中的 &、?、= 等）不被破坏

**依赖**：任务 2（类型定义）

---

## 5. 时间格式化模块

- [x] 创建 `src/formatter/timeFormatter.ts`，实现 `TimeFormatter` 接口的 `formatPublishTime(date: Date, now?: Date)` 方法：
  - 24 小时内：返回 `"Xhrs"` 格式（X>1）或 `"1hr"` 格式（X=1），如 `"3hrs"`、`"1hr"`
  - 超过 24 小时：返回 `"Xdays"` 格式（X>1）或 `"1day"` 格式（X=1），如 `"5days"`、`"1day"`
  - 支持可选 `now` 参数便于测试

**验收标准**：当天 3 小时前发布返回 `"3hrs"`；1 小时前返回 `"1hr"`；1 天前返回 `"1day"`；5 天前返回 `"5days"`；0 小时返回 `"0hrs"`

**依赖**：任务 2（类型定义）

---

## 6. Ideas 列表格式化模块

- [x] 创建 `src/formatter/ideaFormatter.ts`，实现 `IdeaFormatter` 接口的 `formatIdeas(ideas, osc8Supported, noLink)` 方法：
  - 添加标题行 `"Latest Trading Ideas from TradingView:"` 后空一行
  - 支持 OSC8 时：每行格式为 `{index}. {osc8Link(title, detailUrl)}  by {osc8Link(authorName, authorUrl)} · {publishedTime}`
  - 不支持 OSC8 时（降级格式）：每行格式为 `{index}. {title}\n   {detailUrl}\n   by {authorName} ({authorUrl}) · {publishedTime}`
  - 序号从 1 到 N，标题完整不截断
- [x] 处理 `--no-link` 选项的降级输出逻辑（与 OSC8 不支持时的格式一致）

**验收标准**：OSC8 模式下标题和作者均为可点击超链接；降级模式下 URL 以纯文本显示；输出包含标题行；标题不截断；序号正确

**依赖**：任务 2（类型定义）、任务 4（OSC8 模块）、任务 5（时间格式化模块）

---

## 7. 网络请求重试策略模块

- [x] 创建 `src/fetcher/retry.ts`，实现指数退避重试策略：
  - 最多重试 2 次（总共最多 3 次请求，符合 spec.md 4.1 节约束）
  - 退避间隔：第 1 次重试等待 1 秒，第 2 次重试等待 2 秒（指数退避 2^i 秒）
  - 请求超时：15 秒
  - 封装通用 `retryRequest<T>(fn: () => Promise<T>, maxRetries: number): Promise<T>` 函数
- [x] 重试耗尽时抛出 `NetworkError`，错误消息为 `"Network error: Unable to connect to TradingView."`

**验收标准**：成功请求不重试；第 1 次失败后等待 1 秒重试；第 2 次失败后等待 2 秒重试；3 次均失败抛出 NetworkError；总请求数不超过 3

**依赖**：任务 2（类型定义与错误模型）

---

## 8. API 数据获取模块

- [x] 创建 `src/fetcher/apiFetcher.ts`，实现 `ApiFetcher` 接口：
  - `buildRequestParams(count)` 方法：构造请求体 `{ sort: "recent", page: 1, perPage: count }`
  - `sendRequest(params)` 方法：使用 undici 的 fetch 向 `https://www.tradingview.com/api/v1/ideas/list/` 发送 POST 请求，设置 Content-Type 为 application/json，请求超时 15 秒
  - `parseResponse(response)` 方法：将 API JSON 响应转换为 `TradingIdea[]`，提取每条结果的 title、author.username、published（Unix 时间戳转 Date 再格式化）、url 字段；拼接 authorUrl 为 `https://www.tradingview.com/u/${authorName}/`
  - `fetchIdeas(count)` 方法：编排 buildRequestParams → sendRequest（带重试）→ parseResponse 完整流程
- [x] 处理 API 响应异常：字段缺失时抛出 `ParsingError` 并附带 missingFields 信息；HTTP 4xx/5xx 抛出 `NetworkError`

**验收标准**：成功获取并解析 TradingIdea 数据；每条数据的 title、authorName、authorUrl、publishedTime、detailUrl 均非空；API 返回错误时正确抛出对应异常

**依赖**：任务 2（类型定义）、任务 5（时间格式化）、任务 7（重试策略）

---

## 9. DOM 解析数据获取模块（Fallback）

- [x] 创建 `src/fetcher/domFetcher.ts`，实现 `DomFetcher` 接口：
  - `fetchPageHtml(url?)` 方法：使用 undici fetch 请求页面获取完整 HTML（带重试），注入代理调度器
  - `extractAllFromEmbeddedJson(html)` 方法：使用 cheerio 加载 HTML，提取嵌入的 JSON 数据（`__NEXT_DATA__` 或类似状态注入 script 标签），解析出 Ideas 列表
  - `extractFromDom(html, count)` 方法：若嵌入数据不可用，则通过 DOM 选择器提取卡片元素中的标题、作者、时间、链接
  - `fetchIdeas(count)` 方法：编排 fetchPageHtml → extractAllFromEmbeddedJson（失败则 fallback 到 extractFromDom）完整流程，将原始数据转换为 `TradingIdea[]`
- [x] DOM 解析失败时抛出 `ParsingError`，错误消息为 `"Parsing error: Unable to extract data from TradingView page."`
- [x] HTTP 请求注入代理调度器（通过 `getDispatcher()` 获取），设置 User-Agent 和 Accept 请求头

**验收标准**：能从 TradingView Ideas 页面 HTML 中提取至少 5 条 Idea 信息；提取字段完整非空；DOM 结构变化时正确抛出 ParsingError

**依赖**：任务 2（类型定义）、任务 5（时间格式化）、任务 7（重试策略）、任务 11（代理支持模块）

---

## 10. 代理支持模块

- [x] 创建 `src/fetcher/proxy.ts`，实现代理调度器：
  - `getProxyUrl()` 函数：按优先级读取环境变量 `HTTPS_PROXY` → `https_proxy` → `HTTP_PROXY` → `http_proxy`
  - `getDispatcher()` 函数：有代理 URL 时返回 `new ProxyAgent(proxyUrl)`，无代理时返回默认 `Agent`
  - 全局缓存调度器实例，避免重复创建

**验收标准**：设置 `HTTPS_PROXY` 环境变量后请求走代理；无代理环境变量时使用默认 Agent；调度器实例全局缓存

**依赖**：任务 2（类型定义）

---

## 11. --author 作者过滤功能

- [x] 创建 `src/fetcher/authorFetcher.ts`，实现纯 HTTP API 方案的 `fetchIdeasByAuthor(authorName, count)` 函数：
  - 构造 API URL：`GET /api/v1/ideas/?by=<authorName>&page=1&per_page=<count>&locale=en`
  - HTTP 404 → 抛出 `ParsingError`：`Author "<authorName>" not found on TradingView.`
  - 非 200 响应 → 抛出 `NetworkError`
  - 解析 JSON 响应，提取 results 数组映射为 `TradingIdea[]`
  - 空结果 → 抛出 `ParsingError`：`No ideas found for author "<authorName>."`

**验收标准**：指定 `--author` 时返回该作者的 Ideas 列表；作者不存在时抛出 ParsingError；结果按 API 返回顺序排列；空结果抛出 ParsingError

**依赖**：任务 2（类型定义与错误模型）、任务 5（时间格式化）、任务 10（代理支持模块）

---

## 12. --symbol symbol Ideas 获取功能

- [x] 创建 `src/fetcher/symbolFetcher.ts`，实现纯 HTTP API 方案的 `fetchIdeasBySymbol(symbolName, count)` 函数：
  - 构造 API URL：`GET /api/v1/ideas/?sort=recent&symbol=<symbolName>&page=1&per_page=<count>&locale=en`
  - HTTP 404 → 抛出 `ParsingError`：`Symbol "<symbolName>" not found on TradingView.`
  - 非 200 响应 → 抛出 `NetworkError`
  - 解析 JSON 响应，提取 results 数组映射为 `TradingIdea[]`
  - 空结果 → 抛出 `ParsingError`：`No ideas found for symbol "<symbolName>."`

**验收标准**：指定 `--symbol` 时返回该 symbol 的 Ideas 列表；symbol 不存在时抛出 ParsingError（404）；非 200 抛出 NetworkError；空结果抛出 ParsingError

**依赖**：任务 2（类型定义与错误模型）、任务 5（时间格式化）、任务 10（代理支持模块）

---

## 13. 业务逻辑编排模块

- [x] 创建 `src/core/ideaService.ts`，实现业务编排逻辑：
  - `fetchIdeas(count, authorName?, symbolName?)` 方法：指定 `symbolName` 时调用 `fetchIdeasBySymbol`；指定 `authorName` 时调用 `fetchIdeasByAuthor`；均未指定时先尝试 API 方案，若抛出异常则降级到 DOM 方案；若两者均失败，则向上抛出对应错误
  - 优先级：symbol → author → 默认（API 优先 + DOM fallback）
  - `validateAndSort(ideas, count)` 内部函数：按发布时间降序排列，重新分配 index（1 为最新），截取前 count 条
  - 数据不足 count 条时不报错，返回实际获取的数量（退出码 0）

**验收标准**：指定 symbolName 时调用 fetchIdeasBySymbol；指定 authorName 时调用 fetchIdeasByAuthor；均未指定时 API 成功返回 API 数据，API 失败降级到 DOM；两者均失败抛出错误；返回数据按时间降序排列

**依赖**：任务 8（API 获取模块）、任务 9（DOM 获取模块）、任务 11（作者过滤功能）、任务 12（symbol 获取功能）

---

## 14. CLI 入口与流程编排

- [x] 创建 `src/cli/main.ts`，实现 CLI 入口：
  - 使用 commander 定义命令：支持 `--author` / `-a` 选项（指定作者用户名）、`--symbol` / `-s` 选项（指定 symbol 名称）、`--count` / `-c` 选项（默认 5，范围 1-20）、`--no-link` 选项（禁用 OSC8）、`--help` / `-h`、`--version` / `-v`
  - 主流程编排：解析参数 → 互斥校验 → 检测终端 OSC8 能力 → 调用 ideaService.fetchIdeas(count, author, symbol) → 调用 ideaFormatter.formatIdeas(ideas, osc8Supported, noLink) → 输出到 stdout → exit(0)
  - `--no-link` 选项传入时，强制 noLink 为 true
- [x] 实现 `--author` 与 `--symbol` 互斥校验：若两者同时指定，stderr 输出 `"Parsing error: --author and --symbol are mutually exclusive."`，抛出 ParsingError
- [x] 实现全局错误处理：
  - `IdeaCliError` 捕获：stderr 输出错误消息，按 exitCode 退出
  - 未知异常捕获：stderr 输出 `"Unexpected error: ${error.message}"`，exit(1)
  - 注册 `process.on('uncaughtException')` 和 `process.on('unhandledRejection')` 兜底处理
- [x] 确保正常数据输出到 stdout，错误信息输出到 stderr

**验收标准**：运行 `ideacli` 输出 5 条最新 Idea 列表；`ideacli --author JohnDoe` 输出指定作者的 Ideas；`ideacli --symbol NASDAQ-AAPL` 输出指定 symbol 的 Ideas；`ideacli -s NASDAQ-AAPL` 与 `--symbol` 行为一致；`ideacli --author JohnDoe --symbol AAPL` 输出互斥错误并 exit(3)；`ideacli -a JohnDoe -c 3` 输出 3 条；`--no-link` 输出纯文本格式；网络错误时 exit(2)；解析错误时 exit(3)；成功时 exit(0)

**依赖**：任务 3（终端检测）、任务 6（列表格式化）、任务 13（业务逻辑编排）

---

## 15. 单元测试

- [x] 创建 `tests/osc8.test.ts`：测试 OSC8 超链接构造——open、close、link 函数输出格式正确；空文本、特殊字符 URL 处理
- [x] 创建 `tests/detector.test.ts`：测试终端 OSC8 支持检测——各环境变量组合（iTerm2、WezTerm、Windows Terminal、GNOME Terminal、screen/tmux、未知终端）返回值正确
- [x] 创建 `tests/timeFormatter.test.ts`：测试时间格式化——当天发布返回 `"Xhrs"`/`"1hr"` 格式；超过 24 小时返回 `"Xdays"`/`"1day"` 格式；边界情况（0 小时、跨月、1 天）
- [x] 创建 `tests/ideaFormatter.test.ts`：测试列表格式化——OSC8 模式输出包含超链接序列；降级模式输出包含纯文本 URL；`--no-link` 选项输出纯文本；标题不截断；序号正确；空列表处理
- [x] 创建 `tests/retry.test.ts`：测试重试策略——首次成功不重试；失败后按指数退避重试；3 次均失败抛出 NetworkError；maxRetries=0 不重试
- [ ] 创建 `tests/authorFetcher.test.ts`：测试 author Ideas 获取——成功获取返回 TradingIdea 数组；404 响应抛出 ParsingError（作者不存在）；非 200 响应抛出 NetworkError；空结果抛出 ParsingError；使用 vitest vi.fn() mock undici fetch
- [ ] 创建 `tests/symbolFetcher.test.ts`：测试 symbol Ideas 获取——成功获取返回 TradingIdea 数组；404 响应抛出 ParsingError（symbol 不存在）；非 200 响应抛出 NetworkError；空结果抛出 ParsingError；使用 vitest vi.fn() mock undici fetch

**验收标准**：所有单元测试通过（含 authorFetcher 和 symbolFetcher 测试）；覆盖正常路径和异常路径；关键边界条件有测试用例

**依赖**：任务 3-12（所有功能模块）

---

## 16. .exe 编译与 CI/CD

- [x] 使用 `@yao-pkg/pkg` 将项目编译为独立 `.exe` 可执行文件：
  - 编译目标：`node20-win-x64`
  - 输出文件：`ideacli.exe`
  - 确保 `.exe` 可独立运行，无需 Node.js 运行时
- [x] 配置 GitHub Actions release workflow（`.github/workflows/release.yml`）：
  - 触发条件：push tag `v*`
  - 流程：checkout → setup Node.js 20 → npm ci → npm test → npm run build → 编译 .exe → 创建 GitHub Release（附带 dist/ideacli.exe 和 dist/main.js）

**验收标准**：生成的 `ideacli.exe` 在 Windows 上可直接运行并输出正确的 Ideas 列表；GitHub Actions workflow 配置正确

**依赖**：任务 14（CLI 入口）

---

## 17. 集成测试与端到端验证

- [ ] 构建项目：执行 `npx tsup` 构建产出 dist/main.js，验证 shebang 行正确
- [ ] 本地全局链接测试：执行 `npm link` 后在终端运行 `ideacli`，验证输出 5 条最新 Trading Idea 列表
- [ ] 验证 `--author` 功能：运行 `ideacli --author <realUser>`，验证输出指定作者的 Ideas 列表
- [ ] 验证 `--author` 简写：运行 `ideacli -a <realUser>`，验证与 `--author` 行为一致
- [ ] 验证 `--symbol` 功能：运行 `ideacli --symbol <realSymbol>`（如 `NASDAQ-AAPL`），验证输出指定 symbol 的 Ideas 列表
- [ ] 验证 `--symbol` 简写：运行 `ideacli -s <realSymbol>`，验证与 `--symbol` 行为一致
- [ ] 验证 symbol 不存在：运行 `ideacli --symbol INVALID-SYMBOL`，验证 stderr 输出 `Symbol "INVALID-SYMBOL" not found` 且 exit(3)
- [ ] 验证 `--author` 与 `--symbol` 互斥：运行 `ideacli --author JohnDoe --symbol AAPL`，验证 stderr 输出互斥错误且 exit(3)
- [ ] 验证作者不存在：运行 `ideacli --author NonExistentUser`，验证 stderr 输出 `Author "NonExistentUser" not found` 且 exit(3)
- [ ] 验证 OSC8 超链接：在支持 OSC8 的终端（iTerm2/Windows Terminal）中运行，点击标题和作者超链接可跳转
- [ ] 验证降级输出：在不支持 OSC8 的终端或使用 `--no-link` 选项时，输出纯文本格式含 URL
- [ ] 验证 CLI 选项：`ideacli --count 3` 输出 3 条；`ideacli --help` 显示帮助（含 --author、--symbol）；`ideacli --version` 显示版本号 1.0.2
- [ ] 验证代理支持：设置 `HTTPS_PROXY` 环境变量后运行，验证请求走代理通道
- [ ] 验证错误处理：断网场景下运行 exit(2) 并 stderr 输出网络错误；TradingView 页面结构变更场景 exit(3)
- [ ] 验证性能：正常网络下从命令启动到输出完成不超过 15 秒

**验收标准**：构建成功且产出文件可执行；实际运行输出符合 spec.md 所有核心能力要求（含 --author、--symbol）；互斥参数校验正确；错误场景退出码和错误消息符合 spec.md 4.2/4.4 节约束；性能满足 15 秒内完成

**依赖**：任务 14（CLI 入口）、任务 15（单元测试）

---

## 18. 代码完善与模块导出

- [ ] 更新 `src/fetcher/index.ts`，补充导出 `fetchIdeasBySymbol`（当前仅导出 retry、apiFetcher、domFetcher 的内容，缺少 authorFetcher 和 symbolFetcher 的导出）
- [ ] 确认 `src/core/index.ts` 正确导出 `fetchIdeas` 函数

**验收标准**：`src/fetcher/index.ts` 导出所有 fetcher 模块公开函数；TypeScript 编译无错误

**依赖**：任务 12（symbolFetcher）、任务 13（ideaService）

---

## 19. 文档更新

- [ ] 更新 `README.md`：
  - Features 中添加 `--author` 和 `--symbol` 选项说明
  - Options 表格中添加 `--author` / `-a` 和 `--symbol` / `-s` 行
  - Examples 中添加 `ideacli --author JohnDoe`、`ideacli --symbol NASDAQ-AAPL`、`ideacli -s BINANCE-BTCUSDT` 示例
  - Project Structure 中添加 `authorFetcher.ts` 和 `symbolFetcher.ts`
- [ ] 确认 README 中时间格式描述与实际实现一致（Xhrs/Xhr 和 Xdays/Xday）
- [ ] 确认 README 中版本号与 package.json 一致（1.0.2）

**验收标准**：README 准确反映当前 v1.0.2 的所有功能（含 --author、--symbol）；Options 表格完整；示例可执行；Project Structure 包含所有源文件

**依赖**：任务 14（CLI 入口）

---

## 20. ForexNews 类型定义

- [ ] 在 `src/types/index.ts` 中新增 `ForexNews` 接口（readonly index, title, source, publishedAt, publishedTime, detailUrl）

**验收标准**：`ForexNews` 接口定义正确，TypeScript 编译无错误，字段均为 readonly

**依赖**：任务 2（类型定义与错误模型）

---

## 21. newsFetcher 外汇新闻获取模块

- [ ] 创建 `src/fetcher/newsFetcher.ts`，实现 `fetchForexNews(count)` 函数：
  - 构造请求 URL：`https://www.tradingview.com/news-flow/?priority=top_stories&market=forex`
  - 使用 undici fetch 发送 GET 请求（携带 API_HEADERS，注入 getDispatcher()，15 秒超时，带 retryRequest）
  - 首选解析：使用 cheerio 加载 HTML，定位 `<script id="__NEXT_DATA__">` 标签，解析嵌入 JSON，提取新闻列表
  - 降级解析：若嵌入 JSON 提取失败，使用 DOM 选择器匹配新闻卡片元素
  - 映射为 `ForexNews[]`：name → title, provider/source_short → source（fallback "TradingView"）, date_timestamp → publishedAt/publishedTime, url/chart_url → detailUrl
  - 按发布时间降序排序，截取前 count 条，重新分配序号
  - 解析失败抛出 `ParsingError`：`Unable to extract data from news flow page.`
  - 网络失败抛出 `NetworkError`

**验收标准**：能从 TradingView News Flow 页面提取至少 5 条外汇新闻；每条数据的 title、source、publishedTime、detailUrl 均非空；嵌入 JSON 解析失败时降级到 DOM 解析；两者均失败时抛出 ParsingError；网络失败抛出 NetworkError

**依赖**：任务 2（类型定义）、任务 5（时间格式化）、任务 7（重试策略）、任务 10（代理支持）、任务 20（ForexNews 类型）

---

## 22. newsFormatter 新闻格式化模块

- [ ] 创建 `src/formatter/newsFormatter.ts`，实现 `formatNews(news, osc8Supported, noLink)` 函数：
  - 添加标题行 `"Top Forex News:"` 后空一行
  - 支持 OSC8 时：每行格式为 `{index}. {osc8Link(title, detailUrl)}  {source} · {publishedTime}`
  - 不支持 OSC8 时（降级格式）：每行格式为 `{index}. {title}\n   {detailUrl}\n   {source} · {publishedTime}`
  - 序号从 1 到 N，标题完整不截断
- [ ] 处理 `--no-link` 选项的降级输出逻辑（与 OSC8 不支持时的格式一致）

**验收标准**：OSC8 模式下标题为可点击超链接，来源为纯文本；降级模式下 URL 以纯文本显示；输出包含标题行 "Top Forex News:"；标题不截断；序号正确

**依赖**：任务 20（ForexNews 类型）、任务 4（OSC8 模块）、任务 5（时间格式化模块）

---

## 23. 业务逻辑编排更新（--news 支持）

- [ ] 更新 `src/core/ideaService.ts`，新增 `news` 参数并调整优先级分发逻辑：
  - 函数签名扩展为 `fetchData(count, authorName?, symbolName?, news?)`
  - 优先级：news → symbol → author → 默认（API + DOM fallback）
  - `news` 为 true 时调用 `newsFetcher.fetchForexNews(count)`
  - 返回类型为 `TradingIdea[] | ForexNews[]`
- [ ] 更新 `src/core/index.ts` 导出

**验收标准**：指定 news 时调用 fetchForexNews；未指定 news 时行为与原有版本完全一致；优先级分发正确

**依赖**：任务 13（业务逻辑编排）、任务 21（newsFetcher）

---

## 24. CLI 入口更新（--news 选项）

- [ ] 更新 `src/cli/main.ts`，新增 `--news` / `-n` 选项：
  - 使用 commander 添加 `--news` 选项（布尔标志，无需参数值），缩写 `-n`
  - 更新互斥校验逻辑：`--news` 与 `--author` 互斥、`--news` 与 `--symbol` 互斥
  - 互斥错误消息：`Parsing error: --news and --author are mutually exclusive. Please specify only one.` / `--news and --symbol are mutually exclusive.`
  - 主流程编排：根据 `options.news` 判断调用 ideaService 还是 newsFetcher + newsFormatter
  - 当 `--news` 时，调用 `newsFetcher.fetchForexNews(count)` → `formatNews(news, osc8Supported, noLink)` → stdout
  - 非 `--news` 时，保持原有流程不变

**验收标准**：运行 `ideacli --news` 输出外汇新闻列表；`ideacli -n` 行为与 `--news` 一致；`ideacli --news --author JohnDoe` 输出互斥错误并 exit(3)；`ideacli --news --symbol AAPL` 输出互斥错误并 exit(3)；`ideacli --news -c 3` 输出 3 条新闻；`--no-link` 输出纯文本格式

**依赖**：任务 14（CLI 入口）、任务 21（newsFetcher）、任务 22（newsFormatter）、任务 23（业务逻辑更新）

---

## 25. newsFetcher 单元测试

- [ ] 创建 `tests/newsFetcher.test.ts`：测试外汇新闻获取——成功获取返回 ForexNews 数组；网络错误抛出 NetworkError；解析失败抛出 ParsingError；使用 vitest vi.fn() mock undici fetch 和 cheerio

**验收标准**：newsFetcher 所有单元测试通过；覆盖正常路径和异常路径

**依赖**：任务 21（newsFetcher）

---

## 26. newsFormatter 单元测试

- [ ] 创建 `tests/newsFormatter.test.ts`：测试新闻列表格式化——OSC8 模式输出包含标题超链接和来源纯文本；降级模式输出包含纯文本 URL；`--no-link` 选项输出纯文本；标题不截断；序号正确；空列表处理

**验收标准**：newsFormatter 所有单元测试通过；格式化输出与 design.md 5.7 节示例一致

**依赖**：任务 22（newsFormatter）

---

## 27. 模块导出更新

- [ ] 更新 `src/fetcher/index.ts`，补充导出 `fetchForexNews`
- [ ] 更新 `src/formatter/index.ts`，补充导出 `formatNews`

**验收标准**：`src/fetcher/index.ts` 导出包含 fetchForexNews；`src/formatter/index.ts` 导出包含 formatNews；TypeScript 编译无错误

**依赖**：任务 21（newsFetcher）、任务 22（newsFormatter）

---

## 28. --news 集成测试

- [ ] 验证 `--news` 功能：运行 `ideacli --news`，验证输出顶级外汇新闻列表
- [ ] 验证 `-n` 缩写：运行 `ideacli -n`，验证与 `--news` 行为一致
- [ ] 验证 `--news` 与 `--author` 互斥：运行 `ideacli --news --author JohnDoe`，验证 stderr 输出互斥错误且 exit(3)
- [ ] 验证 `--news` 与 `--symbol` 互斥：运行 `ideacli --news --symbol AAPL`，验证 stderr 输出互斥错误且 exit(3)
- [ ] 验证 `--news --count 3`：输出 3 条新闻
- [ ] 验证 OSC8 超链接：在支持 OSC8 的终端中运行，标题为可点击超链接，来源为纯文本
- [ ] 验证降级输出：使用 `--no-link` 选项时，输出纯文本格式含 URL
- [ ] 验证新闻列表标题行：输出首行应为 "Top Forex News:"

**验收标准**：`--news` 所有集成测试场景通过；互斥参数校验正确；输出格式符合 design.md 5.7 节规范

**依赖**：任务 24（CLI 入口更新）、任务 25（newsFetcher 测试）、任务 26（newsFormatter 测试）

---

## 29. 文档更新（含 --news）

- [ ] 更新 `README.md`：
  - Features 中添加 `--news` 选项说明
  - Options 表格中添加 `--news` / `-n` 行
  - Examples 中添加 `ideacli --news`、`ideacli -n` 示例
  - Project Structure 中添加 `newsFetcher.ts` 和 `newsFormatter.ts`
- [ ] 确认 README 中版本号与 package.json 一致

**验收标准**：README 准确反映当前版本的所有功能（含 --author、--symbol、--news）；Options 表格完整；示例可执行；Project Structure 包含所有源文件

**依赖**：任务 24（CLI 入口更新）、任务 19（原有文档更新）

---

## 30. 最终收尾（含 --news）

- [ ] 确认所有 spec.md 需求均已映射到任务并实现：数据抓取（5 条、时间排序、数据完整性）、终端格式化输出（OSC8 超链接、降级处理、标题不截断）、按作者抓取（--author 选项）、按 symbol 抓取（--symbol 选项）、外汇新闻抓取（--news 选项、News Flow HTML 解析）、参数互斥（--author、--symbol、--news 三者互斥）、错误处理（语义化退出码、stderr 输出）
- [ ] 确认所有 design.md 模块均已实现：CLI 入口层、业务逻辑层、数据获取层（API + DOM fallback + authorFetcher + symbolFetcher + newsFetcher）、终端输出层（ideaFormatter + newsFormatter）、终端能力检测、代理支持
- [ ] 确认已移除 puppeteer 依赖（当前项目无 puppeteer 依赖）
- [ ] 确认 authorFetcher 和 symbolFetcher 均为纯 HTTP API 实现（非 DOM 解析）
- [ ] 确认 newsFetcher 采用 HTML 页面 + 嵌入 JSON / DOM 解析方案
- [ ] 验证 `npm run build` 与 `npm run test` 均可正常执行
- [ ] 验证 TypeScript 类型检查通过：`npx tsc --noEmit`

**验收标准**：需求覆盖率 100%（含 --author、--symbol、--news）；所有模块实现完整；构建与测试命令可用；所有单元测试全部通过；类型检查无错误

**依赖**：任务 28（--news 集成测试）、任务 27（模块导出更新）、任务 29（文档更新）
