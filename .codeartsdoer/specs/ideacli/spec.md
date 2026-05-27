# **1. 组件定位**

## **1.1 核心职责**

本组件负责抓取 TradingView Ideas 栏目的最新发帖信息、指定作者的最新 Trading Ideas、指定 symbol 的最新 idea 或顶级外汇新闻，实现终端格式化展示与可点击超链接输出。

## **1.2 核心输入**

1. **用户执行 CLI 命令**：用户在终端中运行 `ideacli` 命令，可选指定 `--author <authorName>`、`--symbol <symbolname>` 或 `--news` 参数，触发数据抓取流程。
2. **TradingView Ideas 页面数据**：从 `https://www.tradingview.com/ideas/` 获取的页面 HTML 或内部 API 响应，作为全局数据来源。
3. **TradingView 作者主页数据**：当指定 `--author` 时，从 `https://www.tradingview.com/u/<authorName>/` 获取的作者主页数据或内部 API 响应，作为指定作者的 Trading Idea 数据来源。
4. **TradingView Symbol Ideas 页面数据**：当指定 `--symbol` 时，从 `https://www.tradingview.com/symbols/<symbolname>/ideas/` 获取的页面 HTML 或内部 API 响应，作为指定 symbol 的 Trading Idea 数据来源。
5. **TradingView News Flow 页面数据**：当指定 `--news` 时，从 `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex` 获取的页面 HTML 或内部 API 响应，作为顶级外汇新闻的数据来源。

## **1.3 核心输出**

1. **终端格式化列表**：在标准输出中以有序列表形式展示最近 5 条（或 `--count` 指定数量）Trading Idea 文章的序号、标题（可点击超链接）、作者（可点击超链接）和发布时间。列表来源为全局最新 Ideas、指定作者的最新 Ideas、指定 symbol 的最新 Ideas 或顶级外汇新闻，取决于是否指定 `--author`、`--symbol` 或 `--news` 参数。
2. **终端格式化新闻列表**：当指定 `--news` 时，在标准输出中以有序列表形式展示顶级外汇新闻的序号、标题（可点击超链接）、来源和发布时间。输出风格与 Ideas 输出保持一致。
3. **系统默认浏览器跳转**：用户点击标题超链接时，在系统默认浏览器新标签页打开该 Idea 或新闻的详情页；用户点击作者超链接时，在系统默认浏览器新标签页打开该作者的主页。

## **1.4 职责边界**

1. 本组件**不负责**登录认证或绕过 TradingView 的反爬机制。
2. 本组件**不负责**对抓取内容进行存储、持久化或缓存。
3. 本组件**不负责**提供图形用户界面（GUI），仅提供终端（CLI）输出。
4. 本组件**不负责**抓取 Idea 文章的正文内容、评论或附件信息。
5. 本组件**不负责**支持分页浏览或翻页操作，固定仅展示最近 5 条（或 `--count` 指定数量）。

---

# **2. 领域术语**

**Trading Idea**
: TradingView 网站上用户发布的交易分析文章，包含标题、作者、发布时间及详情页链接等信息。

**Ideas 栏目**
: TradingView 网站上的社区想法聚合页面，URL 为 `https://www.tradingview.com/ideas/`，展示按发布时间排序的 Trading Idea 列表。

**OSC8 超链接**
: 终端超链接标准（Operating System Command 8），允许在支持该标准的终端中渲染可点击链接，点击后由终端调用系统默认程序打开目标 URL。

**作者主页**
: TradingView 上某用户的个人主页，URL 模式为 `https://www.tradingview.com/u/<authorName>/`。

**作者 Ideas**
: 某个 TradingView 作者在其主页上发布的 Trading Idea 列表，按发布时间倒序排列，可通过 `--author` CLI 选项指定抓取。

**--author 选项**
: CLI 命令行参数，接受一个字符串值 `<authorName>`，用于将抓取目标从全局 Ideas 栏目切换为指定作者主页的 Trading Ideas。

**Symbol**
: TradingView 上的金融标的符号（如 `NASDAQ-AAPL`、`BINANCE-BTCUSDT`），代表一个可交易的金融工具（股票、加密货币、外汇对等）。

**Symbol Ideas 页面**
: TradingView 上某 symbol 的 Ideas 聚合页面，URL 模式为 `https://www.tradingview.com/symbols/<symbolname>/ideas/`，展示与该 symbol 相关的 Trading Idea 列表。

**--symbol 选项**
: CLI 命令行参数，缩写为 `-s`，接受一个字符串值 `<symbolname>`，用于将抓取目标从全局 Ideas 栏目切换为指定 symbol 的最新 Trading Ideas。

**Forex News**
: TradingView 网站上发布的外汇市场相关新闻，包含标题、来源、发布时间及详情页链接等信息。与 Trading Idea 不同，新闻由新闻机构或 TradingView 官方编辑发布，无作者用户名概念。

**News Flow 页面**
: TradingView 网站上的新闻流聚合页面，URL 为 `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex`，展示按优先级和币种筛选的外汇新闻列表。

**--news 选项**
: CLI 命令行参数，缩写为 `-n`，布尔标志（无需参数值），用于将抓取目标从全局 Ideas 栏目切换为顶级外汇新闻。与 `--author`、`--symbol` 互斥。

