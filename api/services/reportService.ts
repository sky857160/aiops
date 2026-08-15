import * as datasourceService from './datasourceService.js'
import db from '../db.js'
import type { InspectionTask } from './inspectionService.js'

// 模板指标配置
interface TemplateMetricConfig {
  templateId: string
  templateName: string
  selectedItems: SelectedItem[]
}

interface SelectedItem {
  itemid: string
  name: string
  key: string
  units: string
  isPrototype: boolean
}

// 主机指标数据
export interface HostMetricData {
  hostid: string
  name: string
  status: string
  templateName: string
  interface: string
  metrics: {
    name: string
    key: string
    units: string
    instances: {
      instanceName: string
      current: number | null
      avg: number | null
      min: number | null
      max: number | null
    }[]
  }[]
}

// 指标汇总
interface MetricSummary {
  metricName: string
  metricKey: string
  unit: string
  avg: number | null
  min: number | null
  max: number | null
  maxHost: string | null
}

// 高使用率告警
export interface UsageAlert {
  hostName: string
  hostid: string
  metricKey: string
  metricName: string
  instanceName: string
  usage: number
  type: string
}

// 模板报告数据
export interface TemplateReportData {
  templateId: string
  templateName: string
  summaries: MetricSummary[]
  usageAlerts: UsageAlert[]
  hosts: HostMetricData[]
}

export interface ReportData {
  title: string
  inspectTime: string
  inspectMode: string
  hostStats: {
    total: number
    online: number
    offline: number
    disabled: number
  }
  templateReports: TemplateReportData[]
  alerts: {
    recovered: unknown[]
    unrecovered: unknown[]
  }
  thresholds?: ThresholdConfig
  aiAnalysis?: string
  hostAiAnalysis?: Record<string, string>
}

// 阈值配置
export interface ThresholdLevel {
  id: string
  name: string
  maxValue: number
  color: string
}

// 自定义规则：按监控项名称或 key_ 通配匹配
export interface ThresholdRule {
  id: string
  name: string
  matchName?: string
  matchKey?: string
  levels: ThresholdLevel[]
}

export interface ScopeThresholdConfig {
  cpu?: ThresholdLevel[]
  mem?: ThresholdLevel[]
  disk?: ThresholdLevel[]
  temp?: ThresholdLevel[]
  custom?: ThresholdRule[]
}

export interface ThresholdConfig {
  global: ScopeThresholdConfig
  templates: Record<string, ScopeThresholdConfig>
  hosts: Record<string, ScopeThresholdConfig>
}

const defaultThresholds: ThresholdConfig = {
  global: {
    cpu: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    mem: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    disk: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    temp: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    custom: [],
  },
  templates: {},
  hosts: {},
}

// 迁移旧版阈值配置 { cpu, mem, disk } -> 新结构
export function migrateThresholdConfig(raw: unknown): ThresholdConfig {
  if (!raw || typeof raw !== 'object') return defaultThresholds
  const r = raw as Record<string, unknown>
  const globalRaw = r.global as Record<string, unknown> | undefined
  if (globalRaw && (Array.isArray(globalRaw.cpu) || Array.isArray(globalRaw.mem) || Array.isArray(globalRaw.disk) || Array.isArray(globalRaw.temp))) {
    return {
      global: {
        cpu: (globalRaw.cpu as ThresholdLevel[]) || defaultThresholds.global.cpu,
        mem: (globalRaw.mem as ThresholdLevel[]) || defaultThresholds.global.mem,
        disk: (globalRaw.disk as ThresholdLevel[]) || defaultThresholds.global.disk,
        temp: (globalRaw.temp as ThresholdLevel[]) || defaultThresholds.global.temp,
        custom: (globalRaw.custom as ThresholdRule[]) || [],
      },
      templates: (r.templates as Record<string, ScopeThresholdConfig>) || {},
      hosts: (r.hosts as Record<string, ScopeThresholdConfig>) || {},
    }
  }
  return {
    global: {
      cpu: (r.cpu as ThresholdLevel[]) || defaultThresholds.global.cpu,
      mem: (r.mem as ThresholdLevel[]) || defaultThresholds.global.mem,
      disk: (r.disk as ThresholdLevel[]) || defaultThresholds.global.disk,
      temp: (r.temp as ThresholdLevel[]) || defaultThresholds.global.temp,
      custom: [],
    },
    templates: {},
    hosts: {},
  }
}

// 从数据库加载阈值配置
function getThresholdConfig(): ThresholdConfig {
  try {
    const row = db.prepare(`
      SELECT config_value
      FROM host_config
      WHERE config_type = 'thresholds'
      ORDER BY updated_at DESC
      LIMIT 1
    `).get() as Record<string, unknown> | undefined

    if (row && row.config_value) {
      const data = JSON.parse(row.config_value as string)
      return migrateThresholdConfig(data)
    }
  } catch (_e) {
    console.error('[ReportService] 加载阈值配置失败:', _e)
  }
  return defaultThresholds
}

function globMatch(text: string, pattern: string | undefined): boolean {
  if (!pattern) return true
  if (!text) return false
  const regex = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i')
  return regex.test(text)
}

export interface ApplicableThreshold {
  type?: 'cpu' | 'mem' | 'disk' | 'temp'
  rule?: ThresholdRule
  levels: ThresholdLevel[]
  name: string
}

function matchScope(scope: ScopeThresholdConfig | undefined, name: string, key: string): ApplicableThreshold | null {
  if (!scope) return null
  if (isCpuMetric(name, key) && scope.cpu && scope.cpu.length > 0) {
    return { type: 'cpu', levels: scope.cpu, name: 'CPU' }
  }
  if (isMemoryMetric(name, key) && scope.mem && scope.mem.length > 0) {
    return { type: 'mem', levels: scope.mem, name: '内存' }
  }
  if (isDiskMetric(name, key) && scope.disk && scope.disk.length > 0) {
    return { type: 'disk', levels: scope.disk, name: '磁盘' }
  }
  if (isTemperatureMetric(name, key) && scope.temp && scope.temp.length > 0) {
    return { type: 'temp', levels: scope.temp, name: '温度' }
  }
  if (scope.custom) {
    for (const rule of scope.custom) {
      if (!rule.levels || rule.levels.length === 0) continue
      const hasName = !!rule.matchName
      const hasKey = !!rule.matchKey
      let matched = false
      if (hasName && hasKey) matched = globMatch(name, rule.matchName) && globMatch(key, rule.matchKey)
      else if (hasName) matched = globMatch(name, rule.matchName)
      else if (hasKey) matched = globMatch(key, rule.matchKey)
      if (matched) {
        return { rule, levels: rule.levels, name: rule.name }
      }
    }
  }
  return null
}

