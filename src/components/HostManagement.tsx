import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Search, RefreshCw, Filter, Server, Monitor, Bell, ChevronLeft, ChevronRight, ArrowLeft, Tag } from 'lucide-react'

interface HostGroup {
  groupid: string
  name: string
}

interface ManagementHost {
  hostid: string
  name: string
  host: string
  ip: string
  interface: string
  status: string
  statusLabel: string
  availability: string
  templates: string[]
  itemCount: number
  triggerCount: number
}

interface HostItem {
  itemid: string
  name: string
  key_: string
  status: string
  tags: { tag: string; value?: string }[]
}

interface HostTrigger {
  triggerid: string
  description: string
  expression: string
  priority: string
  priorityLabel: string
  status: string
}

type View = 'list' | 'items' | 'triggers'

const PAGE_SIZE_OPTIONS = [20, 50, 100, 200]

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

export default function HostManagement() {
  // filters
  const [filterName, setFilterName] = useState('')
  const [filterIp, setFilterIp] = useState('')
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([])
  const [filterStatus, setFilterStatus] = useState<'any' | 'enabled' | 'disabled'>('any')
  const [appliedFilter, setAppliedFilter] = useState({ name: '', ip: '', groupIds: [] as string[], status: 'any' as 'any' | 'enabled' | 'disabled' })

  // data
  const [groups, setGroups] = useState<HostGroup[]>([])
  const [hosts, setHosts] = useState<ManagementHost[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // group dropdown
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const groupDropdownRef = useRef<HTMLDivElement>(null)

  // view
  const [view, setView] = useState<View>('list')
  const [selectedHost, setSelectedHost] = useState<ManagementHost | null>(null)

  // items / triggers data
  const [items, setItems] = useState<HostItem[]>([])
  const [triggers, setTriggers] = useState<HostTrigger[]>([])
  const [subLoading, setSubLoading] = useState(false)

  const [itemSearch, setItemSearch] = useState('')
  const [itemTagFilter, setItemTagFilter] = useState<string | null>(null)
  const [triggerSearch, setTriggerSearch] = useState('')

  const filteredItems = useMemo(() => {
    let list = items
    if (itemSearch.trim()) {
      const kw = itemSearch.trim().toLowerCase()
      list = list.filter(i => i.name.toLowerCase().includes(kw) || i.key_.toLowerCase().includes(kw))
    }
    if (itemTagFilter) {
      list = list.filter(i => i.tags.some(t => t.tag === itemTagFilter || `${t.tag}:${t.value}` === itemTagFilter))
    }
    return list
  }, [items, itemSearch, itemTagFilter])

  const filteredTriggers = useMemo(() => {
    if (!triggerSearch.trim()) return triggers
    const kw = triggerSearch.trim().toLowerCase()
    return triggers.filter(t =>
      t.description.toLowerCase().includes(kw) ||
      t.expression.toLowerCase().includes(kw) ||
      t.priorityLabel.toLowerCase().includes(kw)
    )
  }, [triggers, triggerSearch])

  const hostPagination = usePagination(hosts, 50)
  const itemPagination = usePagination(filteredItems, 50)
  const triggerPagination = usePagination(filteredTriggers, 50)

  const allItemTags = useMemo(() => {
    const set = new Set<string>()
    items.forEach(i => i.tags.forEach(t => set.add(t.value ? `${t.tag}:${t.value}` : t.tag)))
    return Array.from(set).slice(0, 30)
  }, [items])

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
      if (appliedFilter.ip) params.set('ip', appliedFilter.ip)
      if (appliedFilter.groupIds.length > 0) appliedFilter.groupIds.forEach(id => params.append('groupIds', id))
      if (appliedFilter.status !== 'any') params.set('status', appliedFilter.status)
      const res = await fetch(`/api/hosts/management?${params.toString()}`)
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

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (view === 'items' && selectedHost) {
      setSubLoading(true)
      fetch(`/api/hosts/${selectedHost.hostid}/items`)
        .then(r => r.json())
        .then(d => setItems(d.success ? d.data || [] : []))
        .catch(() => setItems([]))
        .finally(() => setSubLoading(false))
    } else if (view === 'triggers' && selectedHost) {
      setSubLoading(true)
      fetch(`/api/hosts/${selectedHost.hostid}/triggers`)
        .then(r => r.json())
        .then(d => setTriggers(d.success ? d.data || [] : []))
        .catch(() => setTriggers([]))
        .finally(() => setSubLoading(false))
    }
  }, [view, selectedHost])

  const handleApply = () => {
    setAppliedFilter({ name: filterName, ip: filterIp, groupIds: [...selectedGroupIds], status: filterStatus })
    hostPagination.reset()
  }

  const handleReset = () => {
    setFilterName('')
    setFilterIp('')
    setSelectedGroupIds([])
    setFilterStatus('any')
    setAppliedFilter({ name: '', ip: '', groupIds: [], status: 'any' })
    hostPagination.reset()
  }

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid])
  }

  const selectedGroupNames = groups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)

  const openItems = (host: ManagementHost) => {
    setSelectedHost(host)
    setItemSearch('')
    setItemTagFilter(null)
    itemPagination.reset()
    setView('items')
  }

  const openTriggers = (host: ManagementHost) => {
    setSelectedHost(host)
    setTriggerSearch('')
    triggerPagination.reset()
    setView('triggers')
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

  const getStatusColor = (statusLabel: string) => {
    return statusLabel === '已启用' ? 'text-[var(--text-accent)]' : 'text-[var(--text-secondary)]'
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
            className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-accent)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="text-[var(--text-primary)]">{pagination.page} / {pagination.totalPages}</span>
          <button
            onClick={() => pagination.setPage(p => Math.min(pagination.totalPages, p + 1))}
            disabled={pagination.page === pagination.totalPages}
            className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-accent)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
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
            className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-accent)] hover:border-[var(--accent-color)]/30"
          >
            GO
          </button>
        </div>
      </div>
    </div>
  )

  // ─── List view ─────────────────────────────────────────────────────
  if (view === 'list') {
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
                className="w-40 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">IP 地址</label>
              <input
                type="text"
                value={filterIp}
                onChange={e => setFilterIp(e.target.value)}
                placeholder="模糊查询"
                className="w-40 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5" ref={groupDropdownRef}>
              <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">主机组</label>
              <div className="relative">
                <button
                  onClick={() => setGroupDropdownOpen(v => !v)}
                  className="flex items-center gap-1.5 min-w-[120px] max-w-[200px] px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)]/50"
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
                          className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-accent)] focus:ring-0"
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
              className="flex items-center gap-1 px-3 py-1 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90"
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

        <div className="flex-1 min-h-0 overflow-auto px-4 pt-0">
          {error && <div className="mb-3 px-3 py-2 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>}
          <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
                <tr>
                  {['名称', '接口', '监控项', '触发器', '模板', '状态', '可用性'].map(h => (
                  <th key={h} className={`${h === '名称' ? 'text-left' : 'text-center'} px-3 py-2.5 text-[var(--text-muted)] font-semibold whitespace-nowrap border-b border-[var(--table-border)]`}>{h}</th>
                ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
                ) : hostPagination.paginated.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">未找到主机</td></tr>
                ) : (
                  hostPagination.paginated.map(host => (
                    <tr key={host.hostid} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]/50">
                      <td className="px-3 py-2.5 text-left">
                        <div className="flex items-center gap-2">
                          <Server size={14} className="text-[var(--text-muted)] shrink-0" />
                          <span className="font-medium text-[var(--text-primary)]" title={host.name}>{host.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center text-[var(--text-secondary)]">{host.interface}</td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          onClick={() => openItems(host)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-color)]/10 text-[var(--text-accent)] hover:bg-[var(--accent-color)]/20"
                        >
                          <Monitor size={10} />
                          <span>{host.itemCount}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          onClick={() => openTriggers(host)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--text-warning)]/10 text-[var(--text-warning)] hover:bg-[var(--text-warning)]/20 mx-auto"
                        >
                          <Bell size={10} />
                          <span>{host.triggerCount}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center min-w-[220px]">
                        <div className="flex flex-wrap justify-center gap-1">
                          {host.templates.length > 0 ? host.templates.map(t => (
                            <span key={t} title={t} className="px-1.5 py-0.5 rounded bg-[var(--border-color)] text-[var(--text-secondary)] whitespace-normal break-all max-w-[260px] text-left">{t}</span>
                          )) : <span className="text-[var(--text-muted)]">-</span>}
                        </div>
                      </td>
                      <td className={`px-3 py-2.5 text-center font-medium ${getStatusColor(host.statusLabel)}`}>{host.statusLabel}</td>
                      <td className={`px-3 py-2.5 text-center font-medium ${getAvailabilityColor(host.availability)}`}>{host.availability}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
          <Pagination pagination={hostPagination} totalLabel={`共 ${hosts.length} 台主机`} />
        </div>
      </div>
    )
  }

  // ─── Items / Triggers subpage ──────────────────────────────────────
  const isItems = view === 'items'
  const title = isItems ? '监控项' : '触发器'
  const dataLoading = subLoading
  const pagination = isItems ? itemPagination : triggerPagination

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* breadcrumb / header */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <button onClick={backToList} className="text-[var(--text-accent)] hover:underline">主机管理</button>
          <ChevronRight size={14} className="text-[var(--text-muted)]" />
          <span className="text-[var(--text-primary)] font-medium">{selectedHost?.name} - {title}</span>
        </div>
        <button onClick={backToList} className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          <ArrowLeft size={12} />
          返回
        </button>
      </div>

      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Search size={12} className="text-[var(--text-muted)]" />
            <input
              type="text"
              value={isItems ? itemSearch : triggerSearch}
              onChange={e => isItems ? setItemSearch(e.target.value) : setTriggerSearch(e.target.value)}
              placeholder={isItems ? '搜索监控项名称 / 键值' : '搜索触发器名称 / 表达式 / 严重性'}
              className="w-56 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>

          {isItems && allItemTags.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-[var(--text-muted)]">标记:</span>
              {itemTagFilter && (
                <button
                  onClick={() => setItemTagFilter(null)}
                  className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 text-[10px] hover:bg-red-500/20"
                >
                  清除
                </button>
              )}
              {allItemTags.map(tag => (
                <button
                  key={tag}
                  onClick={() => setItemTagFilter(tag)}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] ${itemTagFilter === tag ? 'bg-[var(--accent-color)]/20 text-[var(--text-accent)] border border-[var(--accent-color)]/30' : 'bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-success)]'}`}
                >
                  <Tag size={8} />
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto px-4 pt-0">
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg">
          {isItems ? (
            <table className="w-full text-xs">
              <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
                <tr>
                  {['名称', '键值', '标记'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataLoading ? (
                  <tr><td colSpan={3} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
                ) : pagination.paginated.length === 0 ? (
                  <tr><td colSpan={3} className="py-8 text-center text-[var(--text-muted)]">无监控项</td></tr>
                ) : pagination.paginated.map(item => (
                    <tr key={item.itemid} className="border-b border-[var(--table-border)]">
                    <td className="px-3 py-2 text-[var(--text-primary)]">{item.name}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)] font-mono break-all">{item.key_}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {item.tags.length === 0 ? <span className="text-[var(--text-muted)]">-</span> : item.tags.map((t, i) => {
                          const full = t.value ? `${t.tag}:${t.value}` : t.tag
                          return (
                            <button
                              key={i}
                              onClick={() => setItemTagFilter(full)}
                              className={`px-1.5 py-0.5 rounded text-[10px] ${itemTagFilter === full ? 'bg-[var(--accent-color)]/20 text-[var(--text-accent)] border border-[var(--accent-color)]/30' : 'bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-success)]'}`}
                            >
                              {full}
                            </button>
                          )
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
                <tr>
                  {['严重性', '名称', '表达式', '状态'].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataLoading ? (
                  <tr><td colSpan={4} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
                ) : pagination.paginated.length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-[var(--text-muted)]">无触发器</td></tr>
                ) : pagination.paginated.map(t => (
                    <tr key={t.triggerid} className="border-b border-[var(--table-border)]">
                    <td className="px-3 py-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] ${getPriorityClass(t.priority)}`}>{t.priorityLabel}</span>
                    </td>
                    <td className="px-3 py-2 text-[var(--text-primary)]">{t.description}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)] font-mono break-all">{t.expression}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <Pagination pagination={pagination} totalLabel={`共 ${isItems ? filteredItems.length : filteredTriggers.length} 条`} />
      </div>
    </div>
  )
}

function getPriorityClass(priority: string) {
  switch (priority) {
    case '5': return 'bg-red-500/20 text-red-400'
    case '4': return 'bg-orange-500/20 text-orange-400'
    case '3': return 'bg-yellow-500/20 text-yellow-400'
    case '2': return 'bg-blue-500/20 text-blue-400'
    case '1': return 'bg-[var(--accent-color)]/20 text-[var(--text-accent)]'
    default: return 'bg-[var(--border-color)] text-[var(--text-secondary)]'
  }
}
