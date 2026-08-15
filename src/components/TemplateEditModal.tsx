import { useState, useEffect, useRef, useCallback } from 'react'
import { X, Save, Filter, FileText, Link2, Hash, Layers } from 'lucide-react'

interface TemplateGroup {
  groupid: string
  name: string
}

interface TemplateMacro {
  globalmacroid: string
  macro: string
  value: string
  description: string
  type: string
}

interface TemplateValueMap {
  valuemapid: string
  name: string
  mappings: { value: string; newvalue: string }[]
}

interface TemplateDetail {
  templateid: string
  name: string
  groups: { groupid: string; name: string }[]
  parentTemplates: { templateid: string; name: string }[]
  linkedTemplates: { templateid: string; name: string }[]
  macros: TemplateMacro[]
  inheritedMacros: TemplateMacro[]
  valueMaps: TemplateValueMap[]
}

interface TemplateEditModalProps {
  templateid: string
  allGroups: TemplateGroup[]
  onClose: () => void
  onSaved: () => void
}

const TABS = ['模板宏', '继承模板的宏', '值映射']

export default function TemplateEditModal({ templateid, allGroups, onClose, onSaved }: TemplateEditModalProps) {
  const [detail, setDetail] = useState<TemplateDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [name, setName] = useState('')
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([])
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const [activeTab, setActiveTab] = useState('模板宏')

  const groupDropdownRef = useRef<HTMLDivElement>(null)

  const fetchDetail = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/templates/${templateid}`)
      const d = await res.json()
      if (d.success) {
        setDetail(d.data)
        setName(d.data.name)
        setSelectedGroupIds((d.data.groups || []).map((g: TemplateGroup) => g.groupid))
      } else {
        setError(d.error || '获取模板详情失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setLoading(false)
    }
  }, [templateid])

  useEffect(() => {
    fetchDetail()
  }, [fetchDetail])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds(prev => prev.includes(gid) ? prev.filter(id => id !== gid) : [...prev, gid])
  }

  const selectedGroupNames = allGroups.filter(g => selectedGroupIds.includes(g.groupid)).map(g => g.name)

  const handleSave = async () => {
    if (!name.trim()) {
      setError('模板名称不能为空')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`/api/templates/${templateid}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), groupIds: selectedGroupIds }),
      })
      const d = await res.json()
      if (d.success) {
        onSaved()
      } else {
        setError(d.error || '保存失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const linkedTemplateList = [
    ...(detail?.parentTemplates || []).map(t => ({ ...t, role: '链接的模板' as const })),
    ...(detail?.linkedTemplates || []).map(t => ({ ...t, role: '关联到模板' as const })),
  ]

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[720px] max-w-[95vw] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-color)]">
          <h3 className="text-sm font-bold text-[var(--accent-color)]">编辑模板</h3>
          <button onClick={onClose} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-5 space-y-4">
          {error && <div className="px-3 py-2 rounded bg-red-500/10 border border-red-500/30 text-xs text-[var(--text-danger)]">{error}</div>}

          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">加载中...</div>
          ) : (
            <>
              {/* 模板名称编辑框 */}
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--text-muted)]">模板名称</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                />
              </div>

              {/* 模板组选择 */}
              <div className="space-y-1.5" ref={groupDropdownRef}>
                <label className="text-xs text-[var(--text-muted)]">模板组</label>
                <div className="relative">
                  <button
                    onClick={() => setGroupDropdownOpen(v => !v)}
                    className="w-full flex items-center gap-1.5 px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded text-sm text-[var(--text-primary)] hover:border-[var(--accent-color)]/50"
                  >
                    <Filter size={12} className="text-[var(--text-muted)]" />
                    <span className="truncate">
                      {selectedGroupIds.length === 0 ? '未选择模板组' : selectedGroupNames.join(', ')}
                    </span>
                  </button>
                  {groupDropdownOpen && (
                    <div className="absolute top-full left-0 mt-1 w-full max-h-52 overflow-auto bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
                      {allGroups.map(g => (
                        <label
                          key={g.groupid}
                          className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedGroupIds.includes(g.groupid)}
                            onChange={() => toggleGroup(g.groupid)}
                            className="rounded border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--accent-color)] focus:ring-0"
                          />
                          <span className="truncate">{g.name}</span>
                        </label>
                      ))}
                      {allGroups.length === 0 && <div className="px-3 py-2 text-xs text-[var(--text-muted)]">暂无模板组</div>}
                    </div>
                  )}
                </div>
              </div>

              {/* 模板列表 */}
              <div className="space-y-1.5">
                <label className="text-xs text-[var(--text-muted)]">模板列表</label>
                <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg overflow-hidden">
                  {linkedTemplateList.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[var(--text-muted)]">无关联模板</div>
                  ) : (
                    <table className="w-full text-xs">
                    <thead className="bg-[var(--bg-hover)]">
                      <tr>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">名称</th>
                        <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">关系</th>
                      </tr>
                    </thead>
                      <tbody>
                        {linkedTemplateList.map(t => (
                          <tr key={`${t.role}-${t.templateid}`} className="border-b border-[var(--table-border)]">
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5 text-[var(--text-primary)]">
                                <FileText size={12} className="text-[var(--text-muted)]" />
                                <span className="truncate max-w-[280px]" title={t.name}>{t.name}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] ${t.role === '链接的模板' ? 'bg-[var(--accent-color)]/10 text-[var(--accent-color)]' : 'bg-[#ff9f43]/10 text-[#ff9f43]'}`}>
                                {t.role === '链接的模板' ? <Link2 size={10} /> : <Layers size={10} />}
                                {t.role}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* 宏 / 值映射 标签页 */}
              <div className="space-y-2">
                <div className="flex items-center gap-1 border-b border-[var(--border-color)]">
                  {TABS.map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${activeTab === tab ? 'text-[var(--accent-color)] border-[var(--accent-color)]' : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)]'}`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>

                <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg overflow-hidden min-h-[120px]">
                  {activeTab === '模板宏' && (
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--bg-hover)]">
                        <tr>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">宏</th>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">值</th>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">描述</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detail?.macros || []).length === 0 ? (
                          <tr><td colSpan={3} className="px-3 py-4 text-center text-[var(--text-muted)]">无模板宏</td></tr>
                        ) : (
                          detail?.macros.map(m => (
                            <tr key={m.globalmacroid} className="border-b border-[var(--table-border)]">
                              <td className="px-3 py-2 font-mono text-[var(--text-primary)]"><span className="flex items-center gap-1"><Hash size={10} className="text-[var(--text-muted)]" />{m.macro}</span></td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">{m.value}</td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">{m.description || '-'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {activeTab === '继承模板的宏' && (
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--bg-hover)]">
                        <tr>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">宏</th>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">值</th>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">描述</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detail?.inheritedMacros || []).length === 0 ? (
                          <tr><td colSpan={3} className="px-3 py-4 text-center text-[var(--text-muted)]">无继承宏</td></tr>
                        ) : (
                          detail?.inheritedMacros.map((m, i) => (
                            <tr key={`${m.globalmacroid}-${i}`} className="border-b border-[var(--table-border)]">
                              <td className="px-3 py-2 font-mono text-[var(--text-primary)]"><span className="flex items-center gap-1"><Hash size={10} className="text-[var(--text-muted)]" />{m.macro}</span></td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">{m.value}</td>
                              <td className="px-3 py-2 text-[var(--text-secondary)]">{m.description || '-'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {activeTab === '值映射' && (
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--bg-hover)]">
                        <tr>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">名称</th>
                          <th className="text-left px-3 py-2 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)]">映射</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detail?.valueMaps || []).length === 0 ? (
                          <tr><td colSpan={2} className="px-3 py-4 text-center text-[var(--text-muted)]">无值映射</td></tr>
                        ) : (
                          detail?.valueMaps.map(vm => (
                            <tr key={vm.valuemapid} className="border-b border-[var(--table-border)]">
                              <td className="px-3 py-2 text-[var(--text-primary)]">{vm.name}</td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1">
                                  {vm.mappings.map((mapping, idx) => (
                                    <span key={idx} className="px-1.5 py-0.5 rounded bg-[var(--border-color)] text-[var(--text-secondary)]">
                                      {mapping.value} → {mapping.newvalue}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[var(--border-color)]">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/50"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving || loading}
            className="flex items-center gap-1 px-4 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <Save size={12} />
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}