export function findApplicableThreshold(
  name: string,
  key: string,
  thresholds: ThresholdConfig,
  templateId?: string,
  hostid?: string
): ApplicableThreshold | null {
  if (hostid && thresholds.hosts[hostid]) {
    const hit = matchScope(thresholds.hosts[hostid], name, key)
    if (hit) return hit
  }
  if (templateId && thresholds.templates[templateId]) {
    const hit = matchScope(thresholds.templates[templateId], name, key)
    if (hit) return hit
  }
  return matchScope(thresholds.global, name, key)
}

export function getThresholdColorByLevels(value: number | null, levels: ThresholdLevel[]): string {
  if (value === null || levels.length === 0) return '#333'
  const sorted = [...levels].sort((a, b) => b.maxValue - a.maxValue)
  for (const level of sorted) {
    if (value >= level.maxValue) {
      return level.color
    }
  }
  const minLevel = levels.reduce((min, l) => l.maxValue < min.maxValue ? l : min, levels[0])
  return minLevel?.color || '#333'
}

// 根据阈值获取颜色
export function getThresholdColor(
  name: string,
  key: string,
  value: number | null,
  thresholds: ThresholdConfig,
  templateId?: string,
  hostid?: string
): string {
  const hit = findApplicableThreshold(name, key, thresholds, templateId, hostid)
  if (!hit) return '#333'
  return getThresholdColorByLevels(value, hit.levels)
}

export function getAlertThresholdByLevels(levels: ThresholdLevel[]): number {
  const nonZero = levels.filter(l => l.maxValue > 0)
  if (nonZero.length === 0) return 100
  return Math.min(...nonZero.map(l => l.maxValue))
}

// 获取告警触发线（除正常级别外最小的 maxValue）
export function getAlertThreshold(
  name: string,
  key: string,
  thresholds: ThresholdConfig,
  templateId?: string,
  hostid?: string
): number {
  const hit = findApplicableThreshold(name, key, thresholds, templateId, hostid)
  if (!hit) return 100
  return getAlertThresholdByLevels(hit.levels)
}

// Zabbix API 调用
function callZabbix(apiUrl: string, token: string, method: string, params: Record<string, unknown> = {}) {
  const body: Record<string, unknown> = {
    jsonrpc: '2.0',
    method,
    params,
    id: 1,
  }
  return fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json-rpc',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  }).then(res => res.json())
}

// 从数据库获取模板指标配置
function getTemplateMetricConfigs(): TemplateMetricConfig[] {
  try {
    const rows = db.prepare(`
      SELECT config_value
      FROM host_config
      WHERE config_type = 'template_metrics'
    `).all() as Record<string, unknown>[]

    return rows.map(row => {
      const data = JSON.parse(row.config_value as string) as Record<string, unknown>
      return {
        templateId: data.templateId as string,
        templateName: data.templateName as string,
        selectedItems: (data.selectedItems as SelectedItem[]) || []
      }
    })
  } catch {
    return []
  }
}

// 获取历史数据（平均值、最小值、最大值）
// 根据监控项的 value_type 分别查询不同类型的历史数据
async function getHistoryStats(
  itemids: string[],
  timeFrom: number,
  timeTo: number
): Promise<Map<string, { avg: number; min: number; max: number }>> {
  if (itemids.length === 0) return new Map()

  const sources = datasourceService.getAll()
  if (sources.length === 0) return new Map()
  const ds = sources[0]

  try {
    // 1. 先查询所有监控项的 value_type
    const itemInfoRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
      itemids,
      output: ['itemid', 'value_type'],
    })

    // 2. 按 value_type 分组
    // Zabbix value_type: 0=numeric float, 3=numeric unsigned（只需查这两类数值型）
    const typeGroups = new Map<number, string[]>()
    const itemInfoResTyped = itemInfoRes as Record<string, unknown>
    const itemInfoResult = itemInfoResTyped.result as Record<string, unknown>[] | undefined
    if (itemInfoResult) {
      for (const item of itemInfoResult) {
        const vt = parseInt(item.value_type as string) || 0
        if (!typeGroups.has(vt)) typeGroups.set(vt, [])
        typeGroups.get(vt)!.push(item.itemid as string)
      }
    }

    // 如果没有查到项信息，默认全部当作 float 处理
    if (typeGroups.size === 0) {
      typeGroups.set(0, itemids)
    }

    // 3. 按类型分别获取历史数据
    const statsMap = new Map<string, { values: number[] }>()

    for (const [historyType, ids] of typeGroups) {
      // 只处理数值型（0=float, 3=unsigned），字符/日志/文本型无意义
      const histParam = historyType === 3 ? 3 : 0
      const result = await callZabbix(ds.apiUrl, ds.token, 'history.get', {
        output: 'extend',
        itemids: ids,
        time_from: timeFrom,
        time_till: timeTo,
        history: histParam,
      })

      const resultTyped = result as Record<string, unknown>
      const historyResult = resultTyped.result as Record<string, unknown>[] | undefined
      if (historyResult) {
        for (const h of historyResult) {
          const v = parseFloat(h.value as string)
          if (!isNaN(v)) {
            if (!statsMap.has(h.itemid as string)) statsMap.set(h.itemid as string, { values: [] })
            statsMap.get(h.itemid as string)!.values.push(v)
          }
        }
      }
    }

    // 4. 计算统计值
    const resultMap = new Map<string, { avg: number; min: number; max: number }>()
    for (const [itemid, data] of statsMap) {
      if (data.values.length > 0) {
        const avg = data.values.reduce((a, b) => a + b, 0) / data.values.length
        const min = Math.min(...data.values)
        const max = Math.max(...data.values)
        resultMap.set(itemid, { avg, min, max })
      }
    }

    return resultMap
  } catch (_e) {
    console.error('[ReportService] getHistoryStats error:', _e)
    return new Map()
  }
}

// 计算时间范围
function getTimeRange(timeRange: string): { from: number; to: number } {
  const now = Math.floor(Date.now() / 1000)
  switch (timeRange) {
    case '1d':
      return { from: now - 86400, to: now }
    case '7d':
      return { from: now - 7 * 86400, to: now }
    case '30d':
      return { from: now - 30 * 86400, to: now }
    default:
      return { from: now - 3600, to: now }
  }
}

// 获取执行方式描述
function getInspectModeLabel(task: InspectionTask): string {
  switch (task.scheduleType) {
    case 'manual':
      return '手动执行'
    case 'daily':
      return `每天定时 ${task.scheduleTime || '09:00'}`
    case 'weekly':
      return `每周${['日', '一', '二', '三', '四', '五', '六'][task.scheduleDay || 0]} ${task.scheduleTime || '09:00'}`
    case 'monthly':
      return `每月${task.scheduleDay || 1}号 ${task.scheduleTime || '09:00'}`
    default:
      return task.scheduleType
  }
}

