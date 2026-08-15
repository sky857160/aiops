import db from '../db.js'

export interface MetricKeyConfig {
  id: string
  keyPattern: string
  description: string
}

export interface MetricConfig {
  id: string
  name: string
  metric_type: string
  match_keys: string[]
  exclude_keys: string[]
  description: string
  sort_order: number
}

interface MetricConfigRow {
  id: string
  name: string
  metric_type: string
  match_keys: string
  exclude_keys: string
  description: string
  sort_order: number
}

// 默认指标配置（仅在新数据库无数据时使用）
const defaultMetricConfigs: MetricConfig[] = [
  {
    id: 'metric-cpu', name: 'CPU 使用率', metric_type: 'cpu',
    match_keys: ['*system.cpu.util*', '*cpu.util*'], exclude_keys: [],
    description: 'CPU 利用率指标', sort_order: 1,
  },
  {
    id: 'metric-mem', name: '内存使用率', metric_type: 'mem',
    match_keys: ['*vm.memory.util*', '*vm.memory.pused*', '*memory.pused*'], exclude_keys: [],
    description: '内存使用百分比', sort_order: 2,
  },
  {
    id: 'metric-disk', name: '磁盘使用率', metric_type: 'disk',
    match_keys: ['*vfs.fs.size[*pused*', '*vfs.fs.dependent.size*', '*wmi.os.disk*', '*vfs.fs.pused*', 'diskLoad', '*StorageUseRate*'], exclude_keys: [],
    description: '磁盘使用百分比', sort_order: 3,
  },
  {
    id: 'metric-temp', name: '设备温度', metric_type: 'temp',
    match_keys: ['*temp*', '*temperature*', '*传感器.温度*'], exclude_keys: [],
    description: '温度传感器指标', sort_order: 4,
  },
  {
    id: 'metric-net', name: '网络接口', metric_type: 'net',
    match_keys: ['*net.if*', '*ifHC*'], exclude_keys: [],
    description: '网络接口监控项', sort_order: 5,
  },
  {
    id: 'metric-uptime', name: '运行时间', metric_type: 'uptime',
    match_keys: ['*system.uptime*', '*host.uptime*', '*sysUpTime*'], exclude_keys: [],
    description: '系统/设备运行时间', sort_order: 6,
  },
  {
    id: 'metric-send', name: '发送速率', metric_type: 'send',
    match_keys: ['发送速率', '发送', '每秒发送', 'outgoing', 'sent'], exclude_keys: [],
    description: '端口发送方向流量名称匹配', sort_order: 7,
  },
  {
    id: 'metric-recv', name: '接收速率', metric_type: 'recv',
    match_keys: ['接收速率', '接收', '每秒接收', 'incoming', 'received'], exclude_keys: [],
    description: '端口接收方向流量名称匹配', sort_order: 8,
  },
  {
    id: 'metric-send-drops', name: '发送丢包数', metric_type: 'sendDrops',
    match_keys: ['*ifOutDiscards*', '*OutDiscards*', '*out*discards*'], exclude_keys: [],
    description: '端口发送方向丢包数键值匹配', sort_order: 16,
  },
  {
    id: 'metric-send-errors', name: '发送错误包数', metric_type: 'sendErrors',
    match_keys: ['*ifOutErrors*', '*OutErrors*', '*out*errors*'], exclude_keys: [],
    description: '端口发送方向错误包数键值匹配', sort_order: 17,
  },
  {
    id: 'metric-recv-drops', name: '接收丢包数', metric_type: 'recvDrops',
    match_keys: ['*ifInDiscards*', '*InDiscards*', '*in*discards*'], exclude_keys: [],
    description: '端口接收方向丢包数键值匹配', sort_order: 18,
  },
  {
    id: 'metric-recv-errors', name: '接收错误包数', metric_type: 'recvErrors',
    match_keys: ['*ifInErrors*', '*InErrors*', '*in*errors*'], exclude_keys: [],
    description: '端口接收方向错误包数键值匹配', sort_order: 19,
  },
  {
    id: 'metric-bandwidth', name: '接口带宽', metric_type: 'bandwidth',
    match_keys: ['Interface speed', '接口速度', '带宽', 'ifSpeed', 'ifHighSpeed', '*ifSpeed*', '*ifHighSpeed*'], exclude_keys: [],
    description: '接口带宽/速度', sort_order: 9,
  },
  {
    id: 'metric-port-status', name: '端口状态', metric_type: 'portStatus',
    match_keys: ['接口状态', 'Operational status', 'Interface status', 'operstatus', '状态', '*net.if.status*ifOperStatus*'], exclude_keys: ['*vlan*'],
    description: '网络端口运行状态', sort_order: 10,
  },
  {
    id: 'metric-port-alias', name: '端口别名', metric_type: 'portAlias',
    match_keys: ['*ifAlias*', '*Alias*', '*接口别名*', '*端口别名*', '*ifDescr*'], exclude_keys: [],
    description: '端口别名/描述', sort_order: 10,
  },
  {
    id: 'metric-model', name: '设备型号', metric_type: 'model',
    match_keys: ['*sysDescr*', '*model*', '*Model*', '*entPhysicalModelName*', '*hwEntityModelName*'], exclude_keys: [],
    description: '网络设备型号', sort_order: 14,
  },
  {
    id: 'metric-serial', name: '序列号', metric_type: 'serial',
    match_keys: ['*serial*', '*Serial*', '*entPhysicalSerialNum*', '*hwEntitySerialNum*', '*sysObjectID*'], exclude_keys: [],
    description: '网络设备序列号', sort_order: 15,
  },
]