---

# **3. 角色与边界**

## **3.1 核心角色**

- **CLI 用户**：在终端中运行 ideacli 命令，查看最新 Trading Idea 列表，并通过超链接跳转至详情页或作者主页的操作者。

## **3.2 外部系统**

- **TradingView 网站**：提供 Ideas 栏目页面数据和内部 API 的上游系统，ideacli 从中抓取最新的 Trading Idea 列表信息。
- **系统默认浏览器**：当用户点击终端中的 OSC8 超链接时，由终端调用的下游程序，用于在新标签页中打开目标 URL。

## **3.3 交互上下文**

```plantuml
@startuml
left to right direction

actor "CLI 用户" as User
rectangle "ideacli" as CLI
node "TradingView 网站" as TV
node "系统默认浏览器" as Browser

User --> CLI : 执行 CLI 命令（可选 --author / --symbol / --news）
alt 未指定 --author / --symbol / --news
    CLI --> TV : 请求全局 Ideas 页面数据
else 指定 --author <authorName>
    CLI --> TV : 请求作者主页数据
else 指定 --symbol <symbolname>
    CLI --> TV : 请求 Symbol Ideas 页面数据
else 指定 --news
    CLI --> TV : 请求 News Flow 页面数据
end
TV --> CLI : 返回页面 HTML/API 数据
CLI --> User : 终端输出格式化列表
User --> Browser : 点击超链接跳转
@enduml
```

---

# **4. DFX约束**

## **4.1 性能**

1. The ideacli shall complete data fetching and terminal output within 15 seconds under normal network conditions.
   - 验收条件：[正常网络环境下执行命令] → [从命令启动到终端输出完成不超过 15 秒]

2. The ideacli shall request data from TradingView at most 3 times per single execution (including retries).
   - 验收条件：[单次命令执行] → [对 TradingView 的网络请求总次数不超过 3 次]

## **4.2 可靠性**

1. If TradingView page data is unavailable, the ideacli shall display a clear error message and exit with a non-zero exit code.
   - 验收条件：[TradingView 返回 HTTP 错误或无响应] → [终端显示明确的错误提示信息，进程以非零退出码结束]

2. If TradingView page structure changes causing parsing failure, the ideacli shall display a parsing error message and exit with a non-zero exit code.
   - 验收条件：[页面 DOM 结构变化导致解析失败] → [终端显示解析错误提示信息，进程以非零退出码结束]

## **4.3 安全性**

1. The ideacli shall not store, log, or transmit any user credentials or personal data.
   - 验收条件：[任意执行场景] → [不会在日志或输出中包含用户凭证或个人隐私数据]

2. The ideacli shall not modify any files on the user's local filesystem.
   - 验收条件：[任意执行场景] → [不会创建、修改或删除用户本地文件系统中的任何文件]

## **4.4 可维护性**

1. The ideacli shall output structured error messages to stderr for any failure scenario.
   - 验收条件：[发生错误时] → [错误信息输出到 stderr，正常数据输出到 stdout]

2. The ideacli shall use semantic exit codes: 0 for success, 1 for general error, 2 for network error, 3 for parsing error.
   - 验收条件：[各类型错误发生] → [进程退出码与错误类型语义对应]

## **4.5 兼容性**

1. The ideacli shall run on Node.js version 18.x and above.
   - 验收条件：[在 Node.js 18.x 及以上环境执行] → [程序正常运行并输出结果]

2. Where the terminal does not support OSC8 hyperlinks, the ideacli shall fall back to displaying plain URLs alongside text.
   - 验收条件：[在不支持 OSC8 的终端中执行] → [标题和作者仍可阅读，URL 以纯文本形式显示]

3. The ideacli shall support execution on Windows, macOS, and Linux platforms.
   - 验收条件：[在 Windows、macOS、Linux 上分别执行] → [程序均正常运行并输出结果]

---

# **5. 核心能力**

## **5.1 数据抓取**

### **5.1.1 业务规则**

1. **固定数量抓取**：When 用户执行 CLI 命令，the ideacli shall 从 TradingView Ideas 栏目抓取最近发布的 5 条 Trading Idea。
   - 验收条件：[执行命令] → [输出列表包含恰好 5 条 Trading Idea 记录]

2. **时间排序规则**：The ideacli shall 按发布时间由近至远对抓取结果排序，序号 1 为最新，序号 5 为最旧。
   - 验收条件：[执行命令] → [序号 1 的发布时间 >= 序号 2 的发布时间 >= ... >= 序号 5 的发布时间]

3. **数据完整性**：The ideacli shall 为每条 Trading Idea 提取完整的标题、作者名称、发布时间和详情页 URL。
   - 验收条件：[抓取成功] → [每条记录的标题、作者、发布时间、详情页 URL 均非空]

4. **禁止项**：The ideacli 禁止对抓取内容进行任何修改、摘要或截断处理。
   - 验收条件：[输出结果中的标题] → [与 TradingView 原始标题完全一致，不截断不修改]

### **5.1.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI
participant "TradingView" as TV

