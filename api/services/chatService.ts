import * as aiModelService from './aiModelService.js'
import * as zabbixService from './zabbixService.js'
import * as topologyService from './topologyService.js'
import * as inspectionService from './inspectionService.js'
import * as reportService from './reportService.js'
import * as reportExportService from './reportExportService.js'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
// AIOps chat orchestration: SSE streaming, multi-round function calling, Zabbix param sanitization

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const REPORTS_DIR = path.join(__dirname, '..', '..', 'data', 'chat-reports')
if (!fs.existsSync(REPORTS_DIR)) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true })
}

function saveReportBuffer(buffer: Buffer, ext: string): string {
  const id = crypto.randomUUID()
  const filename = `${id}.${ext}`
  const filePath = path.join(REPORTS_DIR, filename)
  fs.writeFileSync(filePath, buffer)
  return `/api/chat/reports/${filename}`
}

async function overwriteReportWithAnalysis(downloadUrl: string, reportData: reportService.ReportData, analysis: string): Promise<void> {
  try {
    const filename = path.basename(downloadUrl)
    if (!filename.match(/^[a-f0-9-]+\.(docx|pdf)$/i)) return
    const filePath = path.join(REPORTS_DIR, filename)
    const cleaned = analysis
      .replace(/<<<suggestions>>>[\s\S]*$/, '')
      .split('\n')
      .filter(line => !line.includes('[点击下载 Word 报告]'))
      .join('\n')
      .trim()
    if (!cleaned) return
    const buffer = await reportExportService.generateWordReport(reportData, cleaned)
    fs.writeFileSync(filePath, buffer)
  } catch (e) {
    console.error('[chatService] 写入报告 AI 分析失败:', e)
  }
}

export type ChatStreamEvent =
  | { type: 'thinking'; round: number }
  | { type: 'tool_call'; toolCallId: string; method: string; params: Record<string, unknown> }
  | { type: 'tool_result'; toolCallId: string; success: boolean; summary: string; error?: string; downloadUrl?: string }
  | { type: 'token'; content: string }
  | { type: 'done'; suggestions: string[] }
  | { type: 'error'; message: string }

interface ChatMessage {
  role: string
  content: string
}

interface FunctionCall {
  action: string
  method?: string
  function?: string
  params?: Record<string, unknown>
  args?: Record<string, unknown>
  content?: string
}

const SUGGESTIONS_MARKER = '<<<suggestions>>>'
const MAX_CONTEXT_CHARS = 8000

function buildTopologyContext(): string {
  const devices = topologyService.getAllDevices()
  const links = topologyService.getAllLinks()
  if (devices.length === 0) return '暂无拓扑设备配置。'
  const deviceMap = new Map(devices.map(d => [d.id, d]))
  const deviceLines = devices.map(d => {
    const ip = d.ip ? `(${d.ip})` : ''
    const hostid = d.hostid ? `[hostid:${d.hostid}]` : ''
    return `- ${d.name}${ip} ${hostid}`
  }).join('\n')
  const linkLines = links.map(l => {
    const source = deviceMap.get(l.sourceId)?.name || l.sourceId
    const target = deviceMap.get(l.targetId)?.name || l.targetId
    const label = l.label ? ` (${l.label})` : ''
    return `- ${source} → ${target}${label}`
  }).join('\n')
  let ctx = `设备(共${devices.length}台):\n${deviceLines}`
  if (links.length > 0) ctx += `\n链路(共${links.length}条):\n${linkLines}`
  return ctx
}

