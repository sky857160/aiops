import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { GridLayout, useContainerWidth, verticalCompactor } from 'react-grid-layout'
import { ArrowLeft, Plus, Save, Upload, Download, Trash2, Edit2, LayoutGrid, X, GripVertical, Monitor, Waves, Thermometer, Zap, Fan, Clock, Network, TrendingUp, BarChart3, HardDrive, FileText, Table, ArrowUp, ArrowDown, PieChart } from 'lucide-react'
import { useUIStore } from '@/stores/uiStore'
import PanelCardWidget, { type PanelCardData } from './PanelCardWidget'
import { GAUGE_THEME_OPTIONS } from './NetworkDeviceOverview'

import 'react-grid-layout/css/styles.css'

interface PresetMetric {
  id: string
  name: string
  metric_type: string
}

interface TemplateItem {
  itemid: string
  name: string
  key_: string
  value_type: string
  units?: string
  sourceTemplateNames?: string[]
  isPrototype?: boolean
}

type PanelCardType = 'gauge' | 'wave' | 'temp' | 'power' | 'fanStatus' | 'fanSpeed' | 'uptime' | 'portStatus' | 'line' | 'stackedLine' | 'stackedLine2' | 'diskCapacity' | 'table' | 'ring'

interface PanelCardConfig {
  id: string
  type: PanelCardType
  title: string
  metricSource: 'preset' | 'template'
  metricValue: string
  metricValues?: string[]
  metricValueUsed?: string
  metricValueFree?: string
  metricValueTotal?: string
  metricName?: string
  showTitle?: boolean
  gaugeTheme?: string
  normalValues?: string
}

interface PanelLayout {
  i: string
  x: number
  y: number
  w: number
  h: number
}

interface PanelPage {
  id: string
  name: string
  cards: PanelCardConfig[]
  layouts: PanelLayout[]
}

interface TemplatePanelConfig {
  pages: PanelPage[]
}

const DEFAULT_PAGE: () => PanelPage = () => ({
  id: generateId(),
  name: '默认页面',
  cards: [],
  layouts: [],
})

const PRESET_OPTIONS = [
  { value: 'cpu', label: 'CPU 使用率' },
  { value: 'mem', label: '内存使用率' },
  { value: 'disk', label: '磁盘使用率' },
  { value: 'temp', label: '温度' },
  { value: 'power', label: '电源状态' },
  { value: 'fanStatus', label: '风扇状态' },
  { value: 'fanSpeed', label: '风扇转速' },
  { value: 'uptime', label: '运行时间' },
  { value: 'portStatus', label: '端口状态' },
]

