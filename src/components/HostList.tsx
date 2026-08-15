import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Filter, RefreshCw, ChevronDown, Check, Server, X, Monitor, ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useThresholdStore } from '@/stores/thresholdStore'
import type { HostWidgetConfig } from './hostConfigTypes'
import { Cell, BuiltinCell, type CellValue, type HostRow } from './TopHostsView'

interface HostGroup {
  groupid: string
  name: string
}

interface DiskInfo {
  name: string
  pused: number
}

interface NetInterfaceInfo {
  name: string
  netIn: number | null
  netOut: number | null
}

interface HostItem {
  hostid: string
  name: string
  host: string
  status: string
  interfaces: { ip: string; dns: string; port: string; available: string }[]
  groups: { groupid: string; name: string }[]
  cpuUtil?: number | null
  memUtil?: number | null
  disks?: DiskInfo[]
  netInterfaces?: NetInterfaceInfo[]
  uptime?: number | null  // seconds
}

// Format uptime seconds to human readable string
function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '-'
  const s = Math.floor(seconds)
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const mins = Math.floor((s % 3600) / 60)
  if (days > 0) {
    return `${days}天${hours}小时`
  }
  if (hours > 0) {
    return `${hours}小时${mins}分钟`
  }
  return `${mins}分钟`
}

function formatSpeed(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-'
  if (value < 1000) return value.toFixed(0) + ' bps'
  if (value < 1000000) return (value / 1000).toFixed(1) + ' Kbps'
  if (value < 1000000000) return (value / 1000000).toFixed(1) + ' Mbps'
  return (value / 1000000000).toFixed(2) + ' Gbps'
}

// Usage bar: 0-100%, percentage shown after bar, color from threshold config
function UsageBar({ value, type }: { value: number | null | undefined; type: 'cpu' | 'mem' | 'disk' }) {
  const getThresholdColor = useThresholdStore(s => s.getThresholdColor)
  const v = value ?? null
  const pct = v !== null ? Math.min(100, Math.max(0, v)) : 0
  const metricName = type === 'cpu' ? 'CPU usage' : type === 'mem' ? 'Memory usage' : 'Disk usage'
  const metricKey = type === 'cpu' ? 'cpu.usage' : type === 'mem' ? 'vm.memory' : 'vfs.fs'
  const color = getThresholdColor(metricName, metricKey, v)
  return (
    <div className="flex items-center gap-1.5 min-w-[180px]">
      <div className="flex-1 h-3 bg-[var(--bg-secondary)] rounded overflow-hidden border border-[var(--border-color)] min-w-[120px]">
        <div className="h-full rounded transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-[10px] font-medium text-[var(--text-primary)] w-10 text-right shrink-0">
        {v !== null ? v.toFixed(1) + '%' : '-'}
      </span>
    </div>
  )
}