// 指标类型识别
const USAGE_PATTERNS = ['usage', 'utilization', '使用率', '使用', '利用率', 'pused']
const NON_USAGE_MARKERS = ['total', '大小', '容量', 'capacity', 'free', '可用', '剩余', 'used absolute', '总量']

function isUsageMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  // 名称或 key 中明确出现非使用率语义（如 total/大小/容量）时排除
  if (NON_USAGE_MARKERS.some(m => n.includes(m) || k.includes(m))) return false
  return USAGE_PATTERNS.some(p => n.includes(p) || k.includes(p))
}

export function isCpuMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isCpu = n.includes('cpu') || k.includes('cpu')
  return isCpu && isUsageMetric(name, key)
}

export function isMemoryMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isMem = n.includes('memory') || n.includes('mem') || n.includes('内存') ||
                k.includes('memory') || k.includes('mem') || k.includes('vm.memory')
  return isMem && isUsageMetric(name, key)
}

export function isDiskMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isDisk = n.includes('disk') || n.includes('磁盘') || n.includes('space') || n.includes('空间') ||
                 k.includes('disk') || k.includes('vfs.fs') || k.includes('space')
  return isDisk && isUsageMetric(name, key)
}

function isFanMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  return n.includes('fan') || n.includes('风扇') || k.includes('fan')
}

function isTemperatureMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  return n.includes('temp') || n.includes('温度') || k.includes('temp')
}

function isNetworkMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  return n.includes('net') || n.includes('网络') || n.includes('interface') || n.includes('接口') ||
         n.includes('traffic') || n.includes('流量') ||
         k.includes('net.if') || k.includes('ifhc') || k.includes('traffic')
}

