const BITRATE_UNITS = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']
const BITRATE_FACTORS: Record<string, number> = { bps: 1, Kbps: 1000, Mbps: 1000000, Gbps: 1000000000, Tbps: 1000000000000 }

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
const BYTE_FACTORS: Record<string, number> = { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776, PB: 1125899906842624 }

export function formatBitrate(bps: number): string {
  let value = Math.abs(bps)
  let idx = 0
  while (value >= 1000 && idx < BITRATE_UNITS.length - 1) {
    value /= 1000
    idx++
  }
  return `${value.toFixed(2)} ${BITRATE_UNITS[idx]}`
}

export function formatBytes(bytes: number): string {
  let value = Math.abs(bytes)
  let idx = 0
  while (value >= 1024 && idx < BYTE_UNITS.length - 1) {
    value /= 1024
    idx++
  }
  return `${value.toFixed(2)} ${BYTE_UNITS[idx]}`
}

// 将流量/字节值转换为基准单位（bps 或 B），返回数值
export function convertToBaseUnit(value: number, originalUnit: string): number {
  const normalized = normalizeUnit(originalUnit)
  if (BITRATE_FACTORS[normalized] !== undefined) {
    return value * BITRATE_FACTORS[normalized]
  }
  if (BYTE_FACTORS[normalized] !== undefined) {
    return value * BYTE_FACTORS[normalized]
  }
  return value
}

// 将基准单位值转换为目标单位，返回数值
export function convertUnit(value: number, originalUnit: string, targetUnit: string): number {
  if (!originalUnit || !targetUnit) return value
  const normalizedOriginal = normalizeUnit(originalUnit)
  const normalizedTarget = normalizeUnit(targetUnit)
  if (normalizedOriginal === normalizedTarget) return value
  const base = convertToBaseUnit(value, normalizedOriginal)
  if (BITRATE_FACTORS[normalizedTarget] !== undefined) {
    return base / BITRATE_FACTORS[normalizedTarget]
  }
  if (BYTE_FACTORS[normalizedTarget] !== undefined) {
    return base / BYTE_FACTORS[normalizedTarget]
  }
  return base
}

// 根据基准单位值确定最佳显示单位
export function findBestUnitFromBase(baseValue: number, unitType: 'bps' | 'B' | 'other'): string {
  if (unitType === 'bps') {
    if (baseValue >= BITRATE_FACTORS.Gbps) return 'Gbps'
    if (baseValue >= BITRATE_FACTORS.Mbps) return 'Mbps'
    if (baseValue >= BITRATE_FACTORS.Kbps) return 'Kbps'
    return 'bps'
  }
  if (unitType === 'B') {
    if (baseValue >= BYTE_FACTORS.GB) return 'GB'
    if (baseValue >= BYTE_FACTORS.MB) return 'MB'
    if (baseValue >= BYTE_FACTORS.KB) return 'KB'
    return 'B'
  }
  return ''
}

// 判断单位类型
export function getUnitType(unit: string): 'bps' | 'B' | 'other' {
  const normalized = normalizeUnit(unit)
  if (BITRATE_FACTORS[normalized] !== undefined) return 'bps'
  if (BYTE_FACTORS[normalized] !== undefined) return 'B'
  return 'other'
}

function normalizeUnit(unit: string): string {
  const u = (unit || '').toString().trim()
  if (!u) return ''
  const lower = u.toLowerCase()
  if (lower === 'bit/s' || lower === 'bits/s' || lower === 'bit' || lower === 'bits') return 'bps'
  if (lower === 'byte' || lower === 'bytes') return 'B'
  // 尝试直接匹配
  if (BITRATE_FACTORS[u] !== undefined) return u
  if (BYTE_FACTORS[u] !== undefined) return u
  return u
}

export function formatUptimeSeconds(seconds: number): string {
  const s = Math.floor(Math.max(0, seconds))
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) return `${days}天${hours}小时${mins}分钟`
  if (hours > 0) return `${hours}小时${mins}分钟`
  return `${mins}分钟`
}

export function formatValueWithUnit(value: string | number | undefined | null, units: string | undefined | null): string {
  if (value === undefined || value === null || value === '') return '-'

  const str = typeof value === 'string' ? value.trim() : String(value)
  const num = typeof value === 'string' ? parseFloat(value) : value
  if (isNaN(num)) return String(value)

  // 检测值是否为纯数字（含科学计数法），避免 IP 地址 "192.168.40.25" 被 parseFloat 截断为 "192.168"
  if (typeof value === 'string' && !/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(str)) {
    // 非纯数字字符串（如 IP 地址、MAC 地址等），直接返回原始值
    return units ? `${str} ${units}` : str
  }

  const u = (units || '').toLowerCase().trim()

  if (u === 'uptime' || u === 's' || u === 'sec' || u === 'seconds' || u.includes('uptime')) {
    return formatUptimeSeconds(num)
  }

  if (u === 'bps' || u === 'bit/s' || u === 'bits/s' || u === 'bit' || u === 'bits') {
    return formatBitrate(num)
  }

  if (u === 'b' || u === 'byte' || u === 'bytes') {
    return formatBytes(num)
  }

  if (u === '%' || u === 'percent' || u === 'percentage') {
    return `${num.toFixed(2)}%`
  }

  if (units) {
    return `${num} ${units}`
  }
  return String(num)
}

export function formatNumber(value: number | string | undefined | null, digits = 2): string {
  if (value === undefined || value === null || value === '') return '-'
  const num = typeof value === 'string' ? parseFloat(value) : value
  if (isNaN(num)) return String(value)
  return num.toFixed(digits)
}