function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string')
  } catch {
    // ignore
  }
  return []
}

function rowToConfig(row: MetricConfigRow): MetricConfig {
  return {
    id: row.id,
    name: row.name,
    metric_type: row.metric_type,
    match_keys: parseJsonArray(row.match_keys),
    exclude_keys: parseJsonArray(row.exclude_keys),
    description: row.description || '',
    sort_order: row.sort_order,
  }
}

// 指标配置很少变动，短时缓存避免在高频调用（如端口遍历）中重复查库
let metricConfigCache: { data: MetricConfig[]; expiresAt: number } | null = null
const METRIC_CONFIG_CACHE_TTL = 5_000

export function invalidateMetricConfigCache(): void {
  metricConfigCache = null
}

export function getMetricConfigs(): MetricConfig[] {
  const now = Date.now()
  if (metricConfigCache && metricConfigCache.expiresAt > now) {
    return metricConfigCache.data
  }
  try {
    const rows = db.prepare(`
      SELECT id, name, metric_type, match_keys, exclude_keys, description, sort_order
      FROM metric_config
      ORDER BY sort_order ASC, created_at ASC
    `).all() as MetricConfigRow[]

    const data = rows.length === 0 ? defaultMetricConfigs : rows.map(rowToConfig)
    metricConfigCache = { data, expiresAt: now + METRIC_CONFIG_CACHE_TTL }
    return data
  } catch {
    return defaultMetricConfigs
  }
}

export function getMetricConfigByType(type: string): MetricConfig | undefined {
  return getMetricConfigs().find(c => c.metric_type === type)
}

export function getMatchKeys(type: string): string[] {
  return getMetricConfigByType(type)?.match_keys || []
}

export function getExcludeKeys(type: string): string[] {
  return getMetricConfigByType(type)?.exclude_keys || []
}

// 兼容旧接口：按类型返回匹配键值模式列表
export function getKeyPatterns(type: 'cpu' | 'mem' | 'disk' | 'temp' | 'net' | 'uptime' | 'model' | 'serial'): string[] {
  return getMatchKeys(type)
}

export function getAllKeyPatterns(): Record<string, string[]> {
  const configs = getMetricConfigs()
  const result: Record<string, string[]> = {}
  for (const config of configs) {
    result[config.metric_type] = config.match_keys
  }
  return result
}

// 兼容旧接口：按类型返回指标名称模式列表（按 ; 拆分）
export function getMetricNamePatterns(type: string): string[] {
  return getMatchKeys(type)
}

// 兼容旧接口：返回所有指标名称配置（拼接为 ; 分隔字符串）
export function getMetricNames(): Record<string, string> {
  const configs = getMetricConfigs()
  const result: Record<string, string> = {}
  for (const config of configs) {
    result[config.metric_type] = config.match_keys.join(';')
  }
  return result
}

// 兼容旧接口：返回所有键值配置（保留旧结构）
export function getMetricKeys(): Record<string, MetricKeyConfig[]> {
  const configs = getMetricConfigs()
  const result: Record<string, MetricKeyConfig[]> = {}
  for (const config of configs) {
    result[config.metric_type] = config.match_keys.map((pattern, idx) => ({
      id: `${config.id}-${idx}`,
      keyPattern: pattern,
      description: config.description,
    }))
  }
  return result
}
