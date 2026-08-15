import { useState, useEffect, useRef, useCallback, useMemo, forwardRef } from 'react'
import { Search, RefreshCw, Filter, Server, Tag, ChevronUp, ChevronDown, X, LineChart, History, Clock, ChevronRight } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'
import { formatValueWithUnit } from '@/utils/formatValue'
import { getCssVar, hexToRgba } from './NetworkDeviceOverview'
import ItemHistoryPage, { type HistoryView } from './ItemHistoryPage'

// ─── 类型定义 ─────────────────────────────────────────────────────
interface HostGroup {
  groupid: string
  name: string
}

interface HostOption {
  hostid: string
  name: string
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
  value_type: string
  lastclock: number
  change: string
  tags: { tag: string; value?: string }[]
}

interface ItemDetail {
  item: {
    itemid: string
    name: string
    key_: string
    value_type: string
    type: string
    delay: string
    history: string
    trends: string
    units: string
    status: string
    state: string
    error: string
    lastvalue: string
    lastclock: string
    prevvalue: string
    description: string
  }
  host: {
    hostid: string
    name: string
    host: string
    status: string
    available: string
    interface?: {
      ip: string
      port: string
      type: string
    }
  }
  triggers: Array<{
    triggerid: string
    description: string
    expression: string
    status: string
    value: string
    priority: string
    comments: string
  }>
}

// ─── usePagination hook ──────────────────────────────────────────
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

// ─── formatLastClock ─────────────────────────────────────────────
function formatLastClock(ts: number): string {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', { hour12: false })
}

// ─── 状态标签工具 ────────────────────────────────────────────────
function hostStatusLabel(status: string): string {
  return status === '0' ? '已启用' : '停用'
}
function hostAvailableLabel(available: string): string {
  switch (available) {
    case '1': return '可用'
    case '2': return '不可用'
    default: return '未知'
  }
}
function itemStatusLabel(status: string): string {
  return status === '0' ? '已启用' : '停用'
}
function itemStateLabel(state: string): string {
  return state === '0' ? '正常' : '不支持'
}
function triggerStatusLabel(status: string): string {
  return status === '0' ? '已启用' : '停用'
}
function triggerValueLabel(value: string): string {
  return value === '1' ? '问题' : 'OK'
}

// ─── 标签映射 ────────────────────────────────────────────────────
const VALUE_TYPE_LABELS: Record<string, string> = {
  '0': '数字(浮点)', '1': '字符串', '2': '日志', '3': '数字(整数)', '4': '文本'
}

// 判断是否为数值类型（浮点或整数），数值类型显示图形，其他显示历史记录
function isNumericType(valueType: string): boolean {
  return valueType === '0' || valueType === '3'
}

const ITEM_TYPE_LABELS: Record<string, string> = {
  '0': 'Zabbix客户端', '2': 'Zabbix采集器', '3': '简单检查', '5': '内部检测', '7': 'Zabbix代理(主动)', '10': '外部检查', '11': '数据库监控', '12': 'IPMI客户端', '13': 'SSH客户端', '14': 'TELNET客户端', '15': '计算', '16': 'JMX代理', '17': 'SNMP陷阱', '18': '依赖项', '19': 'HTTP代理', '20': 'SNMP代理', '21': '脚本'
}

const PRIORITY_LABELS: Record<string, { label: string; color: string }> = {
  '0': { label: '未分类', color: '#8899aa' },
  '1': { label: '信息', color: '#00d4ff' },
  '2': { label: '警告', color: '#ffcd3c' },
  '3': { label: '一般严重', color: '#ff9f43' },
  '4': { label: '严重', color: '#ff6b6b' },
  '5': { label: '灾难', color: '#ff3d3d' }
}

const PAGE_SIZE_OPTIONS = [20, 50, 100, 200]