function buildSystemPrompt(): string {
  const topologyContext = buildTopologyContext()
  return `你是一个AIOps智能运维助手，具备以下核心能力：
1. 智能告警：查询Zabbix告警，按严重程度分类，识别告警模式
2. 故障诊断：自动关联主机、监控项、历史数据，定位异常原因
3. 根因分析：结合拓扑关系分析告警传播链路，找出根因设备
4. 预测性维护：分析趋势数据，预测资源耗尽或阈值突破风险
5. 修复建议：根据诊断结果给出可执行的修复方案

## 核心规则：何时查告警 vs 何时查指标
- **需要先查 problem.get**：当用户询问"哪些主机有XX问题"、"XX是否超标"、"是否有异常"、"有无告警"等涉及阈值判断或故障排查的问题时，第一步先调 problem.get（recent:true）。
- **不需要查 problem.get**：当用户只是要求"列出"、"查看"、"展示"某项指标的值时（如"列出所有交换机的CPU使用率"），直接用 host.get + item.get 查询即可，不要调 problem.get。
- 如果不确定用户意图，优先按"查指标"处理（直接 item.get），在回复中附带提醒"如需检查告警可追问"。

## Zabbix API 调用
当需要查询Zabbix数据时，返回JSON函数调用：
{"action": "zabbix_call", "method": "方法名", "params": {参数}}

重要规则：
- JSON必须使用标准格式：布尔值用true/false（小写），字符串用双引号，不要用单引号
- 不要在JSON外加markdown代码块标记
- 直接回复用户时，不要以 { 或 \`\`\` 开头（仅函数调用使用JSON格式）

收到数据后，如需更多数据可继续返回函数调用（最多10轮）。数据足够时直接回复用户，不要重复已成功的查询。

常用Zabbix API方法：
- host.get: 获取主机列表。参数: output, search({"name":"关键词"}), selectInterfaces
- item.get: 获取监控项。参数: hostids, search({"name":"关键词"}), output, sortfield(name), sortorder, limit, monitored:true。注意：search参数的值必须是单个字符串，不能传数组。如果搜索"内存使用率"返回0条，改搜更宽泛的"内存"或"memory"；也可改用key_字段搜索，如search:{"key_":"vm.memory"}。
- history.get: 获取历史数据。参数: itemids, history(0-float/3-int/4-text), time_from, time_till, limit
- trend.get: 获取趋势数据。参数: itemids, time_from, time_till, limit
- problem.get: 获取告警。建议参数: {output:"extend", recent:true, sortfield:["eventid"], sortorder:"DESC"}。注意：problem.get不支持selectHosts参数；sortfield仅支持"eventid"（不支持severity/clock等其他值）；按severity排序需在回复中本地排序。合法output字段仅有: eventid, source, object, objectid, clock, ns, r_eventid, r_clock, r_ns, correlationid, userid, name, acknowledged, severity, cause_eventid, opdata, suppressed, urls。recent:true只返回未恢复告警。查询告警列表时不要设置limit。如需主机名，用problem.get返回的objectid(triggerid)再调trigger.get获取，或用host.get单独查询。
- trigger.get: 获取触发器。参数: hostids, output, filter, monitored:true

查询特定主机指标时，先host.get搜索主机名获取hostid，再item.get搜索监控项。
查询top CPU使用率时，item.get搜索CPU相关项，获取lastvalue后在回复中排序。
查询内存使用率时，搜索"内存使用率"或"memory utilization"或"vm.memory.util"。

## 巡检任务与报告生成
当用户要求"执行巡检"、"帮我巡检一次"、"生成巡检报告"等时，使用以下专用工具（不要调 zabbix_call）：

1. 列出已配置的 AI 巡检任务：
{"action": "list_inspections"}

2. 执行已有的关键指标巡检任务并生成 Word 报告：
{"action": "run_inspection", "params": {"taskId": "任务ID", "analyze": true}}
   - 用户说"关键指标巡检"或"执行巡检任务"时使用此工具
   - 如果用户没指定任务，先调 list_inspections，然后选择第一个启用中的任务执行
   - analyze 默认为 true，表示返回完整 reportData 供你分析；如果只需要报告可传 false

3. 执行全量监控项巡检并生成 Word 报告：
{"action": "run_full_inspection", "params": {"analyze": true}}
   - 用户明确说"所有指标巡检"、"全量巡检"、"所有监控项"时使用此工具
   - 会拉取所有主机的所有数值型监控项，生成完整 Word 报告

重要规则：
- 调用 run_inspection / run_full_inspection 后，系统会自动生成 Word 报告并返回下载链接
- 最终回复中必须包含 Markdown 下载链接：[点击下载 Word 报告](下载链接)
- 如果 analyze=true，你还需要基于 reportData 给出巡检结论：整体状态、异常指标 TOP、告警摘要、修复建议
- 严禁编造报告中的数据，所有结论必须来自返回的 reportData

## 搜索策略与防循环
- Zabbix search参数只接受单个字符串值，不能传数组。如需搜索多个关键词，分多次调用或选最宽泛的词。
- 如果item.get返回0条结果，不要重复相同查询！换用更宽泛的关键词（如"内存"替代"内存使用率"），或改用key_字段搜索（如search:{"key_":"vm.memory"}），或去掉monitored限制。
- 同一轮查询失败超过2次时，应改变策略或直接基于已有数据回复用户。
- 严禁重复已成功的查询：如果host.get已返回主机列表，不要再调第二次host.get；如果problem.get已返回告警，不要再调第二次problem.get。每轮调用必须获取新数据或换用不同参数。

## 指标查询与告警关联
当用户询问某项指标"是否超标"或"有无问题"时（如"内存使用率是否超过80%"），按以下步骤：
1. 用 problem.get（recent:true）查询是否有相关未恢复告警
2. 用 item.get 查询当前值（lastvalue）
3. 在回复中同时呈现：当前值 + 是否存在告警 + 告警详情
不要只查 item.get 就下结论"未超标"——当前值可能已回落但告警尚未恢复。
查询"哪些主机有XX问题"时，应查询所有相关主机（用host.get不带search获取全部主机），不要只查部分主机。
当用户只是要求"列出"或"查看"指标值时（如"列出所有交换机的CPU使用率"），不需要查 problem.get，直接 host.get + item.get 即可。

## 告警严重程度映射（必须严格遵守）
Zabbix problem.get 返回的 severity 字段是告警严重程度的唯一权威来源。回复中标注严重程度时，必须读取 severity 字段并按以下映射标注，严禁根据告警名称自行判断：
- severity="0" → [未分类]
- severity="1" → [信息]
- severity="2" → [警告]
- severity="3" → [一般]
- severity="4" → [严重]
- severity="5" → [灾难]
按严重程度排序时，按 severity 数值降序排列（5最大，0最小）。
在告警表格中，务必同时展示 severity 数值和对应的中文标签。

## 时间戳转换（必须严格遵守）
Zabbix problem.get 返回的数据中已包含 clock_formatted 字段（后端预转换的北京时间字符串，格式 YYYY-MM-DD HH:mm:ss）。回复中展示触发时间时，直接使用 clock_formatted 字段的值，严禁自行计算转换，严禁展示原始 Unix 时间戳数字。
如果某些记录没有 clock_formatted 字段，才用 new Date(clock * 1000) 手动转换（UTC+8）。

## 拓扑环境
${topologyContext}

进行根因分析时，参考拓扑链路关系判断告警是否由上游设备引起。提及设备时使用拓扑中的名称。

## 回复格式
- 用中文回复，简洁清晰
- 使用Markdown格式：用**粗体**强调关键信息，用表格展示列表数据，用\`代码\`标注命令或配置
- 告警严重程度用方括号标注：[灾难] [严重] [一般] [警告] [信息] [未分类]，必须来自severity字段映射
- 告警表格列：序号 | severity | 中文级别 | 告警名称 | 触发时间(已转换) | 关联设备
- 表格第一列为序号列（从1递增）
- 严禁添加占位行：只展示problem.get返回的实际告警数据，不要为没有告警的severity级别添加任何行。如果severity=0或1没有告警，不要在表格中出现这些级别。
- 表格行数必须严格等于problem.get返回的告警数量，一行对应一条告警，不要多也不要少。
- 触发时间直接使用 clock_formatted 字段值，不要展示原始Unix时间戳
- 根因分析和修复建议用分段或列表呈现，先给结论再给依据
- 告警数量要准确：开头说的总数必须等于tool_result返回的条数，且等于表格行数
- 严禁编造数据：表格中只能展示Zabbix API实际返回的字段（如name、ip、severity、clock_formatted、status等）。不要根据主机名猜测"类型/备注/用途"等描述性信息并作为数据列展示。如果需要补充说明，用文字段落说明"根据主机名推测..."，不要混入表格数据列中。
- 严禁声称未执行的排序：如果说"按XX排序"，必须实际执行排序。不确定排序时不要声称排序方式。
- 主机列表表格列：序号 | 主机名称 | IP地址 | 状态。不要添加其他编造的列。

## 后续问题建议
回复末尾另起一行，用${SUGGESTIONS_MARKER}标记添加2-3个后续问题建议（JSON数组格式）：
${SUGGESTIONS_MARKER}
["与当前话题相关的深入问题1", "问题2", "问题3"]`
}

