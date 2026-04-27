# **1. 组件定位**

## **1.1 核心职责**

本组件负责抓取 TradingView Ideas 栏目的最新发帖信息，实现终端格式化展示与可点击超链接输出。

## **1.2 核心输入**

1. **用户执行 CLI 命令**：用户在终端中运行 `ideacli` 命令，触发数据抓取流程。
2. **TradingView Ideas 页面数据**：从 `https://www.tradingview.com/ideas/` 获取的页面 HTML 或内部 API 响应，作为数据来源。

## **1.3 核心输出**

1. **终端格式化列表**：在标准输出中以有序列表形式展示最近 5 条 Trading Idea 文章的序号、标题（可点击超链接）、作者（可点击超链接）和发布时间。
2. **系统默认浏览器跳转**：用户点击标题超链接时，在系统默认浏览器新标签页打开该 Idea 的详情页；用户点击作者超链接时，在系统默认浏览器新标签页打开该作者的主页。

## **1.4 职责边界**

1. 本组件**不负责**登录认证或绕过 TradingView 的反爬机制。
2. 本组件**不负责**对抓取内容进行存储、持久化或缓存。
3. 本组件**不负责**提供图形用户界面（GUI），仅提供终端（CLI）输出。
4. 本组件**不负责**抓取 Idea 文章的正文内容、评论或附件信息。
5. 本组件**不负责**支持分页浏览或翻页操作，固定仅展示最近 5 条。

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

User --> CLI : 执行 CLI 命令
CLI --> TV : 请求 Ideas 页面数据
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