export function getMetricDisplayName(name: string, key: string): string {
  const cleaned = name
    .replace(/\s*\{#[A-Z_]+\}/g, '')
    .replace(/^\[\s*\]\s*[:：]\s*/, '')
    .replace(/^[:：]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (isCpuMetric(cleaned, key)) return 'CPU使用率'
  if (isMemoryMetric(cleaned, key)) return '内存使用率'
  if (isDiskMetric(cleaned, key)) return '磁盘使用率'
  if (isTemperatureMetric(cleaned, key)) {
    // 保留温度相关名称，如 "温度"、"CPU 温度"
    return cleaned || '温度'
  }
  if (isFanMetric(cleaned, key)) {
    // 风扇指标保留类型，如 "风扇 转速百分比"、"风扇 转速"
    return cleaned || '风扇'
  }
  if (isNetworkMetric(cleaned, key)) {
    // 网络指标保留方向，如 "链路上行流量"、"链路下行流量"
    return cleaned || '网络流量'
  }

  const colonIndex = cleaned.lastIndexOf(':')
  if (colonIndex > 0) return cleaned.substring(colonIndex + 1).trim()
  return cleaned
}

// 生成全量监控项巡检报告（不按模板，取所有主机的所有数值型监控项）
export async function generateFullReport(): Promise<ReportData> {
  const sources = datasourceService.getAll()
  if (sources.length === 0) throw new Error('未配置数据源')
  const ds = sources[0]
  const { from, to } = getTimeRange('current')
  const now = new Date().toLocaleString('zh-CN', { hour12: false })

  // 获取所有主机
  const hostsRes = await callZabbix(ds.apiUrl, ds.token, 'host.get', {
    output: ['hostid', 'name', 'status'],
    selectInterfaces: ['type', 'ip', 'dns', 'port', 'main', 'available'],
    limit: 50000,
  })
  const hosts = ((hostsRes as Record<string, unknown>).result || []) as Record<string, unknown>[]
  if (hosts.length === 0) {
    return {
      title: `${now} 全量监控项巡检报告`,
      inspectTime: now,
      inspectMode: 'AI 对话全量巡检',
      hostStats: { total: 0, online: 0, offline: 0, disabled: 0 },
      templateReports: [],
      alerts: { recovered: [], unrecovered: [] },
    }
  }

  // 分批获取所有数值型监控项，避免单次请求过大
  const hostBatches: Record<string, unknown>[][] = []
  for (let i = 0; i < hosts.length; i += 5) {
    hostBatches.push(hosts.slice(i, i + 5))
  }

  const allItems: Record<string, unknown>[] = []
  for (const batch of hostBatches) {
    const hostids = batch.map(h => h.hostid as string)
    const itemsRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
      hostids,
      output: ['itemid', 'hostid', 'key_', 'name', 'units', 'lastvalue', 'value_type', 'status'],
      monitored: true,
      limit: 50000,
    })
    const itemsResTyped = itemsRes as Record<string, unknown>
    if (itemsResTyped.result) {
      for (const item of itemsResTyped.result as Record<string, unknown>[]) {
        const vt = parseInt(item.value_type as string) || 0
        // 只保留数值型监控项（0=float, 3=unsigned）
        if (vt === 0 || vt === 3) {
          allItems.push(item)
        }
      }
    }
  }

  // 按主机分组
  const hostItemsMap = new Map<string, Record<string, unknown>[]>()
  for (const item of allItems) {
    const hid = String(item.hostid)
    if (!hostItemsMap.has(hid)) hostItemsMap.set(hid, [])
    hostItemsMap.get(hid)!.push(item)
  }

  // 获取历史统计数据
  const itemids = allItems.map(i => i.itemid as string)
  const statsMap = itemids.length > 0 ? await getHistoryStats(itemids, from, to) : new Map()

  // 组装主机指标数据
  const hostMetrics: HostMetricData[] = []
  for (const host of hosts) {
    const hid = String(host.hostid)
    const hostItems = hostItemsMap.get(hid) || []
    if (hostItems.length === 0) continue

    const metrics = hostItems.map(item => {
      const stats = statsMap.get(item.itemid as string)
      const lastvalue = item.lastvalue as string | number | undefined
      const current = lastvalue !== undefined && lastvalue !== null && lastvalue !== ''
        ? parseFloat(String(lastvalue))
        : null
      return {
        name: item.name as string,
        key: item.key_ as string,
        units: (item.units as string) || '',
        instances: [{
          instanceName: item.name as string,
          current: current !== null && !isNaN(current) ? current : null,
          avg: stats?.avg ?? null,
          min: stats?.min ?? null,
          max: stats?.max ?? null,
        }],
      }
    })

    const IFACE_TYPE_MAP: Record<string, string> = { '1': 'Agent', '2': 'SNMP', '3': 'IPMI', '4': 'JMX' }
    const interfaces = (host.interfaces || []) as Record<string, unknown>[]
    const mainIface = interfaces.find((iface: Record<string, unknown>) => iface.main === '1') || interfaces[0]
    const interfaceLabel = mainIface
      ? `${IFACE_TYPE_MAP[mainIface.type as string] || '未知'} ${mainIface.ip || mainIface.dns || '-'}:${mainIface.port || (mainIface.type === '2' ? '161' : '10050')}`
      : '-'

    hostMetrics.push({
      hostid: host.hostid as string,
      name: host.name as string,
      status: host.status as string,
      templateName: '全量监控项',
      interface: interfaceLabel,
      metrics,
    })
  }

  // 统计主机状态
  let online = 0, offline = 0, disabled = 0
  for (const h of hosts) {
    const interfaces = (h.interfaces || []) as Record<string, unknown>[]
    if (h.status === '1') disabled++
    else if (interfaces.some((i: Record<string, unknown>) => i.available === '1')) online++
    else offline++
  }

  return {
    title: `${now} 全量监控项巡检报告`,
    inspectTime: now,
    inspectMode: 'AI 对话全量巡检',
    hostStats: { total: hosts.length, online, offline, disabled },
    templateReports: [{
      templateId: 'full',
      templateName: '全量监控项',
      summaries: [],
      usageAlerts: [],
      hosts: hostMetrics,
    }],
    alerts: { recovered: [], unrecovered: [] },
  }
}

// 生成巡检报告（按模板显示）
export async function generateReport(task: InspectionTask): Promise<ReportData> {
  const { from, to } = getTimeRange(task.timeRange)

  // 加载阈值配置
  const thresholds = getThresholdConfig()
  console.log(`[ReportService] 阈值配置: CPU告警线=${getAlertThreshold('CPU usage', 'cpu.usage', thresholds)}, 内存告警线=${getAlertThreshold('Memory usage', 'vm.memory.util', thresholds)}, 磁盘告警线=${getAlertThreshold('Disk usage', 'vfs.fs.util', thresholds)}`)

  // 1. 获取模板指标配置
  const templateConfigs = getTemplateMetricConfigs()
  console.log(`[ReportService] 加载到 ${templateConfigs.length} 个模板配置`)
  for (const tc of templateConfigs) {
    console.log(`[ReportService] 模板: ${tc.templateName} (${tc.templateId}), 选中指标: ${tc.selectedItems.length}`)
    for (const si of tc.selectedItems) {
      console.log(`[ReportService]   - ${si.name} | key=${si.key} | isPrototype=${si.isPrototype}`)
    }
  }
  
  // 如果没有配置，返回空报告
  if (templateConfigs.length === 0) {
    return {
      title: `${task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false })} 巡检报告`,
      inspectTime: task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false }),
      inspectMode: getInspectModeLabel(task),
      hostStats: { total: 0, online: 0, offline: 0, disabled: 0 },
      templateReports: [],
      alerts: { recovered: [], unrecovered: [] },
      thresholds,
    }
  }

  const sources = datasourceService.getAll()
  const ds = sources[0]
  if (!ds) {
    return {
      title: `${task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false })} 巡检报告`,
      inspectTime: task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false }),
      inspectMode: getInspectModeLabel(task),
      hostStats: { total: 0, online: 0, offline: 0, disabled: 0 },
      templateReports: [],
      alerts: { recovered: [], unrecovered: [] },
      thresholds,
    }
  }

  // 2. 获取每个模板的主机列表
  const templateHostsMap = new Map<string, Record<string, unknown>[]>()

  for (const templateId of templateConfigs.map(c => c.templateId)) {
    const hostsRes = await callZabbix(ds.apiUrl, ds.token, 'host.get', {
      output: ['hostid', 'name', 'status'],
      templateids: templateId,
      groupids: task.groupIds.length > 0 ? task.groupIds : undefined,
      selectInterfaces: ['available', 'ip', 'dns', 'port', 'type', 'main'],
    })

    const hostsResTyped = hostsRes as Record<string, unknown>
    if (hostsResTyped.result) {
      let hosts = hostsResTyped.result as Record<string, unknown>[]
      if (task.statusFilter === 'enabled') {
        hosts = hosts.filter(h => h.status === '0')
      } else if (task.statusFilter === 'disabled') {
        hosts = hosts.filter(h => h.status === '1')
      }
      templateHostsMap.set(templateId, hosts)
      console.log(`[ReportService] 模板 ${templateId} 找到 ${hosts.length} 台主机`)
    }
  }

  // 3. 获取每个模板选中监控项的数据
  const templateReports: TemplateReportData[] = []
  const allHostidsForStats: string[] = []
  
  for (const config of templateConfigs) {
    const hosts = templateHostsMap.get(config.templateId) || []
    if (hosts.length === 0) continue

    const hostids = hosts.map(h => h.hostid as string)
    allHostidsForStats.push(...hostids)

    // 获取监控项ID - 支持多实例（原型项会有多个发现实例）
    interface HostItemInstance {
      itemid: string
      units: string
      instanceName: string
      lastvalue: unknown
    }
    const hostItemMap = new Map<string, Map<string, HostItemInstance[]>>()
    
    for (const item of config.selectedItems) {
      let searchPattern = item.key

      if (item.isPrototype) {
        const bracketIndex = searchPattern.indexOf('[')
        if (bracketIndex > 0) {
          searchPattern = searchPattern.substring(0, bracketIndex) + '*'
        } else {
          searchPattern = searchPattern + '*'
        }
      } else {
        searchPattern = searchPattern.replace(/\{#[A-Z_]+\}/g, '*')
      }

      console.log(`[ReportService] 搜索监控项: "${item.name}", key="${item.key}", 搜索模式="${searchPattern}", 主机数=${hostids.length}`)

      const keyRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
        hostids,
        output: ['itemid', 'hostid', 'key_', 'units', 'name', 'lastvalue'],
        search: { key_: searchPattern },
        searchWildcardsEnabled: true,
        monitored: true,
        limit: 50000,
      })

      const keyResTyped = keyRes as Record<string, unknown>
      const mergedResults: Record<string, unknown>[] = (keyResTyped.result as Record<string, unknown>[] | undefined) || []
      const seenItemids = new Set(mergedResults.map(r => r.itemid as string))

      // 按名称再搜一次（原型项将宏替换为通配符），用于捕获 key 不一致但名称匹配的实例
      const namePattern = item.isPrototype
        ? item.name.replace(/\s*\{#[A-Z_]+\}/g, '*').replace(/\s+/g, ' ').trim()
        : item.name
      if (namePattern) {
        console.log(`[ReportService] 补充按名称搜索 "${namePattern}"`)
        const nameRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
          hostids,
          output: ['itemid', 'hostid', 'key_', 'units', 'name', 'lastvalue'],
          search: { name: namePattern },
          searchWildcardsEnabled: true,
          monitored: true,
          limit: 50000,
        })
        const nameResTyped = nameRes as Record<string, unknown>
        if (nameResTyped.result) {
          for (const i of nameResTyped.result as Record<string, unknown>[]) {
            if (!seenItemids.has(i.itemid as string)) {
              mergedResults.push(i)
              seenItemids.add(i.itemid as string)
            }
          }
        }
      }

      // 非原型项：按 key 找到的结果少于主机数时，按 key 基址通配再搜并合并（兼容 key 参数不一致，如 vm.memory.util[,pused] / vm.memory.util[]）
      if (!item.isPrototype && mergedResults.length < hostids.length) {
        const bracketIndex = item.key.indexOf('[')
        const keyBase = bracketIndex > 0 ? item.key.substring(0, bracketIndex) : item.key
        if (keyBase && keyBase !== item.key) {
          console.log(`[ReportService] 按 key 找到 ${mergedResults.length} 个，少于主机数 ${hostids.length}，尝试按 key 基址通配 "*${keyBase}*"`)
          const wildcardRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
            hostids,
            output: ['itemid', 'hostid', 'key_', 'units', 'name', 'lastvalue'],
            search: { key_: `*${keyBase}*` },
            searchWildcardsEnabled: true,
            monitored: true,
            limit: 50000,
          })
          const wildcardResTyped = wildcardRes as Record<string, unknown>
          if (wildcardResTyped.result) {
            const cfgNameLower = item.name.toLowerCase()
            for (const i of wildcardResTyped.result as Record<string, unknown>[]) {
              if (seenItemids.has(i.itemid as string)) continue
              // 通配结果要求名称与配置的指标名相关，避免把同类不同义指标（如 total/available）混进来
              const itemNameLower = (i.name as string || '').toLowerCase()
              if (itemNameLower.includes(cfgNameLower) || cfgNameLower.includes(itemNameLower)) {
                mergedResults.push(i)
                seenItemids.add(i.itemid as string)
              }
            }
          }
        }
      }

      // 原型项：按 key 找到的结果少于主机数时，按名称通配再搜并合并（兼容不同主机 key 基址不一致的情况）
      if (item.isPrototype && mergedResults.length < hostids.length) {
        const namePattern = item.name.replace(/\s*\{#[A-Z_]+\}/g, '*').replace(/\s+/g, ' ').trim()
        if (namePattern) {
          console.log(`[ReportService] 按 key 找到 ${mergedResults.length} 个，少于主机数 ${hostids.length}，尝试按原型名称通配 "${namePattern}"`)
          const nameRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
            hostids,
            output: ['itemid', 'hostid', 'key_', 'units', 'name', 'lastvalue'],
            search: { name: namePattern },
            searchWildcardsEnabled: true,
            monitored: true,
            limit: 50000,
          })
          const nameResTyped = nameRes as Record<string, unknown>
          if (nameResTyped.result) {
            for (const i of nameResTyped.result as Record<string, unknown>[]) {
              if (!seenItemids.has(i.itemid as string)) {
                mergedResults.push(i)
                seenItemids.add(i.itemid as string)
              }
            }
          }
        }
      }

      // 非原型项：key 通配后仍不足，再按名称搜索并合并（兼容 key 完全不一致的情况）
      if (!item.isPrototype && mergedResults.length < hostids.length) {
        console.log(`[ReportService] 按 key 找到 ${mergedResults.length} 个，少于主机数 ${hostids.length}，尝试按名称搜索 "${item.name}"`)
        const nameRes = await callZabbix(ds.apiUrl, ds.token, 'item.get', {
          hostids,
          output: ['itemid', 'hostid', 'key_', 'units', 'name', 'lastvalue'],
          search: { name: item.name },
          searchWildcardsEnabled: true,
          monitored: true,
          limit: 50000,
        })
        const nameResTyped = nameRes as Record<string, unknown>
        if (nameResTyped.result) {
          for (const i of nameResTyped.result as Record<string, unknown>[]) {
            if (!seenItemids.has(i.itemid as string)) {
              mergedResults.push(i)
              seenItemids.add(i.itemid as string)
            }
          }
        }
      }

      console.log(`[ReportService] 找到 ${mergedResults.length} 个匹配监控项`)

      if (mergedResults.length > 0) {
        for (const i of mergedResults) {
          const hid = String(i.hostid)
          if (!hostItemMap.has(hid)) {
            hostItemMap.set(hid, new Map())
          }
          if (!hostItemMap.get(hid)!.has(item.name)) {
            hostItemMap.get(hid)!.set(item.name, [])
          }
          const instances = hostItemMap.get(hid)!.get(item.name)!
          // 使用Zabbix监控项名称作为实例名（如 "FS [C:]: 空间利用率"）
          const instanceName = (i.name as string) || (i.key_ as string)
          const existing = instances.find(e => e.instanceName === instanceName)
          if (existing) {
            // 同名实例去重：保留有最新值的记录
            const hasNewValue = i.lastvalue !== undefined && i.lastvalue !== null && i.lastvalue !== ''
            const hasOldValue = existing.lastvalue !== undefined && existing.lastvalue !== null && existing.lastvalue !== ''
            if (hasNewValue && !hasOldValue) {
              existing.itemid = i.itemid as string
              existing.units = (i.units as string) || item.units
              existing.lastvalue = i.lastvalue
            }
            continue
          }
          instances.push({
            itemid: i.itemid as string,
            units: (i.units as string) || item.units,
            instanceName,
            lastvalue: i.lastvalue,
          })
        }
      }
    }

    // 收集所有itemid获取历史数据
    const allItemids: string[] = []
    hostItemMap.forEach((itemMap, hid) => {
      let count = 0
      itemMap.forEach((instances) => {
        count += instances.length
        for (const inst of instances) {
          allItemids.push(inst.itemid)
        }
      })
      const hostName = (hosts.find(h => String(h.hostid) === hid)?.name as string) || hid
      console.log(`[ReportService]   hostid=${hid} (${hostName}) 有 ${count} 个监控项实例`)
    })

    console.log(`[ReportService] 模板 ${config.templateName} 共找到 ${allItemids.length} 个监控项ID，开始获取历史数据...`)
    const statsMap = await getHistoryStats(allItemids, from, to)
    console.log(`[ReportService] 获取到 ${statsMap.size} 个监控项的历史统计数据`)

    // 组装主机数据
    const hostMetrics: HostMetricData[] = []

    for (const host of hosts) {
      const hid = String(host.hostid)
      const itemMap = hostItemMap.get(hid)
      const metrics: HostMetricData['metrics'] = []

      for (const item of config.selectedItems) {
        const instances = itemMap?.get(item.name) || []
        const metricInstances = instances.map(inst => {
          const stats = statsMap.get(inst.itemid)
          const current = inst.lastvalue !== undefined ? parseFloat(String(inst.lastvalue)) : null
          return {
            instanceName: inst.instanceName,
            current: current !== null && !isNaN(current) ? current : null,
            avg: stats?.avg ?? null,
            min: stats?.min ?? null,
            max: stats?.max ?? null,
          }
        })
        metrics.push({
          name: item.name,
          key: item.key,
          units: instances[0]?.units || item.units,
          instances: metricInstances,
        })
      }

      const IFACE_TYPE_MAP: Record<string, string> = { '1': 'Agent', '2': 'SNMP', '3': 'IPMI', '4': 'JMX' }
      const interfaces = (host.interfaces || []) as Record<string, unknown>[]
      const mainIface = interfaces.find((iface: Record<string, unknown>) => iface.main === '1') || interfaces[0]
      const interfaceLabel = mainIface
        ? `${IFACE_TYPE_MAP[mainIface.type as string] || '未知'} ${mainIface.ip || mainIface.dns || '-'}:${mainIface.port || (mainIface.type === '2' ? '161' : '10050')}`
        : '-'

      hostMetrics.push({
        hostid: host.hostid as string,
        name: host.name as string,
        status: host.status as string,
        templateName: config.templateName,
        interface: interfaceLabel,
        metrics,
      })
    }

    console.log(`[ReportService] 模板 ${config.templateName} 组装后 ${hostMetrics.length} 台主机`)
    for (const hm of hostMetrics) {
      const nonEmpty = hm.metrics.filter(m => m.instances.length > 0).length
      console.log(`[ReportService]   - ${hm.name} (${hm.interface}): ${hm.metrics.length} 个指标, ${nonEmpty} 个有数据`)
      for (const m of hm.metrics) {
        if (m.instances.length > 0) {
          console.log(`[ReportService]     ${getMetricDisplayName(m.name, m.key)}: ${m.instances.length} 个实例 - ${m.instances.map(i => `${i.instanceName}=${i.current ?? '-'}`).join(', ')}`)
        }
      }
    }

    // 计算模板级指标汇总
    const summaries: MetricSummary[] = []
    const usageAlerts: UsageAlert[] = []

    // CPU 汇总
    const cpuItem = config.selectedItems.find(si => isCpuMetric(si.name, si.key))
    if (cpuItem) {
      const values: { hostName: string; avg: number; min: number; max: number }[] = []
      for (const host of hostMetrics) {
        const m = host.metrics.find(hm => hm.key === cpuItem.key)
        if (m && m.instances.length > 0) {
          const inst = m.instances[0]
          if (inst.avg !== null && inst.min !== null && inst.max !== null) {
            values.push({ hostName: host.name, avg: inst.avg, min: inst.min, max: inst.max })
          }
        }
      }
      if (values.length > 0) {
        const avg = values.reduce((a, b) => a + b.avg, 0) / values.length
        const min = Math.min(...values.map(v => v.min))
        const max = Math.max(...values.map(v => v.max))
        const maxHost = values.reduce((best, v) => v.avg > best.avg ? v : best, values[0]).hostName
        summaries.push({ metricName: 'CPU使用率', metricKey: cpuItem.key, unit: cpuItem.units, avg, min, max, maxHost })
      }
    }

    // 内存汇总
    const memItem = config.selectedItems.find(si => isMemoryMetric(si.name, si.key))
    if (memItem) {
      const values: { hostName: string; avg: number; min: number; max: number }[] = []
      for (const host of hostMetrics) {
        const m = host.metrics.find(hm => hm.key === memItem.key)
        if (m && m.instances.length > 0) {
          const inst = m.instances[0]
          if (inst.avg !== null && inst.min !== null && inst.max !== null) {
            values.push({ hostName: host.name, avg: inst.avg, min: inst.min, max: inst.max })
          }
        }
      }
      if (values.length > 0) {
        const avg = values.reduce((a, b) => a + b.avg, 0) / values.length
        const min = Math.min(...values.map(v => v.min))
        const max = Math.max(...values.map(v => v.max))
        const maxHost = values.reduce((best, v) => v.avg > best.avg ? v : best, values[0]).hostName
        summaries.push({ metricName: '内存使用率', metricKey: memItem.key, unit: memItem.units, avg, min, max, maxHost })
      }
    }

    // 全量告警收集（支持 CPU/内存/磁盘及自定义规则）
    for (const item of config.selectedItems) {
      for (const host of hostMetrics) {
        const m = host.metrics.find(hm => hm.key === item.key)
        if (!m) continue
        for (const inst of m.instances) {
          if (inst.avg === null) continue
          const hit = findApplicableThreshold(m.name, m.key, thresholds, config.templateId, String(host.hostid))
          if (!hit) continue
          if (inst.avg >= getAlertThresholdByLevels(hit.levels)) {
            usageAlerts.push({
              hostName: host.name,
              hostid: String(host.hostid),
              metricKey: m.key,
              metricName: m.name,
              instanceName: inst.instanceName,
              usage: inst.avg,
              type: hit.name,
            })
          }
        }
      }
    }

    // 添加到模板报告
    templateReports.push({
      templateId: config.templateId,
      templateName: config.templateName,
      summaries,
      usageAlerts,
      hosts: hostMetrics,
    })
  }

  // 5. 统计主机状态
  const uniqueHostids = Array.from(new Set(allHostidsForStats))
  const hostsDetailRes = await callZabbix(ds.apiUrl, ds.token, 'host.get', {
    hostids: uniqueHostids,
    output: ['hostid', 'status'],
    selectInterfaces: ['available'],
  })
  
  let online = 0, offline = 0, disabled = 0
  const hostsDetailResTyped = hostsDetailRes as Record<string, unknown>
  if (hostsDetailResTyped.result) {
    for (const h of hostsDetailResTyped.result as Record<string, unknown>[]) {
      const interfaces = (h.interfaces || []) as Record<string, unknown>[]
      if (h.status === '1') {
        disabled++
      } else if (interfaces.some((i: Record<string, unknown>) => i.available === '1')) {
        online++
      } else {
        offline++
      }
    }
  }

  return {
    title: `${task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false })} 巡检报告`,
    inspectTime: task.lastRunAt || new Date().toLocaleString('zh-CN', { hour12: false }),
    inspectMode: getInspectModeLabel(task),
    hostStats: {
      total: uniqueHostids.length,
      online,
      offline,
      disabled,
    },
    templateReports,
    alerts: { recovered: [], unrecovered: [] },
    thresholds,
  }
}