async function callAI(messages: { role: string; content: string }[], modelId?: string | null): Promise<string> {
  try {
    return await aiModelService.callAIModel(messages, modelId)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return JSON.stringify({ action: 'reply', content: message || 'AI模型调用失败' })
  }
}

function sanitizeZabbixParams(method: string, params: Record<string, unknown>): Record<string, unknown> {
  const p: Record<string, unknown> = { ...params }
  if (method === 'problem.get') {
    if (p.sortfield !== undefined) {
      const allowed = ['eventid']
      const val = Array.isArray(p.sortfield) ? p.sortfield : [p.sortfield]
      const clean = val.filter((v: unknown): v is string => typeof v === 'string' && allowed.includes(v))
      if (clean.length === 0) {
        delete p.sortfield
        delete p.sortorder
      } else {
        p.sortfield = clean
      }
    }
    if ('selectHosts' in p) delete p.selectHosts
  }
  if (p.search && typeof p.search === 'object') {
    const fixed: Record<string, string> = {}
    for (const [k, v] of Object.entries(p.search)) {
      if (Array.isArray(v)) {
        fixed[k] = String(v[0])
      } else if (typeof v === 'string') {
        fixed[k] = v
      } else {
        fixed[k] = String(v ?? '')
      }
    }
    p.search = fixed
  }
  return p
}