const SENSOR_TYPE_METRICS: Record<string, string> = { temp: 'temp', power: 'power', fanStatus: 'fanStatus', fanSpeed: 'fanSpeed' }

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID() } catch { /* fall through */ }
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(16)
    crypto.getRandomValues(arr)
    arr[6] = (arr[6] & 0x0f) | 0x40
    arr[8] = (arr[8] & 0x3f) | 0x80
    const parts: string[] = []
    for (let i = 0; i < 16; i++) {
      parts.push(arr[i].toString(16).padStart(2, '0'))
    }
    return `${parts.slice(0, 4).join('')}-${parts.slice(4, 6).join('')}-${parts.slice(6, 8).join('')}-${parts.slice(8, 10).join('')}-${parts.slice(10, 16).join('')}`
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function getSampleCardData(type: PanelCardType, title: string, gaugeTheme?: string): PanelCardData {
  const baseTitle = title || '示例卡片'
  if (type === 'temp') {
    return {
      title: baseTitle, type: 'temp', value: '45', raw: 45, units: '°C',
      items: [
        { name: 'CPU 温度', value: '45', raw: 45, units: '°C' },
        { name: '主板温度', value: '38', raw: 38, units: '°C' },
      ],
    }
  }
  if (type === 'power') {
    return {
      title: baseTitle, type: 'power', value: '1', raw: 1, units: '',
      items: [
        { name: '电源 1', value: '1', raw: 1, units: '' },
        { name: '电源 2', value: '0', raw: 0, units: '' },
      ],
    }
  }
  if (type === 'fanStatus') {
    return {
      title: baseTitle, type: 'fanStatus', value: '1', raw: 1, units: '',
      items: [
        { name: '风扇 1', value: '1', raw: 1, units: '' },
        { name: '风扇 2', value: '1', raw: 1, units: '' },
      ],
    }
  }
  if (type === 'fanSpeed') {
    return {
      title: baseTitle, type: 'fanSpeed', value: '3200', raw: 3200, units: 'RPM',
      items: [
        { name: '风扇 1', value: '3200', raw: 3200, units: 'RPM' },
        { name: '风扇 2', value: '3100', raw: 3100, units: 'RPM' },
      ],
    }
  }
  if (type === 'uptime') {
    return { title: baseTitle, type: 'uptime', value: '86400', raw: 86400, units: 's', itemName: '示例指标名称' }
  }
  if (type === 'portStatus') {
    return {
      title: baseTitle, type: 'portStatus', value: '', raw: 0, units: '', itemName: '端口状态',
      ports: [
        { itemid: '1', index: 1, name: 'GE 1/0/1', status: 1, type: 'GE', portNumber: 1, speedMbps: 1000 },
        { itemid: '2', index: 2, name: 'GE 1/0/2', status: 1, type: 'GE', portNumber: 2, speedMbps: 1000 },
        { itemid: '3', index: 3, name: 'GE 1/0/3', status: 2, type: 'GE', portNumber: 3, speedMbps: 1000 },
        { itemid: '4', index: 4, name: 'GE 1/0/4', status: 0, type: 'GE', portNumber: 4, speedMbps: 1000 },
      ],
    }
  }
  if (type === 'line') {
    const now = Math.floor(Date.now() / 1000)
    const history = Array.from({ length: 12 }).map((_, i) => ({
      clock: now - (11 - i) * 300,
      value: String(20 + Math.random() * 30),
    }))
    return { title: baseTitle, type: 'line', value: '35', raw: 35, units: '%', itemName: '示例指标名称', history }
  }
  if (type === 'stackedLine' || type === 'stackedLine2') {
    const now = Math.floor(Date.now() / 1000)
    const series = [
      { name: '指标 A', key: 'a', units: '%', data: Array.from({ length: 12 }).map((_, i) => ({ clock: now - (11 - i) * 300, value: String(10 + Math.random() * 20) })) },
      { name: '指标 B', key: 'b', units: '%', data: Array.from({ length: 12 }).map((_, i) => ({ clock: now - (11 - i) * 300, value: String(5 + Math.random() * 15) })) },
    ]
    const seriesGroups = type === 'stackedLine2'
      ? [
          { name: '实例 1', series },
          { name: '实例 2', series: series.map(s => ({ ...s, data: s.data.map(d => ({ ...d, value: String(parseFloat(d.value) + 5) })) })) },
        ]
      : undefined
    return { title: baseTitle, type, value: '30', raw: 30, units: '%', itemName: '示例指标组合', series, seriesGroups }
  }
  if (type === 'diskCapacity') {
    return {
      title: baseTitle, type: 'diskCapacity', value: '42%', raw: 42, units: '%', itemName: '磁盘容量',
      disks: [
        { label: 'D:\\ Label: Serial Number d6c15e8', usedPercent: 41.7, freeBytes: 1127428915200, totalBytes: 1935146086400 },
        { label: 'C:\\', usedPercent: 68, freeBytes: 17179869184, totalBytes: 53687091200 },
      ],
    }
  }
  if (type === 'table') {
    return {
      title: baseTitle, type: 'table', value: '', raw: 0, units: '', itemName: '表格指标',
      columns: ['名称', 'CPU使用率', '内存使用率', '状态'],
      rows: [
        { name: '1', cells: [{ value: '45', raw: 45, units: '%' }, { value: '60', raw: 60, units: '%' }, { value: '正常', raw: 1, units: '' }] },
        { name: '2', cells: [{ value: '50', raw: 50, units: '%' }, { value: '55', raw: 55, units: '%' }, { value: '正常', raw: 1, units: '' }] },
        { name: '3', cells: [{ value: '30', raw: 30, units: '%' }, { value: '40', raw: 40, units: '%' }, { value: '异常', raw: 0, units: '' }] },
      ],
    }
  }
  if (type === 'ring') {
    return {
      title: baseTitle, type: 'ring', value: '35', raw: 35, units: '%', itemName: '环形指标组合',
      items: [
        { name: '指标 A', value: '35', raw: 35, units: '%' },
        { name: '指标 B', value: '25', raw: 25, units: '%' },
        { name: '指标 C', value: '40', raw: 40, units: '%' },
      ],
    }
  }
  return { title: baseTitle, type, value: '46', raw: 46, units: '%', itemName: '示例指标名称', gaugeTheme }
}

