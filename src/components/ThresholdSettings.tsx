import { useCallback, useEffect, useState } from 'react'
import { useTemplateMetricStore, SelectedItem } from '@/stores/templateMetricStore'
import { useThresholdStore, type ThresholdLevel } from '@/stores/thresholdStore'
import { Trash2, RefreshCw, X, Search, Check, ChevronRight, Monitor, AlertTriangle, Plus } from 'lucide-react'

interface TemplateItem {
  itemid: string
  name: string
  key_: string
  units?: string
}

interface TemplateInfo {
  templateid: string
  name: string
  hosts?: unknown[]
}

// 模板监控项选择弹窗
function TemplateItemModal({ isOpen, onClose, template, onSave, existingItems }: {
  isOpen: boolean
  onClose: () => void
  template: { templateid: string; name: string } | null
  onSave: (items: SelectedItem[]) => void
  existingItems: SelectedItem[]
}) {
  const [items, setItems] = useState<TemplateItem[]>([])
  const [prototypes, setPrototypes] = useState<TemplateItem[]>([])
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')

  const fetchItems = useCallback(async (templateId: string) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/host-config/templates/${templateId}/items`)
      const d = await res.json()
      if (d.success) {
        setItems(d.data?.items || [])
        setPrototypes(d.data?.prototypes || [])
      }
    } catch { /* no-op */ }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (isOpen && template) {
      // 初始化已选中的监控项
      setSelectedItems(new Set(existingItems.map(i => i.itemid)))
      fetchItems(template.templateid)
    }
  }, [isOpen, template, existingItems, fetchItems])

  const toggleItem = (itemid: string) => {
    const newSet = new Set(selectedItems)
    if (newSet.has(itemid)) {
      newSet.delete(itemid)
    } else {
      newSet.add(itemid)
    }
    setSelectedItems(newSet)
  }

  const handleConfirm = () => {
    const allItems = [...items, ...prototypes]
    const selected: SelectedItem[] = []
    for (const itemid of selectedItems) {
      const item = allItems.find(i => i.itemid === itemid)
      if (item) {
        selected.push({
          itemid: item.itemid,
          name: item.name,
          key: item.key_,
          units: item.units || '',
          isPrototype: prototypes.some(p => p.itemid === itemid)
        })
      }
    }
    onSave(selected)
    onClose()
  }

  // 过滤监控项
  const filteredItems = items.filter(i =>
    (i.key_?.toLowerCase().includes(search.toLowerCase()) ||
     i.name?.toLowerCase().includes(search.toLowerCase()))
  )
  const filteredPrototypes = prototypes.filter(i =>
    (i.key_?.toLowerCase().includes(search.toLowerCase()) ||
     i.name?.toLowerCase().includes(search.toLowerCase()))
  )

  if (!isOpen || !template) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-[var(--bg-secondary)] rounded-lg border border-[var(--border-color)] w-[700px] max-h-[80vh] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
          <span className="text-sm font-semibold text-[var(--text-primary)]">配置关键指标 - {template.name}</span>
          <button onClick={onClose} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <X size={16} />
          </button>
        </div>

        {/* 搜索框 */}
        <div className="p-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2 px-3 py-2 bg-[var(--bg-card)] rounded border border-[var(--border-color)]">
            <Search size={14} className="text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="搜索监控项..."
              className="flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        {/* 监控项列表 */}
        <div className="flex-1 overflow-auto p-3 max-h-[400px]">
          {loading ? (
            <div className="text-xs text-[var(--text-muted)] text-center py-4">加载中...</div>
          ) : (
            <>
              {/* 普通监控项 */}
              {filteredItems.length > 0 && (
                <div className="mb-3">
                  <div className="text-[10px] text-[var(--text-muted)] mb-2">模板监控项 ({filteredItems.length})</div>
                  <div className="space-y-1">
                    {filteredItems.map(item => (
                      <div
                        key={item.itemid}
                        onClick={() => toggleItem(item.itemid)}
                        className={`flex items-center gap-3 px-3 py-2 rounded cursor-pointer hover:bg-[var(--bg-card)] ${selectedItems.has(item.itemid) ? 'bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30' : 'border border-[var(--border-color)]/50'}`}
                      >
                        <div className={`w-5 h-5 rounded border flex items-center justify-center ${selectedItems.has(item.itemid) ? 'border-[var(--accent-color)] bg-[var(--accent-color)]' : 'border-[var(--border-color)]'}`}>
                          {selectedItems.has(item.itemid) && <Check size={12} className="text-[var(--bg-secondary)]" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs text-[var(--text-primary)]">{item.name}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{item.key_}</div>
                        </div>
                        {item.units && (
                          <span className="text-[10px] text-[var(--text-secondary)] px-1.5 py-0.5 bg-[var(--border-color)]/30 rounded">{item.units}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 监控项原型 */}
              {filteredPrototypes.length > 0 && (
                <div>
                  <div className="text-[10px] text-[var(--text-muted)] mb-2">监控项原型（自动发现） ({filteredPrototypes.length})</div>
                  <div className="space-y-1">
                    {filteredPrototypes.map(item => (
                      <div
                        key={item.itemid}
                        onClick={() => toggleItem(item.itemid)}
                        className={`flex items-center gap-3 px-3 py-2 rounded cursor-pointer hover:bg-[var(--bg-card)] ${selectedItems.has(item.itemid) ? 'bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30' : 'border border-[var(--border-color)]/50'}`}
                      >
                        <div className={`w-5 h-5 rounded border flex items-center justify-center ${selectedItems.has(item.itemid) ? 'border-[var(--accent-color)] bg-[var(--accent-color)]' : 'border-[var(--border-color)]'}`}>
                          {selectedItems.has(item.itemid) && <Check size={12} className="text-[var(--bg-secondary)]" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs text-[var(--text-primary)]">{item.name}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{item.key_}</div>
                        </div>
                        {item.units && (
                          <span className="text-[10px] text-[var(--text-secondary)] px-1.5 py-0.5 bg-[var(--border-color)]/30 rounded">{item.units}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredItems.length === 0 && filteredPrototypes.length === 0 && (
                <div className="text-xs text-[var(--text-muted)] text-center py-4">无匹配监控项</div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border-color)]">
          <span className="text-xs text-[var(--text-muted)]">已选择 {selectedItems.size} 项关键指标</span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              取消
            </button>
            <button
              onClick={handleConfirm}
              className="px-3 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-xs font-semibold text-[var(--bg-secondary)]"
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// 颜色选择器
function ColorDot({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <label className="relative w-6 h-6 rounded-full border border-[var(--border-color)] shrink-0 cursor-pointer overflow-hidden" style={{ backgroundColor: color }}>
      <input
        type="color"
        value={color}
        onChange={e => onChange(e.target.value)}
        className="absolute inset-0 opacity-0 cursor-pointer"
      />
    </label>
  )
}

// 单类阈值编辑器（CPU/内存/磁盘/温度）
function ThresholdTypeEditor({ type, title, unit = '%' }: { type: 'cpu' | 'mem' | 'disk' | 'temp'; title: string; unit?: string }) {
  const { thresholds, loaded, addLevel, updateLevel, removeLevel, loadFromServer } = useThresholdStore()

  useEffect(() => {
    if (!loaded) loadFromServer()
  }, [loaded, loadFromServer])

  const levels = thresholds.global[type] || []

  const handleAdd = () => {
    const nextValue = levels.length > 0 ? Math.min(100, Math.max(0, Math.round(levels[levels.length - 1].maxValue + 10))) : 80
    addLevel(type, {
      id: crypto.randomUUID(),
      name: '警告',
      maxValue: nextValue,
      color: '#facc15',
    })
  }

  return (
    <div className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] p-2.5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-[var(--text-primary)]">{title}</span>
        <button
          onClick={handleAdd}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] text-[10px] hover:bg-[var(--accent-color)]/20"
        >
          <Plus size={10} /> 添加
        </button>
      </div>
      <div className="space-y-1">
        {levels.length === 0 && (
          <div className="text-[10px] text-[var(--text-muted)] py-1">未配置阈值</div>
        )}
        {levels.map(level => (
          <div key={level.id} className="flex items-center gap-1">
            <ColorDot color={level.color} onChange={c => updateLevel(type, level.id, { color: c })} />
            <input
              type="text"
              value={level.name}
              onChange={e => updateLevel(type, level.id, { name: e.target.value })}
              placeholder="级别"
              className="flex-[2] min-w-0 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={level.maxValue}
              onChange={e => updateLevel(type, level.id, { maxValue: Number(e.target.value) })}
              className="flex-1 min-w-0 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)] text-right"
            />
            <span className="text-[10px] text-[var(--text-muted)] shrink-0">{unit}</span>
            <button
              onClick={() => removeLevel(type, level.id)}
              className="p-0.5 rounded text-[var(--text-secondary)] hover:text-red-400 hover:bg-red-500/10 shrink-0"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-1.5 text-[10px] text-[var(--text-muted)] truncate" title="数值 ≥ 阈值时取该档颜色；按阈值从大到小匹配">
        数值 ≥ 阈值取色
      </div>
    </div>
  )
}

export default function ThresholdSettings() {
  const { configs, setConfig, removeConfig, clearAll, loadFromServer } = useTemplateMetricStore()

  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<{ templateid: string; name: string } | null>(null)

  // 加载模板列表
  const fetchTemplates = useCallback(async () => {
    setLoadingTemplates(true)
    try {
      const res = await fetch('/api/host-config/templates')
      const d = await res.json()
      if (d.success) {
        setTemplates(d.data || [])
      }
    } catch { /* no-op */ }
    setLoadingTemplates(false)
  }, [])

  // 加载配置
  useEffect(() => {
    loadFromServer()
    fetchTemplates()
  }, [loadFromServer, fetchTemplates])

  // 模板指标配置处理
  const handleOpenTemplate = (template: TemplateInfo) => {
    setSelectedTemplate({ templateid: template.templateid, name: template.name })
    setModalOpen(true)
  }

  const handleSaveTemplateItems = (items: SelectedItem[]) => {
    if (selectedTemplate) {
      setConfig(selectedTemplate.templateid, selectedTemplate.name, items)
    }
  }

  const handleRemoveTemplateConfig = (templateId: string) => {
    if (confirm('确定要移除该模板的关键指标配置吗？')) {
      removeConfig(templateId)
    }
  }

  const handleReset = () => {
    if (confirm('确定要重置为默认配置吗？')) {
      localStorage.removeItem('threshold_config')
      localStorage.removeItem('template_metric_config')
      clearAll()
      window.location.reload()
    }
  }

  // 获取模板的配置
  const getTemplateConfig = (templateId: string) => {
    return configs.find(c => c.templateId === templateId)
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold text-[var(--text-primary)]">主机个性化配置</h1>
            <p className="text-[10px] text-[var(--text-muted)] mt-0.5">配置各模板的关键监控指标</p>
          </div>
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
          >
            <RefreshCw size={12} />
            重置默认
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto px-6 py-4 space-y-6">
        {/* 阈值配置 */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={14} className="text-[var(--accent-color)]" />
            <h2 className="text-sm font-medium text-[var(--text-primary)]">阈值配置</h2>
            <span className="text-[10px] text-[var(--text-muted)]">配置 CPU/内存/磁盘使用率及温度的颜色阈值，用于主机列表和网络设备列表着色</span>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <ThresholdTypeEditor type="cpu" title="CPU 使用率" />
            <ThresholdTypeEditor type="mem" title="内存使用率" />
            <ThresholdTypeEditor type="disk" title="磁盘使用率" />
            <ThresholdTypeEditor type="temp" title="温度" unit="°C" />
          </div>
        </section>

        {/* 关键指标配置 */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Monitor size={14} className="text-[var(--accent-color)]" />
            <h2 className="text-sm font-medium text-[var(--text-primary)]">关键指标</h2>
            <span className="text-[10px] text-[var(--text-muted)]">配置各模板的关键监控项，用于巡检报告</span>
          </div>

          {loadingTemplates ? (
            <div className="text-xs text-[var(--text-muted)] text-center py-4">加载模板列表...</div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {templates.map(template => {
                const config = getTemplateConfig(template.templateid)
                const selectedCount = config?.selectedItems?.length || 0

                return (
                  <div
                    key={template.templateid}
                    className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] p-3 group hover:border-[var(--accent-color)]/30"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">{template.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleOpenTemplate(template)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--accent-color)]/10 text-[var(--accent-color)] text-[10px] hover:bg-[var(--accent-color)]/20"
                        >
                          <ChevronRight size={10} />
                          配置指标
                        </button>
                        {selectedCount > 0 && (
                          <button
                            onClick={() => handleRemoveTemplateConfig(template.templateid)}
                            className="p-1 rounded text-[var(--text-secondary)] hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover:opacity-100"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 显示已选中的指标 */}
                    <div className="text-[10px] text-[var(--text-muted)]">
                      主机数量: {template.hosts?.length || 0}
                    </div>

                    {selectedCount > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {config!.selectedItems.slice(0, 5).map(item => (
                          <span key={item.itemid} className="px-1.5 py-0.5 bg-[var(--accent-secondary)]/10 text-[var(--accent-secondary)] text-[10px] rounded truncate max-w-[120px]">
                            {item.name}
                          </span>
                        ))}
                        {selectedCount > 5 && (
                          <span className="px-1.5 py-0.5 bg-[var(--border-color)]/30 text-[var(--text-muted)] text-[10px] rounded">
                            +{selectedCount - 5}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2 text-[10px] text-[var(--text-muted)]">
                        未配置关键指标
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* 模板监控项选择弹窗 */}
      <TemplateItemModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        template={selectedTemplate}
        onSave={handleSaveTemplateItems}
        existingItems={selectedTemplate ? getTemplateConfig(selectedTemplate.templateid)?.selectedItems || [] : []}
      />
    </div>
  )
}