User -> CLI : 执行 ideacli 命令
CLI -> TV : 请求 Ideas 页面
TV --> CLI : 返回页面数据
CLI -> CLI : 解析提取 5 条 Idea 信息
CLI --> User : 终端输出格式化列表
@enduml
```

### **5.1.3 异常场景**

1. **网络连接失败**
   - 触发条件：用户设备无网络连接或 TradingView 服务器不可达
   - 系统行为：捕获网络错误，不进行重试超过 2 次
   - 用户感知：stderr 输出 "Network error: Unable to connect to TradingView."，退出码 2

2. **页面解析失败**
   - 触发条件：TradingView 页面结构发生变更，导致 DOM 解析或 API 响应解析无法获取预期字段
   - 系统行为：捕获解析错误，记录失败原因
   - 用户感知：stderr 输出 "Parsing error: Unable to extract data from TradingView page."，退出码 3

3. **可用数据不足 5 条**
   - 触发条件：TradingView Ideas 栏目中可抓取的 Idea 数量少于 5 条
   - 系统行为：输出实际可获取的所有条目
   - 用户感知：终端输出少于 5 条记录，不报错，退出码 0

## **5.2 终端格式化输出**

### **5.2.1 业务规则**

1. **序号显示**：The ideacli shall 为每条 Trading Idea 分配从 1 到 5 的序号，1 为最新发布，5 为最旧发布。
   - 验收条件：[输出列表] → [序号依次为 1、2、3、4、5，分别对应最新到最旧]

2. **标题超链接**：The ideacli shall 将每条 Trading Idea 的标题渲染为 OSC8 可点击超链接，链接目标为该 Idea 的详情页 URL。
   - 验收条件：[在支持 OSC8 的终端中] → [标题为可点击链接，点击后系统默认浏览器在新标签页打开该 Idea 详情页]

3. **作者超链接**：The ideacli shall 将每条 Trading Idea 的作者名称渲染为 OSC8 可点击超链接，链接目标为 `https://www.tradingview.com/u/<authorName>/`。
   - 验收条件：[在支持 OSC8 的终端中] → [作者名为可点击链接，点击后系统默认浏览器在新标签页打开该作者主页]

4. **发布时间格式——当天**：While Trading Idea 的发布日期为当天，the ideacli shall 以 "x hours ago" 格式显示发布时间。
   - 验收条件：[Idea 在当天 3 小时前发布] → [发布时间显示为 "3 hours ago"]

5. **发布时间格式——非当天**：While Trading Idea 的发布日期非当天，the ideacli shall 以 "月份 日期" 格式显示发布时间（例如 "Apr 25"）。
   - 验收条件：[Idea 于 4 月 25 日发布且非当天] → [发布时间显示为 "Apr 25"]

6. **标题不可截断**：The ideacli shall 完整显示 Trading Idea 的标题，不论标题长度。
   - 验收条件：[Idea 标题为任意长度字符串] → [终端输出中标题与原始标题完全一致，无省略号或截断]

7. **OSC8 降级**：Where 终端不支持 OSC8 超链接标准，the ideacli shall 以纯文本形式输出标题和 URL，确保信息可读。
   - 验收条件：[在不支持 OSC8 的终端中执行] → [标题和作者以纯文本显示，URL 紧随其后以纯文本显示]

### **5.2.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI

User -> CLI : 执行 ideacli 命令
CLI -> CLI : 检测终端 OSC8 支持能力
alt 支持 OSC8
    CLI --> User : 输出带可点击超链接的格式化列表
else 不支持 OSC8
    CLI --> User : 输出纯文本格式的列表（含 URL）
end
@enduml
```

### **5.2.3 异常场景**

1. **终端编码不支持 Unicode**
   - 触发条件：用户终端字符编码不支持 Unicode（如特殊字符的作者名或标题）
   - 系统行为：以终端默认编码输出，对无法编码的字符以替代字符显示
   - 用户感知：部分字符可能显示为问号或替代符号，不影响整体列表结构

2. **超链接点击无响应**
   - 触发条件：终端虽支持 OSC8 但系统未配置默认浏览器
   - 系统行为：此为终端/操作系统层面行为，ideacli 不做额外处理
   - 用户感知：点击超链接后无跳转（属终端环境问题，非 ideacli 可控）

## **5.3 按作者抓取 Trading Ideas**

### **5.3.1 业务规则**

1. **--author 选项定义**：When 用户在 CLI 命令中指定 `--author <authorName>`，the ideacli shall 将数据抓取目标从全局 Ideas 栏目切换为该作者主页上的最新 Trading Ideas。
   - 验收条件：[执行 `ideacli --author JohnDoe`] → [抓取 `https://www.tradingview.com/u/JohnDoe/` 上的最新 Trading Ideas，而非全局 Ideas 栏目]

2. **未指定 --author 时的行为保持**：Where 用户未指定 `--author` 选项，the ideacli shall 保持与原有行为完全一致，即抓取全局 Ideas 栏目的最新 Trading Ideas。
   - 验收条件：[执行 `ideacli`（不带 --author）] → [行为与原有版本一致，抓取 `https://www.tradingview.com/ideas/` 的最新 Ideas]

