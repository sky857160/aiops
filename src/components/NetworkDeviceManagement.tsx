import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Search, RefreshCw, Filter, Server, ChevronLeft, ChevronRight, ArrowLeft, Tag, ChevronUp, ChevronDown, Clock, Calendar, Edit2, Monitor } from 'lucide-react'
import NetworkDeviceOverview from './NetworkDeviceOverview'
import PortStatusGrid, { type NetworkPort, AlertBadge } from './PortStatusGrid'
import { formatValueWithUnit, formatUptimeSeconds } from '../utils/formatValue'
import { useThresholdStore } from '../stores/thresholdStore'
import { useUIStore } from '@/stores/uiStore'

interface HostGroup {
  groupid: string
  name: string
}

interface HostOption {
  hostid: string
  name: string
}

interface SensorItem {
  itemid: string
  name: string
  value: string
  units?: string
  raw?: number
}

interface NetworkDeviceHost {
  hostid: string
  name: string
  interface: string
  availability: string
  tags: { tag: string; value?: string }[]
  status: string
  statusLabel: string
  ports: NetworkPort[]
  model?: string
  serial?: string
  cpuValue?: number
  memValue?: number
  uptime?: number
  temps?: SensorItem[]
  fanStatus?: SensorItem[]
}

interface LatestDataItem {
  itemid: string
  hostid: string
  hostName?: string
  name: string
  key_: string
  lastvalue: string
  prevvalue: string
  units: string
  lastclock: number
  change: string
  tags: { tag: string; value?: string }[]
}

const PAGE_SIZE_OPTIONS = [20, 50, 100, 200]

type NDTimeRange = '5m' | '15m' | '30m' | '1h' | 'custom'
type NDRefreshInterval = 30 | 60 | 120 | 300

const ND_TIME_RANGE_OPTIONS: { value: NDTimeRange; label: string }[] = [
  { value: '5m', label: '5分钟' },
  { value: '15m', label: '15分钟' },
  { value: '30m', label: '30分钟' },
  { value: '1h', label: '1小时' },
  { value: 'custom', label: '自定义' },
]

const ND_REFRESH_OPTIONS: { value: NDRefreshInterval; label: string }[] = [
  { value: 30, label: '30秒' },
  { value: 60, label: '1分钟' },
  { value: 120, label: '2分钟' },
  { value: 300, label: '5分钟' },
]

function toDatetimeLocal(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function usePagination<T>(items: T[], defaultPageSize = 50) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const [pageInput, setPageInput] = useState('')

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const start = (page - 1) * pageSize
  const paginated = items.slice(start, start + pageSize)

  const jump = () => {
    const target = parseInt(pageInput, 10)
    if (!isNaN(target)) setPage(Math.max(1, Math.min(totalPages, target)))
  }

  const reset = () => { setPage(1); setPageInput('') }

  return { page, setPage, pageSize, setPageSize, pageInput, setPageInput, totalPages, paginated, jump, reset }
}

function formatLastClock(ts: number): string {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', { hour12: false })
}

function formatPercent(value: number | undefined): string {
  if (value === undefined || isNaN(value)) return '-'
  return `${value.toFixed(1)}%`
}

function sensorTooltip(items: SensorItem[] | undefined): string {
  if (!items || items.length === 0) return ''
  return items.map(i => `${i.name}: ${i.value}${i.units || ''}`).join('\n')
}

function maxTemp(temps: SensorItem[] | undefined): SensorItem | undefined {
  if (!temps || temps.length === 0) return undefined
  return temps.reduce((max, t) => {
    const maxV = parseFloat(max.value)
    const v = parseFloat(t.value)
    return !isNaN(v) && (isNaN(maxV) || v > maxV) ? t : max
  })
}

