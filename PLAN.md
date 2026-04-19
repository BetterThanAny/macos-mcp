# PLAN — macos-mcp

## 目标

做一个暴露 **macOS 原生能力**给 LLM agent 的 MCP server。技术栈 Bun + TypeScript + `@modelcontextprotocol/sdk`，底层全部走系统 CLI（`mdfind`、`shortcuts`、`osascript`、`screencapture`），**不写 Swift、不需要 Xcode**。

### 为什么这个项目

- MCP 2026 年是最热的 AI 基础设施赛道
- GitHub 官方 MCP server 覆盖 git/GitHub，但 **macOS 原生生态空白**
- 只用系统 CLI → 零依赖复杂度、容易扩展、容易审计

## 里程碑

| M# | 内容 | 验收命令 | 状态 |
|----|------|----------|------|
| M0 | 项目骨架：Bun + TS + MCP SDK + zod | `bun install && bunx tsc --noEmit` 无报错 | ✅ |
| M1 | 首批 2 类 tool（Spotlight / Shortcuts，共 3 个 tool） | `bun run test/smoke.ts` 全绿 | ✅ |
| M2 | 接入 Claude Code + 手动验证 | `/mcp` 列出 `macos`；agent 真正用工具完成一次任务 | ⏳ |
| M3 | 增加 `calendar_*` 与 `reminders_*`（走 JXA `osascript -l JavaScript`） | smoke test 覆盖，超时有友好错误 | ✅ |
| M4 | `screencapture` + `ocr_image` + `screenshot_ocr`（Swift Vision framework） | smoke 用 qlmanage fixture 验证 OCR 识别率 | ✅ |
| M5 | 增加 `browser_tabs_list` + `mail_search`；`osascript_run` 逃生舱（带白名单）延后 | smoke 覆盖 2 个新 tool | 🟡（2/3） |
| M6 | `bun build --compile` 单 binary（Swift 源 inline）；README 分发/卸载清单 | 62 MB binary 自包含，测试机清 cache 后 OCR 仍能跑；`files` 白名单限制 npm 发包 | ✅ |
| M7 | GitHub Actions CI（typecheck + smoke test on macOS runner） | PR 上 CI 绿；`MACOS_MCP_SKIP_AE/CAPTURE=1` 跳过 TCC 门槛测试 | ✅ |

## Tool roadmap

### M1（已完成）
- [x] `spotlight_search` — `mdfind`，支持 free-text、`-onlyin`、literal metadata query
- [x] `shortcuts_list` / `shortcuts_run` — `shortcuts` CLI，支持 stdin pipe
- [~] ~~`clipboard_read` / `clipboard_write`~~ — **removed** 2026-04-19（用户已有更好的剪贴板方案）

### M3 (done)
- [x] `calendar_list_events(from?, to?, calendar?, limit?)` — JXA, 45 s timeout, graceful TCC errors
- [x] `calendar_create_event(title, start, end, calendar, notes?, location?)`
- [x] `reminders_list(list?, showCompleted?, limit?)` — JXA, 20 s timeout
- [x] `reminders_create(title, list?, due?, notes?)`

### M4 (done)
- [x] `screencapture(mode, region?, output?, format?)` — `-x` 非交互静音截屏，支持 png/jpg/tiff
- [x] `ocr_image(path, languages?)` — 基于 macOS Vision framework；`swiftc -O` 编译到 `.cache/ocr`，lazy-rebuild
- [x] `screenshot_ocr(mode, region?, languages?, keep?)` — 截图 + OCR 一体化，默认清理临时文件

### M5 (partial)
- [x] `browser_tabs_list(browser?)` — Safari / Chrome / Arc；检测 `.running()` 避免 launch；per-browser 独立错误处理
- [x] `mail_search(query, limit?, account?, mailbox?)` — Mail.app；45 s timeout；默认 INBOX
- [ ] `osascript_run(script, language?)` — **带白名单**的 AppleScript/JXA 逃生舱（安全设计需先定案）

## 风险 / 已知问题

- **权限**：首次调用 Messages/Mail/Calendar/Reminders 会触发 TCC 权限弹窗。已在 README 写明。
- **Screen Recording TCC**：未授权时 `screencapture` 仍会 exit 0 并产生「看起来正常」的文件，只是内容只有壁纸 + 菜单栏（没窗口）。OCR 会出空或只有菜单栏文字。工具 description 里已提示。
- **CalendarAgent 冷启动**：实测 8 个 calendar 时第一次查询 **112 秒**，之后秒级。已在 calendar tool 加 45s timeout，超时返回友好错误，不会 hang MCP client。
- **Reminders `-609` / Calendar `-1743`**：当 osascript 父进程没有「Automation」TCC 权限时返回。工具已检测并附加指引。
- **OCR 首次编译**：`swiftc -O` 冷编译约 3.9 秒。cached binary 跑一张 1080p 图约 2 秒。`.cache/` git-ignore。
- **macOS 版本漂移**：`shortcuts` CLI 是 macOS 12+，Live Text / Vision 是 macOS 13+。目标 macOS 14+，老系统不支持就清晰报错。
- **`osascript` 注入**：参数通过 `jxaLit()` (`JSON.stringify`) 安全嵌入。给 LLM 的 AppleScript 通道必须做白名单或 sandbox，M5 前**不暴露**任意脚本执行。
- **性能**：每个 tool call 都 fork 一个子进程。第一版可接受，有性能问题再考虑 persistent `osascript` worker。

## 已安装工具

| 工具 | 安装命令 | 时间 | 原因 | 卸载命令 |
|------|----------|------|------|----------|
| `@modelcontextprotocol/sdk` | `bun add @modelcontextprotocol/sdk` | 2026-04-19 | MCP 协议实现 | `bun remove @modelcontextprotocol/sdk` |
| `zod` | `bun add zod` | 2026-04-19 | 输入参数校验 + JSON Schema 生成 | `bun remove zod` |
| `@types/node` | `bun add -d @types/node` | 2026-04-19 | Node 类型（Bun 生态兼容需要） | `bun remove @types/node` |

（Bun 本身假设系统已装，不重复记录。）

## 测试矩阵

| 场景 | smoke test 覆盖 | 手动验证 |
|------|-----------------|----------|
| `tools/list` 返回全部 tool | ✅ | — |
| Spotlight 搜系统 app | ✅ | — |
| Shortcuts 列出用户 shortcuts | ✅ | — |
| Shortcuts 运行带 stdin 的 shortcut | ⏳ | ⏳（需要一个 test shortcut） |
| Claude Code 真实 agent 调用 | — | ⏳ M2 |
| 权限拒绝（TCC 弹窗） | — | ⏳ M3 引入敏感 tool 后验证 |

## 参考

- [MCP 规范](https://modelcontextprotocol.io/specification)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [best-of-mcp-servers](https://github.com/tolkonepiu/best-of-mcp-servers)
- `man mdfind`、`shortcuts --help`、`osascript(1)`
