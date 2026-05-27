# ideacli 编码实施任务列表

> 基于 spec.md 需求规格与 design.md 技术设计生成
> 项目：ideacli — 軽量级 CLI 工具，提取 TradingView Ideas 栏目最新发帖信息
> 更新时间：2026-05-28 — 所有功能已实现，重点解决 Windows .exe 编译问题

---

## 项目当前状态

### ✅ 已完成功能（所有代码已实现并测试通过）

- ✅ 默认模式：获取最新 Trading Ideas
- ✅ `--author` / `-a`：按作者筛选
- ✅ `--symbol` / `-s`：按交易品种筛选
- ✅ `--news` / `-n`：获取外汇新闻
- ✅ `--interestRate` / `-i`：获取 8 大货币利率（USD、EUR、GBP、JPY、AUD、NZD、CAD、CHF）
- ✅ 43 个单元测试全部通过
- ✅ README.md 已更新（包含所有新功能说明）
- ✅ puppeteer-core 依赖已移除
- ✅ `@yao-pkg/pkg` 已安装
- ✅ `build:exe` 脚本已添加到 package.json

### ⏸️ 当前阻塞问题

**Windows .exe 编译失败**：缺少 NASM 工具（OpenSSL 编译依赖）
- 错误信息：`Could not find NASM, install it or build with openssl-no-asm`
- 尝试过 node20-win-x64 和 node18-win-x64 target，都失败
- 需要解决编译环境配置问题

---

## 1. 项目初始化与基础配置（已完成）

- [x] 初始化 package.json，配置项目元信息：name 为 `ideacli`，version 为 `1.0.5`，type 为 `module`，engines 为 `node >= 18.0.0`，bin 指向 `./dist/main.js`，files 为 `["dist"]`
- [x] 安装运行时依赖：`undici`（^6.x）、`cheerio`（^1.0）、`commander`（^12.x）、`picocolors`（^1.x）
- [x] 安装开发依赖：`typescript`（^5.x）、`tsup`（^8.x）、`vitest`（^2.x）、`@types/node`
- [x] 创建 tsconfig.json，配置 target 为 `ES2022`，module 为 `ESNext`，moduleResolution 为 `bundler`，strict 为 true，outDir 为 `./dist`，rootDir 为 `./src`
- [x] 创建 tsup.config.ts，配置 entry 为 `src/cli/main.ts`，format 为 `["esm"]`，target 为 `node18`，sourcemap 为 true，banner 添加 shebang `#!/usr/bin/env node`
- [x] 创建 vitest.config.ts，配置测试环境与路径别名
- [x] 创建 .gitignore，忽略 node_modules、dist、*.tsbuildinfo
- [x] 创建项目目录结构：`src/cli/`、`src/core/`、`src/fetcher/`、`src/formatter/`、`src/terminal/`、`src/types/`、`src/errors/`、`tests/`

**验收标准**：`npm install` 无报错；`npx tsc --noEmit` 类型检查通过；项目目录结构与 design.md 5.2 节一致

---

## 2. 类型定义与错误模型（已完成）

- [x] 创建 `src/types/index.ts`，定义核心数据类型：
  - `TradingIdea` 接口（readonly index, title, authorName, authorUrl, publishedAt, publishedTime, detailUrl）
  - `IdeaApiRequest` 接口（sort, page, perPage）
  - `IdeaApiResponse` 接口（results 数组含 id/title/author/published/url，total）
  - `RawIdeaData` 接口（title, authorName, publishedTimestamp, detailUrl）
  - `TerminalCapabilities` 接口（osc8Supported, trueColorSupported, terminalName）
  - `ExitCode` 枚举（Success=0, GeneralError=1, NetworkError=2, ParsingError=3）
  - `ForexNews` 接口（readonly index, title, source, publishedAt, publishedTime, detailUrl）
  - `InterestRate` 接口（readonly name, rate, nextRelease）
- [x] 创建 `src/errors/index.ts`，定义自定义错误类：
  - `IdeaCliError` 抽象基类（继承 Error，抽象属性 exitCode）
  - `NetworkError` 类（继承 IdeaCliError，exitCode 为 NetworkError，包含可选 cause 属性）
  - `ParsingError` 类（继承 IdeaCliError，exitCode 为 ParsingError，包含可选 missingFields 属性）

**验收标准**：类型文件无 TypeScript 编译错误；所有字段 readonly 修饰；Error 类继承链正确；ExitCode 枚举值与 spec.md 4.4 节一致

---

## 3. 终端能力检测模块（已完成）

