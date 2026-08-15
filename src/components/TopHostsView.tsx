import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, Server, Monitor } from 'lucide-react'
import type { HostWidgetConfig, ColumnConfig } from './hostConfigTypes'

export interface CellValue {
  value: string | null
  num: number | null
  units: string
  name?: string  // 多监控项时显示名称（如 CPU[0]）
}

export interface DiskInfo { name: string; pused: number }
export interface NetInterfaceInfo { name: string; netIn: number | null; netOut: number | null }

// 统一行数据：既包含前排主机监控项值（values），也包含「所有主机」完整指标（内置字段用）
export interface HostRow {
  hostid: string
  name: string
  status?: string
  interfaces?: { ip: string; dns: string; port: string; available: string }[]
  cpuUtil?: number | null
  memUtil?: number | null
  disks?: DiskInfo[]
  netInterfaces?: NetInterfaceInfo[]
  uptime?: number | null
  values: Record<string, CellValue>
  multiValues?: Record<string, CellValue[]>  // 多监控项列的堆叠值
}

type RemoteHost = Omit<HostRow, 'values' | 'multiValues'>

// 根据阈值列表挑选颜色：取“值 >= 阈值”中阈值最大的那一档；否则用基色
function pickThresholdColor(col: ColumnConfig, num: number | null): string {
  const base = col.color || 'var(--accent-color)'
  if (num === null || !col.thresholds || col.thresholds.length === 0) return base
  const sorted = [...col.thresholds].sort((a, b) => a.value - b.value)
  let color = base
  for (const t of sorted) {
    if (num >= t.value) color = t.color
  }
  return color
}

// 数值格式化（按小数位）
function formatNumber(num: number, decimals: number): string {
  if (Number.isNaN(num)) return '-'
  return num.toFixed(Math.max(0, Math.min(10, decimals ?? 2))).replace(/\.?0+$/, m => (m.includes('.') ? '' : m))
}

// 字节单位换算：B → KB/MB/GB/TB（1024 进制，对齐 Zabbix）
function formatBytes(num: number, decimals: number): string {
  const neg = num < 0
  let v = Math.abs(num)
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  const dec = i === 0 ? 0 : Math.max(0, Math.min(10, decimals ?? 2))
  return (neg ? '-' : '') + v.toFixed(dec).replace(/\.?0+$/, m => (m.includes('.') ? '' : m)) + ' ' + units[i]
}

const BYTE_UNITS = new Set(['b', 'byte', 'bytes'])
const BPS_UNITS = new Set(['bps', 'bit/s', 'bits/s', 'bits'])

// 流量格式化：bps -> Kbps/Mbps/Gbps
function formatBps(num: number, decimals: number): string {
  const neg = num < 0
  let v = Math.abs(num)
  if (v === 0) return '0 bps'
  const units = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']
  let i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  const dec = i === 0 ? 0 : Math.max(0, Math.min(10, decimals ?? 1))
  return (neg ? '-' : '') + v.toFixed(dec).replace(/\.?0+$/, m => (m.includes('.') ? '' : m)) + ' ' + units[i]
}

// 综合数值+单位格式化：字节类单位自动换算，流量单位自动换算，其它单位原样拼接
function formatValue(num: number, units: string, decimals: number): string {
  if (BYTE_UNITS.has((units || '').trim().toLowerCase())) {
    return formatBytes(num, decimals)
  }
  if (BPS_UNITS.has((units || '').trim().toLowerCase())) {
    return formatBps(num, decimals)
  }
  return `${formatNumber(num, decimals)}${units ? ' ' + units : ''}`
}

// 运行时间格式化
function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '-'
  const s = Math.floor(seconds)
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) return `${days}天${hours}小时`
  if (hours > 0) return `${hours}小时${mins}分钟`
  return `${mins}分钟`
}

// 网络速率格式化
function formatSpeed(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-'
  if (value < 1000) return value.toFixed(0) + ' bps'
  if (value < 1000000) return (value / 1000).toFixed(1) + ' Kbps'
  if (value < 1000000000) return (value / 1000000).toFixed(1) + ' Mbps'
  return (value / 1000000000).toFixed(2) + ' Gbps'
}

