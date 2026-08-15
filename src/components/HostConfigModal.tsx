import { useState, useEffect, useRef, useCallback } from 'react'
import { X, Plus, ChevronDown, Filter, Server, GripVertical } from 'lucide-react'
import type { HostWidgetConfig, ColumnConfig, BuiltinColumnKey, HostTag } from './hostConfigTypes'
import { BUILTIN_LABELS, DEFAULT_BASE_COLOR, makeDefaultHostColumns } from './hostConfigTypes'

interface HostGroup {
  groupid: string
  name: string
}

interface Host {
  hostid: string
  name: string
}

interface Item {
  itemid: string
  name: string
  key_: string
  units: string
}

interface HostConfigModalProps {
  onClose: () => void
  onSave: (config: HostWidgetConfig) => void
  initialConfig?: HostWidgetConfig
  currentHostId?: string  // 当前编辑的主机ID（用于筛选监控项）
  allHostsMode?: boolean  // 编辑「所有主机」配置时隐藏主机范围选择，使用样本主机加载监控项
}

// Zabbix 前排主机构件采用 Material Design 调色板（对齐 9.png）
// 每个子数组是一个色相列（由浅到深：50→900）
const MATERIAL_PALETTE: string[][] = [
  ['#FFEBEE', '#FFCDD2', '#EF9A9A', '#E57373', '#EF5350', '#F44336', '#E53935', '#D32F2F', '#C62828', '#B71C1C'],
  ['#FCE4EC', '#F8BBD0', '#F48FB1', '#F06292', '#EC407A', '#E91E63', '#D81B60', '#C2185B', '#AD1457', '#880E4F'],
  ['#F3E5F5', '#E1BEE7', '#CE93D8', '#BA68C8', '#AB47BC', '#9C27B0', '#8E24AA', '#7B1FA2', '#6A1B9A', '#4A148C'],
  ['#EDE7F6', '#D1C4E9', '#B39DDB', '#9575CD', '#7E57C2', '#673AB7', '#5E35B1', '#512DA8', '#4527A0', '#311B92'],
  ['#E8EAF6', '#C5CAE9', '#9FA8DA', '#7986CB', '#5C6BC0', '#3F51B5', '#3949AB', '#303F9F', '#283593', '#1A237E'],
  ['#E3F2FD', '#BBDEFB', '#90CAF9', '#64B5F6', '#42A5F5', '#2196F3', '#1E88E5', '#1976D2', '#1565C0', '#0D47A1'],
  ['#E1F5FE', '#B3E5FC', '#81D4FA', '#4FC3F7', '#29B6F6', '#03A9F4', '#039BE5', '#0288D1', '#0277BD', '#01579B'],
  ['#E0F7FA', '#B2EBF2', '#80DEEA', '#4DD0E1', '#26C6DA', '#00BCD4', '#00ACC1', '#0097A7', '#00838F', '#006064'],
  ['#E0F2F1', '#B2DFDB', '#80CBC4', '#4DB6AC', '#26A69A', '#009688', '#00897B', '#00796B', '#00695C', '#004D40'],
  ['#E8F5E9', '#C8E6C9', '#A5D6A7', '#81C784', '#66BB6A', '#4CAF50', '#43A047', '#388E3C', '#2E7D32', '#1B5E20'],
  ['#F1F8E9', '#DCEDC8', '#C5E1A5', '#AED581', '#9CCC65', '#8BC34A', '#7CB342', '#689F38', '#558B2F', '#33691E'],
  ['#F9FBE7', '#F0F4C3', '#E6EE9C', '#DCE775', '#D4E157', '#CDDC39', '#C0CA33', '#AFB42B', '#9E9D24', '#827717'],
  ['#FFFDE7', '#FFF9C4', '#FFF59D', '#FFF176', '#FFEE58', '#FFEB3B', '#FDD835', '#FBC02D', '#F9A825', '#F57F17'],
  ['#FFF8E1', '#FFECB3', '#FFE082', '#FFD54F', '#FFCA28', '#FFC107', '#FFB300', '#FFA000', '#FF8F00', '#FF6F00'],
  ['#FFF3E0', '#FFE0B2', '#FFCC80', '#FFB74D', '#FFA726', '#FF9800', '#FB8C00', '#F57C00', '#EF6C00', '#E65100'],
  ['#FBE9E7', '#FFCCBC', '#FFAB91', '#FF8A65', '#FF7043', '#FF5722', '#F4511E', '#E64A19', '#D84315', '#BF360C'],
  ['#EFEBE9', '#D7CCC8', '#BCAAA4', '#A1887F', '#8D6E63', '#795548', '#6D4C41', '#5D4037', '#4E342E', '#3E2723'],
  ['#FAFAFA', '#F5F5F5', '#EEEEEE', '#E0E0E0', '#BDBDBD', '#9E9E9E', '#757575', '#616161', '#424242', '#212121'],
  ['#ECEFF1', '#CFD8DC', '#B0BEC5', '#90A4AE', '#78909C', '#607D8B', '#546E7A', '#455A64', '#37474F', '#263238'],
]

// 阈值默认色序：黄 → 橙 → 红（对齐 9.png）
const THRESHOLD_COLORS = ['#FFEB3B', '#FF9800', '#F44336', '#9C27B0', '#2196F3']

const TAG_OPERATORS: { value: HostTag['operator']; label: string; hasValue: boolean }[] = [
  { value: 'contains', label: '包含', hasValue: true },
  { value: 'equals', label: '等于', hasValue: true },
  { value: 'notlike', label: '不包含', hasValue: true },
  { value: 'notequal', label: '不等于', hasValue: true },
  { value: 'exists', label: '存在', hasValue: false },
  { value: 'notexists', label: '不存在', hasValue: false },
]

const inputCls = 'w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)]'
const smallInputCls = 'w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)]'