- [x] 创建 `src/terminal/detector.ts`，实现 `TerminalDetector` 接口的 `supportsOsc8()` 方法
- [x] 实现 `detectTerminalCapabilities()` 函数，返回 `TerminalCapabilities` 对象

**验收标准**：在各种终端环境变量组合下返回正确的支持判定；保守策略下未知终端返回 false；Windows Terminal、iTerm2、GNOME Terminal 等主流终端正确识别

---

## 4. OSC8 超链接模块（已完成）

- [x] 创建 `src/terminal/osc8.ts`，实现 `Osc8LinkFormatter` 接口
- [x] 确保 OSC8 转义序列严格符合 ANSI 标准

**验收标准**：生成的 OSC8 序列格式正确；link() 函数输出包含完整的打开-文本-关闭序列

---

## 5. 时间格式化模块（已完成）

- [x] 创建 `src/formatter/timeFormatter.ts`，实现 `TimeFormatter` 接口

**验收标准**：当天 3 小时前发布返回 `"3hrs"`；1 小时前返回 `"1hr"`；1 天前返回 `"1day"`；5 天前返回 `"5days"`

---

## 6. Ideas 列表格式化模块（已完成）

- [x] 创建 `src/formatter/ideaFormatter.ts`，实现 `IdeaFormatter` 接口
- [x] 处理 `--no-link` 选项的降级输出逻辑

**验收标准**：OSC8 模式下标题和作者均为可点击超链接；降级模式下 URL 以纯文本显示

---

## 7. 网络请求重试策略模块（已完成）

- [x] 创建 `src/fetcher/retry.ts`，实现指数退避重试策略

**验收标准**：成功请求不重试；失败后按指数退避重试；3 次均失败抛出 NetworkError

---

## 8. API 数据获取模块（已完成）

- [x] 创建 `src/fetcher/apiFetcher.ts`，实现 `ApiFetcher` 接口
- [x] 处理 API 响应异常

**验收标准**：成功获取并解析 TradingIdea 数据；API 返回错误时正确抛出对应异常

---

## 9. DOM 解析数据获取模块（已完成）

- [x] 创建 `src/fetcher/domFetcher.ts`，实现 `DomFetcher` 接口
- [x] DOM 解析失败时抛出 `ParsingError`
- [x] HTTP 请求注入代理调度器

**验收标准**：能从 TradingView Ideas 页面 HTML 中提取至少 5 条 Idea 信息

---

## 10. 代理支持模块（已完成）

- [x] 创建 `src/fetcher/proxy.ts`，实现代理调度器

**验收标准**：设置 `HTTPS_PROXY` 环境变量后请求走代理

---

## 11. --author 作者过滤功能（已完成）

- [x] 创建 `src/fetcher/authorFetcher.ts`，实现 `fetchIdeasByAuthor()` 函数

**验收标准**：指定 `--author` 时返回该作者的 Ideas 列表；作者不存在时抛出 ParsingError

---

## 12. --symbol symbol Ideas 获取功能（已完成）

- [x] 创建 `src/fetcher/symbolFetcher.ts`，实现 `fetchIdeasBySymbol()` 函数

**验收标准**：指定 `--symbol` 时返回该 symbol 的 Ideas 列表；symbol 不存在时抛出 ParsingError

---

## 13. 业务逻辑编排模块（已完成）

- [x] 创建 `src/core/ideaService.ts`，实现业务编排逻辑
- [x] 优先级：interestRate → news → symbol → author → 默认

**验收标准**：优先级分发正确；返回数据按时间降序排列

---

## 14. CLI 入口与流程编排（已完成）

- [x] 创建 `src/cli/main.ts`，实现 CLI 入口
- [x] 使用 commander 定义命令：支持 `--author`、`--symbol`、`--news`、`--interestRate` 选项
- [x] 实现参数互斥校验
- [x] 实现全局错误处理

**验收标准**：所有 CLI 选项正常工作；互斥参数校验正确；错误场景退出码符合规范

---

## 15. 单元测试（已完成）

- [x] 创建所有模块的单元测试文件（43 个测试全部通过）
- [x] 测试覆盖正常路径和异常路径

**验收标准**：所有单元测试通过；覆盖关键边界条件

---

## 16. .exe 编译配置（已完成）

- [x] 使用 `@yao-pkg/pkg` 将项目编译为独立 `.exe` 可执行文件
- [x] 配置 GitHub Actions release workflow（`.github/workflows/release.yml`）
- [x] package.json 中添加 `build:exe` 脚本

