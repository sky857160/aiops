# 完善 AI 对话 · AIOps 对话式运维

## Context

当前 AI 对话功能（`ChatPanel.tsx` + `chatService.ts`）能力薄弱：仅支持 `**bold**` 渲染、无流式响应、无工具调用可见性、无后续问题建议、系统提示词仅覆盖基础 Zabbix API 调用、AI 不感知用户拓扑配置。参照 CSDN《将 ZABBIX 结合 AI 实现自动化运维》一文，AIOps 应具备智能告警、故障自动诊断、根因分析、预测性维护、修复建议五大能力。

本次改造目标：将 AI 对话从"简单 Zabbix 查询器"升级为"AIOps 对话式运维助手"，采用 SSE 流式响应（含工具调用进度）+ 轻量自研 Markdown 渲染器 + 拓扑上下文注入 + 后续问题建议，使长查询（多轮 Zabbix 调用）体验显著改善，且回复可结构化呈现告警表格、严重程度徽标等。

用户已确认三项方案选择：① 轻量自研 Markdown 渲染器（不引入新依赖）；② SSE 流式响应；③ 注入拓扑上下文。

## 关键复用

- `topologyService.getAllDevices()` / `getAllLinks()`（`api/services/topologyService.ts`）— 同步返回拓扑设备/链路，用于构建上下文
- `zabbixService.zabbixCall(method, params)`（`api/services/zabbixService.ts`）— 通用 Zabbix API 调用，AI 函数调用复用
- 现有 `callAI()` / `executeFunction()`（`chatService.ts`）— 非流式 AI 调用与函数执行，`chatStream` 复用
- `cn()` 工具（`src/lib/utils.ts`）— MarkdownRenderer 类名合并
- `@/` 路径别名（`tsconfig.json` paths）+ Vite 代理 `/api` → `localhost:3001`（已支持流式透传）

## SSE 事件协议

`POST /api/chat/stream`，响应 `Content-Type: text/event-stream`。前端用 `fetch` + `ReadableStream` reader 消费（EventSource 仅支持 GET）。

事件类型：
| event | data | 说明 |
|-------|------|------|
| `thinking` | `{round}` | AI 分析中（每轮开始） |
| `tool_call` | `{toolCallId, method, params}` | AI 决定调用 Zabbix |
| `tool_result` | `{toolCallId, success, summary, error?}` | Zabbix 返回（仅摘要，不含全量数据） |
| `token` | `{content}` | 最终答案逐行流式 |
| `done` | `{suggestions:string[]}` | 完成 + 后续问题建议 |
| `error` | `{message}` | 错误 |

## 实施步骤（按依赖顺序）

### 1. `src/stores/chatStore.ts` — 增强状态
- `ChatMessage` 增加 `toolCalls?: ToolCall[]`、`streaming?: boolean`、`suggestions?: string[]`
- `ToolCall = {id, method, params, status:'running'|'success'|'error', summary?, error?, timestamp}`
- 新增 actions：`updateMessage`、`appendToMessage`（token 增量追加）、`addToolCall`、`updateToolCall`、`setStreaming`
- 保留现有 `addMessage`/`setLoading`/`setSelectedModel`/`clearMessages` 不变

### 2. `src/components/MarkdownRenderer.tsx` — 新建自研渲染器
- 默认导出 `MarkdownRenderer({content})`，产出 React 元素（无 dangerouslySetInnerHTML）
- **块级解析**（逐行扫描）：```代码块```、GFM 表格（`|...|` + 分隔行）、无序列表（`- `/`* `）、有序列表（`1. `）、标题（`#`）、段落
- **行内解析**（合并正则）：`` `code` ``、`**bold**`、`[灾难|严重|一般|警告|信息|未分类]` 严重程度徽标、`[text](url)` 链接
- 严重程度徽标配色映射 Zabbix priority 0-5（灾难红/严重红/一般橙/警告黄/信息蓝/未分类灰）
- 用 `cn()` 合并类名，配色沿用赛博风（`#00d4ff` 青、`#00ff88` 绿、`#0d1421` 面、`#1e2d4a` 边）

### 3. `api/services/chatService.ts` — 后端核心
新增/修改函数：
- `buildSystemPrompt(): string` — 替换 `SYSTEM_PROMPT` 常量。涵盖 AIOps 五大能力、Zabbix API 用法、拓扑上下文注入、Markdown 回复格式规范、`<<<suggestions>>>` 协议
- `buildTopologyContext(): string` — 调 `topologyService.getAllDevices()/getAllLinks()` 生成紧凑上下文（设备名/IP/hostid + 链路 source→target/label）
- `extractSuggestions(text): {content, suggestions}` — 剥离末尾 `<<<suggestions>>>` 后的 JSON 数组，解析失败则返回空建议
- `truncateForContext(text, maxChars=8000)` — 防止大 Zabbix 结果撑爆上下文
- `summarizeToolResult(method, data): string` — 生成 `tool_result` 摘要（如"返回 25 台主机"）
- `chunkText(text): string[]` — 按行切分最终答案，逐行 emit token
- `tryParseFunctionCall(text): any|null` — 抽出现有 JSON 检测逻辑复用
- `chatStream(message, history, modelId, onEvent, isAborted): Promise<void>` — 流式编排器。策略：**每轮用现有非流式 `callAI()` 获取完整响应**（复用，零改动），检测函数调用 → emit tool_call/tool_result → 继续循环；最终答案 → `chunkText` 逐行 emit token → emit done（含 suggestions）。轮间和 token 间检查 `isAborted()`
- 重构现有 `chat()` 复用 `buildSystemPrompt`/`tryParseFunctionCall`/`extractSuggestions`，返回 `{reply, suggestions}`（向后兼容）