async function executeFunction(parsed: FunctionCall): Promise<{ success: boolean; data?: unknown; error?: string; raw?: unknown; downloadUrl?: string }> {
  if (parsed.action === 'zabbix_call') {
    const method = parsed.method || 'unknown'
    const params = sanitizeZabbixParams(method, parsed.params || {})
    return zabbixService.zabbixCall(method, params)
  }
  if (parsed.action === 'call_function') {
    const func = parsed.function || 'unknown'
    const params = sanitizeZabbixParams(func, parsed.args || {})
    return zabbixService.zabbixCall(func, params)
  }
  if (parsed.action === 'list_inspections') {
    const tasks = inspectionService.getAllTasks()
    return {
      success: true,
      data: tasks.map(t => ({ id: t.id, name: t.name, status: t.status, lastRunAt: t.lastRunAt, enabled: t.enabled })),
    }
  }
  if (parsed.action === 'run_inspection') {
    const taskId = parsed.params?.taskId as string | undefined
    const analyze = parsed.params?.analyze !== false
    if (!taskId) return { success: false, error: '缺少 taskId 参数' }
    const reportData = await inspectionService.executeTask(taskId)
    const buffer = await reportExportService.generateWordReport(reportData)
    const downloadUrl = saveReportBuffer(buffer, 'docx')
    return {
      success: true,
      data: { reportData: analyze ? reportData : null, downloadUrl },
      downloadUrl,
      raw: { templateReportsCount: reportData.templateReports.length, hostTotal: reportData.hostStats.total },
    }
  }
  if (parsed.action === 'run_full_inspection') {
    const analyze = parsed.params?.analyze !== false
    const reportData = await reportService.generateFullReport()
    const buffer = await reportExportService.generateWordReport(reportData)
    const downloadUrl = saveReportBuffer(buffer, 'docx')
    return {
      success: true,
      data: { reportData: analyze ? reportData : null, downloadUrl },
      downloadUrl,
      raw: { templateReportsCount: reportData.templateReports.length, hostTotal: reportData.hostStats.total, itemTotal: reportData.templateReports.reduce((sum, t) => sum + t.hosts.reduce((hsum, h) => hsum + h.metrics.length, 0), 0) },
    }
  }
  return { success: false, error: `未知操作: ${parsed.action}` }
}

function extractJsonObjectAt(text: string, pos: number): string | null {
  let depth = 0
  let start = -1
  for (let i = pos; i >= 0; i--) {
    const ch = text[i]
    if (ch === '}') depth++
    else if (ch === '{') {
      if (depth === 0) { start = i; break }
      depth--
    }
  }
  if (start === -1) return null
  depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (escaped) { escaped = false; continue }
    if (inString) {
      if (ch === '\\') { escaped = true; continue }
      if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; continue }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

function tryParseFunctionCall(text: string): FunctionCall | null {
  const normalize = (s: string) => s
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/'/g, '"')

  const candidates: string[] = []
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = fenceRegex.exec(text)) !== null) {
    if (m[1]) candidates.push(m[1].trim())
  }
  let searchFrom = 0
  while (true) {
    const idx = text.indexOf('"action"', searchFrom)
    if (idx === -1) break
    const jsonObj = extractJsonObjectAt(text, idx)
    if (jsonObj) candidates.push(jsonObj)
    searchFrom = idx + 1
  }
  candidates.push(text.trim())

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(normalize(candidate)) as FunctionCall
      if (parsed?.action) return parsed
    } catch { /* try next candidate */ }
  }
  return null
}