3. **默认抓取数量**：When 用户指定 `--author` 但未指定 `--count`，the ideacli shall 默认抓取该作者的最新 5 条 Trading Ideas。
   - 验收条件：[执行 `ideacli --author JohnDoe`] → [输出列表包含最多 5 条该作者的 Trading Idea 记录]

4. **--count 选项控制**：When 用户同时指定 `--author <authorName>` 和 `--count <n>`，the ideacli shall 抓取该作者的最新 n 条 Trading Ideas。
   - 验收条件：[执行 `ideacli --author JohnDoe --count 10`] → [输出列表包含最多 10 条该作者的 Trading Idea 记录]

5. **输出格式一致**：When 指定 `--author` 时，the ideacli shall 以与全局抓取完全一致的格式输出结果，包括序号、标题（可点击超链接）、作者（可点击超链接）和发布时间。
   - 验收条件：[执行 `ideacli --author JohnDoe`] → [每条记录的输出格式与执行 `ideacli` 时一致，包含序号、标题超链接、作者超链接和发布时间]

6. **时间排序规则**：When 指定 `--author` 时，the ideacli shall 按发布时间由近至远对该作者的结果排序，序号 1 为最新。
   - 验收条件：[执行 `ideacli --author JohnDoe`] → [序号 1 的发布时间 >= 序号 2 的发布时间 >= ... >= 序号 N 的发布时间]

7. **数据完整性**：When 指定 `--author` 时，the ideacli shall 为每条 Trading Idea 提取完整的标题、作者名称、发布时间和详情页 URL。
   - 验收条件：[按作者抓取成功] → [每条记录的标题、作者、发布时间、详情页 URL 均非空]

8. **authorName 非空校验**：If 用户指定 `--author` 但未提供 authorName 值，the ideacli shall 显示命令行用法提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --author`（无值）] → [stderr 输出命令行用法错误提示，进程以非零退出码结束]

### **5.3.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI
participant "TradingView" as TV

User -> CLI : 执行 ideacli --author <authorName>
CLI -> TV : 请求作者主页 (u/<authorName>/)
TV --> CLI : 返回作者主页数据
CLI -> CLI : 解析提取该作者最新 N 条 Idea 信息
CLI --> User : 终端输出格式化列表
@enduml
```

### **5.3.3 异常场景**

1. **作者不存在**
   - 触发条件：指定的 authorName 在 TradingView 上不存在（主页返回 404 或无数据）
   - 系统行为：捕获错误，识别为作者不存在场景
   - 用户感知：stderr 输出 "Author not found: <authorName>"，退出码 1

2. **作者主页无可发布 Ideas**
   - 触发条件：指定作者的主页存在但未发布任何 Trading Idea
   - 系统行为：返回空列表，正常退出
   - 用户感知：终端无列表输出（空结果），退出码 0

3. **作者主页网络连接失败**
   - 触发条件：用户设备无网络连接或 TradingView 作者主页服务器不可达
   - 系统行为：捕获网络错误，不进行重试超过 2 次
   - 用户感知：stderr 输出 "Network error: Unable to connect to TradingView."，退出码 2

4. **作者主页解析失败**
   - 触发条件：TradingView 作者主页结构发生变更，导致 DOM 解析或 API 响应解析无法获取预期字段
   - 系统行为：捕获解析错误，记录失败原因
   - 用户感知：stderr 输出 "Parsing error: Unable to extract data from author page."，退出码 3

5. **作者可用数据不足请求条数**
   - 触发条件：指定作者发布的 Trading Idea 数量少于 `--count` 指定数量（或默认 5 条）
   - 系统行为：输出该作者实际可获取的所有条目
   - 用户感知：终端输出少于请求数量的记录，不报错，退出码 0

## **5.4 按 symbol 抓取 Trading Ideas**

### **5.4.1 业务规则**

1. **--symbol 选项定义**：When 用户在 CLI 命令中指定 `--symbol <symbolname>`，the ideacli shall 将数据抓取目标从全局 Ideas 栏目切换为该 symbol 的最新 Trading Ideas，数据来源为 `https://www.tradingview.com/symbols/<symbolname>/ideas/`。
   - 验收条件：[执行 `ideacli --symbol NASDAQ-AAPL`] → [抓取 `https://www.tradingview.com/symbols/NASDAQ-AAPL/ideas/` 上的最新 Trading Ideas，而非全局 Ideas 栏目]

2. **-s 缩写支持**：Where 用户使用 `-s` 缩写代替 `--symbol`，the ideacli shall 将其等价处理为 `--symbol` 选项。
   - 验收条件：[执行 `ideacli -s NASDAQ-AAPL`] → [行为与执行 `ideacli --symbol NASDAQ-AAPL` 完全一致]

3. **未指定 --symbol 时的行为保持**：Where 用户未指定 `--symbol` 选项，the ideacli shall 保持与原有行为完全一致，即抓取全局 Ideas 栏目的最新 Trading Ideas。
   - 验收条件：[执行 `ideacli`（不带 --symbol）] → [行为与原有版本一致，抓取 `https://www.tradingview.com/ideas/` 的最新 Ideas]