// 内置使用率柱状图（CPU/内存/磁盘）—— 未配置阈值时用基色，配置阈值后按阈值着色
function BuiltinUsageBar({ value, col }: { value: number | null | undefined; col?: ColumnConfig }) {
  const v = value ?? null
  const pct = v !== null ? Math.min(100, Math.max(0, v)) : 0
  const decimals = col?.decimals ?? 1
  // 有列配置：pickThresholdColor 在无阈值时返回基色，有阈值时按档着色
  const color = col ? pickThresholdColor(col, v) : '#4CAF50'
  return (
    <div className="flex items-center gap-1.5 w-full">
      <div className="flex-1 h-3 bg-[var(--bg-secondary)] rounded overflow-hidden border border-[var(--border-color)]">
        <div className="h-full rounded transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-[10px] font-medium text-[var(--text-primary)] w-10 text-right shrink-0">
        {v !== null ? v.toFixed(decimals) + '%' : '-'}
      </span>
    </div>
  )
}

// 内置字段单元格
export function BuiltinCell({ col, row }: { col: ColumnConfig; row: HostRow }) {
  const key = col.builtinKey
  if (key === 'interface') {
    const iface = row.interfaces?.[0]
    return <span className="text-xs text-[var(--text-secondary)] whitespace-nowrap">{iface ? `${iface.ip || iface.dns || '-'}:${iface.port || '10050'}` : '-'}</span>
  }
  if (key === 'availability') {
    const avail = row.interfaces?.[0]?.available
    if (avail === '1') return <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-success)]/10 text-[var(--text-success)] border border-[var(--border-color)]"><span className="w-1.5 h-1.5 rounded-full bg-[var(--text-success)]" />可用</span>
    if (avail === '2') return <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-danger)]/10 text-[var(--text-danger)] border border-[var(--border-color)]"><span className="w-1.5 h-1.5 rounded-full bg-[var(--text-danger)]" />不可用</span>
    return <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--border-color)]/20 text-[var(--text-muted)] border border-[var(--border-color)]"><span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]" />未知</span>
  }
  if (key === 'status') {
    return row.status === '0'
      ? <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-success)]/10 text-[var(--text-success)]">已启用</span>
      : <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--border-color)]/20 text-[var(--text-secondary)]">停用</span>
  }
  if (key === 'cpu') return <BuiltinUsageBar value={row.cpuUtil} col={col} />
  if (key === 'memory') return <BuiltinUsageBar value={row.memUtil} col={col} />
  if (key === 'disk') {
    if (row.disks && row.disks.length > 0) {
      return (
        <div className="flex flex-col gap-1">
          {row.disks.map((d, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-[10px] text-[var(--text-secondary)] w-10 shrink-0 truncate text-right" title={d.name}>{d.name}</span>
              <div className="flex-1"><BuiltinUsageBar value={d.pused} col={col} /></div>
            </div>
          ))}
        </div>
      )
    }
    return <span className="text-[10px] text-[var(--text-muted)]">-</span>
  }
  if (key === 'network') {
    if (row.netInterfaces && row.netInterfaces.length > 0) {
      return (
        <div className="flex flex-col gap-1 whitespace-nowrap">
          {row.netInterfaces.map((n, i) => (
            <div key={i} className="flex items-center gap-2 text-[10px]">
              <span className="text-[var(--text-secondary)] w-16 shrink-0 truncate text-right" title={n.name}>{n.name}</span>
              <span className="text-[var(--accent-color)]">↑{formatSpeed(n.netOut)}</span>
              <span className="text-[var(--accent-secondary)]">↓{formatSpeed(n.netIn)}</span>
            </div>
          ))}
        </div>
      )
    }
    return <span className="text-[10px] text-[var(--text-muted)]">-</span>
  }
  if (key === 'uptime') return <span className="text-[10px] text-[var(--text-primary)] whitespace-nowrap">{formatUptime(row.uptime)}</span>
  return <span className="text-xs text-[var(--text-muted)]">-</span>
}