**流式策略选择理由**：每轮非流式 + 最终答案逐行 emit，是最简单稳健方案。复用 `callAI()` 零改动，函数调用检测用现有正则，suggestions 剥离简单。工具调用实时 emit（主要 UX 收益），最终答案逐行呈现。真正 token 级流式需 peek 启发式 + 尾缓冲，复杂且脆弱，留作未来增强。

### 4. `api/routes/chat.ts` — 新增 SSE 端点
- 新增 `POST /stream`：设置 SSE 头（`text/event-stream`、`no-cache, no-transform`、`keep-alive`、`X-Accel-Buffering: no`），`res.flushHeaders()`
- `req.on('close')` 设置 `aborted=true`；`send(event)` 函数格式化 `event:\n data:\n\n`
- 调 `chatService.chatStream(message, history, modelId, send, () => aborted)`，`finally` 中 `res.end()`
- 保留现有 `POST /` 不变（向后兼容）

### 5. `src/components/ChatPanel.tsx` — 前端集成
- 导入 `MarkdownRenderer`，新增图标 `Square`/`Check`/`X`/`AlertTriangle`/`Activity`/`GitBranch`/`TrendingUp`
- `EXAMPLE_QUESTIONS` 升级为 `EXAMPLE_CATEGORIES`（4 类：告警智能分析/故障自动诊断/根因分析/预测性维护，每类 2 题）
- `handleSend` 改为流式：`AbortController` + `fetch('/api/chat/stream')` + `ReadableStream` reader + `TextDecoder({stream:true})` + `\n\n` 分割 + `parseSSE` + `handleSSEEvent` 分发到 store
- `handleSSEEvent`：tool_call→`addToolCall`、tool_result→`updateToolCall`、token→`appendToMessage`、done→`updateMessage({streaming:false, suggestions})`、error→`updateMessage({content, streaming:false})`
- `renderContent(msg)`：流式中用纯文本+闪烁光标（避免半截表格闪烁），完成后用 `<MarkdownRenderer>`
- 消息气泡内 content 前渲染 tool-call 徽标（method + spinner/check/x + summary）
- 消息气泡内 content 后渲染 suggestion chips（点击即发送）
- 发送按钮在 streaming 时变为停止按钮（`abortRef.current?.abort()`）
- 帮助面板更新为 AIOps 五大能力说明

## 边界处理
- 未配置 AI 模型：`callAI` 返回 `{action:'reply', content:'请先配置...'}`，正常 emit 为 token + done
- 未配置 Zabbix 数据源：`zabbixCall` 返回 `{success:false}`，emit 红色 tool_result + 错误文本 token
- 无拓扑设备：`buildTopologyContext` 返回"暂无拓扑设备配置"，AI 优雅省略拓扑引用
- Zabbix 结果过大：`truncateForContext` 8000 字符截断，仅摘要进 SSE
- 客户端中断：`req.on('close')` + `isAborted()` 检查，`send()` no-op，`res.end()` 收尾
- AI 未产出 `<<<suggestions>>>`：`extractSuggestions` 返回空数组，无建议 chips
- AI 超 5 轮：emit"查询轮次超限"token + done
- 停止按钮：`AbortError` 捕获，保留已流式内容，`streaming=false`

## 验证
1. `npm run dev` 启动（Vite :5173 + Express :3001）
2. 配置 Zabbix 数据源 + AI 模型（如阿里云百炼）
3. 基础流式：问"Zabbix监控了多少台主机？"→ 验证 tool_call 徽标（host.get + spinner → check + 摘要）→ 答案逐行出现 → 完成后 Markdown 渲染 → suggestion chips 可点击
4. 多轮：问"Top10 CPU使用率最高的主机"→ 验证多个 tool_call/tool_result 徽标
5. Markdown：问"当前有哪些未处理告警？按严重程度排序"→ 验证表格 + `[严重]` 徽标 + 粗体
6. 拓扑感知：配置拓扑设备后问"分析拓扑中哪些链路存在告警"→ 验证 AI 引用拓扑设备名
7. 停止按钮：发送中点"停止"→ 验证流式中断、部分内容保留、输入恢复
8. 边界：删 AI 模型/数据源分别测试优雅错误
9. `npm run check`（tsc --noEmit）确认无类型错误
