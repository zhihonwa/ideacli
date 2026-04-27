# ideacli 编码实施任务列表

> 基于 spec.md 需求规格与 design.md 技术设计生成
> 项目：ideacli — 轻量级 CLI 工具，提取 TradingView Ideas 栏目最新发帖信息
> 更新时间：2026-04-27 — 标注所有已完成任务，补充 --author / 代理 / 时间格式变更相关任务

---

## 1. 项目初始化与基础配置

- [x] 初始化 package.json，配置项目元信息：name 为 `ideacli`，version 为 `1.0.0`，type 为 `module`，engines 为 `node >= 18.0.0`，bin 指向 `./dist/main.js`，files 为 `["dist"]`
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

- [x] 在 `src/fetcher/domFetcher.ts` 中实现 `fetchIdeasByAuthor(authorName, count)` 函数：
  - 作者主页验证：访问 `https://www.tradingview.com/u/<authorName>/`，HTTP 404 抛出 `ParsingError`：`Author "<authorName>" not found on TradingView.`
  - SSR 数据验证：解析作者主页 `<script>` 标签中包含 `"username"` 和 `"statistics"` 的 JSON，验证 `ssrData.username` 字段存在
  - SSR 数据中无 `username` → 抛出 `ParsingError`：作者不存在
  - 非 200 响应 → 抛出 `NetworkError`
- [x] 实现多页获取与过滤逻辑：
  - 从全局 `/ideas/` 页面逐页获取数据（最多 `MAX_PAGES_FOR_AUTHOR`（5）页）
  - 每页提取后立即按 `authorName` 过滤，累加到结果集
  - 使用 `Set<detailUrl>` 对结果去重，避免重复
  - 结果数量 ≥ `count` 时提前终止
- [x] 实现结果排序与空结果处理：
  - 按 `publishedTimestamp` 降序排序，截取前 `count` 条
  - 过滤后无任何结果时抛出 `ParsingError`：`No ideas found for author "<authorName>."`

**验收标准**：指定 `--author` 时验证作者存在并返回该作者的 Ideas 列表；作者不存在时抛出 ParsingError；结果按时间降序排列且无重复；空结果抛出 ParsingError

**依赖**：任务 9（DOM 获取模块）、任务 10（代理支持模块）

---

## 12. 业务逻辑编排模块

- [x] 创建 `src/core/ideaService.ts`，实现业务编排逻辑：
  - `fetchIdeas(count, authorName?)` 方法：指定 `authorName` 时调用 `domFetcher.fetchIdeasByAuthor(authorName, count)`；未指定时先尝试 API 方案，若抛出异常则降级到 DOM 方案；若两者均失败，则向上抛出对应错误
  - `validateAndSort(ideas, count)` 内部函数：按发布时间降序排列，重新分配 index（1 为最新），截取前 count 条
  - 数据不足 count 条时不报错，返回实际获取的数量（退出码 0）

**验收标准**：指定 authorName 时调用 fetchIdeasByAuthor；未指定时 API 成功返回 API 数据，API 失败降级到 DOM；两者均失败抛出错误；返回数据按时间降序排列

**依赖**：任务 8（API 获取模块）、任务 9（DOM 获取模块）、任务 11（作者过滤功能）

---

## 13. CLI 入口与流程编排

- [x] 创建 `src/cli/main.ts`，实现 CLI 入口：
  - 使用 commander 定义命令：支持 `--author` / `-a` 选项（指定作者用户名）、`--count` / `-c` 选项（默认 5，范围 1-20）、`--no-link` 选项（禁用 OSC8）、`--help` / `-h`、`--version` / `-v`
  - 主流程编排：解析参数 → 检测终端 OSC8 能力 → 调用 ideaService.fetchIdeas(count, author) → 调用 ideaFormatter.formatIdeas(ideas, osc8Supported, noLink) → 输出到 stdout → exit(0)
  - `--no-link` 选项传入时，强制 noLink 为 true
- [x] 实现全局错误处理：
  - `IdeaCliError` 捕获：stderr 输出错误消息，按 exitCode 退出
  - 未知异常捕获：stderr 输出 `"Unexpected error: ${error.message}"`，exit(1)
  - 注册 `process.on('uncaughtException')` 和 `process.on('unhandledRejection')` 兜底处理
- [x] 确保正常数据输出到 stdout，错误信息输出到 stderr

**验收标准**：运行 `ideacli` 输出 5 条最新 Idea 列表；`ideacli --author JohnDoe` 输出指定作者的 Ideas；`ideacli -a JohnDoe -c 3` 输出 3 条；`--no-link` 输出纯文本格式；网络错误时 exit(2)；解析错误时 exit(3)；成功时 exit(0)