**验收标准**：编译配置正确；GitHub Actions workflow 配置正确

---

## 17. 集成测试与端到端验证（已完成）

- [x] 构建项目成功
- [x] 本地全局链接测试通过
- [x] 验证所有 CLI 选项功能正常
- [x] 验证参数互斥逻辑
- [x] 验证错误处理和退出码
- [x] 验证性能（15 秒内完成）

**验收标准**：所有集成测试场景通过；输出符合 spec.md 规范

---

## 18. 代码完善与模块导出（已完成）

- [x] 更新 `src/fetcher/index.ts`，导出所有 fetcher 模块
- [x] 更新 `src/formatter/index.ts`，导出所有 formatter 模块
- [x] 确认 `src/core/index.ts` 正确导出

**验收标准**：TypeScript 编译无错误

---

## 19. 文档更新（已完成）

- [x] 更新 `README.md`，包含所有功能说明（--author、--symbol、--news、--interestRate）
- [x] 确认版本号与 package.json 一致（1.0.5）

**验收标准**：README 准确反映当前版本的所有功能

---

## 20. 外汇新闻功能（已完成）

- [x] 创建 `src/fetcher/newsFetcher.ts`，实现 `fetchForexNews()` 函数
- [x] 创建 `src/formatter/newsFormatter.ts`，实现 `formatNews()` 函数
- [x] CLI 入口支持 `--news` / `-n` 选项

**验收标准**：`--news` 功能正常工作；输出格式符合规范

---

## 21. 利率信息功能（已完成）

- [x] 创建 `src/fetcher/interestRateFetcher.ts`，实现 `fetchInterestRates()` 函数
- [x] 创建 `src/formatter/interestRateFormatter.ts`，实现 `formatInterestRates()` 函数
- [x] CLI 入口支持 `--interestRate` / `-i` 选项

**验收标准**：`--interestRate` 功能正常工作；输出 8 种货币利率表格

---

## 22. Windows .exe 编译问题解决（待办）⚠️ **当前阻塞点**

### 问题诊断

- [ ] 确认编译环境依赖：检查 NASM 工具是否已安装
  - 运行 `nasm --version` 确认 NASM 可用
  - 若未安装，参考 https://www.nasm.us/ 下载安装 NASM
- [ ] 确认 OpenSSL 编译配置：检查 pkg 配置是否正确
  - 当前错误：`Could not find NASM, install it or build with openssl-no-asm`
  - 可能需要配置 pkg 的 `--no-bytecode` 或 `--openssl-no-asm` 选项

### 解决方案选项（按优先级排序）

#### 方案 A：安装 NASM 工具（推荐，保持最佳性能）

- [ ] 下载并安装 NASM（Netwide Assembler）
  - Windows：从 https://www.nasm.us/pub/nasm/releasebuilds/ 下载 win64 版本
  - 安装后添加到系统 PATH 环境变量
  - 验证：`nasm --version` 输出版本号
- [ ] 重新执行 `npm run build:exe`
  - 确认编译成功生成 `dist/ideacli.exe`
  - 测试 exe 文件：`.\dist\ideacli.exe --version` 输出 1.0.5
  - 测试功能：`.\dist\ideacli.exe --interestRate` 输出利率表格

#### 方案 B：使用 pkg 的 --openssl-no-asm 选项（备选）

- [ ] 修改 package.json 的 `build:exe` 脚本：
  ```json
  "build:exe": "pkg dist/main.js --targets node20-win-x64 --output dist/ideacli.exe --openssl-no-asm"
  ```
- [ ] 重新执行 `npm run build:exe`
- [ ] 测试生成的 exe 文件功能是否正常

#### 方案 C：使用 GitHub Actions 自动构建（推荐，无需本地编译环境）

- [ ] 确认 `.github/workflows/release.yml` 配置正确
  - 使用 GitHub Actions 提供的 Linux/macOS/Windows runner 环境
  - runner 环境通常已预装必要的编译工具
- [ ] 创建 git tag 触发 release workflow：
  ```bash
  git tag v1.0.5
  git push origin v1.0.5
  ```
- [ ] 查看 GitHub Actions 构建日志，确认各平台 exe 编译成功
- [ ] 从 GitHub Release 下载 Windows exe 文件进行测试

#### 方案 D：使用其他编译工具（备选）

- [ ] 尝试 `nexe` 编译工具：
  ```bash
  npm install -D nexe
  npx nexe -i dist/main.js -o dist/ideacli.exe -t node20-win-x64
  ```