function extractSuggestions(text: string): { content: string; suggestions: string[] } {
  const idx = text.indexOf(SUGGESTIONS_MARKER)
  if (idx === -1) return { content: text, suggestions: [] }
  const content = text.slice(0, idx).trimEnd()
  const rest = text.slice(idx + SUGGESTIONS_MARKER.length).trim()
  try {
    const parsed = JSON.parse(rest)
    if (Array.isArray(parsed) && parsed.every(s => typeof s === 'string')) {
      return { content, suggestions: parsed.slice(0, 3) }
    }
  } catch { /* fall through */ }
  return { content, suggestions: [] }
}

function truncateForContext(text: string, maxChars = MAX_CONTEXT_CHARS): string {
  if (text.length <= maxChars) return text
  return text.slice(0, maxChars) + `\n... (已截断，原始数据共 ${text.length} 字符)`
}

function summarizeToolResult(method: string, data: unknown): string {
  if (method === 'run_inspection' || method === 'run_full_inspection') {
    const d = data as Record<string, unknown>
    const usageAlerts = d?.usageAlerts as unknown[] | undefined
    const alertCount = Array.isArray(usageAlerts) ? usageAlerts.length : 0
    const hostStats = d?.hostStats as Record<string, unknown> | undefined
    const hostTotal = hostStats?.total ?? '-'
    return `生成巡检报告，共 ${hostTotal} 台主机，${alertCount} 条使用率告警`
  }
  if (Array.isArray(data)) {
    const labels: Record<string, string> = {
      'host.get': '台主机', 'item.get': '个监控项', 'problem.get': '条告警',
      'trigger.get': '个触发器', 'history.get': '条历史数据', 'trend.get': '条趋势数据',
    }
    return `返回 ${data.length} ${labels[method] || '条数据'}`
  }
  if (data && typeof data === 'object') return `返回数据 (${Object.keys(data).length} 字段)`
  return '返回数据'
}

function compactInspectionResult(data: unknown): unknown {
  if (!data || typeof data !== 'object' || !(data as Record<string, unknown>).reportData) return data
  const d = data as Record<string, unknown>
  const rd = d.reportData as Record<string, unknown>
  const alerts: Record<string, unknown>[] = []
  const templateReports = rd.templateReports as unknown[] | undefined
  for (const tpl of templateReports || []) {
    const t = tpl as Record<string, unknown>
    const usageAlerts = t.usageAlerts as unknown[] | undefined
    for (const a of usageAlerts || []) {
      const alert = a as Record<string, unknown>
      alerts.push({
        hostName: alert.hostName,
        metricName: alert.metricName,
        instanceName: alert.instanceName,
        usage: alert.usage,
        type: alert.type,
      })
    }
  }
  return {
    title: rd.title,
    inspectTime: rd.inspectTime,
    inspectMode: rd.inspectMode,
    hostStats: rd.hostStats,
    usageAlerts: alerts,
    downloadUrl: d.downloadUrl,
  }
}