export default function TemplatePanelConfig() {
  const {
    panelConfigTemplateId,
    panelConfigTemplateName,
    setCurrentPage,
    setPanelConfigTemplate,
  } = useUIStore()

  const [config, setConfig] = useState<TemplatePanelConfig>({ pages: [DEFAULT_PAGE()] })
  const [activePageId, setActivePageId] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [presetMetrics, setPresetMetrics] = useState<PresetMetric[]>([])
  const [templateItems, setTemplateItems] = useState<TemplateItem[]>([])
  const [relatedTemplateNames, setRelatedTemplateNames] = useState<string[]>([])
  const [metricsLoading, setMetricsLoading] = useState(false)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingCard, setEditingCard] = useState<PanelCardConfig | null>(null)

  const { width, containerRef } = useContainerWidth({ initialWidth: 1280 })
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 表单字段
  const [formTitle, setFormTitle] = useState('')
  const [formType, setFormType] = useState<PanelCardType>('gauge')
  const [formSource, setFormSource] = useState<'preset' | 'template'>('preset')
  const [formMetric, setFormMetric] = useState('')
  const [formMetrics, setFormMetrics] = useState<string[]>([])
  const [formMetricUsed, setFormMetricUsed] = useState('')
  const [formMetricFree, setFormMetricFree] = useState('')
  const [formMetricTotal, setFormMetricTotal] = useState('')
  const [formShowTitle, setFormShowTitle] = useState(true)
  const [formGaugeTheme, setFormGaugeTheme] = useState<string>('cpu')
  const [formNormalValues, setFormNormalValues] = useState('')

  const templateid = panelConfigTemplateId

  const normalizeConfig = useCallback((data: unknown): TemplatePanelConfig => {
    const parsed = (data || {}) as Partial<TemplatePanelConfig> & { cards?: PanelCardConfig[]; layouts?: PanelLayout[] }
    if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      return {
        pages: parsed.pages.map(p => ({
          id: p.id || generateId(),
          name: p.name || '页面',
          cards: Array.isArray(p.cards) ? p.cards : [],
          layouts: Array.isArray(p.layouts) ? p.layouts : [],
        })),
      }
    }
    if (Array.isArray(parsed.cards)) {
      return {
        pages: [{
          id: generateId(),
          name: '默认页面',
          cards: parsed.cards,
          layouts: Array.isArray(parsed.layouts) ? parsed.layouts : [],
        }],
      }
    }
    const page = DEFAULT_PAGE()
    return { pages: [page] }
  }, [])

  const fetchConfig = useCallback(async () => {
    if (!templateid) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/templates/${templateid}/panel-config`)
      const d = await res.json()
      if (d.success) {
        const loaded = normalizeConfig(d.data)
        setConfig(loaded)
        setActivePageId(loaded.pages[0]?.id || '')
      } else {
        setError(d.error || '加载配置失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setLoading(false)
    }
  }, [templateid, normalizeConfig])

  const fetchMetrics = useCallback(async () => {
    if (!templateid) return
    setMetricsLoading(true)
    try {
      const [presetRes, itemsRes] = await Promise.all([
        fetch('/api/metric-config?pageSize=1000'),
        fetch(`/api/templates/${templateid}/items`),
      ])
      const presetD = await presetRes.json()
      const itemsD = await itemsRes.json()
      if (presetD.success) setPresetMetrics(presetD.data || [])
      if (itemsD.success) {
        setTemplateItems(itemsD.data || [])
        setRelatedTemplateNames(itemsD.relatedTemplateNames || [])
      }
    } catch {
      // ignore
    } finally {
      setMetricsLoading(false)
    }
  }, [templateid])

  useEffect(() => {
    fetchConfig()
    fetchMetrics()
  }, [fetchConfig, fetchMetrics])

  const activePage = useMemo(() => config.pages.find(p => p.id === activePageId) || config.pages[0], [config, activePageId])

  const updateActivePage = useCallback((updater: (page: PanelPage) => PanelPage) => {
    setConfig(prev => ({
      pages: prev.pages.map(p => p.id === activePage?.id ? updater(p) : p),
    }))
  }, [activePage])

  const handleAddPage = () => {
    const newPage = DEFAULT_PAGE()
    setConfig(prev => ({ pages: [...prev.pages, newPage] }))
    setActivePageId(newPage.id)
  }

  const handleRenamePage = (pageId: string, name: string) => {
    setConfig(prev => ({
      pages: prev.pages.map(p => p.id === pageId ? { ...p, name } : p),
    }))
  }

  const handleDeletePage = (pageId: string) => {
    if (config.pages.length <= 1) return
    const remaining = config.pages.filter(p => p.id !== pageId)
    if (activePageId === pageId) setActivePageId(remaining[0].id)
    setConfig({ pages: remaining })
  }

  const openAddCard = () => {
    setEditingCard(null)
    setFormTitle('')
    setFormType('gauge')
    setFormSource('preset')
    setFormMetric(PRESET_OPTIONS[0].value)
    setFormShowTitle(true)
    setFormGaugeTheme('cpu')
    setFormNormalValues('')
    setDrawerOpen(true)
  }

  const openEditCard = (card: PanelCardConfig) => {
    setEditingCard(card)
    setFormTitle(card.title)
    setFormType(card.type)
    setFormSource(card.metricSource)
    setFormMetric(card.metricValue)
    setFormMetrics(Array.isArray(card.metricValues) && card.metricValues.length > 0 ? card.metricValues : (card.metricValue ? [card.metricValue] : []))
    setFormMetricUsed(card.metricValueUsed || '')
    setFormMetricFree(card.metricValueFree || '')
    setFormMetricTotal(card.metricValueTotal || '')
    setFormShowTitle(card.showTitle ?? true)
    setFormGaugeTheme(card.gaugeTheme || 'cpu')
    setFormNormalValues(card.normalValues || '')
    setDrawerOpen(true)
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    setEditingCard(null)
  }

  const handleSaveCard = () => {
    if (!activePage) return
    const title = formTitle.trim()
    const isStacked = formType === 'stackedLine' || formType === 'stackedLine2'
    const isDiskCapacity = formType === 'diskCapacity'
    const isTable = formType === 'table'
    const isRing = formType === 'ring'
    const isMulti = isStacked || isTable || isRing
    if (!title) return
    if (isMulti && formMetrics.length === 0) return
    if (isDiskCapacity && (!formMetricUsed || !formMetricFree || !formMetricTotal)) return
    if (!isMulti && !isDiskCapacity && !formMetric) return

    const getMetricLabel = (value: string) => {
      if (formSource === 'preset') return PRESET_OPTIONS.find(o => o.value === value)?.label || value
      return templateItems.find(i => i.key_ === value)?.name || value
    }
    const metricName = isDiskCapacity
      ? '磁盘容量'
      : isMulti
        ? formMetrics.map(getMetricLabel).join(', ')
        : getMetricLabel(formMetric)

    if (editingCard) {
      updateActivePage(page => ({
        ...page,
        cards: page.cards.map(c => c.id === editingCard.id ? {
          ...c,
          title,
          type: formType,
          metricSource: isDiskCapacity || isTable || isRing ? 'template' : formSource,
          metricValue: isDiskCapacity ? formMetricUsed : (isMulti ? formMetrics[0] : formMetric),
          metricValues: isMulti ? formMetrics : undefined,
          metricValueUsed: isDiskCapacity ? formMetricUsed : undefined,
          metricValueFree: isDiskCapacity ? formMetricFree : undefined,
          metricValueTotal: isDiskCapacity ? formMetricTotal : undefined,
          metricName,
          showTitle: formShowTitle,
          gaugeTheme: formType === 'gauge' ? formGaugeTheme : undefined,
          normalValues: (formType === 'power' || formType === 'fanStatus') ? (formNormalValues.trim() || undefined) : undefined,
        } : c),
      }))
    } else {
      const newCard: PanelCardConfig = {
        id: generateId(),
        type: formType,
        title,
        metricSource: isDiskCapacity || isTable || isRing ? 'template' : formSource,
        metricValue: isDiskCapacity ? formMetricUsed : (isMulti ? formMetrics[0] : formMetric),
        metricValues: isMulti ? formMetrics : undefined,
        metricValueUsed: isDiskCapacity ? formMetricUsed : undefined,
        metricValueFree: isDiskCapacity ? formMetricFree : undefined,
        metricValueTotal: isDiskCapacity ? formMetricTotal : undefined,
        metricName,
        showTitle: formShowTitle,
        gaugeTheme: formType === 'gauge' ? formGaugeTheme : undefined,
        normalValues: (formType === 'power' || formType === 'fanStatus') ? (formNormalValues.trim() || undefined) : undefined,
      }
      const isWideCard = formType === 'portStatus' || formType === 'line' || formType === 'stackedLine' || formType === 'stackedLine2' || formType === 'diskCapacity' || formType === 'table' || formType === 'ring'
      const newLayout: PanelLayout = {
        i: newCard.id,
        x: 0,
        y: Infinity,
        w: formType === 'portStatus' ? 12 : (formType === 'line' || formType === 'stackedLine' || formType === 'stackedLine2' || formType === 'diskCapacity' || formType === 'table' || formType === 'ring') ? 8 : 4,
        h: isWideCard ? 10 : 6,
      }
      updateActivePage(page => ({
        ...page,
        cards: [...page.cards, newCard],
        layouts: [...page.layouts, newLayout],
      }))
    }
    closeDrawer()
  }

  const handleDeleteCard = (cardId: string) => {
    updateActivePage(page => ({
      ...page,
      cards: page.cards.filter(c => c.id !== cardId),
      layouts: page.layouts.filter(l => l.i !== cardId),
    }))
  }

  const handleLayoutChange = (layout: PanelLayout[]) => {
    updateActivePage(page => ({ ...page, layouts: layout }))
  }

  const handleSaveConfig = async () => {
    if (!templateid) return
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const res = await fetch(`/api/templates/${templateid}/panel-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
      const d = await res.json()
      if (d.success) {
        setMessage('保存成功')
        setTimeout(() => setMessage(''), 2000)
      } else {
        setError(d.error || '保存失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const handleExport = () => {
    if (!templateid) return
    const a = document.createElement('a')
    a.href = `/api/templates/${templateid}/panel-config/export`
    a.download = `panel-config-${templateid}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  const handleImportClick = () => {
    fileInputRef.current?.click()
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !templateid) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const loaded = normalizeConfig(parsed)
      setConfig(loaded)
      setActivePageId(loaded.pages[0]?.id || '')
      const res = await fetch(`/api/templates/${templateid}/panel-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loaded),
      })
      const d = await res.json()
      if (d.success) {
        setMessage('导入并保存成功')
        setTimeout(() => setMessage(''), 2000)
      } else {
        setError(d.error || '导入保存失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '导入失败')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleBack = () => {
    setPanelConfigTemplate(null)
    setCurrentPage('templates')
  }

  const metricOptions = useMemo(() => {
    if (formSource === 'preset') return PRESET_OPTIONS
    return templateItems.map(i => {
      const sourceHint = i.sourceTemplateNames && i.sourceTemplateNames.length > 0
        ? `（${i.sourceTemplateNames.join('+')}）`
        : ''
      const prototypeHint = i.isPrototype ? ' [原型]' : ''
      return { value: i.key_, label: i.name + sourceHint + prototypeHint }
    })
  }, [formSource, templateItems])

  const templateMetricOptions = useMemo(() => {
    return templateItems.map(i => {
      const sourceHint = i.sourceTemplateNames && i.sourceTemplateNames.length > 0
        ? `（${i.sourceTemplateNames.join('+')}）`
        : ''
      const prototypeHint = i.isPrototype ? ' [原型]' : ''
      return { value: i.key_, label: i.name + sourceHint + prototypeHint }
    })
  }, [templateItems])

  // 选择传感器类型或运行时间时，默认将指标切换到对应预设
  useEffect(() => {
    const targetMetric = formType === 'uptime' ? 'uptime' : formType === 'portStatus' ? 'portStatus' : SENSOR_TYPE_METRICS[formType]
    if (!editingCard && targetMetric && formSource === 'preset' && formMetric !== targetMetric) {
      setFormMetric(targetMetric)
    }
  }, [formType, formSource, formMetric, editingCard])

  // 堆叠折线图/堆叠折线图2默认至少选中两个指标
  useEffect(() => {
    if (!editingCard && (formType === 'stackedLine' || formType === 'stackedLine2') && formMetrics.length === 0) {
      if (formSource === 'preset') {
        setFormMetrics(PRESET_OPTIONS.slice(0, 2).map(o => o.value))
      } else if (templateItems.length > 0) {
        setFormMetrics(templateItems.slice(0, 2).map(i => i.key_))
      }
    }
  }, [formType, formSource, formMetrics, editingCard, templateItems])

  // 磁盘容量固定模板来源并设置默认监控项
  useEffect(() => {
    if (!editingCard && formType === 'diskCapacity') {
      setFormSource('template')
      if (templateItems.length > 0) {
        setFormMetricUsed(prev => prev || templateItems[0].key_)
        setFormMetricFree(prev => prev || (templateItems[1]?.key_ || templateItems[0].key_))
        setFormMetricTotal(prev => prev || (templateItems[2]?.key_ || templateItems[0].key_))
      }
    }
  }, [formType, editingCard, templateItems])

  // 环形图固定模板来源并设置默认监控项
  useEffect(() => {
    if (!editingCard && formType === 'ring') {
      setFormSource('template')
      if (formMetrics.length === 0 && templateItems.length > 0) {
        setFormMetrics(templateItems.slice(0, 3).map(i => i.key_))
      }
    }
  }, [formType, editingCard, formMetrics, templateItems])

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={handleBack} className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)]">
            <ArrowLeft size={14} /> 返回模板管理
          </button>
          <div className="h-4 w-px bg-[var(--border-color)]" />
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
            <LayoutGrid size={16} className="text-[var(--accent-color)]" />
            {panelConfigTemplateName || '模板'} - 面板配置
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input type="file" ref={fileInputRef} className="hidden" accept=".json" onChange={handleImportFile} />
          <button onClick={handleImportClick} className="flex items-center gap-1 px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-color)]/30">
            <Upload size={12} /> 导入
          </button>
          <button onClick={handleExport} className="flex items-center gap-1 px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-color)]/30">
            <Download size={12} /> 导出
          </button>
          <button onClick={openAddCard} className="flex items-center gap-1 px-3 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90">
            <Plus size={12} /> 添加卡片
          </button>
          <button onClick={handleSaveConfig} disabled={saving} className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--text-success)]/10 text-[var(--text-success)] border border-[var(--text-success)] text-xs font-semibold hover:bg-[var(--text-success)]/20 disabled:opacity-50">
            <Save size={12} /> {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>

      {/* Messages */}
      {(error || message) && (
        <div className="shrink-0 px-4 py-2 border-b border-[var(--border-color)]">
          {error && <div className="px-3 py-2 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>}
          {message && <div className="px-3 py-2 rounded bg-[var(--text-success)]/10 border border-[var(--text-success)] text-xs text-[var(--text-success)]">{message}</div>}
        </div>
      )}

      {/* Page tabs */}
      <div className="shrink-0 px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center gap-2 overflow-x-auto">
        {config.pages.map(page => (
          <div
            key={page.id}
            className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer whitespace-nowrap ${
              activePageId === page.id
                ? 'bg-[var(--accent-color)]/10 border-[var(--accent-color)] text-[var(--accent-color)]'
                : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {activePageId === page.id ? (
              <input
                value={page.name}
                onChange={e => handleRenamePage(page.id, e.target.value)}
                className="bg-transparent outline-none min-w-[60px] max-w-[120px]"
              />
            ) : (
              <span onClick={() => setActivePageId(page.id)}>{page.name}</span>
            )}
            {config.pages.length > 1 && (
              <button onClick={() => handleDeletePage(page.id)} className="opacity-0 group-hover:opacity-100 text-[var(--text-muted)] hover:text-red-400">
                <X size={12} />
              </button>
            )}
          </div>
        ))}
        <button onClick={handleAddPage} className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10">
          <Plus size={12} /> 新增页面
        </button>
      </div>

      {/* Grid canvas */}
      <div className="flex-1 min-h-0 overflow-auto p-4">
        {loading ? (
          <div className="text-center text-xs text-[var(--text-muted)] py-12">加载中...</div>
        ) : activePage ? (
          <div ref={containerRef} className="w-full min-h-[400px] bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3">
            {width > 0 && (
              <GridLayout
                layout={activePage.layouts}
                width={width - 32}
                gridConfig={{ cols: 12, rowHeight: 30, margin: [10, 10], containerPadding: [0, 0], maxRows: Infinity }}
                dragConfig={{ enabled: true, bounded: false, handle: '.drag-handle', threshold: 4 }}
                resizeConfig={{ enabled: true, handles: ['se'] }}
                compactor={verticalCompactor}
                onLayoutChange={handleLayoutChange}
              >
                {activePage.cards.map(card => (
                  <div key={card.id} className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg overflow-hidden flex flex-col group hover:border-[var(--accent-color)]/30 transition-colors">
                    <div className="drag-handle flex items-center justify-between px-2 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/50 cursor-move">
                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] truncate">
                        <GripVertical size={12} className="text-[var(--text-muted)]" />
                        {card.type === 'gauge' ? <Monitor size={12} className="text-[var(--accent-color)]" /> :
                          card.type === 'uptime' ? <Clock size={12} className="text-[var(--accent-color)]" /> :
                            card.type === 'portStatus' ? <Network size={12} className="text-[var(--accent-color)]" /> :
                              card.type === 'line' ? <TrendingUp size={12} className="text-[var(--accent-color)]" /> :
                                card.type === 'stackedLine' || card.type === 'stackedLine2' ? <BarChart3 size={12} className="text-[var(--accent-color)]" /> :
                                  card.type === 'diskCapacity' ? <HardDrive size={12} className="text-[var(--accent-color)]" /> :
                                    card.type === 'table' ? <Table size={12} className="text-[var(--accent-color)]" /> :
                                    card.type === 'ring' ? <PieChart size={12} className="text-[var(--accent-color)]" /> :
                                    card.type === 'temp' ? <Thermometer size={12} className="text-[var(--text-warning)]" /> :
                                  card.type === 'power' ? <Zap size={12} className="text-green-400" /> :
                                    card.type === 'fanStatus' ? <Fan size={12} className="text-[var(--accent-color)]" /> :
                                      card.type === 'fanSpeed' ? <Fan size={12} className="animate-spin text-[var(--text-secondary)]" /> :
                                        <Waves size={12} className="text-[var(--accent-color)]" />}
                        {card.showTitle !== false && <span className="truncate" title={card.title}>{card.title}</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEditCard(card)} className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--accent-color)]">
                          <Edit2 size={11} />
                        </button>
                        <button onClick={() => handleDeleteCard(card.id)} className="p-1 rounded hover:bg-red-500/10 text-[var(--text-muted)] hover:text-red-400">
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 p-2">
                      <PanelCardWidget data={getSampleCardData(card.type, card.title, card.gaugeTheme)} />
                    </div>
                  </div>
                ))}
              </GridLayout>
            )}
            {activePage.cards.length === 0 && (
              <div className="flex flex-col items-center justify-center h-64 text-[var(--text-muted)]">
                <FileText size={32} className="mb-2 opacity-30" />
                <div className="text-xs">当前页面没有卡片，点击“添加卡片”开始配置</div>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Right drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={closeDrawer} />
          <div className="relative w-[360px] max-w-full bg-[var(--bg-secondary)] border-l border-[var(--border-color)] shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
              <div className="text-sm font-semibold text-[var(--text-primary)]">{editingCard ? '编辑卡片' : '添加卡片'}</div>
              <button onClick={closeDrawer} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X size={18} /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto p-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1"><span className="text-red-400 mr-0.5">*</span>类型</label>
                <select
                  value={formType}
                  onChange={e => {
                    const next = e.target.value as PanelCardType
                    setFormType(next)
                    if (next === 'table' || next === 'ring') {
                      setFormSource('template')
                      setFormMetrics(next === 'ring' ? templateItems.slice(0, 3).map(i => i.key_) : [])
                    } else if (next === 'stackedLine' || next === 'stackedLine2') {
                      setFormMetrics(formSource === 'preset' ? PRESET_OPTIONS.slice(0, 2).map(o => o.value) : templateItems.slice(0, 2).map(i => i.key_))
                    } else {
                      setFormMetric(formSource === 'preset' ? PRESET_OPTIONS[0].value : (templateItems[0]?.key_ || ''))
                    }
                  }}
                  className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                >
                  <option value="wave">水波图百分比(%)</option>
                  <option value="gauge">仪表盘百分比(%)</option>
                  <option value="uptime">运行时间</option>
                  <option value="portStatus">端口状态</option>
                  <option value="line">折线图</option>
                  <option value="stackedLine">堆叠折线图</option>
                  <option value="stackedLine2">堆叠折线图2（多实例切换）</option>
                  <option value="diskCapacity">磁盘容量</option>
                  <option value="table">表格</option>
                  <option value="ring">环形图</option>
                  <option value="temp">温度</option>
                  <option value="power">电源状态</option>
                  <option value="fanStatus">风扇状态</option>
                  <option value="fanSpeed">风扇转速</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-2">预览效果</label>
                <div className="w-full h-40 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg flex items-center justify-center overflow-hidden">
                  <PanelCardWidget
                    key={formType}
                    data={getSampleCardData(formType, formTitle, formGaugeTheme)}
                    width={220}
                    height={140}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">名称</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="卡片名称"
                  className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                />
              </div>

              {formType === 'gauge' && (
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">颜色主题</label>
                  <div className="flex flex-wrap gap-2">
                    {GAUGE_THEME_OPTIONS.map(opt => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFormGaugeTheme(opt.value)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded border text-xs transition-colors ${
                          formGaugeTheme === opt.value
                            ? 'border-[var(--accent-color)] text-[var(--text-primary)] bg-[var(--accent-color)]/10'
                            : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: opt.sample }} />
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(formType === 'power' || formType === 'fanStatus') && (
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">正常值</label>
                  <input
                    type="text"
                    value={formNormalValues}
                    onChange={e => setFormNormalValues(e.target.value)}
                    placeholder="多个值用逗号分隔，例如: 1,ok,on"
                    className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] outline-none"
                  />
                  <p className="mt-1 text-[10px] text-[var(--text-muted)]">留空则默认 1/ok/on 为正常状态</p>
                </div>
              )}

              {formType === 'diskCapacity' ? (
                <div className="space-y-3">
                  <div className="text-xs text-[var(--text-muted)]">
                    指标来源：<span className="text-[var(--text-primary)]">模板</span>
                    {relatedTemplateNames.length > 0 && (
                      <span className="ml-2 text-[10px]">（已关联：{relatedTemplateNames.join('+')}）</span>
                    )}
                  </div>
                  {metricsLoading ? (
                    <div className="text-xs text-[var(--text-muted)] py-2">加载中...</div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">磁盘空间利用率</label>
                        <select
                          value={formMetricUsed}
                          onChange={e => setFormMetricUsed(e.target.value)}
                          className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                        >
                          {templateMetricOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">剩余磁盘空间</label>
                        <select
                          value={formMetricFree}
                          onChange={e => setFormMetricFree(e.target.value)}
                          className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                        >
                          {templateMetricOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">总磁盘空间</label>
                        <select
                          value={formMetricTotal}
                          onChange={e => setFormMetricTotal(e.target.value)}
                          className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                        >
                          {templateMetricOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                    </>
                  )}
                </div>
              ) : formType === 'table' ? (
                <div className="space-y-3">
                  <div className="text-xs text-[var(--text-muted)]">
                    指标来源：<span className="text-[var(--text-primary)]">模板</span>
                    {relatedTemplateNames.length > 0 && (
                      <span className="ml-2 text-[10px]">（已关联：{relatedTemplateNames.join('+')}）</span>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">表格列（多选自动发现原型）</label>
                    {metricsLoading ? (
                      <div className="text-xs text-[var(--text-muted)] py-2">加载中...</div>
                    ) : (
                      <>
                        <div className="max-h-40 overflow-auto border border-[var(--border-color)] rounded bg-[var(--bg-card)] p-1.5 space-y-1">
                          {templateMetricOptions.map(o => {
                            const checked = formMetrics.includes(o.value)
                            return (
                              <label key={o.value} className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)] rounded px-1 py-0.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => setFormMetrics(prev => checked ? prev.filter(v => v !== o.value) : [...prev, o.value])}
                                  className="text-[var(--accent-color)] rounded border-[var(--border-color)]"
                                />
                                <span className="truncate" title={o.label}>{o.label}</span>
                              </label>
                            )
                          })}
                        </div>
                        {formMetrics.length > 0 && (
                          <div className="mt-2">
                            <div className="text-[10px] text-[var(--text-muted)] mb-1">已选列顺序（点击箭头调整）</div>
                            <div className="space-y-1">
                              {formMetrics.map((value, idx) => {
                                const label = templateMetricOptions.find(o => o.value === value)?.label || value
                                return (
                                  <div key={value} className="flex items-center justify-between text-xs text-[var(--text-primary)] bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1">
                                    <span className="truncate" title={label}>{idx + 1}. {label}</span>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => setFormMetrics(prev => {
                                          const next = [...prev]
                                          ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
                                          return next
                                        })}
                                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed text-[var(--text-secondary)]"
                                      >
                                        <ArrowUp size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === formMetrics.length - 1}
                                        onClick={() => setFormMetrics(prev => {
                                          const next = [...prev]
                                          ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
                                          return next
                                        })}
                                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed text-[var(--text-secondary)]"
                                      >
                                        <ArrowDown size={12} />
                                      </button>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                      按原型中的第一个自动发现宏（如 {'{#SFAPNAME}'}）分组生成行
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">指标类型</label>
                    <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" name="source" checked={formSource === 'preset'} onChange={() => {
                          setFormSource('preset')
                          if (formType === 'stackedLine' || formType === 'stackedLine2') {
                            setFormMetrics(PRESET_OPTIONS.slice(0, 2).map(o => o.value))
                          } else if (formType === 'ring') {
                            setFormMetrics([])
                          } else {
                            setFormMetric(PRESET_OPTIONS[0].value)
                          }
                        }} className="text-[var(--accent-color)]" />
                        系统预设
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" name="source" checked={formSource === 'template'} onChange={() => {
                          setFormSource('template')
                          if (formType === 'stackedLine' || formType === 'stackedLine2') {
                            setFormMetrics(templateItems.slice(0, 2).map(i => i.key_))
                          } else if (formType === 'ring') {
                            setFormMetrics(templateItems.slice(0, 3).map(i => i.key_))
                          } else {
                            setFormMetric(templateItems[0]?.key_ || '')
                          }
                        }} className="text-[var(--accent-color)]" />
                        模板
                      </label>
                    </div>
                    {formSource === 'template' && relatedTemplateNames.length > 0 && (
                      <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                        已关联模板：{relatedTemplateNames.join('+')}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">指标项</label>
                    {metricsLoading ? (
                      <div className="text-xs text-[var(--text-muted)] py-2">加载中...</div>
                    ) : formType === 'stackedLine' || formType === 'stackedLine2' || formType === 'ring' ? (
                      <div className="max-h-40 overflow-auto border border-[var(--border-color)] rounded bg-[var(--bg-card)] p-1.5 space-y-1">
                        {metricOptions.map(o => {
                          const checked = formMetrics.includes(o.value)
                          return (
                            <label key={o.value} className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)] rounded px-1 py-0.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setFormMetrics(prev => checked ? prev.filter(v => v !== o.value) : [...prev, o.value])}
                                className="text-[var(--accent-color)] rounded border-[var(--border-color)]"
                              />
                              <span className="truncate" title={o.label}>{o.label}</span>
                            </label>
                          )
                        })}
                      </div>
                    ) : (
                      <select
                        value={formMetric}
                        onChange={e => setFormMetric(e.target.value)}
                        className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-color)] outline-none"
                      >
                        {metricOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    )}
                    {formSource === 'preset' && presetMetrics.length > 0 && (
                      <div className="mt-2 text-[10px] text-[var(--text-muted)]">已加载 {presetMetrics.length} 个指标配置</div>
                    )}
                  </div>
                </>
              )}

              <div>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formShowTitle}
                    onChange={e => setFormShowTitle(e.target.checked)}
                    className="rounded border-[var(--border-color)] text-[var(--accent-color)] focus:ring-[var(--accent-color)]"
                  />
                  显示指标名称
                </label>
              </div>
            </div>
            <div className="shrink-0 px-4 py-3 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
              <button onClick={closeDrawer} className="px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">取消</button>
              <button onClick={handleSaveCard} className="px-3 py-1.5 rounded bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-secondary)] text-xs font-semibold hover:opacity-90">确认</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