4. **--author 与 --symbol 互斥**：If 用户同时指定 `--author` 和 `--symbol`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --author JohnDoe --symbol NASDAQ-AAPL`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

5. **默认抓取数量**：When 用户指定 `--symbol` 但未指定 `--count`，the ideacli shall 默认抓取该 symbol 的最新 5 条 Trading Ideas。
   - 验收条件：[执行 `ideacli --symbol NASDAQ-AAPL`] → [输出列表包含最多 5 条该 symbol 的 Trading Idea 记录]

6. **--count 选项控制**：When 用户同时指定 `--symbol <symbolname>` 和 `--count <n>`，the ideacli shall 抓取该 symbol 的最新 n 条 Trading Ideas。
   - 验收条件：[执行 `ideacli --symbol NASDAQ-AAPL --count 10`] → [输出列表包含最多 10 条该 symbol 的 Trading Idea 记录]

7. **输出格式一致**：When 指定 `--symbol` 时，the ideacli shall 以与全局抓取完全一致的格式输出结果，包括序号、标题（可点击超链接）、作者（可点击超链接）和发布时间。
   - 验收条件：[执行 `ideacli --symbol NASDAQ-AAPL`] → [每条记录的输出格式与执行 `ideacli` 时一致，包含序号、标题超链接、作者超链接和发布时间]

8. **时间排序规则**：When 指定 `--symbol` 时，the ideacli shall 按发布时间由近至远对该 symbol 的结果排序，序号 1 为最新。
   - 验收条件：[执行 `ideacli --symbol NASDAQ-AAPL`] → [序号 1 的发布时间 >= 序号 2 的发布时间 >= ... >= 序号 N 的发布时间]

9. **数据完整性**：When 指定 `--symbol` 时，the ideacli shall 为每条 Trading Idea 提取完整的标题、作者名称、发布时间和详情页 URL。
   - 验收条件：[按 symbol 抓取成功] → [每条记录的标题、作者、发布时间、详情页 URL 均非空]

10. **symbolname 非空校验**：If 用户指定 `--symbol` 但未提供 symbolname 值，the ideacli shall 显示命令行用法提示并以非零退出码退出。
    - 验收条件：[执行 `ideacli --symbol`（无值）] → [stderr 输出命令行用法错误提示，进程以非零退出码结束]

### **5.4.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI
participant "TradingView" as TV

User -> CLI : 执行 ideacli --symbol <symbolname>
CLI -> TV : 请求 Symbol Ideas 页面 (/symbols/<symbolname>/ideas/)
TV --> CLI : 返回 Symbol Ideas 页面数据
CLI -> CLI : 解析提取该 symbol 最新 N 条 Idea 信息
CLI --> User : 终端输出格式化列表
@enduml
```

### **5.4.3 异常场景**

1. **symbol 不存在**
   - 触发条件：指定的 symbolname 在 TradingView 上不存在（页面返回 404 或无数据）
   - 系统行为：捕获错误，识别为 symbol 不存在场景
   - 用户感知：stderr 输出 "Symbol not found: <symbolname>"，退出码 1

2. **symbol Ideas 页面无可发布 Ideas**
   - 触发条件：指定 symbol 的 Ideas 页面存在但无任何 Trading Idea
   - 系统行为：返回空列表，正常退出
   - 用户感知：终端无列表输出（空结果），退出码 0

3. **symbol Ideas 页面网络连接失败**
   - 触发条件：用户设备无网络连接或 TradingView Symbol Ideas 页面服务器不可达
   - 系统行为：捕获网络错误，不进行重试超过 2 次
   - 用户感知：stderr 输出 "Network error: Unable to connect to TradingView."，退出码 2

4. **symbol Ideas 页面解析失败**
   - 触发条件：TradingView Symbol Ideas 页面结构发生变更，导致 DOM 解析或嵌入 JSON 解析无法获取预期字段
   - 系统行为：捕获解析错误，记录失败原因
   - 用户感知：stderr 输出 "Parsing error: Unable to extract data from symbol ideas page."，退出码 3

5. **symbol 可用数据不足请求条数**
   - 触发条件：指定 symbol 的 Trading Idea 数量少于 `--count` 指定数量（或默认 5 条）
   - 系统行为：输出该 symbol 实际可获取的所有条目
   - 用户感知：终端输出少于请求数量的记录，不报错，退出码 0

## **5.5 按货币查询利率信息（--interestRate）**

### **5.5.1 业务规则**

1. **--interestRate 选项定义**：When 用户在 CLI 命令中指定 `--interestRate`（或缩写 `-i`），the ideacli shall 将数据抓取目标从全局 Ideas 栏目切换为外汇市场 8 大货币的利率信息，数据来源为 TradingView 的 8 个经济指标页面。
   - 验收条件：[执行 `ideacli --interestRate`] → [抓取并输出 USD、EUR、JPY、GBP、CHF、AUD、NZD、CAD 共 8 种货币的利率信息，而非全局 Ideas 栏目]

2. **-i 缩写支持**：Where 用户使用 `-i` 缩写代替 `--interestRate`，the ideacli shall 将其等价处理为 `--interestRate` 选项。
   - 验收条件：[执行 `ideacli -i`] → [行为与执行 `ideacli --interestRate` 完全一致]