export default function HostConfigModal({ onClose, onSave, initialConfig, currentHostId, allHostsMode }: HostConfigModalProps) {
  const [name, setName] = useState(initialConfig?.name ?? (allHostsMode ? '所有主机' : ''))
  const [showTitle, setShowTitle] = useState(initialConfig?.showTitle ?? true)
  const [refreshInterval, setRefreshInterval] = useState(initialConfig?.refreshInterval ?? '60')
  const [hostGroupIds, setHostGroupIds] = useState<string[]>(() => {
    // 如果指定了currentHostId，不显示主机群组（只显示该主机）
    if (currentHostId) return []
    return initialConfig?.hostGroupIds ?? []
  })
  const [hostIds, setHostIds] = useState<string[]>(() => {
    // 如果指定了currentHostId，只显示该主机
    if (currentHostId) return [currentHostId]
    return initialConfig?.hostIds ?? []
  })
  const [tagEvalType, setTagEvalType] = useState<'and' | 'or'>(initialConfig?.tagEvalType ?? 'and')
  const [tags, setTags] = useState<HostTag[]>(initialConfig?.tags ?? [])
  const [showMaintenance, setShowMaintenance] = useState(initialConfig?.showMaintenance ?? false)
  const [columns, setColumns] = useState<ColumnConfig[]>(() => {
    // 如果指定了currentHostId，显示该主机的列配置
    if (currentHostId && initialConfig?.columns) {
      return initialConfig.columns.map(col => {
        const hostItemsForCol = col.hostItems?.[currentHostId]
        if (hostItemsForCol && col.dataSourceType === 'itemValue') {
          return {
            ...col,
            itemNames: hostItemsForCol,
            itemName: hostItemsForCol[0] || col.itemName,
          }
        }
        return col
      })
    }
    // 已有列：直接沿用
    if (initialConfig?.columns && initialConfig.columns.length > 0) return initialConfig.columns
    // 编辑一个已选择主机群组/主机但没有列的构件时，自动填充「所有主机」默认列
    const hasScope = allHostsMode || (initialConfig?.hostGroupIds?.length ?? 0) > 0 || (initialConfig?.hostIds?.length ?? 0) > 0
    return hasScope ? makeDefaultHostColumns() : []
  })
  const [orderBy, setOrderBy] = useState<string>(initialConfig?.orderBy ?? '')
  const [orderDir, setOrderDir] = useState<'top' | 'bottom'>(initialConfig?.orderDir ?? 'top')
  const [hostLimit, setHostLimit] = useState<number>(initialConfig?.hostLimit ?? 100)
  const [sampleHostId, setSampleHostId] = useState<string>(() => {
    if (allHostsMode) return initialConfig?.sampleHostId ?? ''
    return ''
  })

  const [hostGroups, setHostGroups] = useState<HostGroup[]>([])
  const [hosts, setHosts] = useState<Host[]>([])
  const [availableItems, setAvailableItems] = useState<Item[]>([])

  // 加载主机组和主机
  useEffect(() => {
    fetch('/api/hosts/groups')
      .then(r => r.json())
      .then(d => { if (d.success) setHostGroups(d.data || []) })
      .catch(() => {})

    fetch('/api/hosts')
      .then(r => r.json())
      .then(d => { if (d.success) setHosts(d.data || []) })
      .catch(() => {})
  }, [])

  // 排序依据默认取第一列，若当前选择的列被移除则回退
  useEffect(() => {
    if (columns.length === 0) {
      if (orderBy) setOrderBy('')
      return
    }
    if (!columns.some(c => c.id === orderBy)) {
      setOrderBy(columns[0].id)
    }
  }, [columns, orderBy])

  /* ============ 主机群组 chip 选择 ============ */
  const [groupSearch, setGroupSearch] = useState('')
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const groupBoxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupBoxRef.current && !groupBoxRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const groupOptions = hostGroups.filter(g => {
    if (hostGroupIds.includes(g.groupid)) return false
    if (!groupSearch.trim()) return true
    return g.name.toLowerCase().includes(groupSearch.trim().toLowerCase())
  })

  const addGroup = (groupid: string) => {
    setHostGroupIds(prev => prev.includes(groupid) ? prev : [...prev, groupid])
    setGroupSearch('')
    // 首次选择主机群组时，自动填充「所有主机」默认列（名称/接口/可用性/状态/CPU/内存/磁盘/网络/运行时间）
    setColumns(prev => prev.length === 0 ? makeDefaultHostColumns() : prev)
  }
  const removeGroup = (groupid: string) => setHostGroupIds(prev => prev.filter(id => id !== groupid))

  /* ============ 主机选择弹窗 ============ */
  const [hostPickerOpen, setHostPickerOpen] = useState(false)
  const [pickerHosts, setPickerHosts] = useState<Host[]>([])
  const [pickerLoading, setPickerLoading] = useState(false)
  const [pickerGroupIds, setPickerGroupIds] = useState<string[]>([])
  const [pickerGroupSearch, setPickerGroupSearch] = useState('')
  const [pickerSelectedIds, setPickerSelectedIds] = useState<string[]>([])
  const [pickerGroupDropdownOpen, setPickerGroupDropdownOpen] = useState(false)
  const pickerGroupDropdownRef = useRef<HTMLDivElement>(null)

  const openHostPicker = useCallback(() => {
    setPickerGroupIds([...hostGroupIds])
    setPickerSelectedIds([...hostIds])
    setPickerGroupSearch('')
    setHostPickerOpen(true)
  }, [hostGroupIds, hostIds])

  // 主机群组过滤变化时重新加载主机（未选择群组时显示空态）
  useEffect(() => {
    if (!hostPickerOpen) return
    if (pickerGroupIds.length === 0) { setPickerHosts([]); return }
    setPickerLoading(true)
    const params = new URLSearchParams()
    pickerGroupIds.forEach(id => params.append('groupIds', id))
    params.append('status', 'enabled')  // 仅显示已启用主机，禁用主机过滤掉
    fetch(`/api/hosts?${params.toString()}`)
      .then(r => r.json())
      .then(d => { if (d.success) setPickerHosts(d.data || []) })
      .catch(() => setPickerHosts([]))
      .finally(() => setPickerLoading(false))
  }, [hostPickerOpen, pickerGroupIds])

  useEffect(() => {
    if (!hostPickerOpen) return
    const handler = (e: MouseEvent) => {
      if (pickerGroupDropdownRef.current && !pickerGroupDropdownRef.current.contains(e.target as Node)) {
        setPickerGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [hostPickerOpen])

  // 弹窗内主机群组 typeahead
  const pickerGroupOptions = hostGroups.filter(g => {
    if (pickerGroupIds.includes(g.groupid)) return false
    if (!pickerGroupSearch.trim()) return true
    return g.name.toLowerCase().includes(pickerGroupSearch.trim().toLowerCase())
  })
  const addPickerGroup = (groupid: string) => {
    setPickerGroupIds(prev => prev.includes(groupid) ? prev : [...prev, groupid])
    setPickerGroupSearch('')
  }
  const removePickerGroup = (groupid: string) => setPickerGroupIds(prev => prev.filter(id => id !== groupid))

  const pickerToggleAll = (checked: boolean) => {
    if (checked) {
      const set = new Set(pickerSelectedIds)
      pickerHosts.forEach(h => set.add(h.hostid))
      setPickerSelectedIds(Array.from(set))
    } else {
      const visibleIds = new Set(pickerHosts.map(h => h.hostid))
      setPickerSelectedIds(pickerSelectedIds.filter(id => !visibleIds.has(id)))
    }
  }

  const pickerToggleHost = (hostid: string) => {
    setPickerSelectedIds(prev => prev.includes(hostid) ? prev.filter(id => id !== hostid) : [...prev, hostid])
  }

  const confirmHostPicker = () => {
    setHostIds(pickerSelectedIds)
    setHostPickerOpen(false)
    // 选择主机后若尚无列，自动填充「所有主机」默认列
    if (pickerSelectedIds.length > 0) {
      setColumns(prev => prev.length === 0 ? makeDefaultHostColumns() : prev)
    }
  }

  const selectedHostChips = hostIds
    .map(id => ({ id, name: hosts.find(h => h.hostid === id)?.name || id }))
  const removeHost = (id: string) => setHostIds(prev => prev.filter(h => h !== id))

  // 加载监控项：优先使用currentHostId；所有主机模式使用样本主机；否则取已选主机的第一台/主机群组内的第一台主机
  useEffect(() => {
    let cancelled = false
    const resolveHostId = async (): Promise<string | undefined> => {
      // 优先使用传入的当前主机ID
      if (currentHostId) return currentHostId
      // 所有主机模式使用样本主机加载可选监控项
      if (allHostsMode) return sampleHostId || undefined
      if (hostIds.length > 0) return hostIds[0]
      if (hostGroupIds.length > 0) {
        const params = new URLSearchParams()
        hostGroupIds.forEach(id => params.append('groupIds', id))
        try {
          const d = await fetch(`/api/hosts?${params.toString()}`).then(r => r.json())
          if (d.success && Array.isArray(d.data) && d.data.length > 0) return d.data[0].hostid
        } catch { /* ignore */ }
      }
      return undefined
    }
    ;(async () => {
      const hostid = await resolveHostId()
      if (!hostid) { if (!cancelled) setAvailableItems([]); return }
      try {
        const d = await fetch(`/api/hosts/${hostid}/items`).then(r => r.json())
        if (!cancelled && d.success) setAvailableItems(d.data || [])
      } catch { /* ignore */ }
    })()
    return () => { cancelled = true }
  }, [currentHostId, hostIds, hostGroupIds, allHostsMode, sampleHostId])

  /* ============ 主机标签 ============ */
  const addTag = () => setTags(prev => [...prev, { tag: '', operator: 'contains', value: '' }])
  const changeTag = (index: number, field: keyof HostTag, value: string) => {
    setTags(prev => prev.map((t, i) => i === index ? { ...t, [field]: value } : t))
  }
  const removeTag = (index: number) => setTags(prev => prev.filter((_, i) => i !== index))

  /* ============ 列（更新字段）弹窗 ============ */
  const [columnDialogOpen, setColumnDialogOpen] = useState(false)
  const [columnDraft, setColumnDraft] = useState<ColumnConfig | null>(null)
  const [columnDraftIsNew, setColumnDraftIsNew] = useState(false)

  const openColumnDialog = (existing?: ColumnConfig) => {
    if (existing) {
      setColumnDraft({ ...existing, thresholds: existing.thresholds.map(t => ({ ...t })) })
      setColumnDraftIsNew(false)
    } else {
      setColumnDraft({
        id: Date.now().toString(),
        name: '',
        dataSourceType: 'itemValue',
        data: '',
        text: '',
        itemName: '',
        itemNames: [],
        color: DEFAULT_BASE_COLOR,
        displayValueAs: 'numeric',
        displayType: 'asis',
        thresholds: [],
        decimals: 2,
      })
      setColumnDraftIsNew(true)
    }
    setColumnDialogOpen(true)
  }

  const updateDraft = (field: keyof ColumnConfig, value: ColumnConfig[keyof ColumnConfig]) => {
    setColumnDraft(prev => {
      if (!prev) return prev
      const updated: ColumnConfig = { ...prev, [field]: value }
      if (field === 'dataSourceType') {
        if (value === 'hostName') { updated.data = ''; updated.text = ''; updated.itemNames = [] }
        else if (value === 'itemValue') { updated.text = '' }
        else if (value === 'text') { updated.data = ''; updated.itemName = ''; updated.itemNames = [] }
        else if (value === 'builtin') {
          updated.data = ''; updated.text = ''; updated.itemName = ''; updated.itemNames = []
          if (!updated.builtinKey) updated.builtinKey = 'cpu'
        }
      }
      if (field === 'builtinKey') {
        updated.builtinKey = value as BuiltinColumnKey
        if (!prev.name || prev.name === (prev.builtinKey ? BUILTIN_LABELS[prev.builtinKey] : '')) {
          updated.name = BUILTIN_LABELS[value as BuiltinColumnKey]
        }
        updated.displayType = (value === 'cpu' || value === 'memory' || value === 'disk') ? 'bar' : 'asis'
      }
      if (field === 'data' && value) {
        const item = availableItems.find(i => i.itemid === value)
        if (item) {
          updated.itemName = item.name
          if (!prev.name) updated.name = item.name
        }
      }
      if (field === 'itemNames') {
        const nms = (value as string[]) || []
        updated.itemNames = nms
        updated.itemName = nms[0] || ''
        const first = availableItems.find(i => i.name === nms[0])
        updated.data = first ? first.itemid : ''
        // 未命名时用首项名称自动填充
        if (!prev.name && nms.length > 0) updated.name = nms[0]
      }
      return updated
    })
  }

  const addDraftThreshold = () => setColumnDraft(prev => prev ? {
    ...prev,
    thresholds: [...prev.thresholds, { value: 0, color: THRESHOLD_COLORS[prev.thresholds.length % THRESHOLD_COLORS.length] }]
  } : prev)
  const changeDraftThreshold = (index: number, field: 'value' | 'color', value: number | string) => setColumnDraft(prev => prev ? {
    ...prev,
    thresholds: prev.thresholds.map((t, i) => i === index ? { ...t, [field]: value } : t)
  } : prev)
  const removeDraftThreshold = (index: number) => setColumnDraft(prev => prev ? {
    ...prev,
    thresholds: prev.thresholds.filter((_, i) => i !== index)
  } : prev)

  const applyColumnDialog = () => {
    if (!columnDraft) return
    if (!columnDraft.name.trim()) { alert('请输入名称'); return }
    if (columnDraft.dataSourceType === 'itemValue' && !columnDraft.data) { alert('请选择监控项'); return }
    if (columnDraft.dataSourceType === 'text' && !columnDraft.text.trim()) { alert('请输入文本'); return }
    if (columnDraftIsNew) {
      setColumns(prev => [...prev, columnDraft])
    } else {
      setColumns(prev => prev.map(c => c.id === columnDraft.id ? columnDraft : c))
    }
    setColumnDialogOpen(false)
    setColumnDraft(null)
  }

  const removeColumn = (id: string) => setColumns(prev => prev.filter(c => c.id !== id))

  // 列拖拽排序
  const dragIndex = useRef<number | null>(null)
  const handleDragStart = (index: number) => { dragIndex.current = index }
  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    const from = dragIndex.current
    if (from === null || from === index) return
    setColumns(prev => {
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(index, 0, moved)
      return next
    })
    dragIndex.current = index
  }
  const handleDragEnd = () => { dragIndex.current = null }

  const columnDataDesc = (c: ColumnConfig): string => {
    if (c.dataSourceType === 'hostName') return '主机名称'
    if (c.dataSourceType === 'text') return `文本: ${c.text || '-'}`
    if (c.dataSourceType === 'builtin') return `内置: ${c.builtinKey ? BUILTIN_LABELS[c.builtinKey] : c.name}`
    return c.itemName || availableItems.find(i => i.itemid === c.data)?.name || '监控项值'
  }

  const handleSubmit = () => {
    if (!name.trim()) { alert('请输入名称'); return }
    // 列可选：不加列时按所选主机群组渲染为「所有主机」完整指标列表（对齐 10.png）
    if (columns.length === 0 && hostGroupIds.length === 0 && hostIds.length === 0 && !allHostsMode) {
      alert('请至少添加一列，或选择主机群组/主机')
      return
    }

    // 所有主机模式：清空主机范围，保留样本主机ID
    if (allHostsMode) {
      onSave({
        name,
        showTitle,
        refreshInterval,
        hostGroupIds: [],
        hostIds: [],
        tagEvalType,
        tags,
        showMaintenance,
        columns,
        orderBy,
        orderDir,
        hostLimit,
        sampleHostId,
      })
      return
    }

    // 如果指定了currentHostId，将当前列配置的监控项映射到hostItems
    if (currentHostId && initialConfig) {
      const updatedColumns = (initialConfig.columns || []).map(col => {
        // 找到当前编辑的列（通过ID匹配）
        const editedCol = columns.find(c => c.id === col.id)
        if (!editedCol) return col
        if (editedCol.dataSourceType === 'itemValue') {
          const newHostItems = {
            ...(col.hostItems || {}),
            [currentHostId]: editedCol.itemNames || (editedCol.itemName ? [editedCol.itemName] : []),
          }
          return { ...editedCol, hostItems: newHostItems }
        }
        return editedCol
      })

      onSave({
        name,
        showTitle,
        refreshInterval,
        // 保存时使用原始配置的主机群组和主机，而不是当前的（因为currentHostId只影响编辑界面）
        hostGroupIds: initialConfig.hostGroupIds || [],
        hostIds: initialConfig.hostIds || [],
        tagEvalType,
        tags,
        showMaintenance,
        columns: updatedColumns,
        orderBy,
        orderDir,
        hostLimit,
      })
    } else {
      onSave({
        name,
        showTitle,
        refreshInterval,
        hostGroupIds,
        hostIds,
        tagEvalType,
        tags,
        showMaintenance,
        columns,
        orderBy,
        orderDir,
        hostLimit,
      })
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between p-4 border-b border-[var(--border-color)]">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">{allHostsMode ? '编辑所有主机' : '编辑构件'}</h2>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Content —— 标签式两列（label + field） */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 类型 + 显示标题 */}
          <FieldRow label="类型">
            <div className="flex items-center justify-between gap-4">
              <select
                value="tophosts"
                disabled
                className={`${inputCls} max-w-[200px] opacity-90 cursor-default`}
              >
                <option value="tophosts">前排主机</option>
              </select>
              <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] whitespace-nowrap cursor-pointer">
                显示标题
                <input
                  type="checkbox"
                  checked={showTitle}
                  onChange={e => setShowTitle(e.target.checked)}
                  className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--accent-color)] focus:ring-[var(--accent-color)]"
                />
              </label>
            </div>
          </FieldRow>

          {/* 名称 */}
          <FieldRow label="名称" required>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="默认使用类型名称"
              className={inputCls}
            />
          </FieldRow>

          {/* 刷新间隔 */}
          <FieldRow label="刷新间隔">
            <select
              value={refreshInterval}
              onChange={e => setRefreshInterval(e.target.value)}
              className={`${inputCls} max-w-[200px]`}
            >
              <option value="0">默认 (1 分)</option>
              <option value="30">30 秒</option>
              <option value="60">1 分钟</option>
              <option value="120">2 分钟</option>
              <option value="300">5 分钟</option>
              <option value="600">10 分钟</option>
            </select>
          </FieldRow>

          {/* 主机群组 —— chip 选择 */}
          <FieldRow label="主机群组">
            {allHostsMode ? (
              <div className="flex-1 min-h-[38px] flex items-center bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-1.5 text-sm text-[var(--text-muted)]">
                所有主机（范围不可调整）
              </div>
            ) : currentHostId ? (
              // 如果指定了currentHostId，不显示主机群组选择器
              <div className="flex-1 min-h-[38px] flex items-center bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-1.5 text-sm text-[var(--text-muted)]">
                编辑单个主机时不显示主机群组
              </div>
            ) : (
              // 否则显示主机群组选择器
              <div className="relative" ref={groupBoxRef}>
                <div className="flex items-stretch gap-2">
                  <div className="flex-1 min-h-[38px] flex flex-wrap items-center gap-1.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 focus-within:border-[var(--accent-color)]">
                    {hostGroupIds.map(id => {
                      const g = hostGroups.find(x => x.groupid === id)
                      return (
                        <span key={id} className="flex items-center gap-1 bg-[var(--border-color)]/60 text-[var(--text-primary)] text-xs rounded px-2 py-0.5">
                          {g?.name || id}
                          <button onClick={() => removeGroup(id)} className="text-[var(--text-secondary)] hover:text-[var(--text-danger)]">
                            <X size={11} />
                          </button>
                        </span>
                      )
                    })}
                    <input
                      type="text"
                      value={groupSearch}
                      onChange={e => { setGroupSearch(e.target.value); setGroupDropdownOpen(true) }}
                      onFocus={() => setGroupDropdownOpen(true)}
                      placeholder={hostGroupIds.length === 0 ? '在此输入搜索' : ''}
                      className="flex-1 min-w-[80px] bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setGroupDropdownOpen(v => !v)}
                    className="shrink-0 flex items-center gap-1 px-3 rounded-lg border border-[var(--border-color)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10 hover:border-[var(--accent-color)]/50 transition-colors"
                  >
                    选择 <ChevronDown size={14} />
                  </button>
                </div>
                {groupDropdownOpen && groupOptions.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-auto bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
                    {groupOptions.map(g => (
                      <button
                        key={g.groupid}
                        onClick={() => addGroup(g.groupid)}
                        className="w-full text-left px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </FieldRow>

          {/* 主机 —— chip + 选择弹窗 */}
          <FieldRow label="主机">
            {allHostsMode ? (
              <div className="flex-1 min-h-[38px] flex items-center bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-1.5 text-sm text-[var(--text-muted)]">
                全部主机
              </div>
            ) : currentHostId ? (
              // 如果指定了currentHostId，显示该主机名称（只读）
              <div className="flex-1 min-h-[38px] flex items-center gap-2 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-1.5">
                <span className="text-sm text-[var(--text-primary)]">
                  {hosts.find(h => h.hostid === currentHostId)?.name || currentHostId}
                </span>
                <span className="text-xs text-[var(--text-muted)]">(当前主机)</span>
              </div>
            ) : (
              // 否则显示主机选择器
              <div className="flex items-stretch gap-2">
                <div
                  className="flex-1 min-h-[38px] flex flex-wrap items-center gap-1.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 cursor-pointer"
                  onClick={openHostPicker}
                >
                  {selectedHostChips.length === 0 && (
                    <span className="text-sm text-[var(--text-muted)] px-1">点击选择主机</span>
                  )}
                  {selectedHostChips.map(h => (
                    <span key={h.id} className="flex items-center gap-1 bg-[var(--border-color)]/60 text-[var(--text-primary)] text-xs rounded px-2 py-0.5">
                      {h.name}
                      <button onClick={e => { e.stopPropagation(); removeHost(h.id) }} className="text-[var(--text-secondary)] hover:text-[var(--text-danger)]">
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={openHostPicker}
                  className="shrink-0 flex items-center gap-1 px-3 rounded-lg border border-[var(--border-color)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10 hover:border-[var(--accent-color)]/50 transition-colors"
                >
                  <Server size={14} /> 选择
                </button>
              </div>
            )}
          </FieldRow>

          {/* 所有主机模式：样本主机选择（用于加载可选监控项） */}
          {allHostsMode && (
            <FieldRow label="样本主机" required>
              <select
                value={sampleHostId}
                onChange={e => setSampleHostId(e.target.value)}
                className={`${inputCls} max-w-[400px]`}
              >
                <option value="">选择一台主机以加载监控项</option>
                {hosts.map(h => (
                  <option key={h.hostid} value={h.hostid}>{h.name}</option>
                ))}
              </select>
            </FieldRow>
          )}

          {/* 主机标签 */}
          <FieldRow label="主机标签">
            <div className="space-y-2">
              <div className="inline-flex rounded-lg border border-[var(--border-color)] overflow-hidden text-xs">
                <button
                  onClick={() => setTagEvalType('and')}
                  className={`px-3 py-1.5 transition-colors ${tagEvalType === 'and' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/30'}`}
                >与/或 (默认)</button>
                <button
                  onClick={() => setTagEvalType('or')}
                  className={`px-3 py-1.5 border-l border-[var(--border-color)] transition-colors ${tagEvalType === 'or' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/30'}`}
                >或</button>
              </div>

              {tags.map((t, i) => {
                const op = TAG_OPERATORS.find(o => o.value === t.operator)
                return (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={t.tag}
                      onChange={e => changeTag(i, 'tag', e.target.value)}
                      placeholder="标记"
                      className={`${smallInputCls} flex-1`}
                    />
                    <select
                      value={t.operator}
                      onChange={e => changeTag(i, 'operator', e.target.value)}
                      className={`${smallInputCls} w-24`}
                    >
                      {TAG_OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <input
                      type="text"
                      value={t.value}
                      onChange={e => changeTag(i, 'value', e.target.value)}
                      placeholder="值"
                      disabled={!op?.hasValue}
                      className={`${smallInputCls} flex-1 disabled:opacity-40`}
                    />
                    <button onClick={() => removeTag(i)} className="text-xs text-[var(--accent-color)] hover:underline whitespace-nowrap">移除</button>
                  </div>
                )
              })}
              <button onClick={addTag} className="text-xs text-[var(--accent-color)] hover:underline">添加</button>
            </div>
          </FieldRow>

          {/* 显示维修中主机 */}
          <FieldRow label="显示维修中主机">
            <input
              type="checkbox"
              checked={showMaintenance}
              onChange={e => setShowMaintenance(e.target.checked)}
              className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--accent-color)] focus:ring-[var(--accent-color)]"
            />
          </FieldRow>

          {/* 列 */}
          <FieldRow label="列" required>
            <div className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg overflow-hidden">
              <table className="w-full table-fixed text-xs">
                <thead>
                  <tr className="text-[var(--text-muted)]">
                    <th className="w-8"></th>
                    <th className="text-left px-3 py-2 font-semibold w-[30%]">名称</th>
                    <th className="text-left px-3 py-2 font-semibold w-[calc(70%-100px)]">数据</th>
                    <th className="text-right px-3 py-2 font-semibold w-[100px]">动作</th>
                  </tr>
                </thead>
                <tbody>
                  {columns.map((c, i) => (
                    <tr
                      key={c.id}
                      draggable
                      onDragStart={() => handleDragStart(i)}
                      onDragOver={e => handleDragOver(e, i)}
                      onDragEnd={handleDragEnd}
                      className="border-t border-[var(--border-color)] hover:bg-[var(--border-color)]/15"
                    >
                      <td className="px-2 py-2 text-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing align-top">
                        <GripVertical size={14} className="inline" />
                      </td>
                      <td className="px-3 py-2 text-[var(--text-primary)] align-top">
                        <span className="flex items-start gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1" style={{ backgroundColor: c.color }} />
                          <span className="break-words line-clamp-2">{c.name || '未命名'}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[var(--text-secondary)] italic align-top">
                        <div className="line-clamp-2">{columnDataDesc(c)}</div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap align-top">
                        <button onClick={() => openColumnDialog(c)} className="text-[var(--accent-color)] hover:underline mr-3">编辑</button>
                        <button onClick={() => removeColumn(c.id)} className="text-[var(--text-danger)] hover:underline">移除</button>
                      </td>
                    </tr>
                  ))}
                  {columns.length === 0 && (
                    <tr><td colSpan={4} className="px-3 py-4 text-center text-[var(--text-muted)]">暂无列，点击下方"添加"</td></tr>
                  )}
                </tbody>
              </table>
              <div className="px-3 py-2 border-t border-[var(--border-color)] flex items-center gap-4">
                <button onClick={() => openColumnDialog()} className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline">
                  <Plus size={12} /> 添加
                </button>
                <button onClick={() => setColumns(makeDefaultHostColumns())} className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)]">
                  <Server size={12} /> 默认列（所有主机）
                </button>
              </div>
            </div>
          </FieldRow>

          {/* 排序依据 */}
          <FieldRow label="排序" required>
            <select
              value={orderBy}
              onChange={e => setOrderBy(e.target.value)}
              className={`${inputCls} max-w-[240px]`}
            >
              {columns.length === 0 && <option value="">（请先添加列）</option>}
              {columns.map(c => <option key={c.id} value={c.id}>{c.name || '未命名'}</option>)}
            </select>
          </FieldRow>

          {/* 排序方向 */}
          <FieldRow label="排序">
            <div className="inline-flex rounded-lg border border-[var(--border-color)] overflow-hidden text-xs">
              <button
                onClick={() => setOrderDir('top')}
                className={`px-3 py-1.5 transition-colors ${orderDir === 'top' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/30'}`}
              >前 N 个</button>
              <button
                onClick={() => setOrderDir('bottom')}
                className={`px-3 py-1.5 border-l border-[var(--border-color)] transition-colors ${orderDir === 'bottom' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/30'}`}
              >倒数 N</button>
            </div>
          </FieldRow>

          {/* 主机限制 */}
          <FieldRow label="主机限制" required>
            <input
              type="number"
              min={1}
              max={1000}
              value={hostLimit}
              onChange={e => setHostLimit(Number(e.target.value))}
              className={`${inputCls} max-w-[140px]`}
            />
          </FieldRow>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2 p-4 border-t border-[var(--border-color)]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
          >取消</button>
          <button
            onClick={handleSubmit}
            className="px-4 py-2 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30 text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
          >应用</button>
        </div>
      </div>

      {/* 主机选择弹窗 —— 对齐 Zabbix：主机群组过滤 + 名称列表 */}
      {hostPickerOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60]">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="shrink-0 flex items-center justify-between p-4 border-b border-[var(--border-color)]">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">主机</h2>
              <button onClick={() => setHostPickerOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
                <X size={20} />
              </button>
            </div>

            {/* 主机群组过滤 */}
            <div className="shrink-0 px-4 py-3 border-b border-[var(--border-color)]">
              <div className="grid grid-cols-[80px_1fr] gap-3 items-start">
                <label className="text-sm text-[var(--text-secondary)] text-right pt-2">主机群组</label>
                <div className="relative" ref={pickerGroupDropdownRef}>
                  <div className="flex items-stretch gap-2">
                    <div className="flex-1 min-h-[38px] flex flex-wrap items-center gap-1.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 focus-within:border-[var(--accent-color)]">
                      {pickerGroupIds.map(id => {
                        const g = hostGroups.find(x => x.groupid === id)
                        return (
                          <span key={id} className="flex items-center gap-1 bg-[var(--border-color)]/60 text-[var(--text-primary)] text-xs rounded px-2 py-0.5">
                            {g?.name || id}
                            <button onClick={() => removePickerGroup(id)} className="text-[var(--text-secondary)] hover:text-[var(--text-danger)]">
                              <X size={11} />
                            </button>
                          </span>
                        )
                      })}
                      <input
                        type="text"
                        value={pickerGroupSearch}
                        onChange={e => { setPickerGroupSearch(e.target.value); setPickerGroupDropdownOpen(true) }}
                        onFocus={() => setPickerGroupDropdownOpen(true)}
                        placeholder={pickerGroupIds.length === 0 ? '在此输入搜索' : ''}
                        className="flex-1 min-w-[80px] bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerGroupDropdownOpen(v => !v)}
                      className="shrink-0 flex items-center gap-1 px-3 rounded-lg border border-[var(--border-color)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10 hover:border-[var(--accent-color)]/50 transition-colors"
                    >
                      选择 <ChevronDown size={14} />
                    </button>
                  </div>
                  {pickerGroupDropdownOpen && pickerGroupOptions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-auto bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
                      {pickerGroupOptions.map(g => (
                        <button
                          key={g.groupid}
                          onClick={() => addPickerGroup(g.groupid)}
                          className="w-full text-left px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 名称表头 */}
            <div className="shrink-0 flex items-center gap-2 px-4 py-2 border-b border-[var(--border-color)]">
              <input
                type="checkbox"
                disabled={pickerHosts.length === 0}
                checked={pickerHosts.length > 0 && pickerHosts.every(h => pickerSelectedIds.includes(h.hostid))}
                onChange={e => pickerToggleAll(e.target.checked)}
                className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--accent-color)] focus:ring-[var(--accent-color)] disabled:opacity-40"
              />
              <span className="text-sm text-[var(--text-secondary)]">名称</span>
              {pickerGroupIds.length > 0 && !pickerLoading && (
                <span className="ml-auto text-xs text-[var(--text-muted)]">共 {pickerHosts.length} 台 · 已选 {pickerSelectedIds.length} 台</span>
              )}
            </div>

            {/* 主机列表 / 空态 */}
            <div className="flex-1 min-h-0 overflow-auto">
              {pickerGroupIds.length === 0 ? (
                <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center gap-2 py-12">
                  <Filter size={40} className="text-[var(--text-muted)]" strokeWidth={1.2} />
                  <div className="text-sm text-[var(--text-muted)]">未设置过滤器</div>
                  <div className="text-xs text-[var(--text-muted)]">使用过滤器显示结果</div>
                </div>
              ) : pickerLoading ? (
                <div className="py-12 text-center text-[var(--text-muted)] text-sm">加载中...</div>
              ) : pickerHosts.length === 0 ? (
                <div className="py-12 text-center text-[var(--text-muted)] text-sm">无主机</div>
              ) : (
                <ul>
                  {pickerHosts.map(h => (
                    <li
                      key={h.hostid}
                      onClick={() => pickerToggleHost(h.hostid)}
                      className="flex items-center gap-2 px-4 py-2 border-b border-[var(--border-color)] hover:bg-[var(--border-color)]/20 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={pickerSelectedIds.includes(h.hostid)}
                        onChange={() => pickerToggleHost(h.hostid)}
                        onClick={e => e.stopPropagation()}
                        className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--accent-color)] focus:ring-[var(--accent-color)]"
                      />
                      <span className="text-sm text-[var(--accent-color)]">{h.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 p-4 border-t border-[var(--border-color)]">
              <button
                onClick={confirmHostPicker}
                className="px-4 py-2 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30 text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
              >选择</button>
              <button
                onClick={() => setHostPickerOpen(false)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
              >取消</button>
            </div>
          </div>
        </div>
      )}

      {/* 更新字段（列编辑）弹窗 */}
      {columnDialogOpen && columnDraft && (
        <ColumnDialog
          draft={columnDraft}
          isNew={columnDraftIsNew}
          availableItems={availableItems}
          onCancel={() => { setColumnDialogOpen(false); setColumnDraft(null) }}
          onApply={applyColumnDialog}
          updateDraft={updateDraft}
          addThreshold={addDraftThreshold}
          changeThreshold={changeDraftThreshold}
          removeThreshold={removeDraftThreshold}
        />
      )}
    </div>
  )
}

/* ============ 标签行布局组件 ============ */
function FieldRow({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-4 items-start">
      <label className="text-sm text-[var(--text-secondary)] text-right pt-2">
        {required && <span className="text-[var(--text-danger)] mr-0.5">*</span>}{label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/* ============ 更新字段弹窗组件 ============ */
interface ColumnDialogProps {
  draft: ColumnConfig
  isNew: boolean
  availableItems: Item[]
  onCancel: () => void
  onApply: () => void
  updateDraft: (field: keyof ColumnConfig, value: ColumnConfig[keyof ColumnConfig]) => void
  addThreshold: () => void
  changeThreshold: (index: number, field: 'value' | 'color', value: number | string) => void
  removeThreshold: (index: number) => void
}

function ColumnDialog({ draft, isNew, availableItems, onCancel, onApply, updateDraft, addThreshold, changeThreshold, removeThreshold }: ColumnDialogProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  // 数值型内置字段（CPU/内存/磁盘使用率）也支持阈值着色与小数位
  const isNumericBuiltin = draft.dataSourceType === 'builtin' && ['cpu', 'memory', 'disk'].includes(draft.builtinKey || '')
  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[70]">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col">
        <div className="shrink-0 flex items-center justify-between p-4 border-b border-[var(--border-color)]">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">更新字段</h2>
          <button onClick={onCancel} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 名称 */}
          <FieldRow label="名称" required>
            <input
              type="text"
              value={draft.name}
              onChange={e => updateDraft('name', e.target.value)}
              placeholder="显示名称"
              className={inputCls}
            />
          </FieldRow>

          {/* 数据 */}
          <FieldRow label="数据">
            <select
              value={draft.dataSourceType}
              onChange={e => updateDraft('dataSourceType', e.target.value)}
              className={`${inputCls} max-w-[200px]`}
            >
              <option value="hostName">主机名称</option>
              <option value="itemValue">监控项值</option>
              <option value="text">文本</option>
              <option value="builtin">内置字段</option>
            </select>
          </FieldRow>

          {/* 内置字段 */}
          {draft.dataSourceType === 'builtin' && (
            <FieldRow label="内置字段" required>
              <select
                value={draft.builtinKey ?? 'cpu'}
                onChange={e => updateDraft('builtinKey', e.target.value)}
                className={`${inputCls} max-w-[200px]`}
              >
                <option value="interface">接口</option>
                <option value="availability">可用性</option>
                <option value="status">状态</option>
                <option value="cpu">CPU使用率</option>
                <option value="memory">内存使用率</option>
                <option value="disk">磁盘使用率</option>
                <option value="network">网络</option>
                <option value="uptime">运行时间</option>
              </select>
            </FieldRow>
          )}

          {/* 监控项值 */}
          {draft.dataSourceType === 'itemValue' && (
            <FieldRow label="监控项名称" required>
              <ItemMultiSelect
                value={draft.itemNames || []}
                availableItems={availableItems}
                onChange={names => updateDraft('itemNames', names)}
              />
            </FieldRow>
          )}

          {/* 文本 */}
          {draft.dataSourceType === 'text' && (
            <FieldRow label="文本" required>
              <input
                type="text"
                value={draft.text}
                onChange={e => updateDraft('text', e.target.value)}
                placeholder="文本，支持 {INVENTORY.*}、{HOST.*} 宏"
                className={inputCls}
              />
            </FieldRow>
          )}

          {/* 基色 */}
          <FieldRow label="基色">
            <ColorPicker value={draft.color} onChange={c => updateDraft('color', c)} />
          </FieldRow>

          {/* 仅监控项值：额外配置 */}
          {draft.dataSourceType === 'itemValue' && (
            <>
              {/* 将项目值显示为 */}
              <FieldRow label="将项目值显示为">
                <ToggleGroup
                  value={draft.displayValueAs}
                  onChange={v => updateDraft('displayValueAs', v)}
                  options={[
                    { value: 'numeric', label: '数字的' },
                    { value: 'text', label: '文本' },
                    { value: 'binary', label: '二进制' },
                  ]}
                />
              </FieldRow>

              {/* 显示 */}
              <FieldRow label="显示">
                <ToggleGroup
                  value={draft.displayType}
                  onChange={v => updateDraft('displayType', v)}
                  options={[
                    { value: 'asis', label: '不变' },
                    { value: 'bar', label: '柱状图' },
                    { value: 'indicator', label: '指标' },
                    { value: 'sparkline', label: '迷你图' },
                  ]}
                />
              </FieldRow>

              {/* 阈值 */}
              <FieldRow label="阈值">
                <div className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg p-2 space-y-1.5">
                  {draft.thresholds.map((t, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <ColorPicker value={t.color} onChange={c => changeThreshold(i, 'color', c)} />
                      <input
                        type="number"
                        value={t.value}
                        onChange={e => changeThreshold(i, 'value', Number(e.target.value))}
                        className={`${smallInputCls} flex-1`}
                        placeholder="阈值"
                      />
                      <button onClick={() => removeThreshold(i)} className="text-xs text-[var(--accent-color)] hover:underline">移除</button>
                    </div>
                  ))}
                  <button onClick={addThreshold} className="text-xs text-[var(--accent-color)] hover:underline">添加</button>
                </div>
              </FieldRow>

              {/* 小数位 */}
              <FieldRow label="小数位">
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={draft.decimals}
                  onChange={e => updateDraft('decimals', Number(e.target.value))}
                  className={`${inputCls} max-w-[100px]`}
                />
              </FieldRow>

              {/* 高级配置 */}
              <div>
                <button
                  onClick={() => setAdvancedOpen(v => !v)}
                  className="flex items-center gap-1 text-sm text-[var(--accent-color)] hover:underline"
                >
                  <ChevronDown size={14} className={`transition-transform ${advancedOpen ? '' : '-rotate-90'}`} />
                  高级配置
                </button>
                {advancedOpen && (
                  <div className="mt-2 pl-5 text-xs text-[var(--text-muted)]">
                    可在此扩展聚合函数、时间段等高级选项。
                  </div>
                )}
              </div>
            </>
          )}

          {/* 数值型内置字段（CPU/内存/磁盘）：阈值 + 小数位 */}
          {isNumericBuiltin && (
            <>
              {/* 阈值 */}
              <FieldRow label="阈值">
                <div className="bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg p-2 space-y-1.5">
                  {draft.thresholds.map((t, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <ColorPicker value={t.color} onChange={c => changeThreshold(i, 'color', c)} />
                      <input
                        type="number"
                        value={t.value}
                        onChange={e => changeThreshold(i, 'value', Number(e.target.value))}
                        className={`${smallInputCls} flex-1`}
                        placeholder="阈值"
                      />
                      <button onClick={() => removeThreshold(i)} className="text-xs text-[var(--accent-color)] hover:underline">移除</button>
                    </div>
                  ))}
                  <button onClick={addThreshold} className="text-xs text-[var(--accent-color)] hover:underline">添加</button>
                </div>
              </FieldRow>

              {/* 小数位 */}
              <FieldRow label="小数位">
                <input
                  type="number"
                  min={0}
                  max={6}
                  value={draft.decimals}
                  onChange={e => updateDraft('decimals', Number(e.target.value))}
                  className={`${inputCls} max-w-[100px]`}
                />
              </FieldRow>
            </>
          )}
        </div>

        <div className="shrink-0 flex items-center justify-end gap-2 p-4 border-t border-[var(--border-color)]">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
          >取消</button>
          <button
            onClick={onApply}
            className="px-4 py-2 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30 text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
          >{isNew ? '添加' : '更新'}</button>
        </div>
      </div>
    </div>
  )
}

/* ============ 分段选择控件 ============ */
function ToggleGroup<T extends string>({ value, onChange, options }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div className="inline-flex rounded-lg border border-[var(--border-color)] overflow-hidden text-xs">
      {options.map((o, i) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 transition-colors ${i > 0 ? 'border-l border-[var(--border-color)]' : ''} ${value === o.value ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/30'}`}
        >{o.label}</button>
      ))}
    </div>
  )
}

/* ============ 颜色选择器（对齐 9.png：色块 + 十六进制输入 + Material 调色板） ============ */
function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false)
  const [hex, setHex] = useState((value || '').replace('#', '').toUpperCase())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setHex((value || '').replace('#', '').toUpperCase())
  }, [value])

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const commitHex = (raw: string) => {
    const clean = raw.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).toUpperCase()
    setHex(clean)
    if (clean.length === 6) onChange('#' + clean)
  }

  const rows = MATERIAL_PALETTE[0].length  // 每列的深浅级数
  const current = (value || '').toUpperCase()

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-9 h-6 rounded border border-[var(--border-color)] shrink-0"
        style={{ backgroundColor: value || '#000' }}
        title={value}
      />
      {open && (
        <div className="absolute top-full left-0 mt-1 z-[80] bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-2xl p-2 w-[360px]">
          {/* 十六进制输入 */}
          <div className="flex items-center gap-2 mb-2">
            <span
              className="w-5 h-5 rounded border border-[var(--border-color)] shrink-0"
              style={{ backgroundColor: hex.length === 6 ? '#' + hex : (value || '#000') }}
            />
            <input
              type="text"
              value={hex}
              onChange={e => commitHex(e.target.value)}
              placeholder="4CAF50"
              className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] uppercase tracking-wider focus:outline-none focus:border-[var(--accent-color)]"
            />
          </div>
          {/* 调色板网格：行=深浅，列=色相 */}
          <div className="space-y-[2px]">
            {Array.from({ length: rows }).map((_, row) => (
              <div key={row} className="flex gap-[2px]">
                {MATERIAL_PALETTE.map((col, ci) => {
                  const c = col[row]
                  const selected = current === c.toUpperCase()
                  return (
                    <button
                      key={ci}
                      type="button"
                      onClick={() => { onChange(c); setHex(c.replace('#', '').toUpperCase()) }}
                      className={`w-4 h-4 rounded-sm ${selected ? 'ring-2 ring-white ring-offset-1 ring-offset-[var(--bg-card)]' : ''}`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ============ 监控项多选组件 ============ */
function ItemMultiSelect({ value, availableItems, onChange }: {
  value: string[]
  availableItems: Item[]
  onChange: (names: string[]) => void
}) {
  const [search, setSearch] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filteredItems = availableItems.filter(item => {
    if (value.includes(item.name)) return false
    if (!search.trim()) return true
    return item.name.toLowerCase().includes(search.trim().toLowerCase())
  })

  const toggleItem = (name: string) => {
    if (value.includes(name)) {
      onChange(value.filter(n => n !== name))
    } else {
      onChange([...value, name])
    }
  }

  const removeItem = (name: string) => {
    onChange(value.filter(n => n !== name))
  }

  return (
    <div className="relative" ref={ref}>
      <div className="flex items-stretch gap-2">
        <div className="flex-1 min-h-[38px] flex flex-wrap items-center gap-1.5 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 focus-within:border-[var(--accent-color)]">
          {value.map(name => (
            <span key={name} className="flex items-center gap-1 bg-[var(--border-color)]/60 text-[var(--text-primary)] text-xs rounded px-2 py-0.5 max-w-[200px]">
              <span className="truncate">{name}</span>
              <button onClick={() => removeItem(name)} className="text-[var(--text-secondary)] hover:text-[var(--text-danger)] shrink-0">
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            type="text"
            value={search}
            onChange={e => { setSearch(e.target.value); setDropdownOpen(true) }}
            onFocus={() => setDropdownOpen(true)}
            placeholder={availableItems.length === 0 ? '请先在主机中选择主机' : '搜索监控项'}
            className="flex-1 min-w-[80px] bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setDropdownOpen(v => !v)}
          className="shrink-0 flex items-center gap-1 px-3 rounded-lg border border-[var(--border-color)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10 hover:border-[var(--accent-color)]/50 transition-colors"
        >
          选择 <ChevronDown size={14} />
        </button>
      </div>
      {dropdownOpen && filteredItems.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-auto bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 py-1">
          {filteredItems.map(item => (
            <button
              key={item.itemid}
              onClick={() => toggleItem(item.name)}
              className="w-full text-left px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