export default function HostList({ initialGroupIds, config }: { initialGroupIds?: string[]; config?: HostWidgetConfig } = {}) {
  const hasConfig = Boolean(config && config.columns && config.columns.length > 0)
  const columns = useMemo(() => config?.columns || [], [config?.columns])

  // filter state
  const [filterName, setFilterName] = useState('')
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>(initialGroupIds ?? [])
  const [filterStatus, setFilterStatus] = useState<'any' | 'enabled' | 'disabled'>('any')
  // applied filter (only updates on Apply button)
  const [appliedFilter, setAppliedFilter] = useState({ name: '', groupIds: (initialGroupIds ?? []) as string[], status: 'any' as 'any' | 'enabled' | 'disabled' })

  // data
  const [groups, setGroups] = useState<HostGroup[]>([])
  const [hosts, setHosts] = useState<HostItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // configured columns: item values for visible hosts
  const [hostValues, setHostValues] = useState<Record<string, Record<string, CellValue>>>({})
  const [hostMultiValues, setHostMultiValues] = useState<Record<string, Record<string, CellValue[]>>>({})
  const [valuesLoading, setValuesLoading] = useState(false)

  // group dropdown
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const groupDropdownRef = useRef<HTMLDivElement>(null)

  // auto-refresh
  const [autoRefresh, setAutoRefresh] = useState(true)
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // sorting
  const [sortField, setSortField] = useState<'cpu' | 'mem' | null>(null)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  // pagination
  const [pageSize, setPageSize] = useState(50)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState('')

  const fetchGroups = useCallback(async () => {
    try {
      const res = await fetch('/api/hosts/groups')
      const d = await res.json()
      if (d.success) setGroups(d.data || [])
    } catch { /* ignore */ }
  }, [])

  const fetchHosts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (appliedFilter.name) params.set('name', appliedFilter.name)
      if (appliedFilter.groupIds.length > 0) appliedFilter.groupIds.forEach(id => params.append('groupIds', id))
      if (appliedFilter.status !== 'any') params.set('status', appliedFilter.status)
      const res = await fetch(`/api/hosts?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setHosts(d.data || [])
      } else {
        setError(d.error || '获取主机失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setLoading(false)
    }
  }, [appliedFilter])

  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])

  useEffect(() => {
    fetchHosts()
  }, [fetchHosts])

  // auto-refresh every 30s
  useEffect(() => {
    if (autoRefresh) {
      refreshTimerRef.current = setInterval(() => fetchHosts(), 30000)
    }
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    }
  }, [autoRefresh, fetchHosts])

  // close group dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleApply = () => {
    setAppliedFilter({ name: filterName, groupIds: [...selectedGroupIds], status: filterStatus })
  }

  const handleReset = () => {
    setFilterName('')
    setSelectedGroupIds([])
    setFilterStatus('any')
    setAppliedFilter({ name: '', groupIds: [], status: 'any' })
  }

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid])
  }

  const selectedGroupNames = groups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)

  // Sort toggle handler
  const handleSort = (field: 'cpu' | 'mem') => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortOrder('asc')
    }
  }

  // Get sorted and paginated hosts
  const sortedHosts = useMemo(() => {
    const sorted = [...hosts]
    if (sortField) {
      sorted.sort((a, b) => {
        const aVal = sortField === 'cpu' ? (a.cpuUtil ?? -1) : (a.memUtil ?? -1)
        const bVal = sortField === 'cpu' ? (b.cpuUtil ?? -1) : (b.memUtil ?? -1)
        if (sortOrder === 'asc') return aVal - bVal
        return bVal - aVal
      })
    }
    return sorted
  }, [hosts, sortField, sortOrder])

  const totalPages = Math.ceil(sortedHosts.length / pageSize) || 1
  const startIndex = (currentPage - 1) * pageSize
  const paginatedHosts = useMemo(() => sortedHosts.slice(startIndex, startIndex + pageSize), [sortedHosts, startIndex, pageSize])

  // Reset page when filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [appliedFilter, hosts.length])

  // 配置化列：为当前页主机加载监控项值
  useEffect(() => {
    if (!hasConfig) return
    const itemValueCols = columns.filter(c => c.dataSourceType === 'itemValue')
    if (itemValueCols.length === 0 || paginatedHosts.length === 0) {
      setHostValues({})
      setHostMultiValues({})
      return
    }

    let cancelled = false
    setValuesLoading(true)

    const fetchHostValues = async () => {
      const nextValues: Record<string, Record<string, CellValue>> = {}
      const nextMultiValues: Record<string, Record<string, CellValue[]>> = {}

      await Promise.all(paginatedHosts.map(async (host) => {
        const expandedColumns = itemValueCols.flatMap(c => {
          const hostItemsForCol = c.hostItems?.[host.hostid]
          const names = hostItemsForCol || (c.itemNames && c.itemNames.length > 0 ? c.itemNames : (c.itemName ? [c.itemName] : []))
          return names.map((name, idx) => ({
            id: idx === 0 ? c.id : `${c.id}_multi_${idx}`,
            columnId: c.id,
            dataSourceType: c.dataSourceType,
            data: c.data,
            itemName: name,
            text: c.text,
            itemDisplayName: name,
          }))
        })

        if (expandedColumns.length === 0) return

        try {
          const res = await fetch('/api/hosts/top-hosts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hostIds: [host.hostid],
              columns: expandedColumns.map(c => ({
                id: c.id, dataSourceType: c.dataSourceType, data: c.data, itemName: c.itemName, text: c.text,
              })),
              orderBy: '', orderDir: 'top', hostLimit: 1,
            }),
          })
          const d = await res.json()
          if (!d.success || !d.data || d.data.length === 0) return

          const row = d.data[0]
          const mergedValues: Record<string, CellValue> = {}
          const multiItemValues: Record<string, CellValue[]> = {}

          for (const [key, value] of Object.entries(row.values as Record<string, CellValue>)) {
            const expandedCol = expandedColumns.find(c => c.id === key)
            const cellValue: CellValue = { ...(value as CellValue), name: expandedCol?.itemDisplayName }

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

          nextValues[host.hostid] = mergedValues
          if (Object.keys(multiItemValues).length > 0) {
            nextMultiValues[host.hostid] = multiItemValues
          }
        } catch { /* ignore */ }
      }))

      if (!cancelled) {
        setHostValues(nextValues)
        setHostMultiValues(nextMultiValues)
      }
      setValuesLoading(false)
    }

    fetchHostValues()
    return () => { cancelled = true }
  }, [hasConfig, columns, paginatedHosts])

  // Handle page jump
  const handlePageJump = () => {
    const page = parseInt(pageInput)
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page)
      setPageInput('')
    }
  }

  // 配置化列：将 HostItem 转为 HostRow 供 TopHostsView 的单元格组件使用
  const toHostRow = (h: HostItem): HostRow => ({
    hostid: h.hostid,
    name: h.name,
    status: h.status,
    interfaces: h.interfaces,
    cpuUtil: h.cpuUtil,
    memUtil: h.memUtil,
    disks: h.disks,
    netInterfaces: h.netInterfaces,
    uptime: h.uptime,
    values: hostValues[h.hostid] || {},
    multiValues: hostMultiValues[h.hostid],
  })

  // 配置化列：计算非百分比柱状图的最大值
  const columnMax: Record<string, number> = {}
  for (const col of columns) {
    if (col.dataSourceType === 'itemValue' && col.displayType === 'bar') {
      let max = 0
      for (const h of paginatedHosts) {
        const n = hostValues[h.hostid]?.[col.id]?.num
        if (n !== null && n !== undefined && n > max) max = n
      }
      columnMax[col.id] = max
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Filter bar — fixed at top */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Name */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">名称</label>
            <input
              type="text"
              value={filterName}
              onChange={e => setFilterName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleApply() }}
              placeholder="搜索主机名"
              className="w-44 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] focus:outline-none"
            />
          </div>

          {/* Host group multi-select */}
          <div className="flex items-center gap-1.5 relative" ref={groupDropdownRef}>
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机组</label>
            <button
              onClick={() => setGroupDropdownOpen(v => !v)}
              className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)] transition-colors min-w-[120px]"
            >
              <span className="flex-1 text-left truncate">
                {selectedGroupIds.length === 0 ? '全部' : selectedGroupNames.length <= 1 ? selectedGroupNames[0] : `${selectedGroupIds.length} 个组`}
              </span>
              <ChevronDown size={12} className={`transition-transform ${groupDropdownOpen ? 'rotate-180' : ''}`} />
            </button>
            {groupDropdownOpen && (
              <div className="absolute top-full left-0 mt-1 w-64 max-h-60 overflow-y-auto bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
                {groups.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-[var(--text-muted)]">无主机组</div>
                ) : (
                  groups.map(g => (
                    <button
                      key={g.groupid}
                      onClick={() => toggleGroup(g.groupid)}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${selectedGroupIds.includes(g.groupid) ? 'bg-[var(--accent-color)] border-[var(--accent-color)]' : 'border-[var(--border-color)]'}`}>
                        {selectedGroupIds.includes(g.groupid) && <Check size={10} className="text-[var(--bg-secondary)]" />}
                      </span>
                      <span className="truncate">{g.name}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Status */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">状态</label>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as 'any' | 'enabled' | 'disabled')}
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] focus:outline-none"
            >
              <option value="any">任何</option>
              <option value="enabled">已启用</option>
              <option value="disabled">停用</option>
            </select>
          </div>

          {/* Buttons */}
          <button
            onClick={handleApply}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <Filter size={12} />
            应用
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition-colors"
          >
            <X size={12} />
            重设
          </button>

          {/* Refresh */}
          <div className="ml-auto flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} className="accent-[var(--accent-color)]" />
              自动刷新
            </label>
            <button
              onClick={fetchHosts}
              disabled={loading}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 transition-colors"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              刷新
            </button>
          </div>
        </div>
      </div>

      {/* Host table — scrollable area with sticky header */}
      <div className="flex-1 min-h-0 overflow-auto px-6 pt-0 pb-4">
        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
            {error}
          </div>
        )}

        <div className="rounded-lg border border-[var(--border-color)]">
          {hasConfig ? (
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[var(--bg-card)] border-b border-[var(--table-border)]">
                  {columns.map(col => (
                    <th key={col.id} className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">
                      {col.name || '列'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(loading || valuesLoading) && hosts.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length || 1} className="text-center py-12 text-xs text-[var(--text-muted)]">
                      <RefreshCw size={20} className="animate-spin inline mr-2" />
                      加载中...
                    </td>
                  </tr>
                ) : hosts.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length || 1} className="text-center py-12 text-xs text-[var(--text-muted)]">
                      <Server size={24} className="inline mr-2 opacity-50" />
                      暂无主机数据
                    </td>
                  </tr>
                ) : (
                  paginatedHosts.map(h => (
                    <tr key={h.hostid} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]/50 transition-colors">
                      {columns.map(col => (
                        <td key={col.id} className="px-2 py-2.5 align-middle text-center">
                          {col.dataSourceType === 'hostName' ? (
                            <span className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--accent-color)]">
                              <Monitor size={13} className="text-[var(--text-muted)] shrink-0" />{h.name}
                            </span>
                          ) : col.dataSourceType === 'builtin' ? (
                            <BuiltinCell col={col} row={toHostRow(h)} />
                          ) : (
                            <Cell
                              col={col}
                              cell={hostValues[h.hostid]?.[col.id]}
                              columnMax={columnMax[col.id] ?? 0}
                              multiCells={hostMultiValues[h.hostid]?.[col.id]}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[var(--bg-card)] border-b border-[var(--table-border)]">
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">名称</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">接口</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">可用性</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">状态</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap cursor-pointer hover:text-[var(--accent-color)]" onClick={() => handleSort('cpu')}>
                    CPU使用率
                    {sortField === 'cpu' && (sortOrder === 'asc' ? <ArrowUp size={12} className="inline ml-1" /> : <ArrowDown size={12} className="inline ml-1" />)}
                    {sortField !== 'cpu' && <span className="text-[var(--text-muted)] ml-1">↕</span>}
                  </th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap cursor-pointer hover:text-[var(--accent-color)]" onClick={() => handleSort('mem')}>
                    内存使用率
                    {sortField === 'mem' && (sortOrder === 'asc' ? <ArrowUp size={12} className="inline ml-1" /> : <ArrowDown size={12} className="inline ml-1" />)}
                    {sortField !== 'mem' && <span className="text-[var(--text-muted)] ml-1">↕</span>}
                  </th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">磁盘使用率</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">网络</th>
                  <th className="text-center px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">运行时间</th>
                </tr>
              </thead>
              <tbody>
                {loading && hosts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-xs text-[var(--text-muted)]">
                      <RefreshCw size={20} className="animate-spin inline mr-2" />
                      加载中...
                    </td>
                  </tr>
                ) : hosts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-xs text-[var(--text-muted)]">
                      <Server size={24} className="inline mr-2 opacity-50" />
                      暂无主机数据
                    </td>
                  </tr>
                ) : (
                  paginatedHosts.map(h => {
                    const iface = h.interfaces[0]
                    const avail = iface?.available
                    const isEnabled = h.status === '0'
                    return (
                      <tr key={h.hostid} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]/50 transition-colors">
                        {/* Name */}
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <Monitor size={14} className="text-[var(--text-muted)] shrink-0" />
                            <div>
                              <div className="text-xs font-medium text-[var(--text-primary)]">{h.name}</div>
                              {h.groups.length > 0 && (
                                <div className="text-[10px] text-[var(--text-muted)]">{h.groups.map(g => g.name).join(', ')}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        {/* Interface */}
                        <td className="px-3 py-2.5 text-center text-xs text-[var(--text-secondary)] whitespace-nowrap">
                          {iface ? (
                            <span>{iface.ip || iface.dns || '-'}:{iface.port || '10050'}</span>
                          ) : '-'}
                        </td>
                        {/* Availability */}
                        <td className="px-3 py-2.5 text-center">
                          {avail === '1' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-success)]/10 text-[var(--text-success)] border border-[var(--border-color)]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-success)]" />可用
                            </span>
                          ) : avail === '2' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-danger)]/10 text-[var(--text-danger)] border border-[var(--border-color)]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-danger)]" />不可用
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--border-color)]/20 text-[var(--text-muted)] border border-[var(--border-color)]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]" />未知
                            </span>
                          )}
                        </td>
                        {/* Status */}
                        <td className="px-3 py-2.5 text-center">
                          {isEnabled ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-success)]/10 text-[var(--text-success)]">已启用</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--border-color)]/20 text-[var(--text-secondary)]">停用</span>
                          )}
                        </td>
                        {/* CPU */}
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex justify-center"><UsageBar value={h.cpuUtil} type="cpu" /></div>
                        </td>
                        {/* Memory */}
                        <td className="px-3 py-2.5 text-center">
                          <div className="flex justify-center"><UsageBar value={h.memUtil} type="mem" /></div>
                        </td>
                        {/* Disk — one row per partition */}
                        <td className="px-3 py-2 text-center">
                          {h.disks && h.disks.length > 0 ? (
                            <div className="flex flex-col gap-1 items-center">
                              {h.disks.map((d, i) => (
                                <div key={i} className="flex items-center justify-center gap-2">
                                  <span className="text-[10px] text-[var(--text-secondary)] w-10 shrink-0 truncate text-right" title={d.name}>{d.name}</span>
                                  <div className="flex-1 min-w-[60px]">
                                    <UsageBar value={d.pused} type="disk" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[10px] text-[var(--text-muted)]">-</span>
                          )}
                        </td>
                        {/* Network — one row per NIC */}
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          {h.netInterfaces && h.netInterfaces.length > 0 ? (
                            <div className="flex flex-col gap-1 items-center">
                              {h.netInterfaces.map((n, i) => (
                                <div key={i} className="flex items-center justify-center gap-2 text-[10px]">
                                  <span className="text-[var(--text-secondary)] w-16 shrink-0 truncate text-right" title={n.name}>{n.name}</span>
                                  <span className="text-[var(--accent-color)]">↑{formatSpeed(n.netOut)}</span>
                                  <span className="text-[var(--accent-secondary)]">↓{formatSpeed(n.netIn)}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[10px] text-[var(--text-muted)]">-</span>
                          )}
                        </td>
                        {/* Uptime */}
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <span className="text-[10px] text-[var(--text-primary)]">{formatUptime(h.uptime)}</span>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Summary & Pagination */}
        {hosts.length > 0 && (
          <div className="mt-3 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
            <div className="flex items-center gap-4">
              <span>共 {hosts.length} 台主机</span>
              <span className="text-[var(--text-success)]">已启用: {hosts.filter(h => h.status === '0').length}</span>
              <span className="text-[var(--text-secondary)]">停用: {hosts.filter(h => h.status === '1').length}</span>
              <span className="text-[var(--accent-color)]">可用: {hosts.filter(h => h.interfaces[0]?.available === '1').length}</span>
            </div>
            {/* Pagination controls */}
            <div className="flex items-center gap-3">
              {/* PageSize selector */}
              <div className="flex items-center gap-1.5">
                <span>每页</span>
                <select
                  value={pageSize}
                  onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1) }}
                  className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)]"
                >
                  <option value="20">20</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                  <option value="200">200</option>
                </select>
                <span>条</span>
              </div>
              {/* Page navigation */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-[var(--text-primary)]">
                  {currentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
              {/* Page jump */}
              <div className="flex items-center gap-1.5">
                <span>跳至</span>
                <input
                  type="number"
                  value={pageInput}
                  onChange={e => setPageInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handlePageJump() }}
                  placeholder={String(currentPage)}
                  className="w-10 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] text-center"
                />
                <span>页</span>
                <button
                  onClick={handlePageJump}
                  className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
                >
                  GO
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