// 监控项值 / 文本 / 主机名称 单元格
export function Cell({ col, cell, columnMax, multiCells }: { col: ColumnConfig; cell: CellValue | undefined; columnMax: number; multiCells?: CellValue[] }) {
  if (col.dataSourceType === 'text') {
    return <span className="text-xs text-[var(--text-primary)]">{col.text || '-'}</span>
  }

  // 多监控项堆叠显示
  if (multiCells && multiCells.length > 1) {
    return (
      <div className="flex flex-col gap-1">
        {multiCells.map((c, i) => {
          const num = c?.num ?? null
          const raw = c?.value ?? null
          const units = c?.units ?? ''
          const color = pickThresholdColor(col, num)
          const itemName = c?.name

          if (raw === null || raw === '') {
            return (
              <div key={i} className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                {itemName && <span className="truncate max-w-[80px]" title={itemName}>{itemName}</span>}
                <span>-</span>
              </div>
            )
          }

          const valueText = num !== null ? formatValue(num, units, col.decimals) : raw
          const displayText = itemName ? `${itemName} ${valueText}` : valueText

          if (col.displayType === 'bar' && num !== null) {
            const isPct = units === '%' || units === 'percent'
            const denom = isPct ? 100 : (columnMax > 0 ? columnMax : 1)
            const pct = Math.min(100, Math.max(0, (num / denom) * 100))
            return (
              <div key={i} className="flex items-center gap-1.5 w-full">
                {itemName && <span className="text-[9px] text-[var(--text-secondary)] w-12 shrink-0 truncate text-right" title={itemName}>{itemName}</span>}
                <div className="flex-1 h-2 bg-[var(--bg-secondary)] rounded overflow-hidden border border-[var(--border-color)]">
                  <div className="h-full rounded transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
                </div>
                <span className="text-[9px] font-medium text-[var(--text-primary)] text-right shrink-0 whitespace-nowrap">{valueText}</span>
              </div>
            )
          }

          if (col.displayType === 'indicator') {
            return (
              <span key={i} className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                {itemName && <span className="text-[10px] text-[var(--text-secondary)] truncate max-w-[80px]" title={itemName}>{itemName}</span>}
                <span className="text-[10px] font-medium" style={{ color }}>{valueText}</span>
              </span>
            )
          }

          return (
            <span key={i} className="text-[10px] font-medium block" style={{ color: col.thresholds?.length ? color : 'var(--text-primary)' }}>
              {displayText}
            </span>
          )
        })}
      </div>
    )
  }

  const num = cell?.num ?? null
  const raw = cell?.value ?? null
  const units = cell?.units ?? ''
  const color = pickThresholdColor(col, num)

  if (raw === null || raw === '') {
    return <span className="text-xs text-[var(--text-muted)]">-</span>
  }

  const displayText = num !== null ? formatValue(num, units, col.decimals) : raw

  if (col.displayType === 'bar' && num !== null) {
    const isPct = units === '%' || units === 'percent'
    const denom = isPct ? 100 : (columnMax > 0 ? columnMax : 1)
    const pct = Math.min(100, Math.max(0, (num / denom) * 100))
    return (
      <div className="flex items-center gap-1.5 w-full">
        <div className="flex-1 h-3 bg-[var(--bg-secondary)] rounded overflow-hidden border border-[var(--border-color)]">
          <div className="h-full rounded transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
        <span className="text-[10px] font-medium text-[var(--text-primary)] text-right shrink-0 whitespace-nowrap">{displayText}</span>
      </div>
    )
  }

  if (col.displayType === 'indicator') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span className="text-xs font-medium" style={{ color }}>{displayText}</span>
      </span>
    )
  }

  return <span className="text-xs font-medium" style={{ color: col.thresholds?.length ? color : 'var(--text-primary)' }}>{displayText}</span>
}

interface TopHostsViewProps {
  config: HostWidgetConfig
  onEditConfig?: (hostId?: string) => void
  scrollRef?: React.RefObject<HTMLDivElement>
  embedded?: boolean
  onDataChange?: (rows: HostRow[], config: HostWidgetConfig) => void
  reloadKey?: number
}