// 生成HTML报告
export function generateHtmlReport(data: ReportData, thresholds?: ThresholdConfig): string {
  const thresholdConfig = thresholds || getThresholdConfig()

  const getMetricType = (name: string, key: string): 'cpu' | 'mem' | 'disk' | null => {
    if (isCpuMetric(name, key)) return 'cpu'
    if (isMemoryMetric(name, key)) return 'mem'
    if (isDiskMetric(name, key)) return 'disk'
    return null
  }

  const isStandardUsageSingle = (m: { name: string; key: string; instances: { instanceName: string }[] }) =>
    m.instances.length === 1 && ['CPU使用率', '内存使用率', '磁盘使用率'].includes(getMetricDisplayName(m.name, m.key))

  const formatValue = (v: number | null, units: string, name: string = '', key: string = '', color?: string) => {
    if (v === null || v === undefined) return '-'
    const u = (units || '').trim()
    let text = ''
    if (u === '%' || u === '%%') text = v.toFixed(1) + '%'
    else if (u === '°C' || u.toLowerCase().includes('celsius')) text = v.toFixed(1) + '°C'
    else if (isByteUnit(u)) text = formatBytesAdaptive(v, u)
    else if (isBitUnit(u)) text = formatBitsAdaptive(v, u)
    else if (u === 's' || u === 'uptime') {
      const days = Math.floor(v / 86400)
      const hours = Math.floor((v % 86400) / 3600)
      text = `${days}天${hours}小时`
    } else if (!u && (isCpuMetric(name, key) || isMemoryMetric(name, key) || isDiskMetric(name, key))) {
      text = v.toFixed(1) + '%'
    } else {
      text = v.toFixed(2) + (u ? ' ' + u : '')
    }
    if (color && text !== '-') {
      return `<span style="color:${color};font-weight:600">${text}</span>`
    }
    return text
  }

  const cleanName = (n: string) => {
    let result = n.replace(/\s*\{#[A-Z_]+\}/g, '').replace(/^\[\s*\]\s*[:：]\s*/, '').replace(/^[:：]\s*/, '').replace(/\s+/g, ' ').trim()
    // Zabbix 监控项名常见格式 "实例: 指标名"，取冒号后作为指标名
    const colonIndex = result.lastIndexOf(':')
    if (colonIndex > 0) {
      result = result.substring(colonIndex + 1).trim()
    }
    return result
  }

  const cleanInstanceName = (instanceName: string, metricName: string) => {
    const base = cleanName(metricName)
    let result = instanceName.trim()

    // 去掉首尾重复的指标名
    if (base && result.endsWith(base)) {
      result = result.substring(0, result.length - base.length).trim()
      if (result.endsWith(':') || result.endsWith('：')) {
        result = result.substring(0, result.length - 1).trim()
      }
    }
    if (base && result.startsWith(base)) {
      result = result.substring(base.length).trim()
      if (result.startsWith(':') || result.startsWith('：')) {
        result = result.substring(1).trim()
      }
    }

    // Windows 盘符：FS [C:\ Label: Serial Number...] → C:
    const winDriveMatch = result.match(/\[([A-Z]:)\\?/i)
    if (winDriveMatch) return winDriveMatch[1]

    // Linux 挂载点：[/home] → /home
    const linuxPathMatch = result.match(/\[(\/[^,\]]*)/)
    if (linuxPathMatch) return linuxPathMatch[1]

    // 风扇实例：Fan1 / Fan 1 / 风扇Fan1 → Fan1
    const fanMatch = result.match(/(?:风扇\s*)?(Fan\s*\d+)/i)
    if (fanMatch) return fanMatch[1].replace(/\s+/g, '')

    // 网络接口：Interface eth0: Bits received → eth0
    // 链路流量：链路上行流量 / 链路下行流量 保持原样
    const netIfMatch = result.match(/Interface\s+([^\s:\]]+)/i)
    if (netIfMatch) return netIfMatch[1]

    // 去掉残留的括号
    result = result.replace(/^\[(.*)\]$/, '$1').trim()

    return result || instanceName
  }

  const isRedundantInstanceName = (instanceName: string, metricName: string) => {
    const cleaned = cleanInstanceName(instanceName, metricName)
    const base = cleanName(metricName)
    if (!cleaned) return true
    if (cleaned === base) return true
    if (cleaned === instanceName.trim()) return true
    return false
  }

  let tplHtml = ''
  for (const tpl of data.templateReports) {
    // 使用率告警（按类型分组）
    let alertHtml = ''
    const alertGroups = new Map<string, UsageAlert[]>()
    for (const alert of tpl.usageAlerts) {
      if (!alertGroups.has(alert.type)) alertGroups.set(alert.type, [])
      alertGroups.get(alert.type)!.push(alert)
    }
    if (alertGroups.size > 0) {
      const alertSections: string[] = []
      for (const [type, alerts] of alertGroups) {
        const first = alerts[0]
        const threshold = getAlertThreshold(first.metricName, first.metricKey, thresholdConfig, tpl.templateId, first.hostid)
        alertSections.push(`<span class="dat" style="color:#c77800">${type}告警（≥ ${threshold}%）：</span>` +
          alerts.map(a => {
            const color = getThresholdColor(a.metricName, a.metricKey, a.usage, thresholdConfig, tpl.templateId, a.hostid)
            const instLabel = cleanInstanceName(a.instanceName, a.metricName)
            const displayName = getMetricDisplayName(a.metricName, a.metricKey)
            const redundant = !instLabel || instLabel === displayName || instLabel === a.instanceName.trim()
            const labelPart = redundant ? '' : `${instLabel} `
            return `<span class="dai">${a.hostName} ${labelPart}${formatValue(a.usage, '%', a.metricName, '', color)}</span>`
          }).join(''))
      }
      alertHtml = `<div class="da">${alertSections.join('')}</div>`
    }

    // 宽表格：主机名称 | 接口 | 指标1 | 指标2 | ...（多实例指标在同一单元格内堆叠显示）
    interface TableColumn {
      metricKey: string
      metricName: string
      units: string
    }

    const columns: TableColumn[] = []
    const columnKeySet = new Set<string>()

    for (const host of tpl.hosts) {
      for (const m of host.metrics) {
        if (!columnKeySet.has(m.key)) {
          columnKeySet.add(m.key)
          columns.push({
            metricKey: m.key,
            metricName: getMetricDisplayName(m.name, m.key),
            units: m.units,
          })
        }
      }
    }

    const headerRow = '<th>主机名称</th><th>接口</th>' + columns.map(col => `<th>${col.metricName}</th>`).join('')

    let rows = ''
    for (const host of tpl.hosts) {
      rows += `<tr><td>${host.name}</td><td>${host.interface}</td>`
      if (host.metrics.length === 0) {
        rows += `<td colspan="${columns.length || 1}" class="nd" style="text-align:center">未找到已配置指标的监控数据</td></tr>`
        continue
      }
      for (const col of columns) {
        const hostMetric = host.metrics.find(hm => hm.key === col.metricKey)
        if (!hostMetric || hostMetric.instances.length === 0) {
          rows += `<td>-</td>`
        } else {
          const metricType = getMetricType(hostMetric.name, hostMetric.key)
          const singleInstance = hostMetric.instances.length === 1
          const redundantLabel = singleInstance && isRedundantInstanceName(hostMetric.instances[0].instanceName, hostMetric.name)
          // 标准使用率（CPU/内存/磁盘）单实例，或实例标签冗余时，直接显示数值
          if (singleInstance && (isStandardUsageSingle(hostMetric) || metricType === 'cpu' || metricType === 'mem' || metricType === 'disk' || redundantLabel)) {
            const inst = hostMetric.instances[0]
            const color = getThresholdColor(hostMetric.name, hostMetric.key, inst.current, thresholdConfig, tpl.templateId, String(host.hostid))
            rows += `<td>${formatValue(inst.current, col.units, hostMetric.name, hostMetric.key, color)}</td>`
          } else {
            const stacked = hostMetric.instances.map((inst, idx) => {
              const label = cleanInstanceName(inst.instanceName, hostMetric.name)
              const color = getThresholdColor(hostMetric.name, hostMetric.key, inst.current, thresholdConfig, tpl.templateId, String(host.hostid))
              const labelPart = label ? `${label} ` : ''
              return `<div class="sv">${labelPart}${formatValue(inst.current, col.units, hostMetric.name, hostMetric.key, color)}</div>${idx < hostMetric.instances.length - 1 ? '<br>' : ''}`
            }).join('')
            rows += `<td class="stack">${stacked}</td>`
          }
        }
      }
      rows += `</tr>`
    }

    const tplEmptyState = tpl.hosts.length === 0
      ? '<p class="nd" style="text-align:center;padding:40px">未找到该模板下的主机</p>'
      : ''

    const tableHtml = tpl.hosts.length > 0
      ? `<div class="tw"><table><thead><tr>${headerRow}</tr></thead><tbody>${rows}</tbody></table></div>`
      : ''

    tplHtml += `
    <div class="ts">
      <h2>${tpl.templateName}</h2>
      ${alertHtml}
      ${tableHtml}
      ${tplEmptyState}
    </div>`
  }

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>${data.title}</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Microsoft YaHei",sans-serif;background:#fff;color:#333;min-height:100vh}
.pg{width:100%;padding:20px 28px}
.hd{margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid #ddd}
.hd h1{font-size:20px;color:#222;margin-bottom:4px;display:flex;align-items:center;gap:8px}
.hd h1::before{content:'';display:inline-block;width:4px;height:20px;background:#333;border-radius:2px}
.mt{color:#666;font-size:12px;display:flex;gap:18px}
.sts{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:22px}
.st{background:#f5f5f5;border:1px solid #ddd;border-radius:8px;padding:14px;text-align:center}
.st .lb{color:#666;font-size:11px;margin-bottom:3px}
.st .vl{font-size:26px;font-weight:700}
.ts{background:#fff;border:1px solid #ddd;border-radius:8px;padding:16px 20px;margin-bottom:16px}
h2{font-size:15px;color:#222;margin-bottom:12px;padding:6px 10px;background:#f0f0f0;border-radius:4px;border-left:3px solid #333}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:12px;border:1px solid #ddd}
th{background:#f5f5f5;font-weight:600;color:#555;text-align:center;padding:6px 10px;border-bottom:1px solid #ddd;white-space:nowrap;font-size:11px}
td{padding:5px 10px;border-bottom:1px solid #eee;text-align:center;color:#333;font-size:11px;vertical-align:middle}
.stack{display:flex;flex-direction:column;gap:2px;align-items:center}
.sv{display:block;font-size:10px;white-space:nowrap}
.nd{color:#999}
.da{margin-bottom:10px;padding:8px 10px;background:#fff8e6;border:1px solid #ffe0a3;border-radius:6px;font-size:11px}
.dat{color:#c77800;font-weight:600}
.dai{display:inline-block;margin:0 8px 0 0;color:#333}
@media print{body{background:#fff;color:#333}.ts{background:#fff;border:1px solid #ddd}th{background:#f5f5f5;color:#555}td{color:#333}.da{background:#fff8e6;border:1px solid #ffe0a3}}
</style></head><body>
<div class="pg">
  <div class="hd">
    <h1>${data.title}</h1>
    <div class="mt"><span>巡检方式：${data.inspectMode}</span><span>巡检时间：${data.inspectTime}</span></div>
  </div>
  <div class="sts">
    <div class="st"><div class="lb">巡检主机</div><div class="vl" style="color:#00d4ff">${data.hostStats.total}</div></div>
    <div class="st"><div class="lb">在线主机</div><div class="vl" style="color:#00ff88">${data.hostStats.online}</div></div>
    <div class="st"><div class="lb">离线主机</div><div class="vl" style="color:#ff9f43">${data.hostStats.offline}</div></div>
    <div class="st"><div class="lb">停用主机</div><div class="vl" style="color:#8899aa">${data.hostStats.disabled}</div></div>
  </div>
  ${tplHtml}
  ${data.templateReports.length === 0 ? '<p class="nd" style="text-align:center;padding:40px">未配置关键指标，请先在"主机个性化配置"中配置模板的关键监控项</p>' : ''}
</div>
</body></html>`
}

// 单位判断与自适应格式化（字节 / 比特）

const BYTE_UNITS = ['b', 'bytes', 'kb', 'mb', 'gb', 'tb', 'pb']
const BIT_UNITS = ['bps', 'b', 'kbps', 'mbps', 'gbps', 'tbps']

export function isByteUnit(unit: string): boolean {
  return BYTE_UNITS.includes(unit.toLowerCase())
}

export function isBitUnit(unit: string): boolean {
  return BIT_UNITS.includes(unit.toLowerCase())
}

function normalizeByteValue(v: number, unit: string): number {
  switch (unit.toLowerCase()) {
    case 'kb': return v * 1024
    case 'mb': return v * 1024 * 1024
    case 'gb': return v * 1024 * 1024 * 1024
    case 'tb': return v * 1024 * 1024 * 1024 * 1024
    case 'pb': return v * 1024 * 1024 * 1024 * 1024 * 1024
    default: return v
  }
}

function normalizeBitValue(v: number, unit: string): number {
  switch (unit.toLowerCase()) {
    case 'kbps': return v * 1000
    case 'mbps': return v * 1000 * 1000
    case 'gbps': return v * 1000 * 1000 * 1000
    case 'tbps': return v * 1000 * 1000 * 1000 * 1000
    default: return v
  }
}

export function formatBytesAdaptive(v: number, unit: string = 'B'): string {
  const bytes = normalizeByteValue(v, unit)
  const abs = Math.abs(bytes)
  if (abs >= 1024 * 1024 * 1024) return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB'
  return (bytes / 1024 / 1024).toFixed(2) + ' MB'
}

export function formatBitsAdaptive(v: number, unit: string = 'bps'): string {
  const bits = normalizeBitValue(v, unit)
  const abs = Math.abs(bits)
  if (abs >= 1000 * 1000 * 1000) return (bits / 1000 / 1000 / 1000).toFixed(2) + ' Gbps'
  if (abs >= 1000 * 1000) return (bits / 1000 / 1000).toFixed(2) + ' Mbps'
  if (abs >= 1000) return (bits / 1000).toFixed(2) + ' Kbps'
  return bits.toFixed(2) + ' bps'
}