// ─── 主组件 ──────────────────────────────────────────────────────
export default function LatestDataPage() {
  const { latestDataHostId: preselectedHostId, latestDataHostName: preselectedHostName } = useUIStore()

  // 主机组 / 主机选项
  const [groups, setGroups] = useState<HostGroup[]>([])
  const [hostOptions, setHostOptions] = useState<HostOption[]>([])

  // 筛选条件（编辑中）
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([])
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>([])
  const [searchText, setSearchText] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)

  // 已应用筛选条件
  const [appliedGroupIds, setAppliedGroupIds] = useState<string[]>([])
  const [appliedHostIds, setAppliedHostIds] = useState<string[]>([])
  const [appliedSearch, setAppliedSearch] = useState('')
  const [appliedTag, setAppliedTag] = useState<string | null>(null)

  // 数据
  const [latestData, setLatestData] = useState<LatestDataItem[]>([])
  const [loading, setLoading] = useState(false)
  const [allTags, setAllTags] = useState<string[]>([])
  const [hasLoaded, setHasLoaded] = useState(false)

  // 排序
  const [sortField, setSortField] = useState<'name' | 'lastclock' | 'lastvalue' | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  // 选择弹窗开关
  const [groupSelectOpen, setGroupSelectOpen] = useState(false)
  const [hostSelectOpen, setHostSelectOpen] = useState(false)

  // 弹窗/页面状态
  const [historyItem, setHistoryItem] = useState<LatestDataItem | null>(null)
  const [historyView, setHistoryView] = useState<HistoryView>('graph')
  const [detailItem, setDetailItem] = useState<LatestDataItem | null>(null)
  const [detailInitialTab, setDetailInitialTab] = useState<'value' | 'item' | 'trigger'>('value')

  // 名称右键/点击上下文菜单
  const [contextMenu, setContextMenu] = useState<{ item: LatestDataItem; x: number; y: number } | null>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)

  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // ─── 数据获取 ──────────────────────────────────────────────────
  const fetchGroups = useCallback(async () => {
    try {
      const res = await fetch('/api/hosts/groups')
      const d = await res.json()
      if (d.success) setGroups(d.data || [])
    } catch { /* ignore */ }
  }, [])

  const fetchHostOptions = useCallback(async (groupIds: string[]) => {
    if (groupIds.length === 0) {
      setHostOptions([])
      return
    }
    try {
      const params = new URLSearchParams()
      groupIds.forEach(id => params.append('groupIds', id))
      const res = await fetch(`/api/hosts?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setHostOptions((d.data || []).map((h: { hostid: string; name: string }) => ({ hostid: h.hostid, name: h.name })))
      }
    } catch { /* ignore */ }
  }, [])

  const fetchLatestData = useCallback(async () => {
    // 首次加载才显示加载中，刷新时保持现有数据
    if (!hasLoaded) setLoading(true)
    try {
      if (appliedGroupIds.length > 0 || appliedHostIds.length > 0) {
        // 多主机模式（不发送 tag，改为前端过滤以保持所有标记可见）
        const res = await fetch('/api/hosts/latest-data-multi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            groupIds: appliedGroupIds.length > 0 ? appliedGroupIds : undefined,
            hostIds: appliedHostIds.length > 0 ? appliedHostIds : undefined,
            search: appliedSearch || undefined,
          }),
        })
        const d = await res.json()
        setLatestData(d.success ? d.data || [] : [])
      } else if (preselectedHostId) {
        // 预选主机单主机模式（不发送 tag）
        const params = new URLSearchParams()
        if (appliedSearch) params.set('search', appliedSearch)
        const res = await fetch(`/api/hosts/${preselectedHostId}/latest-data?${params.toString()}`)
        const d = await res.json()
        setLatestData(d.success ? d.data || [] : [])
      } else {
        setLatestData([])
      }
    } catch {
      setLatestData([])
    } finally {
      setLoading(false)
      setHasLoaded(true)
    }
  }, [preselectedHostId, appliedSearch, appliedGroupIds, appliedHostIds, hasLoaded])

  // ─── 副作用 ────────────────────────────────────────────────────
  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])

  // 加载最新数据 + 1分钟自动刷新
  useEffect(() => {
    fetchLatestData()
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    refreshTimerRef.current = setInterval(() => {
      fetchLatestData()
    }, 60000)
    return () => {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current)
        refreshTimerRef.current = null
      }
    }
  }, [fetchLatestData])

  // 点击外部关闭弹窗由 modal 背景处理，无需监听

  // 从已加载数据中提取标记列表
  useEffect(() => {
    if (latestData.length === 0) {
      setAllTags([])
      return
    }
    const set = new Set<string>()
    latestData.forEach(item => item.tags.forEach(t => set.add(t.value ? `${t.tag}:${t.value}` : t.tag)))
    setAllTags(Array.from(set).slice(0, 30))
  }, [latestData])

  // ─── 前端标记过滤 + 排序 ───────────────────────────────────────
  const filteredData = useMemo(() => {
    if (!appliedTag) return latestData
    return latestData.filter(item =>
      item.tags.some(t => {
        const full = t.value ? `${t.tag}:${t.value}` : t.tag
        return full === appliedTag
      })
    )
  }, [latestData, appliedTag])

  const sortedData = useMemo(() => {
    if (!sortField) return filteredData
    const sorted = [...filteredData]
    sorted.sort((a, b) => {
      let cmp = 0
      if (sortField === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '', 'zh')
      } else if (sortField === 'lastclock') {
        cmp = a.lastclock - b.lastclock
      } else if (sortField === 'lastvalue') {
        const av = parseFloat(a.lastvalue)
        const bv = parseFloat(b.lastvalue)
        cmp = (isNaN(av) ? -Infinity : av) - (isNaN(bv) ? -Infinity : bv)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [filteredData, sortField, sortDir])

  const pagination = usePagination(sortedData, 50)

  // ─── 事件处理 ──────────────────────────────────────────────────
  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => {
      const next = prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid]
      fetchHostOptions(next)
      setSelectedHostIds([])
      return next
    })
  }

  const removeGroup = (gid: string) => {
    setSelectedGroupIds(prev => {
      const next = prev.filter(id => id !== gid)
      fetchHostOptions(next)
      setSelectedHostIds([])
      return next
    })
  }

  const toggleHost = (hid: string) => {
    setSelectedHostIds(prev => prev.includes(hid) ? prev.filter(id => id !== hid) : [...prev, hid])
  }

  const removeHost = (hid: string) => {
    setSelectedHostIds(prev => prev.filter(id => id !== hid))
  }

  const handleApply = () => {
    setAppliedGroupIds([...selectedGroupIds])
    setAppliedHostIds([...selectedHostIds])
    setAppliedSearch(searchText)
    setAppliedTag(tagFilter)
    setHasLoaded(false)
    pagination.reset()
  }

  const handleReset = () => {
    setSearchText('')
    setTagFilter(null)
    setSelectedGroupIds([])
    setSelectedHostIds([])
    setAppliedGroupIds([])
    setAppliedHostIds([])
    setAppliedSearch('')
    setAppliedTag(null)
    setHostOptions([])
    setSortField(null)
    setSortDir('asc')
    setHasLoaded(false)
    pagination.reset()
  }

  const handleTagClick = (tag: string | null) => {
    setTagFilter(tag)
    setAppliedTag(tag)
    pagination.reset()
  }

  const handleSortToggle = (field: 'name' | 'lastclock' | 'lastvalue') => {
    if (sortField === field) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const selectedGroupNames = groups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)
  const selectedHostNames = hostOptions.filter(h => selectedHostIds.includes(h.hostid)).map(h => h.name)

  // 点击外部关闭名称上下文菜单
  useEffect(() => {
    if (!contextMenu) return
    const handleClick = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [contextMenu])

  // ─── 分页组件 ──────────────────────────────────────────────────
  const Pagination = ({ p, totalLabel }: { p: ReturnType<typeof usePagination<unknown>>, totalLabel: string }) => (
    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
      <span>{totalLabel}</span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span>每页</span>
          <select
            value={p.pageSize}
            onChange={e => { p.setPageSize(Number(e.target.value)); p.setPage(1) }}
            className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)]"
          >
            {PAGE_SIZE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <span>条</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => p.setPage(prev => Math.max(1, prev - 1))}
            disabled={p.page === 1}
            className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            上一页
          </button>
          <span className="text-[var(--text-primary)]">{p.page} / {p.totalPages}</span>
          <button
            onClick={() => p.setPage(prev => Math.min(p.totalPages, prev + 1))}
            disabled={p.page === p.totalPages}
            className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            下一页
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span>跳至</span>
          <input
            type="number"
            value={p.pageInput}
            onChange={e => p.setPageInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') p.jump() }}
            placeholder={String(p.page)}
            className="w-12 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] text-center"
          />
          <span>页</span>
          <button
            onClick={p.jump}
            className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
          >
            GO
          </button>
        </div>
      </div>
    </div>
  )

  if (historyItem) {
    return <ItemHistoryPage item={historyItem} initialView={historyView} onClose={() => setHistoryItem(null)} />
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-primary)]">
      {/* ─── 筛选栏 ─── */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3 flex-wrap">
          {/* 主机组：编辑框 + 选择按钮 */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机组</label>
            <div className="flex items-center min-w-[160px] max-w-[280px] min-h-[28px] px-2 py-0.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded text-xs gap-1 flex-wrap">
              {selectedGroupNames.length === 0 ? (
                <span className="text-[var(--text-muted)] py-0.5">未选择</span>
              ) : (
                selectedGroupNames.map((name, i) => (
                  <span key={i} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--accent-color)]/15 text-[var(--accent-color)] text-[10px]">
                    {name}
                    <button
                      onClick={() => removeGroup(groups.find(g => g.name === name)?.groupid || '')}
                      className="hover:text-[var(--text-danger)]"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <button
              onClick={() => setGroupSelectOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] text-xs hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/50 whitespace-nowrap"
            >
              选择
            </button>
          </div>

          {/* 主机：编辑框 + 选择按钮 */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机</label>
            <div className="flex items-center min-w-[160px] max-w-[280px] min-h-[28px] px-2 py-0.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded text-xs gap-1 flex-wrap">
              {selectedHostNames.length === 0 ? (
                <span className="text-[var(--text-muted)] py-0.5">未选择</span>
              ) : (
                selectedHostNames.map((name, i) => (
                  <span key={i} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--accent-color)]/15 text-[var(--accent-color)] text-[10px]">
                    {name}
                    <button
                      onClick={() => removeHost(hostOptions.find(h => h.name === name)?.hostid || '')}
                      className="hover:text-[var(--text-danger)]"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <button
              onClick={() => setHostSelectOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] text-xs hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/50 whitespace-nowrap"
            >
              选择
            </button>
          </div>

          {/* 名称搜索框 */}
          <div className="flex items-center gap-1.5">
            <Search size={12} className="text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleApply() }}
              placeholder="名称 / 键值 模糊查询"
              className="w-56 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>

          {/* 标记筛选 */}
          {allTags.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Tag size={12} className="text-[var(--text-muted)]" />
              {tagFilter && (
                <button
                  onClick={() => handleTagClick(null)}
                  className="px-1.5 py-0.5 rounded bg-[var(--text-danger)]/10 text-[var(--text-danger)] text-[10px] hover:bg-[var(--text-danger)]/20"
                >
                  清除
                </button>
              )}
              {allTags.map(tag => (
                <button
                  key={tag}
                  onClick={() => handleTagClick(tag)}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] ${
                    tagFilter === tag
                      ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)] border border-[var(--accent-color)]/30'
                      : 'bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-secondary)]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {/* 应用 / 重设按钮 */}
          <div className="flex items-center gap-2 ml-auto">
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

        {/* 预选主机提示 */}
        {preselectedHostId && preselectedHostName && appliedGroupIds.length === 0 && appliedHostIds.length === 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
            <Server size={11} className="text-[var(--accent-color)]" />
            <span>当前查看主机：<span className="text-[var(--text-secondary)]">{preselectedHostName}</span></span>
          </div>
        )}
      </div>

      {/* ─── 数据表格 ─── */}
      <div className="flex-1 min-h-0 overflow-auto px-6 pt-0">
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
              <tr>
                <th className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">主机</th>
                <th
                  className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] cursor-pointer hover:text-[var(--accent-color)] select-none whitespace-nowrap"
                  onClick={() => handleSortToggle('name')}
                >
                  <span className="inline-flex items-center gap-1">
                    名称
                    {sortField === 'name' && (
                      sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                    )}
                  </span>
                </th>
                <th
                  className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] cursor-pointer hover:text-[var(--accent-color)] select-none whitespace-nowrap"
                  onClick={() => handleSortToggle('lastclock')}
                >
                  <span className="inline-flex items-center gap-1">
                    最近检查记录
                    {sortField === 'lastclock' && (
                      sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                    )}
                  </span>
                </th>
                <th className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] cursor-pointer hover:text-[var(--accent-color)] select-none whitespace-nowrap w-[200px]"
                  onClick={() => handleSortToggle('lastvalue')}
                >
                  <span className="inline-flex items-center gap-1">
                    最新数据
                    {sortField === 'lastvalue' && (
                      sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                    )}
                  </span>
                </th>
                <th className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">更改</th>
                <th className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">标记</th>
                <th className="text-center px-2 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap w-12">信息</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
              ) : pagination.paginated.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">无最新数据</td></tr>
              ) : (
                pagination.paginated.map(item => (
                  <tr key={item.itemid} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-hover)]">
                    <td className="px-3 py-2 text-[var(--text-primary)] whitespace-nowrap">{item.hostName || preselectedHostName || '-'}</td>
                    <td className="px-3 py-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setContextMenu({ item, x: e.clientX, y: e.clientY })
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          setContextMenu({ item, x: e.clientX, y: e.clientY })
                        }}
                        className="text-[var(--text-primary)] hover:text-[var(--accent-color)] text-left"
                      >
                        {item.name}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-[var(--text-secondary)] whitespace-nowrap">{formatLastClock(item.lastclock)}</td>
                    <td className="px-3 py-2 text-[var(--accent-color)] font-mono max-w-[200px]" title={formatValueWithUnit(item.lastvalue, item.units)}>
                      <button
                        onClick={() => { setHistoryView(isNumericType(item.value_type) ? 'graph' : 'values'); setHistoryItem(item) }}
                        className="block truncate text-left hover:underline"
                      >
                        {formatValueWithUnit(item.lastvalue, item.units)}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-[var(--text-secondary)] font-mono whitespace-nowrap">
                      {(() => {
                        const changeNum = parseFloat(item.change)
                        if (isNaN(changeNum)) return item.change
                        const sign = changeNum > 0 ? '+' : ''
                        return `${sign}${formatValueWithUnit(Math.abs(changeNum), item.units)}`
                      })()}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {item.tags.length === 0 ? <span className="text-[var(--text-muted)]">-</span> : item.tags.map((t, i) => {
                          const full = t.value ? `${t.tag}:${t.value}` : t.tag
                          return (
                            <button
                              key={i}
                              onClick={() => handleTagClick(full)}
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                tagFilter === full
                                  ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)] border border-[var(--accent-color)]/30'
                                  : 'bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-secondary)]'
                              }`}
                            >
                              {full}
                            </button>
                          )
                        })}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        onClick={() => { setHistoryView(isNumericType(item.value_type) ? 'graph' : 'values'); setHistoryItem(item) }}
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent-color)]"
                        title={isNumericType(item.value_type) ? '查看图形' : '查看历史值'}
                      >
                        {isNumericType(item.value_type) ? <LineChart size={14} /> : <History size={14} />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── 分页栏 ─── */}
      <div className="shrink-0 px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <Pagination p={pagination} totalLabel={`共 ${sortedData.length} 条最新数据`} />
      </div>

      {/* ─── 弹窗 ─── */}
      {detailItem && <ItemDetailPopup item={detailItem} initialTab={detailInitialTab} onClose={() => setDetailItem(null)} onOpenHistory={(item, view) => { setHistoryView(view); setHistoryItem(item) }} />}

      {/* ─── 名称上下文菜单 ─── */}
      {contextMenu && (
        <ItemContextMenu
          ref={contextMenuRef}
          item={contextMenu.item}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onOpenHistory={(item, view) => { setHistoryView(view); setHistoryItem(item) }}
          onOpenDetail={(item, tab) => { setDetailInitialTab(tab); setDetailItem(item) }}
        />
      )}

      {/* ─── 选择弹窗 ─── */}
      {groupSelectOpen && (
        <GroupSelectModal
          groups={groups}
          selectedIds={selectedGroupIds}
          onToggle={toggleGroup}
          onClose={() => setGroupSelectOpen(false)}
        />
      )}
      {hostSelectOpen && (
        <HostSelectModal
          groups={groups}
          hosts={hostOptions}
          selectedGroupIds={selectedGroupIds}
          selectedHostIds={selectedHostIds}
          onToggleGroup={toggleGroup}
          onToggleHost={toggleHost}
          onClose={() => setHostSelectOpen(false)}
        />
      )}
    </div>
  )
}