export default function NetworkDeviceManagement() {
  const [view, setView] = useState<'list' | 'detail'>('list')
  const [detailTab, setDetailTab] = useState<'overview' | 'latest'>('overview')
  const [selectedHost, setSelectedHost] = useState<NetworkDeviceHost | null>(null)

  const getThresholdColor = useThresholdStore(s => s.getThresholdColor)
  const loadThresholds = useThresholdStore(s => s.loadFromServer)
  const thresholdsLoaded = useThresholdStore(s => s.loaded)
  const { setLatestDataHost, setCurrentPage, setPanelPreviewHost } = useUIStore()

  useEffect(() => {
    if (!thresholdsLoaded) loadThresholds()
  }, [thresholdsLoaded, loadThresholds])

  const [filterName, setFilterName] = useState('')
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([])
  const [filterStatus, setFilterStatus] = useState<'any' | 'enabled' | 'disabled'>('any')
  const [appliedFilter, setAppliedFilter] = useState({ name: '', groupIds: [] as string[], status: 'any' as 'any' | 'enabled' | 'disabled' })

  const [groups, setGroups] = useState<HostGroup[]>([])
  const [hosts, setHosts] = useState<NetworkDeviceHost[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const groupDropdownRef = useRef<HTMLDivElement>(null)

  const pagination = usePagination(hosts, 50)

  // latest data state
  const [latestData, setLatestData] = useState<LatestDataItem[]>([])
  const [latestLoading, setLatestLoading] = useState(false)
  const [latestSearch, setLatestSearch] = useState('')
  const [latestTagFilter, setLatestTagFilter] = useState<string | null>(null)
  const [appliedLatestSearch, setAppliedLatestSearch] = useState('')
  const [appliedLatestTag, setAppliedLatestTag] = useState<string | null>(null)
  const [allLatestTags, setAllLatestTags] = useState<string[]>([])
  const latestRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const listRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const ndRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // 最新数据筛选：主机组多选 + 主机多选
  const [latestGroupIds, setLatestGroupIds] = useState<string[]>([])
  const [latestHostIds, setLatestHostIds] = useState<string[]>([])
  const [appliedLatestGroupIds, setAppliedLatestGroupIds] = useState<string[]>([])
  const [appliedLatestHostIds, setAppliedLatestHostIds] = useState<string[]>([])
  const [latestGroupDropdownOpen, setLatestGroupDropdownOpen] = useState(false)
  const [latestHostDropdownOpen, setLatestHostDropdownOpen] = useState(false)
  const latestGroupDropdownRef = useRef<HTMLDivElement>(null)
  const latestHostDropdownRef = useRef<HTMLDivElement>(null)
  // 最新数据可选主机列表（根据已选主机组过滤）
  const [latestHostOptions, setLatestHostOptions] = useState<HostOption[]>([])
  // 最新数据表头排序
  const [latestSortField, setLatestSortField] = useState<'name' | 'lastclock' | 'lastvalue' | null>(null)
  const [latestSortDir, setLatestSortDir] = useState<'asc' | 'desc'>('asc')

  // 网络设备概览：时间/刷新控件状态
  const [ndTimeRange, setNdTimeRange] = useState<NDTimeRange>('5m')
  const [ndCustomStart, setNdCustomStart] = useState('')
  const [ndCustomEnd, setNdCustomEnd] = useState('')
  const [ndRefreshInterval, setNdRefreshInterval] = useState<NDRefreshInterval>(60)
  const [ndRefreshSignal, setNdRefreshSignal] = useState(0)
  const [ndLastRefresh, setNdLastRefresh] = useState<Date>(new Date())

  const ndCustomTimeError = useMemo(() => {
    if (ndTimeRange !== 'custom' || !ndCustomStart || !ndCustomEnd) return ''
    if (new Date(ndCustomStart).getTime() >= new Date(ndCustomEnd).getTime()) {
      return '开始时间必须早于结束时间'
    }
    return ''
  }, [ndTimeRange, ndCustomStart, ndCustomEnd])

  const fillNdCustomTimeRange = useCallback(() => {
    const nowSec = Math.floor(Date.now() / 1000)
    if (!ndCustomEnd && !ndCustomStart) {
      setNdCustomEnd(toDatetimeLocal(nowSec))
      setNdCustomStart(toDatetimeLocal(nowSec - 3600))
    } else if (!ndCustomEnd && ndCustomStart) {
      const startSec = Math.floor(new Date(ndCustomStart).getTime() / 1000)
      if (!isNaN(startSec)) setNdCustomEnd(toDatetimeLocal(startSec + 3600))
    } else if (ndCustomEnd && !ndCustomStart) {
      const endSec = Math.floor(new Date(ndCustomEnd).getTime() / 1000)
      if (!isNaN(endSec)) setNdCustomStart(toDatetimeLocal(endSec - 3600))
    }
  }, [ndCustomStart, ndCustomEnd])

  const handleNdTimeRangeChange = useCallback((v: NDTimeRange) => {
    setNdTimeRange(v)
    if (v === 'custom') {
      fillNdCustomTimeRange()
    }
  }, [fillNdCustomTimeRange])

  // 排序后的最新数据
  const sortedLatestData = useMemo(() => {
    if (!latestSortField) return latestData
    const sorted = [...latestData]
    sorted.sort((a, b) => {
      let cmp = 0
      if (latestSortField === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '', 'zh')
      } else if (latestSortField === 'lastclock') {
        cmp = a.lastclock - b.lastclock
      } else if (latestSortField === 'lastvalue') {
        const av = parseFloat(a.lastvalue)
        const bv = parseFloat(b.lastvalue)
        cmp = (isNaN(av) ? -Infinity : av) - (isNaN(bv) ? -Infinity : bv)
      }
      return latestSortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [latestData, latestSortField, latestSortDir])

  const latestPagination = usePagination(sortedLatestData, 50)

  const fetchGroups = useCallback(async () => {
    try {
      const res = await fetch('/api/network-devices/groups')
      const d = await res.json()
      if (d.success) setGroups(d.data || [])
    } catch { /* ignore */ }
  }, [])

  const fetchHosts = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (appliedFilter.name) params.set('name', appliedFilter.name)
      if (appliedFilter.groupIds.length > 0) appliedFilter.groupIds.forEach(id => params.append('groupIds', id))
      if (appliedFilter.status !== 'any') params.set('status', appliedFilter.status)
      const res = await fetch(`/api/network-devices?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setHosts(d.data || [])
      } else {
        setError(d.error || '获取网络设备失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      if (!options?.silent) setLoading(false)
    }
  }, [appliedFilter])

  // 根据主机组获取可选主机列表
  const fetchLatestHostOptions = useCallback(async (groupIds: string[]) => {
    if (groupIds.length === 0) {
      setLatestHostOptions([])
      return
    }
    try {
      const params = new URLSearchParams()
      groupIds.forEach(id => params.append('groupIds', id))
      const res = await fetch(`/api/hosts?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setLatestHostOptions((d.data || []).map((h: { hostid: string; name: string }) => ({ hostid: h.hostid, name: h.name })))
      }
    } catch { /* ignore */ }
  }, [])

  const fetchLatestData = useCallback(async () => {
    setLatestLoading(true)
    try {
      // 优先使用多主机模式（有主机组或主机选择时）
      if (appliedLatestGroupIds.length > 0 || appliedLatestHostIds.length > 0) {
        const res = await fetch('/api/hosts/latest-data-multi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            groupIds: appliedLatestGroupIds.length > 0 ? appliedLatestGroupIds : undefined,
            hostIds: appliedLatestHostIds.length > 0 ? appliedLatestHostIds : undefined,
            search: appliedLatestSearch || undefined,
            tag: appliedLatestTag || undefined,
          }),
        })
        const d = await res.json()
        setLatestData(d.success ? d.data || [] : [])
      } else if (selectedHost) {
        // 单主机模式（默认：从列表点进来的主机）
        const params = new URLSearchParams()
        if (appliedLatestSearch) params.set('search', appliedLatestSearch)
        if (appliedLatestTag) params.set('tag', appliedLatestTag)
        const res = await fetch(`/api/hosts/${selectedHost.hostid}/latest-data?${params.toString()}`)
        const d = await res.json()
        setLatestData(d.success ? d.data || [] : [])
      } else {
        setLatestData([])
      }
    } catch {
      setLatestData([])
    } finally {
      setLatestLoading(false)
    }
  }, [selectedHost, appliedLatestSearch, appliedLatestTag, appliedLatestGroupIds, appliedLatestHostIds])

  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])

  useEffect(() => {
    fetchHosts()
  }, [fetchHosts])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
      if (latestGroupDropdownRef.current && !latestGroupDropdownRef.current.contains(e.target as Node)) {
        setLatestGroupDropdownOpen(false)
      }
      if (latestHostDropdownRef.current && !latestHostDropdownRef.current.contains(e.target as Node)) {
        setLatestHostDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (latestRefreshTimerRef.current) {
      clearInterval(latestRefreshTimerRef.current)
      latestRefreshTimerRef.current = null
    }
    if (view === 'detail' && detailTab === 'latest' && selectedHost) {
      fetchLatestData()
      // 最新数据 1 分钟自动刷新
      latestRefreshTimerRef.current = setInterval(() => {
        fetchLatestData()
      }, 60000)
    }
    return () => {
      if (latestRefreshTimerRef.current) {
        clearInterval(latestRefreshTimerRef.current)
        latestRefreshTimerRef.current = null
      }
    }
  }, [view, detailTab, selectedHost, fetchLatestData])

  // 从已加载的最新数据中提取标记列表
  useEffect(() => {
    if (latestData.length === 0) return
    const set = new Set<string>()
    latestData.forEach(item => item.tags.forEach(t => set.add(t.value ? `${t.tag}:${t.value}` : t.tag)))
    setAllLatestTags(Array.from(set).slice(0, 30))
  }, [latestData])

  // 网络设备列表 1 分钟自动刷新
  useEffect(() => {
    if (listRefreshTimerRef.current) {
      clearInterval(listRefreshTimerRef.current)
      listRefreshTimerRef.current = null
    }
    if (view === 'list') {
      listRefreshTimerRef.current = setInterval(() => {
        fetchHosts({ silent: true })
      }, 60000)
    }
    return () => {
      if (listRefreshTimerRef.current) {
        clearInterval(listRefreshTimerRef.current)
        listRefreshTimerRef.current = null
      }
    }
  }, [view, fetchHosts])

  // 网络设备详情概览自动刷新
  useEffect(() => {
    if (ndRefreshTimerRef.current) {
      clearInterval(ndRefreshTimerRef.current)
      ndRefreshTimerRef.current = null
    }
    if (view === 'detail' && selectedHost) {
      ndRefreshTimerRef.current = setInterval(() => {
        setNdRefreshSignal(s => s + 1)
        setNdLastRefresh(new Date())
      }, ndRefreshInterval * 1000)
    }
    return () => {
      if (ndRefreshTimerRef.current) {
        clearInterval(ndRefreshTimerRef.current)
        ndRefreshTimerRef.current = null
      }
    }
  }, [view, selectedHost, ndRefreshInterval])

  const handleApply = () => {
    setAppliedFilter({ name: filterName, groupIds: [...selectedGroupIds], status: filterStatus })
    pagination.reset()
  }

  const handleReset = () => {
    setFilterName('')
    setSelectedGroupIds([])
    setFilterStatus('any')
    setAppliedFilter({ name: '', groupIds: [], status: 'any' })
    pagination.reset()
  }

  const handleLatestApply = () => {
    setAppliedLatestSearch(latestSearch)
    setAppliedLatestTag(latestTagFilter)
    setAppliedLatestGroupIds([...latestGroupIds])
    setAppliedLatestHostIds([...latestHostIds])
    latestPagination.reset()
  }

  const handleLatestReset = () => {
    setLatestSearch('')
    setLatestTagFilter(null)
    setAppliedLatestSearch('')
    setAppliedLatestTag(null)
    setLatestGroupIds([])
    setLatestHostIds([])
    setAppliedLatestGroupIds([])
    setAppliedLatestHostIds([])
    setLatestHostOptions([])
    setLatestSortField(null)
    setLatestSortDir('asc')
    latestPagination.reset()
  }

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid])
  }

  // 最新数据筛选：主机组多选切换
  const toggleLatestGroup = (gid: string) => {
    setLatestGroupIds(prev => {
      const next = prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid]
      // 更新可选主机列表
      fetchLatestHostOptions(next)
      // 切换主机组时清空已选主机（避免选了不属于新主机组的主机）
      setLatestHostIds([])
      return next
    })
  }

  // 最新数据筛选：主机多选切换
  const toggleLatestHost = (hid: string) => {
    setLatestHostIds(prev => prev.includes(hid) ? prev.filter(id => id !== hid) : [...prev, hid])
  }

  // 标记点击直接应用（不需要点应用按钮）
  const handleLatestTagClick = (tag: string | null) => {
    setLatestTagFilter(tag)
    setAppliedLatestTag(tag)
    latestPagination.reset()
  }

  // 表头排序切换
  const handleSortToggle = (field: 'name' | 'lastclock' | 'lastvalue') => {
    if (latestSortField === field) {
      setLatestSortDir(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setLatestSortField(field)
      setLatestSortDir('asc')
    }
  }

  const selectedGroupNames = groups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)
  const latestSelectedGroupNames = groups.filter(g => latestGroupIds.includes(g.groupid)).map(g => g.name)
  const latestSelectedHostNames = latestHostOptions.filter(h => latestHostIds.includes(h.hostid)).map(h => h.name)

  const openDetail = (host: NetworkDeviceHost, tab: 'overview' | 'latest' = 'overview') => {
    setSelectedHost(host)
    setDetailTab(tab)
    setLatestSearch('')
    setLatestTagFilter(null)
    setAppliedLatestSearch('')
    setAppliedLatestTag(null)
    setLatestGroupIds([])
    setLatestHostIds([])
    setAppliedLatestGroupIds([])
    setAppliedLatestHostIds([])
    setLatestHostOptions([])
    setLatestSortField(null)
    setLatestSortDir('asc')
    setLatestData([])
    setAllLatestTags([])
    latestPagination.reset()
    setView('detail')
  }

  const backToList = () => {
    setView('list')
    setSelectedHost(null)
  }

  const getAvailabilityColor = (availability: string) => {
    switch (availability) {
      case '可用': return 'text-[var(--text-success)]'
      case '不可用': return 'text-[var(--text-danger)]'
      default: return 'text-[var(--text-secondary)]'
    }
  }

  const Pagination = ({ pagination, totalLabel }: { pagination: ReturnType<typeof usePagination<unknown>>, totalLabel: string }) => (
    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
      <span>{totalLabel}</span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span>每页</span>
          <select
            value={pagination.pageSize}
            onChange={e => { pagination.setPageSize(Number(e.target.value)); pagination.setPage(1) }}
            className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)]"
          >
            {PAGE_SIZE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <span>条</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => pagination.setPage(p => Math.max(1, p - 1))}
            disabled={pagination.page === 1}
            className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="text-[var(--text-primary)]">{pagination.page} / {pagination.totalPages}</span>
          <button
            onClick={() => pagination.setPage(p => Math.min(pagination.totalPages, p + 1))}
            disabled={pagination.page === pagination.totalPages}
            className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span>跳至</span>
          <input
            type="number"
            value={pagination.pageInput}
            onChange={e => pagination.setPageInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') pagination.jump() }}
            placeholder={String(pagination.page)}
            className="w-10 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] text-center"
          />
          <span>页</span>
          <button
            onClick={pagination.jump}
            className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
          >
            GO
          </button>
        </div>
      </div>
    </div>
  )

  // ─── Detail view (overview + latest data) ────────────────────────────
  if (view === 'detail' && selectedHost) {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={backToList} className="text-[var(--accent-color)] hover:underline text-sm">网络设备</button>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="text-[var(--text-primary)] font-medium text-sm" title={selectedHost.name}>{selectedHost.name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
              <Clock size={12} className="text-[var(--text-muted)]" />
              <select
                value={ndTimeRange}
                onChange={e => handleNdTimeRangeChange(e.target.value as NDTimeRange)}
                className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
              >
                {ND_TIME_RANGE_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
              </select>
            </div>
            {ndTimeRange === 'custom' && (
              <>
                <input
                  type="datetime-local"
                  value={ndCustomStart}
                  onChange={e => setNdCustomStart(e.target.value)}
                  className={`bg-[var(--bg-input)] border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none ${ndCustomTimeError ? 'border-[var(--text-danger)]' : 'border-[var(--border-color)]'}`}
                />
                <span className="text-[var(--text-muted)] text-xs">至</span>
                <input
                  type="datetime-local"
                  value={ndCustomEnd}
                  onChange={e => setNdCustomEnd(e.target.value)}
                  className={`bg-[var(--bg-input)] border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none ${ndCustomTimeError ? 'border-[var(--text-danger)]' : 'border-[var(--border-color)]'}`}
                />
                {ndCustomTimeError && (
                  <span className="text-[var(--text-danger)] text-xs whitespace-nowrap">{ndCustomTimeError}</span>
                )}
              </>
            )}
            <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
              <RefreshCw size={12} className="text-[var(--text-muted)]" />
              <select
                value={ndRefreshInterval}
                onChange={e => setNdRefreshInterval(Number(e.target.value) as NDRefreshInterval)}
                className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
              >
                {ND_REFRESH_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
              </select>
            </div>
            <button
              onClick={() => { setNdRefreshSignal(s => s + 1); setNdLastRefresh(new Date()) }}
              disabled={!!ndCustomTimeError}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} />
              刷新
            </button>
            <button
              onClick={() => {
                setPanelPreviewHost(selectedHost.hostid, selectedHost.name)
                setCurrentPage('host-panel-preview')
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors"
            >
              <Edit2 size={12} />
              编辑
            </button>
            <button
              onClick={() => {
                setLatestDataHost(selectedHost.hostid, selectedHost.name)
                setCurrentPage('latest-data')
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors"
            >
              <Monitor size={12} />
              最新数据
            </button>
            <button onClick={backToList} className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] ml-2">
              <ArrowLeft size={12} />
              返回
            </button>
            <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
              <Calendar size={10} />
              上次刷新：{ndLastRefresh.toLocaleTimeString('zh-CN')}
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-4">
          <NetworkDeviceOverview
            hostid={selectedHost.hostid}
            hostName={selectedHost.name}
            hideControls
            externalTimeRange={ndTimeRange}
            externalCustomStart={ndCustomStart}
            externalCustomEnd={ndCustomEnd}
            externalRefreshInterval={ndRefreshInterval}
            onExternalTimeRangeChange={setNdTimeRange}
            onExternalCustomStartChange={setNdCustomStart}
            onExternalCustomEndChange={setNdCustomEnd}
            onExternalRefreshIntervalChange={setNdRefreshInterval}
            refreshSignal={ndRefreshSignal}
          />
        </div>
      </div>
    )
  }

  // ─── List view ─────────────────────────────────────────────────────
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">名称</label>
            <input
              type="text"
              value={filterName}
              onChange={e => setFilterName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleApply() }}
              placeholder="模糊查询"
              className="w-52 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5" ref={groupDropdownRef}>
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机组</label>
            <div className="relative">
              <button
                onClick={() => setGroupDropdownOpen(v => !v)}
                className="flex items-center gap-1.5 min-w-[120px] max-w-[200px] px-2 py-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)]/50"
              >
                <Filter size={12} className="text-[var(--text-muted)]" />
                <span className="truncate">
                  {selectedGroupIds.length === 0 ? '全部' : selectedGroupNames.join(', ')}
                </span>
              </button>
              {groupDropdownOpen && (
                <div className="absolute top-full left-0 mt-1 w-56 max-h-60 overflow-auto bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
                  {groups.map(g => (
                    <label
                      key={g.groupid}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedGroupIds.includes(g.groupid)}
                        onChange={() => toggleGroup(g.groupid)}
                        className="rounded border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--accent-color)] focus:ring-0"
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  ))}
                  {groups.length === 0 && <div className="px-3 py-2 text-xs text-[var(--text-muted)]">暂无主机组</div>}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">状态</label>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as 'any' | 'enabled' | 'disabled')}
              className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
            >
              <option value="any">任何</option>
              <option value="enabled">已启用</option>
              <option value="disabled">停用</option>
            </select>
          </div>

          <button
            onClick={handleApply}
            className="flex items-center gap-1 px-3 py-1 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--text-primary)] text-xs font-semibold hover:opacity-90"
          >
            <Search size={12} />
            应用
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-1 px-3 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] text-xs hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/50"
          >
            <RefreshCw size={12} />
            重设
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto px-4 pt-4">
        {error && <div className="mb-3 px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{error}</div>}
        <div className="space-y-3">
          {loading ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">加载中...</div>
          ) : pagination.paginated.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">未找到网络设备</div>
          ) : (
            pagination.paginated.map(host => (
              <div key={host.hostid} className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-4">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--text-muted)]">主机名</span>
                    <button
                      onClick={() => openDetail(host, 'overview')}
                      className="flex items-center gap-2 group"
                    >
                      <Server size={14} className="text-[var(--text-muted)] shrink-0 group-hover:text-[var(--accent-color)]" />
                      <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-color)] group-hover:underline" title={host.name}>{host.name}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--text-muted)]">接口</span>
                    <span className="text-sm text-[var(--text-secondary)]">{host.interface}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--text-muted)]">可用性</span>
                    <span className={`text-sm font-medium ${getAvailabilityColor(host.availability)}`}>{host.availability}</span>
                  </div>
                  <AlertBadge ports={host.ports} />
                  {host.cpuValue !== undefined && (
                    <div className="flex items-center gap-1" title={`CPU 使用率：${formatPercent(host.cpuValue)}`}>
                      <span className="text-[10px] text-[var(--text-muted)]">CPU</span>
                      <span className="text-xs font-medium" style={{ color: getThresholdColor('CPU使用率', 'cpu', host.cpuValue) }}>{formatPercent(host.cpuValue)}</span>
                    </div>
                  )}
                  {host.memValue !== undefined && (
                    <div className="flex items-center gap-1" title={`内存使用率：${formatPercent(host.memValue)}`}>
                      <span className="text-[10px] text-[var(--text-muted)]">内存</span>
                      <span className="text-xs font-medium" style={{ color: getThresholdColor('内存使用率', 'mem', host.memValue) }}>{formatPercent(host.memValue)}</span>
                    </div>
                  )}
                  {host.fanStatus && host.fanStatus.length > 0 && (
                    <div className="flex items-center gap-1" title={sensorTooltip(host.fanStatus)}>
                      <span className="text-[10px] text-[var(--text-muted)]">风扇</span>
                      <span className="text-xs text-[var(--accent-color)]">{host.fanStatus[0].value}{host.fanStatus[0].units || ''}</span>
                    </div>
                  )}
                  {(() => {
                    const max = maxTemp(host.temps)
                    if (!max) return null
                    const tempValue = parseFloat(max.value)
                    return (
                      <div className="flex items-center gap-1" title={sensorTooltip(host.temps)}>
                        <span className="text-[10px] text-[var(--text-muted)]">温度</span>
                        <span className="text-xs font-medium" style={{ color: getThresholdColor('温度', 'temp', !isNaN(tempValue) ? tempValue : null) }}>{max.value}{max.units || ''}</span>
                      </div>
                    )
                  })()}
                  {host.uptime !== undefined && host.uptime > 0 && (
                    <div className="flex items-center gap-1" title={`运行时间：${formatUptimeSeconds(host.uptime)}`}>
                      <span className="text-[10px] text-[var(--text-muted)]">运行时间</span>
                      <span className="text-xs text-[var(--accent-color)]">{formatUptimeSeconds(host.uptime)}</span>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-2">
                  <div className="text-xs font-medium text-[var(--text-primary)]">端口状态</div>
                  {(host.model || host.serial) && (
                    <div className="flex items-center gap-x-4 text-xs text-[var(--text-muted)]">
                      {host.model && <span>型号：<span className="text-[var(--text-secondary)]">{host.model}</span></span>}
                      {host.serial && <span>序列号：<span className="text-[var(--text-secondary)]">{host.serial}</span></span>}
                    </div>
                  )}
                </div>
                <PortStatusGrid ports={host.ports} />
              </div>
            ))
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <Pagination pagination={pagination} totalLabel={`共 ${hosts.length} 台网络设备`} />
      </div>
    </div>
  )
}
