import { useState, useEffect, useRef, useCallback } from 'react'
import { Search, RefreshCw, Filter, FileText, ChevronLeft, ChevronRight, Server, Link2, Monitor, LayoutGrid } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'
import TemplateEditModal from './TemplateEditModal'

interface TemplateGroup {
  groupid: string
  name: string
}

interface Template {
  templateid: string
  name: string
  hostCount: number
  itemCount: number
  triggerCount: number
  discoveryCount: number
  parentTemplates: { templateid: string; name: string }[]
  linkedTemplates: { templateid: string; name: string }[]
  tags: { tag: string; value?: string }[]
}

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

export default function TemplateManagement() {
  const { setCurrentPage, setPanelConfigTemplate } = useUIStore()

  const [filterName, setFilterName] = useState('')
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([])
  const [appliedFilter, setAppliedFilter] = useState({ name: '', groupIds: [] as string[] })

  const [groups, setGroups] = useState<TemplateGroup[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const groupDropdownRef = useRef<HTMLDivElement>(null)

  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)

  const pagination = usePagination(templates, 50)

  const fetchGroups = useCallback(async () => {
    try {
      const res = await fetch('/api/templates/groups')
      const d = await res.json()
      if (d.success) setGroups(d.data || [])
    } catch { /* ignore */ }
  }, [])

  const fetchTemplates = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (appliedFilter.name) params.set('name', appliedFilter.name)
      if (appliedFilter.groupIds.length > 0) appliedFilter.groupIds.forEach(id => params.append('groupIds', id))
      const res = await fetch(`/api/templates?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setTemplates(d.data || [])
      } else {
        setError(d.error || '获取模板失败')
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
    fetchTemplates()
  }, [fetchTemplates])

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
    setAppliedFilter({ name: filterName, groupIds: [...selectedGroupIds] })
    pagination.reset()
  }

  const handleReset = () => {
    setFilterName('')
    setSelectedGroupIds([])
    setAppliedFilter({ name: '', groupIds: [] })
    pagination.reset()
  }

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid])
  }

  const selectedGroupNames = groups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)

  const openPanelConfig = (template: Template) => {
    setPanelConfigTemplate(template.templateid, template.name)
    setCurrentPage('template-panel-config')
  }

  const Pagination = ({ totalLabel }: { totalLabel: string }) => (
    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
      <span>{totalLabel}</span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span>每页</span>
          <select
            value={pagination.pageSize}
            onChange={e => { pagination.setPageSize(Number(e.target.value)); pagination.setPage(1) }}
            className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)]"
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
            className="w-10 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] text-center"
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
              className="w-52 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5" ref={groupDropdownRef}>
            <label className="text-xs text-[var(--text-muted)] whitespace-nowrap">模板组</label>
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
                        className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--accent-color)] focus:ring-0"
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  ))}
                  {groups.length === 0 && <div className="px-3 py-2 text-xs text-[var(--text-muted)]">暂无模板组</div>}
                </div>
              )}
            </div>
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
                {['名称', '主机', '监控项', '触发器', '自动发现', '链接的模板', '关联到模板', '标记', '操作'].map(h => (
                  <th key={h} className={`${h === '名称' ? 'text-left' : 'text-center'} px-3 py-2.5 text-[var(--text-muted)] font-semibold whitespace-nowrap border-b border-[var(--table-border)]`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
              ) : pagination.paginated.length === 0 ? (
                <tr><td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">未找到模板</td></tr>
              ) : (
                pagination.paginated.map(t => (
                  <tr key={t.templateid} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]/50">
                    <td className="px-3 py-2.5 text-left">
                      <button
                        onClick={() => setEditingTemplateId(t.templateid)}
                        className="flex items-center gap-2 group"
                      >
                        <FileText size={14} className="text-[var(--text-muted)] shrink-0 group-hover:text-[var(--accent-color)]" />
                        <span className="font-medium text-[var(--text-primary)] truncate max-w-[260px] group-hover:text-[var(--accent-color)] group-hover:underline" title={t.name}>{t.name}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-color)]/10 text-[var(--accent-color)]">
                        <Server size={10} />
                        {t.hostCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-color)]/10 text-[var(--accent-color)]">
                        <Monitor size={10} />
                        {t.itemCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ff9f43]/10 text-[#ff9f43]">
                        <Link2 size={10} />
                        {t.triggerCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#a55eea]/10 text-[#a55eea]">
                        <Search size={10} />
                        {t.discoveryCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center min-w-[220px]">
                      <div className="flex flex-wrap justify-center gap-1">
                        {t.parentTemplates.length > 0 ? t.parentTemplates.map(pt => (
                          <span key={pt.templateid} title={pt.name} className="px-1.5 py-0.5 rounded bg-[var(--border-color)] text-[var(--text-secondary)] whitespace-normal break-all max-w-[260px] text-left">{pt.name}</span>
                        )) : <span className="text-[var(--text-muted)]">-</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center min-w-[180px]">
                      <div className="flex flex-wrap justify-center gap-1">
                        {t.linkedTemplates.length > 0 ? t.linkedTemplates.map(lt => (
                          <span key={lt.templateid} title={lt.name} className="px-1.5 py-0.5 rounded bg-[var(--border-color)] text-[var(--text-secondary)] whitespace-normal break-all max-w-[200px] text-left">{lt.name}</span>
                        )) : <span className="text-[var(--text-muted)]">-</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <div className="flex flex-wrap justify-center gap-1">
                        {t.tags.length > 0 ? t.tags.map((tag, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded bg-[var(--border-color)] text-[var(--text-secondary)] text-[10px]">
                            {tag.value ? `${tag.tag}:${tag.value}` : tag.tag}
                          </span>
                        )) : <span className="text-[var(--text-muted)]">-</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        onClick={() => openPanelConfig(t)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] text-[10px] hover:bg-[var(--accent-color)]/20"
                      >
                        <LayoutGrid size={10} /> 面板配置
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <Pagination totalLabel={`共 ${templates.length} 个模板`} />
      </div>

      {editingTemplateId && (
        <TemplateEditModal
          templateid={editingTemplateId}
          allGroups={groups}
          onClose={() => setEditingTemplateId(null)}
          onSaved={() => {
            setEditingTemplateId(null)
            fetchTemplates()
          }}
        />
      )}
    </div>
  )
}