3. **--interestRate 为布尔标志**：The ideacli shall 将 `--interestRate` 选项定义为布尔标志参数，不需要参数值。
   - 验收条件：[执行 `ideacli --interestRate`] → [无需附加参数值，直接触发利率信息抓取]

4. **--interestRate 与 --author 互斥**：If 用户同时指定 `--interestRate` 和 `--author`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --interestRate --author JohnDoe`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

5. **--interestRate 与 --symbol 互斥**：If 用户同时指定 `--interestRate` 和 `--symbol`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --interestRate --symbol NASDAQ-AAPL`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

6. **--interestRate 与 --news 互斥**：If 用户同时指定 `--interestRate` 和 `--news`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --interestRate --news`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

7. **未指定 --interestRate 时的行为保持**：Where 用户未指定 `--interestRate` 选项，the ideacli shall 保持与原有行为完全一致，即根据其他参数抓取 Ideas 或新闻。
   - 验收条件：[执行 `ideacli`（不带 --interestRate）] → [行为与原有版本一致]

8. **固定抓取 8 种货币**：When 用户指定 `--interestRate`，the ideacli shall 抓取以下 8 种货币的利率信息：
   - USD（美元）：`https://www.tradingview.com/symbols/ECONOMICS-USINTR/`
   - EUR（欧元）：`https://www.tradingview.com/symbols/ECONOMICS-EUINTR/`
   - JPY（日元）：`https://www.tradingview.com/symbols/ECONOMICS-JPINTR/`
   - GBP（英镑）：`https://www.tradingview.com/symbols/ECONOMICS-GBINTR/`
   - CHF（瑞士法郎）：`https://www.tradingview.com/symbols/ECONOMICS-SEINTR/`
   - AUD（澳元）：`https://www.tradingview.com/symbols/ECONOMICS-AUINTR/`
   - NZD（纽元）：`https://www.tradingview.com/symbols/ECONOMICS-NLINTR/`
   - CAD（加元）：`https://www.tradingview.com/symbols/ECONOMICS-CAINTR/`
   - 验收条件：[执行 `ideacli --interestRate`] → [输出列表恰好包含 8 条货币利率记录，货币名称依次为 USD、EUR、JPY、GBP、CHF、AUD、NZD、CAD]

9. **数据来源为页面解析**：The ideacli shall 直接从 TradingView 页面 HTML 中解析利率信息，不使用 API 接口。
   - 验收条件：[执行 `ideacli --interestRate` 且网络抓包] → [所有请求均为 GET 页面请求，无 API 调用]

10. **数据完整性**：When 指定 `--interestRate` 时，the ideacli shall 为每种货币提取完整的货币名称（Name）、当前利率（Rate）和下次发布日期（nextRelease）。
    - 验收条件：[按 --interestRate 抓取成功] → [每条记录的 Name、Rate、nextRelease 均非空]

11. **排序规则**：When 指定 `--interestRate` 时，the ideacli shall 按利率从高到低降序排列输出结果。
    - 验收条件：[执行 `ideacli --interestRate`] → [第 1 条记录的 Rate >= 第 2 条记录的 Rate >= ... >= 第 8 条记录的 Rate]

12. **输出格式**：When 指定 `--interestRate` 时，the ideacli shall 以表格形式输出利率信息，包含标题行和货币数据行。
    - 验收条件：[执行 `ideacli --interestRate`] → [输出包含标题行 "Name  Rate  nextRelease"，后续每行格式为 "{Name}  {Rate}  {nextRelease}"]

13. **禁止项**：The ideacli 禁止对利率数值进行修改、四舍五入或单位转换处理。
    - 验收条件：[输出结果中的利率数值] → [与 TradingView 页面原始数值完全一致，不修改不转换]

### **5.5.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI
participant "TradingView" as TV

User -> CLI : 执行 ideacli --interestRate
CLI -> TV : 请求 8 个货币利率页面（并行或顺序）
TV --> CLI : 返回 8 个页面 HTML
CLI -> CLI : 解析每个页面提取利率信息
CLI -> CLI : 按利率降序排序
CLI --> User : 终端输出格式化利率表格
@enduml
```

### **5.5.3 异常场景**

1. **货币利率页面网络连接失败**
   - 触发条件：用户设备无网络连接或 TradingView 利率页面服务器不可达
   - 系统行为：捕获网络错误，不进行重试超过 2 次
   - 用户感知：stderr 输出 "Network error: Unable to connect to TradingView."，退出码 2

2. **货币利率页面解析失败**
   - 触发条件：TradingView 利率页面结构发生变更，导致 HTML 解析无法获取预期字段
   - 系统行为：捕获解析错误，记录失败原因
   - 用户感知：stderr 输出 "Parsing error: Unable to extract interest rate data from TradingView page."，退出码 3

3. **部分货币利率数据缺失**
   - 触发条件：某个货币的利率页面无法解析出完整数据（Rate 或 nextRelease 缺失）
   - 系统行为：输出该货币的已获取字段，缺失字段显示为 "N/A"
   - 用户感知：终端输出中某些货币的 Rate 或 nextRelease 显示为 "N/A"，不报错，退出码 0

---

## **5.6 按 --news 抓取顶级外汇新闻**

### **5.6.1 业务规则**

1. **--news 选项定义**：When 用户在 CLI 命令中指定 `--news`（或缩写 `-n`），the ideacli shall 将数据抓取目标从全局 Ideas 栏目切换为顶级外汇新闻，数据来源为 `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex`。
   - 验收条件：[执行 `ideacli --news`] → [抓取 `https://www.tradingview.com/news-flow/?priority=top_stories&market=forex` 上的顶级外汇新闻，而非全局 Ideas 栏目]