// ─── 子组件：主机组选择弹窗 ───────────────────────────────────────
function GroupSelectModal({
  groups,
  selectedIds,
  onToggle,
  onClose,
}: {
  groups: HostGroup[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => {
    if (!search.trim()) return groups
    const q = search.toLowerCase()
    return groups.filter(g => g.name.toLowerCase().includes(q))
  }, [groups, search])

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-[90vw] max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <span className="text-sm font-semibold text-[var(--text-primary)]">选择主机组</span>
          <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2">
            <Search size={12} className="text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="按名称过滤"
              className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 min-h-0 overflow-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">无匹配主机组</div>
          ) : (
            filtered.map(g => (
              <label key={g.groupid} className="flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--bg-hover)] rounded text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(g.groupid)}
                  onChange={() => onToggle(g.groupid)}
                  className="accent-[var(--accent-color)]"
                />
                <span className="text-[var(--text-primary)]">{g.name}</span>
              </label>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border-color)] shrink-0">
          <span className="text-xs text-[var(--text-muted)]">已选 {selectedIds.length} 个</span>
          <button onClick={onClose} className="px-4 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--text-primary)] text-xs font-semibold hover:opacity-90">
            完成
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── 子组件：主机选择弹窗 ─────────────────────────────────────────
function HostSelectModal({
  groups,
  hosts,
  selectedGroupIds,
  selectedHostIds,
  onToggleGroup,
  onToggleHost,
  onClose,
}: {
  groups: HostGroup[]
  hosts: HostOption[]
  selectedGroupIds: string[]
  selectedHostIds: string[]
  onToggleGroup: (id: string) => void
  onToggleHost: (id: string) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => {
    if (!search.trim()) return hosts
    const q = search.toLowerCase()
    return hosts.filter(h => h.name.toLowerCase().includes(q))
  }, [hosts, search])

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-[90vw] max-w-3xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <span className="text-sm font-semibold text-[var(--text-primary)]">选择主机</span>
          <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>

        {/* 主机组筛选 */}
        <div className="px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-1.5 mb-2">
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机组</label>
            <span className="text-[10px] text-[var(--text-muted)]">点击筛选</span>
          </div>
          <div className="flex flex-wrap gap-1 max-h-[80px] overflow-auto">
            {groups.length === 0 ? (
              <span className="text-xs text-[var(--text-muted)]">无可用主机组</span>
            ) : (
              groups.map(g => (
                <button
                  key={g.groupid}
                  onClick={() => onToggleGroup(g.groupid)}
                  className={`px-2 py-0.5 rounded text-[10px] ${
                    selectedGroupIds.includes(g.groupid)
                      ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)] border border-[var(--accent-color)]/30'
                      : 'bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-secondary)]'
                  }`}
                >
                  {g.name}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2">
            <Search size={12} className="text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="按名称过滤"
              className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>
        </div>

        {/* 主机列表 */}
        <div className="flex-1 min-h-0 overflow-auto p-2">
          {selectedGroupIds.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">请先选择主机组</div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">无匹配主机</div>
          ) : (
            filtered.map(h => (
              <label key={h.hostid} className="flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--bg-hover)] rounded text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedHostIds.includes(h.hostid)}
                  onChange={() => onToggleHost(h.hostid)}
                  className="accent-[var(--accent-color)]"
                />
                <span className="text-[var(--text-primary)]">{h.name}</span>
              </label>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border-color)] shrink-0">
          <span className="text-xs text-[var(--text-muted)]">已选 {selectedHostIds.length} 个</span>
          <button onClick={onClose} className="px-4 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--text-primary)] text-xs font-semibold hover:opacity-90">
            完成
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── 子组件：名称上下文菜单 ─────────────────────────────────────────
const ItemContextMenu = forwardRef<HTMLDivElement, {
  item: LatestDataItem
  x: number
  y: number
  onClose: () => void
  onOpenHistory: (item: LatestDataItem, view: HistoryView) => void
  onOpenDetail: (item: LatestDataItem, tab: 'item' | 'trigger') => void
}>(function ItemContextMenu({
  item,
  x,
  y,
  onClose,
  onOpenHistory,
  onOpenDetail,
}, ref) {
  const innerRef = useRef<HTMLDivElement>(null)
  const isNumeric = isNumericType(item.value_type)

  useEffect(() => {
    const el = innerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const winW = window.innerWidth
    const winH = window.innerHeight
    let left = x
    let top = y
    if (left + rect.width > winW) left = winW - rect.width - 8
    if (top + rect.height > winH) top = winH - rect.height - 8
    if (left < 8) left = 8
    if (top < 8) top = 8
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [x, y])

  const handleHistory = (view: HistoryView) => {
    onOpenHistory(item, view)
    onClose()
  }

  const handleDetail = (tab: 'item' | 'trigger') => {
    onOpenDetail(item, tab)
    onClose()
  }

  return (
    <div
      ref={(node) => {
        innerRef.current = node
        if (typeof ref === 'function') {
          ref(node)
        } else if (ref) {
          ref.current = node
        }
      }}
      className="fixed z-[200] min-w-[160px] bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-2xl py-1 text-xs"
    >
      <div className="px-2 py-1 text-[10px] text-[var(--text-muted)] uppercase tracking-wider">视图</div>
      {isNumeric && (
        <button
          onClick={() => handleHistory('graph')}
          className="w-full text-left px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-color)]"
        >
          图形
        </button>
      )}
      <button
        onClick={() => handleHistory('values')}
        className="w-full text-left px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-color)]"
      >
        值
      </button>
      <button
        onClick={() => handleHistory('latest500')}
        className="w-full text-left px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-color)]"
      >
        最近500个值
      </button>
      <div className="my-1 border-t border-[var(--border-color)]" />
      <div className="px-2 py-1 text-[10px] text-[var(--text-muted)] uppercase tracking-wider">配置</div>
      <button
        onClick={() => handleDetail('item')}
        className="w-full text-left px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-color)]"
      >
        监控项
      </button>
      <button
        onClick={() => handleDetail('trigger')}
        className="w-full text-left px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-color)]"
      >
        触发器
      </button>
    </div>
  )
})

// ─── 子组件：监控项详情弹窗 ───────────────────────────────────────
function ItemDetailPopup({ item, initialTab = 'value', onClose, onOpenHistory }: { item: LatestDataItem; initialTab?: 'value' | 'item' | 'trigger'; onClose: () => void; onOpenHistory?: (item: LatestDataItem, view: HistoryView) => void }) {
  const [detail, setDetail] = useState<ItemDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'value' | 'item' | 'trigger'>(initialTab)
  const isNumeric = isNumericType(item.value_type)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch(`/api/hosts/items/${item.itemid}/detail`)
      .then(r => r.json())
      .then(d => {
        if (cancelled) return
        setDetail(d.success ? d.data || null : null)
      })
      .catch(() => {
        if (!cancelled) { setDetail(null) }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [item.itemid])

  const detailItem = detail?.item
  const detailHost = detail?.host
  const triggers = detail?.triggers || []

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-[90vw] max-w-3xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* 顶部：名称 + 关闭按钮 */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-color)] shrink-0">
          <span className="text-sm font-semibold text-[var(--text-primary)] truncate">{item.name}</span>
          <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>

        {/* Tab 切换 */}
        <div className="flex items-center gap-1 px-5 py-2 border-b border-[var(--border-color)] shrink-0">
          {([
            { key: 'value', label: '值' },
            { key: 'item', label: '监控项' },
            { key: 'trigger', label: '触发器' },
          ] as const).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                activeTab === tab.key
                  ? 'bg-[var(--accent-color)]/15 text-[var(--accent-color)] border border-[var(--accent-color)]/30'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 内容区 */}
        <div className="flex-1 min-h-0 overflow-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">加载中...</div>
          ) : activeTab === 'value' ? (
            /* ─── 值 Tab ─── */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {isNumeric && (
                  <button
                    onClick={() => onOpenHistory?.(item, 'graph')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] border border-[var(--accent-color)]/30 text-xs hover:bg-[var(--accent-color)]/20"
                  >
                    <LineChart size={12} /> 查看图形
                  </button>
                )}
                <button
                  onClick={() => onOpenHistory?.(item, 'values')}
                  className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] border border-[var(--accent-color)]/30 text-xs hover:bg-[var(--accent-color)]/20"
                >
                  <History size={12} /> 查看值历史
                </button>
                <button
                  onClick={() => onOpenHistory?.(item, 'latest500')}
                  className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] border border-[var(--accent-color)]/30 text-xs hover:bg-[var(--accent-color)]/20"
                >
                  <Clock size={12} /> 最近500个值
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
                <InfoRow label="当前值" value={formatValueWithUnit(detailItem?.lastvalue ?? item.lastvalue, detailItem?.units ?? item.units)} accent />
                <InfoRow label="上次值" value={formatValueWithUnit(detailItem?.prevvalue ?? item.prevvalue, detailItem?.units ?? item.units)} />
                <InfoRow label="单位" value={detailItem?.units || item.units || '-'} />
                <InfoRow label="更新时间" value={formatLastClock(parseInt(detailItem?.lastclock ?? '0', 10) || item.lastclock)} icon />
                <InfoRow label="键值" value={detailItem?.key_ ?? item.key_} />
                <InfoRow label="类型" value={detailItem ? ITEM_TYPE_LABELS[detailItem.type] || detailItem.type : '-'} />
                <InfoRow label="状态" value={detailItem ? itemStatusLabel(detailItem.status) : '-'} />
                <InfoRow label="采集状态" value={detailItem ? itemStateLabel(detailItem.state) : '-'} />
                {detailItem?.error && (
                  <div className="col-span-2">
                    <InfoRow label="错误信息" value={detailItem.error} danger />
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'item' ? (
            /* ─── 监控项 Tab ─── */
            <div className="space-y-5">
              {/* 监控项配置 */}
              <section>
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2 pb-1 border-b border-[var(--border-color)]">监控项配置</h4>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
                  <InfoRow label="名称" value={detailItem?.name ?? item.name} />
                  <InfoRow label="键值" value={detailItem?.key_ ?? item.key_} />
                  <InfoRow label="类型" value={detailItem ? ITEM_TYPE_LABELS[detailItem.type] || detailItem.type : '-'} />
                  <InfoRow label="值类型" value={detailItem ? VALUE_TYPE_LABELS[detailItem.value_type] || detailItem.value_type : '-'} />
                  <InfoRow label="采集间隔" value={detailItem?.delay || '-'} />
                  <InfoRow label="历史保留天数" value={detailItem?.history || '-'} />
                  <InfoRow label="趋势保留天数" value={detailItem?.trends || '-'} />
                  <InfoRow label="单位" value={detailItem?.units || '-'} />
                  <InfoRow label="状态" value={detailItem ? itemStatusLabel(detailItem.status) : '-'} />
                  <InfoRow label="采集状态" value={detailItem ? itemStateLabel(detailItem.state) : '-'} />
                  {detailItem?.error ? (
                    <div className="col-span-2">
                      <InfoRow label="错误信息" value={detailItem.error} danger />
                    </div>
                  ) : null}
                  {detailItem?.description ? (
                    <div className="col-span-2">
                      <InfoRow label="描述" value={detailItem.description} />
                    </div>
                  ) : null}
                </div>
              </section>

              {/* 主机信息 */}
              <section>
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2 pb-1 border-b border-[var(--border-color)]">主机信息</h4>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
                  <InfoRow label="名称" value={detailHost?.name ?? '-'} />
                  <InfoRow label="主机标识" value={detailHost?.host ?? '-'} />
                  <InfoRow label="状态" value={detailHost ? hostStatusLabel(detailHost.status) : '-'} />
                  <InfoRow label="可用性" value={detailHost ? hostAvailableLabel(detailHost.available) : '-'} />
                  <InfoRow label="接口IP" value={detailHost?.interface?.ip ?? '-'} />
                  <InfoRow label="端口" value={detailHost?.interface?.port ?? '-'} />
                </div>
              </section>
            </div>
          ) : (
            /* ─── 触发器 Tab ─── */
            <div className="space-y-5">
              <section>
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2 pb-1 border-b border-[var(--border-color)]">关联触发器</h4>
                <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--bg-secondary)]">
                      <tr>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">描述</th>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">状态</th>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">优先级</th>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">备注</th>
                      </tr>
                    </thead>
                    <tbody>
                      {triggers.length === 0 ? (
                        <tr><td colSpan={4} className="py-6 text-center text-[var(--text-muted)]">无关联触发器</td></tr>
                      ) : (
                        triggers.map(t => {
                          const priority = PRIORITY_LABELS[t.priority] || PRIORITY_LABELS['0']
                          return (
                            <tr key={t.triggerid} className="border-b border-[var(--table-border)]">
                              <td className="px-3 py-2 text-[var(--text-primary)]">{t.description || '-'}</td>
                              <td className="px-3 py-2 text-[var(--text-secondary)] whitespace-nowrap">
                                {triggerStatusLabel(t.status)}
                                {t.value === '1' && <span className="ml-1 text-[var(--text-danger)]">({triggerValueLabel(t.value)})</span>}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ color: priority.color, backgroundColor: hexToRgba(priority.color, 0.15) }}>
                                  {priority.label}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">{t.comments || '-'}</td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── 信息行组件（用于详情弹窗的键值对展示）─────────────────────────
function InfoRow({ label, value, accent, danger, icon }: { label: string; value: string; accent?: boolean; danger?: boolean; icon?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-[var(--text-muted)] whitespace-nowrap shrink-0">{label}:</span>
      <span className={`break-all ${accent ? 'text-[var(--accent-color)] font-mono' : danger ? 'text-[var(--text-danger)]' : 'text-[var(--text-primary)]'}`}>
        {icon && <Clock size={11} className="inline mr-1 text-[var(--text-muted)]" />}
        {value || '-'}
      </span>
    </div>
  )
}