export default function TopHostsView({ config, onEditConfig, scrollRef, embedded, onDataChange, reloadKey }: TopHostsViewProps) {
  const [rows, setRows] = useState<HostRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const onDataChangeRef = useRef(onDataChange)
  onDataChangeRef.current = onDataChange
  // 请求ID机制：用于丢弃过期请求结果（修复竞态条件）
  // 每次 fetchData 启动时递增，结果返回时若 ID 不匹配则丢弃，避免慢请求覆盖快请求的数据
  const requestIdRef = useRef(0)

  const columns = config.columns || []
  const hasBuiltin = columns.some(c => c.dataSourceType === 'builtin')
  const hasItemValue = columns.some(c => c.dataSourceType === 'itemValue')

  const fetchData = useCallback(async () => {
    if (columns.length === 0) { setRows([]); return }
    // 递增请求ID，捕获本次请求的ID
    const myRequestId = ++requestIdRef.current
    setLoading(true)
    setError('')
    try {
      if (hasBuiltin) {
        // 内置字段：取「所有主机」完整指标，可选合并监控项值（过滤掉已禁用主机）
        const params = new URLSearchParams()
        ;(config.hostGroupIds || []).forEach(id => params.append('groupIds', id))
        params.append('status', 'enabled')
        const hostRes = await fetch(`/api/hosts?${params.toString()}`).then(r => r.json())
        let items: RemoteHost[] = hostRes.success ? (hostRes.data || []) : []
        if (config.hostIds && config.hostIds.length > 0) {
          items = items.filter(h => config.hostIds.includes(h.hostid))
        }

        // 合并监控项值（若有 itemValue 列）
        const valueByHost: Record<string, Record<string, CellValue>> = {}
        const multiValueByHost: Record<string, Record<string, CellValue[]>> = {}
        if (hasItemValue) {
          // 为每个主机收集需要查询的监控项
          const hostItemRequests = items.map(async (host: RemoteHost) => {
            const hostId = host.hostid
            const expandedColumns = columns
              .filter(c => c.dataSourceType === 'itemValue')
              .flatMap(c => {
                // 优先使用hostItems中该主机的监控项，否则使用默认的
                const hostItemsForCol = c.hostItems?.[hostId]
                const names = hostItemsForCol || (c.itemNames && c.itemNames.length > 0 ? c.itemNames : (c.itemName ? [c.itemName] : []))
                return names.map((name, idx) => ({
                  id: idx === 0 ? c.id : `${c.id}_multi_${idx}`,
                  columnId: c.id,
                  hostId,
                  dataSourceType: c.dataSourceType,
                  data: c.data,
                  itemName: name,
                  text: c.text,
                  itemDisplayName: name,
                }))
              })

            if (expandedColumns.length === 0) return null

            const iv = await fetch('/api/hosts/top-hosts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                hostIds: [hostId],
                columns: expandedColumns.map(c => ({
                  id: c.id, dataSourceType: c.dataSourceType, data: c.data, itemName: c.itemName, text: c.text,
                })),
                orderBy: '', orderDir: 'top', hostLimit: 1,
              }),
            }).then(r => r.json())

            if (iv.success && iv.data && iv.data.length > 0) {
              const r = iv.data[0]
              const mergedValues: Record<string, CellValue> = {}
              const multiItemValues: Record<string, CellValue[]> = {}

              for (const [key, value] of Object.entries(r.values)) {
                const expandedCol = expandedColumns.find(c => c.id === key)
                const cellValue: CellValue = {
                  ...(value as CellValue),
                  name: expandedCol?.itemDisplayName,
                }

                if (key.includes('_multi_')) {
                  const columnId = key.split('_multi_')[0]
                  if (!multiItemValues[columnId]) multiItemValues[columnId] = []
                  multiItemValues[columnId].push(cellValue)
                } else {
                  if (expandedCol) {
                    const columnId = expandedCol.columnId
                    if (expandedColumns.filter(ec => ec.columnId === columnId).length > 1) {
                      if (!multiItemValues[columnId]) multiItemValues[columnId] = []
                      multiItemValues[columnId].push(cellValue)
                    }
                    if (expandedCol.id === columnId) {
                      mergedValues[columnId] = cellValue
                    }
                  } else {
                    mergedValues[key] = cellValue
                  }
                }
              }

              return { hostId, mergedValues, multiItemValues }
            }
            return null
          })

          const results = await Promise.all(hostItemRequests)
          for (const result of results) {
            if (result) {
              valueByHost[result.hostId] = result.mergedValues
              if (Object.keys(result.multiItemValues).length > 0) {
                multiValueByHost[result.hostId] = result.multiItemValues
              }
            }
          }
        }

        const merged: HostRow[] = items.map(h => ({
          hostid: h.hostid,
          name: h.name,
          status: h.status,
          interfaces: h.interfaces,
          cpuUtil: h.cpuUtil,
          memUtil: h.memUtil,
          disks: h.disks,
          netInterfaces: h.netInterfaces,
          uptime: h.uptime,
          values: valueByHost[h.hostid] || {},
          multiValues: multiValueByHost[h.hostid] || undefined,
        }))

        // 客户端排序
        const orderCol = columns.find(c => c.id === config.orderBy)
        if (orderCol) {
          const numOf = (row: HostRow): number | null => {
            if (orderCol.dataSourceType === 'builtin') {
              if (orderCol.builtinKey === 'cpu') return row.cpuUtil ?? null
              if (orderCol.builtinKey === 'memory') return row.memUtil ?? null
              if (orderCol.builtinKey === 'uptime') return row.uptime ?? null
              return null
            }
            if (orderCol.dataSourceType === 'itemValue') return row.values[orderCol.id]?.num ?? null
            return null
          }
          const isNumeric = orderCol.dataSourceType === 'itemValue' ||
            (orderCol.dataSourceType === 'builtin' && ['cpu', 'memory', 'uptime'].includes(orderCol.builtinKey || ''))
          if (isNumeric) {
            merged.sort((a, b) => ((numOf(b) ?? -Infinity) - (numOf(a) ?? -Infinity)))
          } else {
            merged.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
          }
          if (config.orderDir === 'bottom') merged.reverse()
        }

        const limit = Math.max(1, Math.min(Number(config.hostLimit) || 100, 1000))
        const finalRows = merged.slice(0, limit)
        // 丢弃过期请求结果（竞态条件修复）
        if (requestIdRef.current !== myRequestId) return
        setRows(finalRows)
        onDataChangeRef.current?.(finalRows, config)
      } else {
        // 纯监控项值/文本/主机名：走后端 top-hosts（后端排序+限制）
        // 为每个主机收集需要查询的监控项
        const params = new URLSearchParams()
        ;(config.hostGroupIds || []).forEach(id => params.append('groupIds', id))
        params.append('status', 'enabled')
        const hostRes = await fetch(`/api/hosts?${params.toString()}`).then(r => r.json())
        let allHosts: RemoteHost[] = hostRes.success ? (hostRes.data || []) : []
        if (config.hostIds && config.hostIds.length > 0) {
          allHosts = allHosts.filter(h => config.hostIds.includes(h.hostid))
        }

        // 为每个主机构建列请求
        const hostItemRequests = allHosts.map(async (host: RemoteHost) => {
          const hostId = host.hostid
          const expandedColumns = columns
            .filter(c => c.dataSourceType === 'itemValue')
            .flatMap(c => {
              const hostItemsForCol = c.hostItems?.[hostId]
              const names = hostItemsForCol || (c.itemNames && c.itemNames.length > 0 ? c.itemNames : (c.itemName ? [c.itemName] : []))
              return names.map((name, idx) => ({
                id: idx === 0 ? c.id : `${c.id}_multi_${idx}`,
                columnId: c.id,
                hostId,
                dataSourceType: c.dataSourceType,
                data: c.data,
                itemName: name,
                text: c.text,
                itemDisplayName: name,
              }))
            })

          const allColumns = [
            ...columns.filter(c => c.dataSourceType !== 'itemValue'),
            ...expandedColumns,
          ]

          if (expandedColumns.length === 0) return { hostid: hostId, name: host.name, values: {} as Record<string, CellValue> }

          const res = await fetch('/api/hosts/top-hosts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hostIds: [hostId],
              columns: allColumns.map(c => ({
                id: c.id, dataSourceType: c.dataSourceType, data: c.data, itemName: c.itemName, text: c.text,
              })),
              orderBy: config.orderBy,
              orderDir: config.orderDir,
              hostLimit: 1,
            }),
          })
          const d = await res.json()
          if (d.success && d.data && d.data.length > 0) {
            const r = d.data[0]
            const mergedValues: Record<string, CellValue> = {}
            const multiItemValues: Record<string, CellValue[]> = {}

            for (const [key, value] of Object.entries(r.values)) {
              const expandedCol = expandedColumns.find(c => c.id === key)
              const cellValue: CellValue = {
                ...(value as CellValue),
                name: expandedCol?.itemDisplayName,
              }

              if (key.includes('_multi_')) {
                const columnId = key.split('_multi_')[0]
                if (!multiItemValues[columnId]) multiItemValues[columnId] = []
                multiItemValues[columnId].push(cellValue)
              } else {
                if (expandedCol) {
                  const columnId = expandedCol.columnId
                  if (expandedColumns.filter(ec => ec.columnId === columnId).length > 1) {
                    if (!multiItemValues[columnId]) multiItemValues[columnId] = []
                    multiItemValues[columnId].push(cellValue)
                  }
                  if (expandedCol.id === columnId) {
                    mergedValues[columnId] = cellValue
                  }
                } else {
                  mergedValues[key] = cellValue
                }
              }
            }

            const row: HostRow = { ...r, values: mergedValues }
            if (Object.keys(multiItemValues).length > 0) {
              row.multiValues = multiItemValues
            }
            return row
          }
          return { hostid: hostId, name: host.name, values: {} as Record<string, CellValue> }
        })

        const results = await Promise.all(hostItemRequests)
        
        // 排序
        const orderCol = columns.find(c => c.id === config.orderBy)
        if (orderCol) {
          const numOf = (row: HostRow): number | null => {
            if (orderCol.dataSourceType === 'itemValue') return row.values[orderCol.id]?.num ?? null
            return null
          }
          const isNumeric = orderCol.dataSourceType === 'itemValue'
          if (isNumeric) {
            results.sort((a, b) => ((numOf(b) ?? -Infinity) - (numOf(a) ?? -Infinity)))
          } else {
            results.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
          }
          if (config.orderDir === 'bottom') results.reverse()
        }

        const limit = Math.max(1, Math.min(Number(config.hostLimit) || 100, 1000))
        const finalRows = results.slice(0, limit)
        // 丢弃过期请求结果（竞态条件修复）
        if (requestIdRef.current !== myRequestId) return
        setRows(finalRows)
        onDataChangeRef.current?.(finalRows, config)
      }
    } catch (e: unknown) {
      // 丢弃过期请求的错误信息
      if (requestIdRef.current !== myRequestId) return
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      // 仅在最新请求时才重置 loading
      if (requestIdRef.current === myRequestId) {
        setLoading(false)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config])

  useEffect(() => { fetchData() }, [fetchData])

  // 自动刷新
  useEffect(() => {
    const sec = parseInt(config.refreshInterval)
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
    if (!Number.isNaN(sec) && sec > 0) {
      timerRef.current = setInterval(() => fetchData(), sec * 1000)
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [config.refreshInterval, fetchData])

  // 外部手动刷新
  useEffect(() => {
    if (reloadKey !== undefined && reloadKey > 0) {
      fetchData()
    }
  }, [fetchData, reloadKey])

  // 计算每列的最大值（用于非百分比柱状图的相对比例）
  const columnMax: Record<string, number> = {}
  for (const col of columns) {
    if (col.dataSourceType === 'itemValue' && col.displayType === 'bar') {
      let max = 0
      for (const r of rows) {
        const n = r.values[col.id]?.num
        if (n !== null && n !== undefined && n > max) max = n
      }
      columnMax[col.id] = max
    }
  }

  return (
    <div className={`overflow-hidden ${embedded ? 'h-full' : 'rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)]/40'}`}>
      <div ref={scrollRef} className="overflow-x-hidden overflow-y-auto h-full">
        <table className="w-full table-fixed text-sm border-collapse tech-table">
          <thead>
            <tr className="tech-header-row">
              {columns.map((col, idx) => (
                <th
                  key={col.id}
                  className={`tech-header-cell ${idx === 0 ? 'tech-header-cell-first' : ''} ${idx === columns.length - 1 ? 'tech-header-cell-last' : ''}`}
                >
                  {col.name || (col.dataSourceType === 'hostName' ? '主机名称' : col.itemName || '列')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length || 1} className="text-center py-12 text-xs text-[var(--text-muted)]">
                  <RefreshCw size={18} className="animate-spin inline mr-2" /> 加载中...
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={columns.length || 1} className="text-center py-12 text-xs text-red-400">
                  {error}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length || 1} className="text-center py-12 text-xs text-[var(--text-muted)]">
                  <Server size={20} className="inline mr-2 opacity-50" />
                  {columns.length === 0 ? '请先在配置中添加列' : '无匹配主机数据'}
                </td>
              </tr>
            ) : (
              rows.map(row => (
                <tr
                  key={row.hostid}
                  onClick={() => onEditConfig?.(row.hostid)}
                  className={`border-b border-[var(--table-border)] transition-colors ${onEditConfig ? 'cursor-pointer hover:bg-[var(--bg-card)]/50' : 'hover:bg-[var(--bg-card)]/50'}`}
                >
                  {columns.map(col => (
                    <td key={col.id} className="px-2 py-2.5 align-middle text-center">
                      {col.dataSourceType === 'hostName' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-color)]">
                          <Monitor size={13} className="text-[var(--text-muted)] shrink-0" />{row.name}
                        </span>
                      ) : col.dataSourceType === 'builtin' ? (
                        <BuiltinCell col={col} row={row} />
                      ) : (
                        <Cell
                          col={col}
                          cell={row.values[col.id]}
                          columnMax={columnMax[col.id] ?? 0}
                          multiCells={row.multiValues?.[col.id]}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <style>{`
        .tech-table {
          --tech-header-top: #0c5aa0;
          --tech-header-mid: #094178;
          --tech-header-bottom: #052a50;
          --tech-line: rgba(100, 180, 255, 0.35);
          --tech-row-odd: rgba(8, 35, 75, 0.35);
          --tech-row-even: rgba(12, 45, 95, 0.35);
        }
        .tech-header-row {
          background: linear-gradient(180deg, var(--tech-header-top) 0%, var(--tech-header-mid) 60%, var(--tech-header-bottom) 100%);
          box-shadow: inset 0 1px 0 rgba(120, 200, 255, 0.35), 0 3px 10px rgba(0, 0, 0, 0.35);
        }
        .tech-header-cell {
          position: sticky;
          top: 0;
          z-index: 10;
          text-align: center;
          padding: 10px 8px;
          font-size: 12px;
          font-weight: 600;
          color: #ffffff;
          letter-spacing: 0.04em;
          background: linear-gradient(180deg, var(--tech-header-top) 0%, var(--tech-header-mid) 60%, var(--tech-header-bottom) 100%);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tech-header-cell:not(.tech-header-cell-last)::after {
          content: '';
          position: absolute;
          right: 0;
          top: 18%;
          bottom: 18%;
          width: 1px;
          background: var(--tech-line);
          transform: skewX(-15deg);
          transform-origin: center;
          pointer-events: none;
        }
        .tech-header-cell-first {
          padding-left: 14px;
        }
        .tech-header-cell-last {
          padding-right: 14px;
        }
        .tech-table tbody tr {
          background: var(--tech-row-odd);
          border-bottom: 1px solid rgba(60, 130, 210, 0.18);
          transition: background 200ms ease;
        }
        .tech-table tbody tr:nth-child(even) {
          background: var(--tech-row-even);
        }
        .tech-table tbody tr:hover {
          background: rgba(30, 100, 180, 0.22);
        }
      `}</style>
    </div>
  )
}