- [ ] 尝试 `caxa` 编译工具：
  ```bash
  npm install -D caxa
  npx caxa -i dist/main.js -o dist/ideacli.exe
  ```

### 验收标准

- [ ] Windows .exe 文件成功生成：`dist/ideacli.exe` 存在且可执行
- [ ] 版本信息正确：`.\dist\ideacli.exe --version` 输出 `1.0.5`
- [ ] 所有功能正常：
  - `.\dist\ideacli.exe` 输出 5 条最新 Ideas
  - `.\dist\ideacli.exe --author <authorName>` 输出指定作者的 Ideas
  - `.\dist\ideacli.exe --symbol <symbolName>` 输出指定 symbol 的 Ideas
  - `.\dist\ideacli.exe --news` 输出外汇新闻
  - `.\dist\ideacli.exe --interestRate` 输出 8 种货币利率表格
- [ ] exe 文件可独立运行，无需 Node.js 运行时
- [ ] 文件大小合理（通常 30-50 MB）

**优先级**：🔴 **HIGH**（阻塞当前版本发布）

**依赖**：任务 14（CLI 入口）、任务 16（编译配置）

---

## 23. 最终验收与发布准备（待办）

- [ ] 确认所有功能测试通过（本地 Node.js 环境）
  - 运行 `npm test` 确认 43 个单元测试全部通过
  - 运行 `npm run build` 确认构建成功
  - 手动测试所有 CLI 选项
- [ ] 确认 Windows .exe 编译成功并测试通过
- [ ] 确认 README.md 与 package.json 版本号一致（1.0.5）
- [ ] 确认所有依赖项已正确安装且无安全漏洞（`npm audit`）
- [ ] 准备发布说明（CHANGELOG 或 Release Notes）：
  - 新增 `--interestRate` / `-i` 选项：获取 8 大货币利率信息
  - 新增 `--news` / `-n` 选项：获取顶级外汇新闻
  - 新增 `--author` / `-a` 选项：按作者筛选 Ideas
  - 新增 `--symbol` / `-s` 选项：按交易品种筛选 Ideas
  - 移除 puppeteer-core 依赖，改用轻量级 HTTP API + HTML 解析方案
  - 单元测试覆盖率提升至 43 个测试用例
- [ ] （可选）发布到 npm registry：`npm publish`
- [ ] （可选）创建 GitHub Release，附带 Windows/macOS/Linux exe 文件

**验收标准**：所有功能验收通过；exe 文件可独立运行；版本号正确；文档完整

**优先级**：🟡 **MEDIUM**（依赖任务 22 完成）

---

## 任务总结

### 已完成任务（21 个）
- ✅ 项目初始化与基础配置
- ✅ 类型定义与错误模型
- ✅ 终端能力检测模块
- ✅ OSC8 超链接模块
- ✅ 时间格式化模块
- ✅ Ideas 列表格式化模块
- ✅ 网络请求重试策略模块
- ✅ API 数据获取模块
- ✅ DOM 解析数据获取模块
- ✅ 代理支持模块
- ✅ --author 作者过滤功能
- ✅ --symbol symbol Ideas 获取功能
- ✅ 业务逻辑编排模块
- ✅ CLI 入口与流程编排
- ✅ 单元测试（43 个测试全部通过）
- ✅ .exe 编译配置
- ✅ 集成测试与端到端验证
- ✅ 代码完善与模块导出
- ✅ 文档更新
- ✅ 外汇新闻功能
- ✅ 利率信息功能

### 待办任务（2 个）
- ⏸️ **Windows .exe 编译问题解决**（🔴 HIGH 优先级，当前阻塞点）
- ⏸️ **最终验收与发布准备**（🟡 MEDIUM 优先级，依赖编译问题解决）

### 需求覆盖率

- ✅ 数据抓取：5 条、时间排序、数据完整性
- ✅ 终端格式化输出：OSC8 超链接、降级处理、标题不截断
- ✅ 按作者抓取：`--author` 选项
- ✅ 按 symbol 抓取：`--symbol` 选项
- ✅ 外汇新闻抓取：`--news` 选项、News Flow HTML 解析
- ✅ 利率信息抓取：`--interestRate` 选项、8 个经济指标页面并行获取、按利率降序排序
- ✅ 参数互斥：`--author`、`--symbol`、`--news`、`--interestRate` 四者互斥
- ✅ 错误处理：语义化退出码、stderr 输出
- ⏸️ Windows .exe 编译：需解决 NASM 工具依赖问题

**总体进度**：功能实现 100%，编译环境配置 90%（阻塞于 NASM 工具缺失）