**依赖**：任务 3（终端检测）、任务 6（列表格式化）、任务 12（业务逻辑编排）

---

## 14. 单元测试

- [x] 创建 `tests/osc8.test.ts`：测试 OSC8 超链接构造——open、close、link 函数输出格式正确；空文本、特殊字符 URL 处理
- [x] 创建 `tests/detector.test.ts`：测试终端 OSC8 支持检测——各环境变量组合（iTerm2、WezTerm、Windows Terminal、GNOME Terminal、screen/tmux、未知终端）返回值正确
- [x] 创建 `tests/timeFormatter.test.ts`：测试时间格式化——当天发布返回 `"Xhrs"`/`"1hr"` 格式；超过 24 小时返回 `"Xdays"`/`"1day"` 格式；边界情况（0 小时、跨月、1 天）
- [x] 创建 `tests/ideaFormatter.test.ts`：测试列表格式化——OSC8 模式输出包含超链接序列；降级模式输出包含纯文本 URL；`--no-link` 选项输出纯文本；标题不截断；序号正确；空列表处理
- [x] 创建 `tests/retry.test.ts`：测试重试策略——首次成功不重试；失败后按指数退避重试；3 次均失败抛出 NetworkError；maxRetries=0 不重试

**验收标准**：所有 30 个测试通过；覆盖正常路径和异常路径；关键边界条件有测试用例

**依赖**：任务 3-10（所有功能模块）

---

## 15. .exe 编译

- [x] 使用 `pkg` 将项目编译为独立 `.exe` 可执行文件：
  - 编译目标：`node22-win-x64`
  - 输出文件：`ideacli.exe`
  - 确保 `.exe` 可独立运行，无需 Node.js 运行时

**验收标准**：生成的 `ideacli.exe` 在 Windows 上可直接运行并输出正确的 Ideas 列表

**依赖**：任务 13（CLI 入口）

---

## 16. 集成测试与端到端验证

- [ ] 构建项目：执行 `npx tsup` 构建产出 dist/main.js，验证 shebang 行正确
- [ ] 本地全局链接测试：执行 `npm link` 后在终端运行 `ideacli`，验证输出 5 条最新 Trading Idea 列表
- [ ] 验证 `--author` 功能：运行 `ideacli --author <realUser>`，验证输出指定作者的 Ideas 列表
- [ ] 验证 `--author` 简写：运行 `ideacli -a <realUser>`，验证与 `--author` 行为一致
- [ ] 验证作者不存在：运行 `ideacli --author NonExistentUser`，验证 stderr 输出 `Author "NonExistentUser" not found` 且 exit(3)
- [ ] 验证 OSC8 超链接：在支持 OSC8 的终端（iTerm2/Windows Terminal）中运行，点击标题和作者超链接可跳转
- [ ] 验证降级输出：在不支持 OSC8 的终端或使用 `--no-link` 选项时，输出纯文本格式含 URL
- [ ] 验证 CLI 选项：`ideacli --count 3` 输出 3 条；`ideacli --help` 显示帮助（含 --author）；`ideacli --version` 显示版本号
- [ ] 验证代理支持：设置 `HTTPS_PROXY` 环境变量后运行，验证请求走代理通道
- [ ] 验证错误处理：断网场景下运行 exit(2) 并 stderr 输出网络错误；TradingView 页面结构变更场景 exit(3)
- [ ] 验证性能：正常网络下从命令启动到输出完成不超过 15 秒
- [ ] 验证跨平台：在 Windows、macOS、Linux 上分别测试运行正常

**验收标准**：构建成功且产出文件可执行；实际运行输出符合 spec.md 所有核心能力要求（含 --author）；错误场景退出码和错误消息符合 spec.md 4.2/4.4 节约束；性能满足 15 秒内完成

**依赖**：任务 13（CLI 入口）、任务 14（单元测试）

---

## 17. 最终收尾

- [ ] 确认所有 spec.md 需求均已映射到任务并实现：数据抓取（5 条、时间排序、数据完整性）、终端格式化输出（OSC8 超链接、降级处理、标题不截断）、按作者抓取（--author 选项、作者验证、多页过滤去重）、错误处理（语义化退出码、stderr 输出）
- [ ] 确认所有 design.md 模块均已实现：CLI 入口层、业务逻辑层、数据获取层（API + DOM fallback + fetchIdeasByAuthor）、终端输出层、终端能力检测、代理支持
- [ ] 确认时间格式已更新为 Xhrs/Xhr 和 Xdays/Xday 格式
- [ ] 验证 `npm run build` 与 `npm run test` 均可正常执行

**验收标准**：需求覆盖率 100%；所有模块实现完整；构建与测试命令可用；30 个单元测试全部通过

**依赖**：任务 16（集成测试）
