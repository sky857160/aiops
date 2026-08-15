import { useState, useEffect, useCallback, useMemo } from 'react'
import { Plus, Search, RefreshCw, ChevronLeft, ChevronRight, Pencil, Trash2, X, GripVertical } from 'lucide-react'

interface MetricConfig {
  id: string
  name: string
  metric_type: string
  match_keys: string[]
  exclude_keys: string[]
  description: string
  sort_order: number
  created_at?: string
  updated_at?: string
}

interface PaginationState {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

const PAGE_SIZE_OPTIONS = [20, 50, 100, 200]

function usePagination(total: number, pageSize: number, page: number, setPage: (p: number) => void) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const [pageInput, setPageInput] = useState('')

  const jump = useCallback(() => {
    const target = parseInt(pageInput, 10)
    if (!isNaN(target)) setPage(Math.max(1, Math.min(totalPages, target)))
  }, [pageInput, totalPages, setPage])

  return useMemo(() => ({ pageInput, setPageInput, totalPages, jump }), [pageInput, totalPages, jump])
}

export default function MetricConfigManagement() {
  const [configs, setConfigs] = useState<MetricConfig[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [pagination, setPagination] = useState<PaginationState>({ page: 1, pageSize: 50, total: 0, totalPages: 1 })
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<{
    name: string
    metric_type: string
    match_keys: string[]
    exclude_keys: string[]
    description: string
    sort_order: number
  }>({
    name: '',
    metric_type: '',
    match_keys: [''],
    exclude_keys: [''],
    description: '',
    sort_order: 0,
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleteName, setDeleteName] = useState('')
  const [deleting, setDeleting] = useState(false)

  const paginationCtrl = usePagination(pagination.total, pageSize, page, setPage)

  const fetchConfigs = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('pageSize', String(pageSize))
      if (appliedSearch) params.set('search', appliedSearch)
      const res = await fetch(`/api/metric-config?${params.toString()}`)
      const d = await res.json()
      if (d.success) {
        setConfigs(d.data || [])
        setPagination(d.pagination || { page, pageSize, total: 0, totalPages: 1 })
      } else {
        setError(d.error || '获取指标配置失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      if (!options?.silent) setLoading(false)
    }
  }, [page, pageSize, appliedSearch])

  useEffect(() => {
    fetchConfigs()
  }, [fetchConfigs])

  useEffect(() => {
    paginationCtrl.setPageInput('')
  }, [page, pagination.total, paginationCtrl])

  const handleApplySearch = () => {
    setAppliedSearch(search)
    setPage(1)
  }

  const handleResetSearch = () => {
    setSearch('')
    setAppliedSearch('')
    setPage(1)
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await fetchConfigs({ silent: true })
    setRefreshing(false)
  }

  const resetForm = () => {
    setForm({
      name: '',
      metric_type: '',
      match_keys: [''],
      exclude_keys: [''],
      description: '',
      sort_order: 0,
    })
    setFormError('')
  }

  const openCreate = () => {
    setEditingId(null)
    resetForm()
    setModalOpen(true)
  }

  const openEdit = (config: MetricConfig) => {
    setEditingId(config.id)
    setForm({
      name: config.name,
      metric_type: config.metric_type,
      match_keys: config.match_keys.length > 0 ? [...config.match_keys] : [''],
      exclude_keys: config.exclude_keys.length > 0 ? [...config.exclude_keys] : [''],
      description: config.description,
      sort_order: config.sort_order,
    })
    setFormError('')
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    resetForm()
  }

  const updateMatchKey = (index: number, value: string) => {
    setForm(prev => {
      const next = [...prev.match_keys]
      next[index] = value
      return { ...prev, match_keys: next }
    })
  }

  const addMatchKey = () => {
    setForm(prev => ({ ...prev, match_keys: [...prev.match_keys, ''] }))
  }

  const removeMatchKey = (index: number) => {
    setForm(prev => {
      const next = prev.match_keys.filter((_, i) => i !== index)
      return { ...prev, match_keys: next.length > 0 ? next : [''] }
    })
  }

  const updateExcludeKey = (index: number, value: string) => {
    setForm(prev => {
      const next = [...prev.exclude_keys]
      next[index] = value
      return { ...prev, exclude_keys: next }
    })
  }

  const addExcludeKey = () => {
    setForm(prev => ({ ...prev, exclude_keys: [...prev.exclude_keys, ''] }))
  }

  const removeExcludeKey = (index: number) => {
    setForm(prev => {
      const next = prev.exclude_keys.filter((_, i) => i !== index)
      return { ...prev, exclude_keys: next.length > 0 ? next : [''] }
    })
  }

  const validateForm = (): boolean => {
    if (!form.name.trim()) {
      setFormError('指标名称不能为空')
      return false
    }
    if (!form.metric_type.trim()) {
      setFormError('指标类型不能为空')
      return false
    }
    const validMatch = form.match_keys.filter(k => k.trim() !== '')
    if (validMatch.length === 0) {
      setFormError('至少需要一个匹配键值')
      return false
    }
    setFormError('')
    return true
  }

  const handleSave = async () => {
    if (!validateForm()) return
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        metric_type: form.metric_type.trim(),
        match_keys: form.match_keys.filter(k => k.trim() !== ''),
        exclude_keys: form.exclude_keys.filter(k => k.trim() !== ''),
        description: form.description.trim(),
        sort_order: form.sort_order,
      }
      const url = editingId ? `/api/metric-config/${editingId}` : '/api/metric-config'
      const method = editingId ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const d = await res.json()
      if (d.success) {
        closeModal()
        fetchConfigs({ silent: true })
      } else {
        setFormError(d.error || '保存失败')
      }
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const openDelete = (config: MetricConfig) => {
    setDeleteId(config.id)
    setDeleteName(config.name)
  }

  const handleDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/metric-config/${deleteId}`, { method: 'DELETE' })
      const d = await res.json()
      if (d.success) {
        setDeleteId(null)
        setDeleteName('')
        fetchConfigs({ silent: true })
      } else {
        setError(d.error || '删除失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setDeleting(false)
    }
  }

  const closeDelete = () => {
    setDeleteId(null)
    setDeleteName('')
  }

  const displayConfigs = useMemo(() => configs, [configs])

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Header toolbar */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Search size={12} className="text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleApplySearch() }}
                placeholder="指标名称 / 类型 / 描述"
                className="w-52 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
              />
            </div>
            <button
              onClick={handleApplySearch}
              className="flex items-center gap-1 px-3 py-1 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90"
            >
              <Search size={12} />
              查询
            </button>
            <button
              onClick={handleResetSearch}
              className="flex items-center gap-1 px-3 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] text-xs hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/50"
            >
              <RefreshCw size={12} />
              重设
            </button>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-1 px-3 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] text-xs hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              刷新
            </button>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-1 px-3 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90"
          >
            <Plus size={14} />
            新建
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-auto px-4 pt-0">
        {error && <div className="mb-3 mt-3 px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{error}</div>}
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
              <tr>
                {['指标名称', '匹配键值', '排除键值', '描述', '操作'].map(h => (
                  <th key={h} className={`text-left px-3 py-2.5 text-[var(--text-muted)] font-semibold whitespace-nowrap border-b border-[var(--table-border)] ${h === '操作' ? 'w-24' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">加载中...</td></tr>
              ) : displayConfigs.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">未找到指标配置</td></tr>
              ) : (
                displayConfigs.map(config => (
                  <tr key={config.id} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]/50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[var(--text-primary)]">{config.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">类型：{config.metric_type}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {config.match_keys.length === 0 ? (
                          <span className="text-[var(--text-muted)]">-</span>
                        ) : (
                          config.match_keys.map((k, i) => (
                            <span key={i} className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--accent-color)]/10 text-[var(--accent-color)] border border-[var(--border-color)]">{k}</span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {config.exclude_keys.length === 0 ? (
                          <span className="text-[var(--text-muted)]">-</span>
                        ) : (
                          config.exclude_keys.map((k, i) => (
                            <span key={i} className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--text-danger)]/10 text-[var(--text-danger)] border border-[var(--border-color)]">{k}</span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)] max-w-xs truncate" title={config.description}>{config.description || '-'}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEdit(config)}
                          className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10"
                          title="编辑"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => openDelete(config)}
                          className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-danger)] hover:bg-[var(--text-danger)]/10"
                          title="删除"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span>共 {pagination.total} 条指标配置</span>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span>每页</span>
              <select
                value={pageSize}
                onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
                className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)]"
              >
                {PAGE_SIZE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <span>条</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-[var(--text-primary)]">{page} / {paginationCtrl.totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(paginationCtrl.totalPages, p + 1))}
                disabled={page === paginationCtrl.totalPages}
                className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight size={14} />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span>跳至</span>
              <input
                type="number"
                value={paginationCtrl.pageInput}
                onChange={e => paginationCtrl.setPageInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') paginationCtrl.jump() }}
                placeholder={String(page)}
                className="w-10 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] text-center"
              />
              <span>页</span>
              <button
                onClick={paginationCtrl.jump}
                className="px-2 py-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
              >
                GO
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-auto bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
              <div className="text-sm font-medium text-[var(--text-primary)]">{editingId ? '编辑指标配置' : '新建指标配置'}</div>
              <button onClick={closeModal} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-4">
              {formError && <div className="px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{formError}</div>}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-muted)]">指标名称</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="例如：CPU 使用率"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-muted)]">指标类型</label>
                  <input
                    type="text"
                    value={form.metric_type}
                    onChange={e => setForm(prev => ({ ...prev, metric_type: e.target.value }))}
                    placeholder="例如：cpu / mem / portStatus"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-muted)]">排序</label>
                  <input
                    type="number"
                    value={form.sort_order}
                    onChange={e => setForm(prev => ({ ...prev, sort_order: parseInt(e.target.value, 10) || 0 }))}
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-muted)]">描述</label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="指标用途说明"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[var(--text-muted)]">匹配键值</label>
                  <button onClick={addMatchKey} className="flex items-center gap-1 text-[10px] text-[var(--accent-color)] hover:underline">
                    <Plus size={12} /> 添加
                  </button>
                </div>
                <div className="space-y-2">
                  {form.match_keys.map((key, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <GripVertical size={14} className="text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={key}
                        onChange={e => updateMatchKey(index, e.target.value)}
                        placeholder="支持 * 通配符，例如：*system.cpu.util*"
                        className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                      />
                      <button
                        onClick={() => removeMatchKey(index)}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-danger)] hover:bg-[var(--text-danger)]/10"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[var(--text-muted)]">排除键值</label>
                  <button onClick={addExcludeKey} className="flex items-center gap-1 text-[10px] text-[var(--accent-color)] hover:underline">
                    <Plus size={12} /> 添加
                  </button>
                </div>
                <div className="space-y-2">
                  {form.exclude_keys.map((key, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <GripVertical size={14} className="text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={key}
                        onChange={e => updateExcludeKey(index, e.target.value)}
                        placeholder="支持 * 通配符，例如：*vlan*"
                        className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                      />
                      <button
                        onClick={() => removeExcludeKey(index)}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-danger)] hover:bg-[var(--text-danger)]/10"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border-color)]">
              <button
                onClick={closeModal}
                className="px-4 py-2 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/50"
              >
                取消
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl p-4">
            <div className="text-sm font-medium text-[var(--text-primary)] mb-2">确认删除</div>
            <div className="text-xs text-[var(--text-secondary)] mb-4">
              确定要删除指标配置 <span className="text-[var(--text-primary)] font-medium">{deleteName}</span> 吗？删除后将无法恢复。
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={closeDelete}
                className="px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                取消
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-3 py-1.5 rounded bg-[var(--text-danger)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? '删除中...' : '删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