2. **-n 缩写支持**：Where 用户使用 `-n` 缩写代替 `--news`，the ideacli shall 将其等价处理为 `--news` 选项。
   - 验收条件：[执行 `ideacli -n`] → [行为与执行 `ideacli --news` 完全一致]

3. **--news 为布尔标志**：The ideacli shall 将 `--news` 选项定义为布尔标志参数，不需要参数值。
   - 验收条件：[执行 `ideacli --news`] → [无需附加参数值，直接触发新闻抓取]

4. **--news 与 --author 互斥**：If 用户同时指定 `--news` 和 `--author`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --news --author JohnDoe`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

5. **--news 与 --symbol 互斥**：If 用户同时指定 `--news` 和 `--symbol`，the ideacli shall 显示互斥错误提示并以非零退出码退出。
   - 验收条件：[执行 `ideacli --news --symbol NASDAQ-AAPL`] → [stderr 输出互斥参数错误提示，进程以非零退出码结束]

6. **未指定 --news 时的行为保持**：Where 用户未指定 `--news` 选项，the ideacli shall 保持与原有行为完全一致，即抓取全局 Ideas 栏目的最新 Trading Ideas。
   - 验收条件：[执行 `ideacli`（不带 --news）] → [行为与原有版本一致，抓取 `https://www.tradingview.com/ideas/` 的最新 Ideas]

7. **默认抓取数量**：When 用户指定 `--news` 但未指定 `--count`，the ideacli shall 默认抓取最近 5 条顶级外汇新闻。
   - 验收条件：[执行 `ideacli --news`] → [输出列表包含最多 5 条外汇新闻记录]

8. **--count 选项控制**：When 用户同时指定 `--news` 和 `--count <n>`，the ideacli shall 抓取最近 n 条顶级外汇新闻。
   - 验收条件：[执行 `ideacli --news --count 10`] → [输出列表包含最多 10 条外汇新闻记录]

9. **输出格式一致**：When 指定 `--news` 时，the ideacli shall 以与 Ideas 输出风格一致的格式输出新闻结果，包括序号、标题（可点击超链接）、来源和发布时间。
   - 验收条件：[执行 `ideacli --news`] → [每条新闻记录的输出格式包含序号、标题超链接、来源和发布时间，与 Ideas 输出风格一致]

10. **时间排序规则**：When 指定 `--news` 时，the ideacli shall 按发布时间由近至远对新闻结果排序，序号 1 为最新。
    - 验收条件：[执行 `ideacli --news`] → [序号 1 的发布时间 >= 序号 2 的发布时间 >= ... >= 序号 N 的发布时间]

11. **数据完整性**：When 指定 `--news` 时，the ideacli shall 为每条外汇新闻提取完整的标题、来源、发布时间和详情页 URL。
    - 验收条件：[按 --news 抓取成功] → [每条记录的标题、来源、发布时间、详情页 URL 均非空]

12. **禁止项**：The ideacli 禁止对新闻标题进行任何修改、摘要或截断处理。
    - 验收条件：[输出结果中的新闻标题] → [与 TradingView 原始标题完全一致，不截断不修改]

### **5.6.2 交互流程**

```plantuml
@startuml
actor "CLI 用户" as User
participant "ideacli" as CLI
participant "TradingView" as TV

User -> CLI : 执行 ideacli --news
CLI -> TV : 请求 News Flow 页面 (/news-flow/?priority=top_stories&market=forex)
TV --> CLI : 返回 News Flow 页面数据
CLI -> CLI : 解析提取最新 N 条外汇新闻信息
CLI --> User : 终端输出格式化新闻列表
@enduml
```

### **5.6.3 异常场景**

1. **News Flow 页面网络连接失败**
   - 触发条件：用户设备无网络连接或 TradingView News Flow 页面服务器不可达
   - 系统行为：捕获网络错误，不进行重试超过 2 次
   - 用户感知：stderr 输出 "Network error: Unable to connect to TradingView."，退出码 2

2. **News Flow 页面解析失败**
   - 触发条件：TradingView News Flow 页面结构发生变更，导致 DOM 解析或嵌入 JSON 解析无法获取预期字段
   - 系统行为：捕获解析错误，记录失败原因
   - 用户感知：stderr 输出 "Parsing error: Unable to extract data from news flow page."，退出码 3

3. **可用新闻数据不足请求条数**
   - 触发条件：News Flow 页面中可抓取的外汇新闻数量少于 `--count` 指定数量（或默认 5 条）
   - 系统行为：输出实际可获取的所有条目
   - 用户感知：终端输出少于请求数量的记录，不报错，退出码 0

---

# **6. 数据约束**