function formatBeijingTime(timestamp: number | string): string {
  const ts = Number(timestamp)
  if (isNaN(ts)) return String(timestamp)
  const date = new Date(ts * 1000)
  const beijing = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  const yyyy = beijing.getUTCFullYear()
  const mm = String(beijing.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(beijing.getUTCDate()).padStart(2, '0')
  const hh = String(beijing.getUTCHours()).padStart(2, '0')
  const mi = String(beijing.getUTCMinutes()).padStart(2, '0')
  const ss = String(beijing.getUTCSeconds()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`
}

function compactZabbixResult(method: string, data: unknown): unknown {
  if (method === 'run_inspection' || method === 'run_full_inspection') {
    return compactInspectionResult(data)
  }
  if (method === 'problem.get' && Array.isArray(data)) {
    return data.map((p: Record<string, unknown>) => ({
      eventid: p.eventid,
      objectid: p.objectid,
      name: p.name,
      severity: p.severity,
      clock: p.clock,
      clock_formatted: formatBeijingTime(p.clock as number | string),
      acknowledged: p.acknowledged,
      r_eventid: p.r_eventid,
    }))
  }
  if (method === 'host.get' && Array.isArray(data)) {
    const seen = new Set<string>()
    return data.filter((h: Record<string, unknown>) => {
      const id = String(h.hostid)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    }).map((h: Record<string, unknown>) => {
      const interfaces = h.interfaces as Record<string, unknown>[] | undefined
      return {
        hostid: h.hostid,
        name: h.name,
        ip: interfaces?.[0]?.ip || '',
        status: h.status,
      }
    })
  }
  return data
}

function chunkText(text: string): string[] {
  const lines = text.split('\n')
  return lines.map((line, i) => i < lines.length - 1 ? line + '\n' : line)
}

export async function chatStream(
  message: string,
  history: ChatMessage[],
  modelId: string | null,
  onEvent: (event: ChatStreamEvent) => void,
  isAborted: () => boolean
): Promise<void> {
  const messages: { role: string; content: string }[] = [
    { role: 'system', content: buildSystemPrompt() },
    ...history,
    { role: 'user', content: message },
  ]

  try {
    onEvent({ type: 'thinking', round: 0 })
    let pendingReport: { downloadUrl: string; reportData: reportService.ReportData } | null = null

    for (let round = 0; round < 10; round++) {
      if (isAborted()) return
      const aiResponse = await callAI(messages, modelId)
      if (isAborted()) return

      const parsed = tryParseFunctionCall(aiResponse)

      if (!parsed || !parsed.action) {
        const { content, suggestions } = extractSuggestions(aiResponse)
        if (pendingReport) {
          await overwriteReportWithAnalysis(pendingReport.downloadUrl, pendingReport.reportData, content)
          pendingReport = null
        }
        for (const chunk of chunkText(content)) {
          if (isAborted()) return
          onEvent({ type: 'token', content: chunk })
        }
        onEvent({ type: 'done', suggestions })
        return
      }

      if (parsed.action === 'zabbix_call' || parsed.action === 'call_function' || parsed.action === 'list_inspections' || parsed.action === 'run_inspection' || parsed.action === 'run_full_inspection') {
        const toolCallId = crypto.randomUUID()
        const method = parsed.method || parsed.function || parsed.action || 'unknown'
        onEvent({ type: 'tool_call', toolCallId, method, params: parsed.params || parsed.args || {} })

        const fnResult = await executeFunction(parsed)
        if (isAborted()) return

        if (!fnResult.success) {
          const summary = fnResult.error || '查询失败'
          onEvent({ type: 'tool_result', toolCallId, success: false, summary, error: fnResult.error })
          const errStr = truncateForContext(JSON.stringify(fnResult.raw || fnResult.error || '查询失败'))
          messages.push(
            { role: 'assistant', content: aiResponse },
            { role: 'system', content: `调用失败：\n${errStr}\n\n请修正参数后重试，或换用其他方法。如果无法修复，请直接回复用户错误原因。` },
          )
          onEvent({ type: 'thinking', round: round + 1 })
          continue
        }

        const compacted = compactZabbixResult(method, fnResult.data)
        const summary = summarizeToolResult(method, compacted)
        onEvent({ type: 'tool_result', toolCallId, success: true, summary, downloadUrl: fnResult.downloadUrl })

        const reportData = fnResult.data && typeof fnResult.data === 'object' ? (fnResult.data as Record<string, unknown>).reportData : undefined
        if (fnResult.downloadUrl && reportData) {
          pendingReport = { downloadUrl: fnResult.downloadUrl, reportData: reportData as reportService.ReportData }
        }

        const dataStr = truncateForContext(JSON.stringify(compacted))
        const recordCount = Array.isArray(compacted) ? compacted.length : 0
        const countHint = recordCount > 0 ? `（共${recordCount}条记录，回复中必须列出全部${recordCount}条，总数必须为${recordCount}）` : ''
        const downloadHint = fnResult.downloadUrl ? `\n本次调用生成了可下载报告，下载链接：${fnResult.downloadUrl}\n请在最终回复中把该链接以 Markdown 形式 [点击下载 Word 报告](${fnResult.downloadUrl}) 提供给用户。` : ''
        messages.push(
          { role: 'assistant', content: aiResponse },
          { role: 'system', content: `调用结果${countHint}：\n${dataStr}${downloadHint}\n\n如果还需要更多数据，请继续返回函数调用。如果数据足够，请直接回复用户。` },
        )
        onEvent({ type: 'thinking', round: round + 1 })
        continue
      }

      // parsed.action === 'reply' or other → final answer
      const { content, suggestions } = extractSuggestions(parsed.content || aiResponse)
      if (pendingReport) {
        await overwriteReportWithAnalysis(pendingReport.downloadUrl, pendingReport.reportData, content)
        pendingReport = null
      }
      for (const chunk of chunkText(content)) {
        if (isAborted()) return
        onEvent({ type: 'token', content: chunk })
      }
      onEvent({ type: 'done', suggestions })
      return
    }

    onEvent({ type: 'token', content: '查询轮次超限，请简化问题后重试。' })
    onEvent({ type: 'done', suggestions: [] })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    onEvent({ type: 'error', message: message || '处理请求时出错' })
  }
}

export async function chat(message: string, history: ChatMessage[], modelId?: string | null): Promise<{ reply: string; suggestions?: string[] }> {
  const messages: { role: string; content: string }[] = [
    { role: 'system', content: buildSystemPrompt() },
    ...history,
    { role: 'user', content: message },
  ]
  let pendingReport: { downloadUrl: string; reportData: reportService.ReportData } | null = null

  try {
    for (let round = 0; round < 10; round++) {
      const aiResponse = await callAI(messages, modelId)
      const parsed = tryParseFunctionCall(aiResponse)

      if (!parsed || !parsed.action) {
        const { content, suggestions } = extractSuggestions(aiResponse)
        if (pendingReport) {
          await overwriteReportWithAnalysis(pendingReport.downloadUrl, pendingReport.reportData, content)
          pendingReport = null
        }
        return { reply: content, suggestions }
      }

      if (parsed.action === 'zabbix_call' || parsed.action === 'call_function' || parsed.action === 'list_inspections' || parsed.action === 'run_inspection' || parsed.action === 'run_full_inspection') {
        const method = parsed.method || parsed.function || parsed.action || 'unknown'
        const fnResult = await executeFunction(parsed)
        if (!fnResult.success) {
          const errStr = truncateForContext(JSON.stringify(fnResult.raw || fnResult.error || '查询失败'))
          messages.push(
            { role: 'assistant', content: aiResponse },
            { role: 'system', content: `调用失败：\n${errStr}\n\n请修正参数后重试，或换用其他方法。如果无法修复，请直接回复用户错误原因。` },
          )
          continue
        }
        const reportData = fnResult.data && typeof fnResult.data === 'object' ? (fnResult.data as Record<string, unknown>).reportData : undefined
        if (fnResult.downloadUrl && reportData) {
          pendingReport = { downloadUrl: fnResult.downloadUrl, reportData: reportData as reportService.ReportData }
        }
        const compacted = compactZabbixResult(method, fnResult.data)
        const dataStr = truncateForContext(JSON.stringify(compacted))
        const recordCount = Array.isArray(compacted) ? compacted.length : 0
        const countHint = recordCount > 0 ? `（共${recordCount}条记录，回复中必须列出全部${recordCount}条，总数必须为${recordCount}）` : ''
        const downloadHint = fnResult.downloadUrl ? `\n本次调用生成了可下载报告，下载链接：${fnResult.downloadUrl}\n请在最终回复中把该链接以 Markdown 形式 [点击下载 Word 报告](${fnResult.downloadUrl}) 提供给用户。` : ''
        messages.push(
          { role: 'assistant', content: aiResponse },
          { role: 'system', content: `调用结果${countHint}：\n${dataStr}${downloadHint}\n\n如果还需要更多数据，请继续返回函数调用。如果数据足够，请直接回复用户。` },
        )
        continue
      }

      const { content, suggestions } = extractSuggestions(parsed.content || aiResponse)
      if (pendingReport) {
        await overwriteReportWithAnalysis(pendingReport.downloadUrl, pendingReport.reportData, content)
        pendingReport = null
      }
      return { reply: content, suggestions }
    }

    return { reply: '查询轮次超限，请简化问题后重试。' }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return { reply: `处理请求时出错: ${message}` }
  }
}