## **6.1 Trading Idea**

1. **title**：Trading Idea 的完整标题，必填，不可为空字符串，不可截断，长度无上限。
2. **authorName**：Trading Idea 作者的用户名，必填，不可为空字符串，用于拼接作者主页 URL。
3. **authorUrl**：作者主页 URL，格式为 `https://www.tradingview.com/u/<authorName>/`，由 authorName 派生，必填。
4. **publishedTime**：Trading Idea 的发布时间，必填，用于判断显示格式：
   - 当天发布：格式为 "x hours ago"，x 为正整数
   - 非当天发布：格式为 "月份缩写 日期"（如 "Apr 25"），月份缩写使用英文三字母大写首字母格式
5. **detailUrl**：Trading Idea 详情页的完整 URL，必填，格式为 `https://www.tradingview.com/...` 开头的有效 HTTPS 链接。
6. **index**：序号，必填，取值范围 1-5，1 为最新发布，5 为最旧发布。

## **6.2 CLI 输出行**

1. **序号列**：固定宽度，右对齐或左对齐均可，取值 1-5。
2. **标题列**：显示 Trading Idea 的 title，完整不截断，在支持 OSC8 的终端中为可点击超链接（链接目标为 detailUrl）。
3. **作者列**：显示 authorName，在支持 OSC8 的终端中为可点击超链接（链接目标为 authorUrl）。
4. **时间列**：显示 publishedTime，格式依据发布时间与当前时间的关系决定（参见 6.1 中 publishedTime 约束）。

## **6.3 CLI 参数**

1. **--author**：可选参数，类型为字符串，指定抓取目标作者的 TradingView 用户名。未指定时，抓取全局最新 Ideas；指定时，抓取该作者主页的最新 Ideas。值不可为空字符串。与 `--symbol`、`--news`、`--interestRate` 互斥，不可同时指定。
2. **--symbol**：可选参数，缩写 `-s`，类型为字符串，指定抓取目标 symbol 的名称（如 `NASDAQ-AAPL`）。未指定时，抓取全局最新 Ideas；指定时，抓取该 symbol 的最新 Ideas。值不可为空字符串。与 `--author`、`--news`、`--interestRate` 互斥，不可同时指定。
3. **--news**：可选标志参数，缩写 `-n`，布尔类型，无需参数值。指定时，抓取顶级外汇新闻。与 `--author`、`--symbol`、`--interestRate` 互斥，不可同时指定。
4. **--interestRate**：可选标志参数，缩写 `-i`，布尔类型，无需参数值。指定时，抓取外汇市场 8 大货币（USD、EUR、JPY、GBP、CHF、AUD、NZD、CAD）的利率信息。与 `--author`、`--symbol`、`--news` 互斥，不可同时指定。
5. **--count**：可选参数，类型为正整数，默认值 5，取值范围 1-20。控制抓取并输出的条数。对 `--interestRate` 不生效（固定输出 8 种货币）。
6. **--no-link**：可选标志参数，禁用 OSC8 超链接，以纯文本形式输出。对 `--interestRate` 不生效（利率信息为表格格式，不含超链接）。

## **6.4 Forex News**

1. **title**：外汇新闻的完整标题，必填，不可为空字符串，不可截断，长度无上限。
2. **source**：新闻来源名称（如 "Reuters"、"Bloomberg"、"ForexLive" 等），必填，不可为空字符串。
3. **publishedTime**：外汇新闻的发布时间，必填，用于判断显示格式（与 Trading Idea 的 publishedTime 格式规则一致，参见 6.1）。
4. **detailUrl**：外汇新闻详情页的完整 URL，必填，格式为 `https://www.tradingview.com/...` 开头的有效 HTTPS 链接。
5. **index**：序号，必填，取值范围 1-N（N 为实际返回条数），1 为最新发布。

## **6.5 News CLI 输出行**

1. **序号列**：固定宽度，右对齐或左对齐均可，取值 1-N。
2. **标题列**：显示外汇新闻的 title，完整不截断，在支持 OSC8 的终端中为可点击超链接（链接目标为 detailUrl）。
3. **来源列**：显示 source，为纯文本（非超链接）。
4. **时间列**：显示 publishedTime，格式依据发布时间与当前时间的关系决定（参见 6.1 中 publishedTime 约束）。

## **6.6 InterestRate（货币利率信息）**

1. **name**：货币名称，必填，取值范围为 {USD, EUR, JPY, GBP, CHF, AUD, NZD, CAD}，不可为空字符串。
2. **rate**：当前利率数值，必填，类型为浮点数字符串（如 "3.75"、"2.25"），不可为空字符串。若页面无法解析出利率，显示为 "N/A"。
3. **nextRelease**：下次利率发布日期，必填，格式为 "YY/MM/DD"（如 "26/06/18"），不可为空字符串。若页面无法解析出发布日期，显示为 "N/A"。

## **6.7 InterestRate CLI 输出行**

1. **标题行**：固定为 "Name  Rate  nextRelease"，列间以双空格分隔。
2. **数据行**：每行格式为 "{name}  {rate}  {nextRelease}"，列间以双空格分隔，按利率降序排列（rate 从高到低）。
