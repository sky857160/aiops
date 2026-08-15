import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { RefreshCw, Server, Clock, Calendar, Edit2, Monitor } from 'lucide-react'
import { GridLayout, useContainerWidth, verticalCompactor } from 'react-grid-layout'
import { useUIStore } from '@/stores/uiStore'
import { useThresholdStore } from '@/stores/thresholdStore'
import PanelCardWidget from './PanelCardWidget'
import NetworkDeviceOverview from './NetworkDeviceOverview'
import type { NetworkPort } from './PortStatusGrid'

import 'react-grid-layout/css/styles.css'

interface TemplateInfo {
  templateid: string
  name: string
}

type TimeRange = '5m' | '15m' | '30m' | '1h' | 'custom'
type RefreshInterval = 30 | 60 | 120 | 300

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
  sourceTemplateId?: string
  sourceTemplateName?: string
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
  sourceTemplateId?: string
  sourceTemplateName?: string
}

interface MergedConfig {
  pages: PanelPage[]
}

interface PanelPreviewItem {
  cardId: string
  title: string
  type: PanelCardType
  value: string
  raw: number
  units: string
  itemName: string
  itemKey: string
  items?: Array<{ name: string; value: string; raw: number; units: string }>
  ports?: NetworkPort[]
  hostid?: string
  model?: string
  serial?: string
  history?: Array<{ clock: number; value: string }>
  series?: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }>
  seriesGroups?: Array<{ name: string; series: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }> }>
  disks?: Array<{ label: string; usedPercent: number; freeBytes: number; totalBytes: number }>
  columns?: string[]
  rows?: Array<{ name: string; cells: Array<{ value: string; raw: number; units: string }> }>
}

const TIME_RANGE_OPTIONS: { value: TimeRange; label: string }[] = [
  { value: '5m', label: '5分钟' },
  { value: '15m', label: '15分钟' },
  { value: '30m', label: '30分钟' },
  { value: '1h', label: '1小时' },
  { value: 'custom', label: '自定义' },
]

const REFRESH_OPTIONS: { value: RefreshInterval; label: string }[] = [
  { value: 30, label: '30秒' },
  { value: 60, label: '1分钟' },
  { value: 120, label: '2分钟' },
  { value: 300, label: '5分钟' },
]

// 网络设备默认面板配置（匹配 NetworkDeviceOverview 布局）
const DEFAULT_NETWORK_DEVICE_PANEL_CONFIG = {
  pages: [{
    id: 'network-device-default',
    name: '网络设备概览',
    cards: [
      { id: 'nd-cpu', type: 'gauge' as const, title: 'CPU', metricSource: 'preset' as const, metricValue: 'cpu', gaugeTheme: 'cpu' },
      { id: 'nd-mem', type: 'gauge' as const, title: '内存', metricSource: 'preset' as const, metricValue: 'mem', gaugeTheme: 'memory' },
      { id: 'nd-temp', type: 'temp' as const, title: '温度', metricSource: 'preset' as const, metricValue: 'temp' },
      { id: 'nd-power', type: 'power' as const, title: '电源状态', metricSource: 'preset' as const, metricValue: 'power' },
      { id: 'nd-fan-status', type: 'fanStatus' as const, title: '风扇状态', metricSource: 'preset' as const, metricValue: 'fanStatus' },
      { id: 'nd-fan-speed', type: 'fanSpeed' as const, title: '风扇转速', metricSource: 'preset' as const, metricValue: 'fanSpeed' },
      { id: 'nd-uptime', type: 'uptime' as const, title: '运行时间', metricSource: 'preset' as const, metricValue: 'uptime' },
      { id: 'nd-port-status', type: 'portStatus' as const, title: '端口状态', metricSource: 'preset' as const, metricValue: 'portStatus' },
    ],
    layouts: [
      { i: 'nd-cpu', x: 0, y: 0, w: 2, h: 6 },
      { i: 'nd-mem', x: 2, y: 0, w: 2, h: 6 },
      { i: 'nd-temp', x: 4, y: 0, w: 2, h: 6 },
      { i: 'nd-power', x: 6, y: 0, w: 2, h: 6 },
      { i: 'nd-fan-status', x: 8, y: 0, w: 2, h: 6 },
      { i: 'nd-fan-speed', x: 10, y: 0, w: 2, h: 6 },
      { i: 'nd-uptime', x: 0, y: 6, w: 2, h: 6 },
      { i: 'nd-port-status', x: 0, y: 12, w: 12, h: 14 },
    ],
  }],
}

function getTimeRangeSeconds(range: TimeRange): number {
  const map: Record<TimeRange, number> = { '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, 'custom': 3600 }
  return map[range]
}

function toDatetimeLocal(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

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

function buildDefaultLayouts(cards: PanelCardConfig[]) {
  const layouts: PanelLayout[] = []
  let x = 0, y = 0
  for (const card of cards) {
    const isPortStatus = card.type === 'portStatus'
    const isWideCard = card.type === 'line' || card.type === 'stackedLine' || card.type === 'stackedLine2' || card.type === 'diskCapacity' || card.type === 'table' || card.type === 'ring'
    const w = isPortStatus ? 12 : (isWideCard ? 8 : 4)
    const h = isPortStatus ? 14 : (isWideCard ? 10 : 6)
    if (x + w > 12) { x = 0; y += h }
    layouts.push({ i: card.id, x, y, w, h })
    x += w
    if (x >= 12) { x = 0; y += h }
  }
  return layouts
}

export default function HostPanelPreview() {
  const {
    panelPreviewHostId,
    panelPreviewHostName,
    setCurrentPage,
    setPanelPreviewHost,
    setPanelConfigTemplate,
    setLatestDataHost,
  } = useUIStore()

  const loadThresholds = useThresholdStore(s => s.loadFromServer)
  const thresholdsLoaded = useThresholdStore(s => s.loaded)

  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  const [hostTags, setHostTags] = useState<{ tag: string; value?: string }[]>([])
  const [hasPanelConfig, setHasPanelConfig] = useState<boolean | null>(null)
  const [config, setConfig] = useState<MergedConfig | null>(null)
  const [previewData, setPreviewData] = useState<Record<string, PanelPreviewItem>>({})
  const [activePageId, setActivePageId] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())

  const [timeRange, setTimeRange] = useState<TimeRange>('5m')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [refreshInterval, setRefreshInterval] = useState<RefreshInterval>(60)
  const [ndRefreshSignal, setNdRefreshSignal] = useState(0)

  const customTimeError = useMemo(() => {
    if (timeRange !== 'custom' || !customStart || !customEnd) return ''
    if (new Date(customStart).getTime() >= new Date(customEnd).getTime()) {
      return '开始时间必须早于结束时间'
    }
    return ''
  }, [timeRange, customStart, customEnd])

  const fillCustomTimeRange = useCallback(() => {
    const nowSec = Math.floor(Date.now() / 1000)
    if (!customEnd && !customStart) {
      setCustomEnd(toDatetimeLocal(nowSec))
      setCustomStart(toDatetimeLocal(nowSec - 3600))
    } else if (!customEnd && customStart) {
      const startSec = Math.floor(new Date(customStart).getTime() / 1000)
      if (!isNaN(startSec)) setCustomEnd(toDatetimeLocal(startSec + 3600))
    } else if (customEnd && !customStart) {
      const endSec = Math.floor(new Date(customEnd).getTime() / 1000)
      if (!isNaN(endSec)) setCustomStart(toDatetimeLocal(endSec - 3600))
    }
  }, [customStart, customEnd])

  const handleTimeRangeChange = useCallback((v: TimeRange) => {
    setTimeRange(v)
    if (v === 'custom') {
      fillCustomTimeRange()
    }
  }, [fillCustomTimeRange])

  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const initialConfigsRef = useRef<any>(null)

  const { width, containerRef } = useContainerWidth({ initialWidth: 1280 })

  const hostid = panelPreviewHostId

  const getRangeTimestamps = useCallback((): { from: number; to: number } => {
    const to = Math.floor(Date.now() / 1000)
    if (timeRange === 'custom' && customStart && customEnd) {
      return {
        from: Math.floor(new Date(customStart).getTime() / 1000),
        to: Math.floor(new Date(customEnd).getTime() / 1000),
      }
    }
    return { from: to - getTimeRangeSeconds(timeRange), to }
  }, [timeRange, customStart, customEnd])

  const mergeTemplateConfigs = (configs: { template: TemplateInfo; config: { pages?: PanelPage[]; cards?: PanelCardConfig[]; layouts?: PanelLayout[] } }[]): MergedConfig => {
    const merged: MergedConfig = { pages: [] }
    for (const { template, config } of configs) {
      const parsed = config || {}
      let pages: PanelPage[] = []
      if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        pages = parsed.pages
      } else if (Array.isArray(parsed.cards)) {
        pages = [{
          id: generateId(),
          name: '默认页面',
          cards: parsed.cards,
          layouts: Array.isArray(parsed.layouts) ? parsed.layouts : [],
        }]
      }

      for (const page of pages) {
        const pageId = `${template.templateid}-${page.id}`
        const idMap = new Map<string, string>()
        const newCards: PanelCardConfig[] = []
        for (const card of page.cards || []) {
          const newId = `${template.templateid}-${card.id}`
          idMap.set(card.id, newId)
          newCards.push({
            ...card,
            id: newId,
            sourceTemplateId: template.templateid,
            sourceTemplateName: template.name,
          })
        }
        const newLayouts = (page.layouts || []).map(l => ({
          ...l,
          i: idMap.get(l.i) || l.i,
        }))
        merged.pages.push({
          id: pageId,
          name: pages.length === 1 && template.name ? template.name : `${template.name} - ${page.name || '页面'}`,
          cards: newCards,
          layouts: newLayouts,
          sourceTemplateId: template.templateid,
          sourceTemplateName: template.name,
        })
      }
    }
    return merged
  }

  const fetchEffectiveTemplates = useCallback(async () => {
    if (!hostid) return
    try {
      const res = await fetch(`/api/hosts/${hostid}/effective-templates`)
      const d = await res.json()
      if (d.success) {
        const tpls = d.data || []
        setTemplates(tpls)
        setHostTags(d.hostTags || [])

        // 检查模板是否已有面板配置（同时缓存配置数据供 fetchPreview 复用，避免重复拉取）
        if (tpls.length > 0) {
          const configResults = await Promise.all(
            tpls.map(async (t) => {
              try {
                const r = await fetch(`/api/templates/${t.templateid}/panel-config`)
                const dd = await r.json()
                return { template: t, config: dd.success ? (dd.data as { pages?: PanelPage[]; cards?: PanelCardConfig[]; layouts?: PanelLayout[] }) : {} }
              } catch {
                return { template: t, config: {} as { pages?: PanelPage[]; cards?: PanelCardConfig[]; layouts?: PanelLayout[] } }
              }
            })
          )
          setHasPanelConfig(configResults.some(r => r.config?.pages?.length > 0))
          initialConfigsRef.current = configResults
        } else {
          setHasPanelConfig(false)
        }
      }
    } catch {
      // ignore
    }
  }, [hostid])

  const fetchPreview = useCallback(async (options?: { silent?: boolean }) => {
    if (!hostid || templates.length === 0) return
    if (!options?.silent) setLoading(true)
    setError('')
    try {
      // 首次加载时复用 fetchEffectiveTemplates 已缓存的配置，避免重复拉取；刷新时重新拉取
      let configResults
      if (initialConfigsRef.current && initialConfigsRef.current.length === templates.length) {
        configResults = initialConfigsRef.current
        initialConfigsRef.current = null
      } else {
        configResults = await Promise.all(
          templates.map(async (t) => {
            const res = await fetch(`/api/templates/${t.templateid}/panel-config`)
            const d = await res.json()
            return { template: t, config: d.success ? (d.data as { pages?: PanelPage[]; cards?: PanelCardConfig[]; layouts?: PanelLayout[] }) : {} }
          })
        )
      }
      const merged = mergeTemplateConfigs(configResults)

      if (merged.pages.length === 0) {
        setConfig(merged)
        setPreviewData({})
        if (!options?.silent) setLoading(false)
        return
      }

      const { from, to } = getRangeTimestamps()
      const previewRes = await fetch(`/api/hosts/${hostid}/panel-preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: merged,
          timeFrom: from,
          timeTill: to,
        }),
      })
      const previewD = await previewRes.json()

      if (previewD.success) {
        const map: Record<string, PanelPreviewItem> = {}
        for (const item of (previewD.data || []) as PanelPreviewItem[]) {
          map[item.cardId] = item
        }
        setConfig(merged)
        setPreviewData(map)
        setLastRefresh(new Date())
      } else {
        setConfig(merged)
        setPreviewData({})
        setError(previewD.error || '加载预览数据失败')
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      if (!options?.silent) setLoading(false)
    }
  }, [hostid, templates, getRangeTimestamps])

  useEffect(() => {
    fetchEffectiveTemplates()
  }, [fetchEffectiveTemplates])

  useEffect(() => {
    if (!thresholdsLoaded) loadThresholds()
  }, [thresholdsLoaded, loadThresholds])

  const isNetworkDevice = hostTags.some(t => t.value === '网络设备')

  useEffect(() => {
    // 非网络设备直接加载面板预览；网络设备仅在有面板配置时加载
    if (templates.length > 0 && (!isNetworkDevice || hasPanelConfig === true)) {
      fetchPreview()
    }
  }, [templates, fetchPreview, isNetworkDevice, hasPanelConfig])

  useEffect(() => {
    if (config && config.pages.length > 0 && !activePageId) {
      setActivePageId(config.pages[0].id)
    }
  }, [config, activePageId])

  // 自动刷新：普通主机刷新面板预览；网络设备无面板配置时通过信号触发 NetworkDeviceOverview 刷新
  useEffect(() => {
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    refreshTimerRef.current = setInterval(() => {
      if (isNetworkDevice && hasPanelConfig !== true) {
        setNdRefreshSignal(s => s + 1)
      } else {
        fetchPreview({ silent: true })
      }
      setLastRefresh(new Date())
    }, refreshInterval * 1000)
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    }
  }, [fetchPreview, refreshInterval, isNetworkDevice, hasPanelConfig])

  // 时间范围变化时刷新
  useEffect(() => {
    if (customTimeError) return
    if (templates.length > 0 && (!isNetworkDevice || hasPanelConfig === true)) fetchPreview()
  }, [timeRange, customStart, customEnd, fetchPreview, templates.length, isNetworkDevice, hasPanelConfig, customTimeError])

  const handleManualRefresh = async () => {
    if (customTimeError) return
    setRefreshing(true)
    await fetchPreview({ silent: true })
    setRefreshing(false)
  }

  const handleBack = () => {
    setPanelPreviewHost(null)
    setCurrentPage('resources')
  }

  const handleEditTemplate = async () => {
    let target: TemplateInfo | undefined
    if (templates.length === 1) {
      target = templates[0]
    } else if (activePage?.sourceTemplateId) {
      target = templates.find(t => t.templateid === activePage.sourceTemplateId)
    }
    if (!target) target = templates[0]
    if (!target) return

    // 网络设备：如果模板没有面板配置，自动生成默认配置
    if (isNetworkDevice) {
      try {
        const res = await fetch(`/api/templates/${target.templateid}/panel-config`)
        const d = await res.json()
        const hasConfig = d.success && d.data?.pages?.length > 0
        if (!hasConfig) {
          await fetch(`/api/templates/${target.templateid}/panel-config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(DEFAULT_NETWORK_DEVICE_PANEL_CONFIG),
          })
        }
      } catch {
        // ignore errors, proceed to editor anyway
      }
    }

    setPanelConfigTemplate(target.templateid, target.name)
    setCurrentPage('template-panel-config')
  }

  const activePage = useMemo(() => config?.pages.find(p => p.id === activePageId) || config?.pages[0], [config, activePageId])
  const { from: currentFrom, to: currentTo } = getRangeTimestamps()

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={handleBack} className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] transition-colors">
            <Server size={14} /> 资源列表
          </button>
          <span className="text-xs text-[var(--text-muted)]">/</span>
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {panelPreviewHostName || '主机'} - 面板预览
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
            <Clock size={12} className="text-[var(--text-muted)]" />
            <select
              value={timeRange}
              onChange={e => handleTimeRangeChange(e.target.value as TimeRange)}
              className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
            >
              {TIME_RANGE_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
            </select>
          </div>
          {timeRange === 'custom' && (
            <>
              <input
                type="datetime-local"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
                className={`bg-[var(--bg-input)] border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none ${customTimeError ? 'border-[var(--text-danger)]' : 'border-[var(--border-color)]'}`}
              />
              <span className="text-[var(--text-muted)] text-xs">至</span>
              <input
                type="datetime-local"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
                className={`bg-[var(--bg-input)] border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none ${customTimeError ? 'border-[var(--text-danger)]' : 'border-[var(--border-color)]'}`}
              />
              {customTimeError && (
                <span className="text-[var(--text-danger)] text-xs whitespace-nowrap">{customTimeError}</span>
              )}
            </>
          )}
          <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
            <RefreshCw size={12} className="text-[var(--text-muted)]" />
            <select
              value={refreshInterval}
              onChange={e => setRefreshInterval(Number(e.target.value) as RefreshInterval)}
              className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
            >
              {REFRESH_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
            </select>
          </div>
          {isNetworkDevice ? (
            <button
              onClick={() => { setNdRefreshSignal(s => s + 1); setLastRefresh(new Date()) }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors"
            >
              <RefreshCw size={12} />
              刷新
            </button>
          ) : (
            <button
              onClick={handleManualRefresh}
              disabled={refreshing || !!customTimeError}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              刷新
            </button>
          )}
          <button
            onClick={handleEditTemplate}
            disabled={templates.length === 0}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
          >
            <Edit2 size={12} />
            编辑
          </button>
          <button
            onClick={() => {
              if (panelPreviewHostId) {
                setLatestDataHost(panelPreviewHostId, panelPreviewHostName)
                setCurrentPage('latest-data')
              }
            }}
            disabled={!panelPreviewHostId}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
          >
            <Monitor size={12} />
            最新数据
          </button>
          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <Calendar size={10} />
            上次刷新：{lastRefresh.toLocaleTimeString('zh-CN')}
          </div>
        </div>
      </div>

      {/* 网络设备概览（无面板配置时显示内置布局） */}
      {isNetworkDevice && hasPanelConfig === false && hostid ? (
        <div className="flex-1 min-h-0 overflow-auto p-4">
          <NetworkDeviceOverview
            hostid={hostid}
            hostName={panelPreviewHostName || '主机'}
            hideControls
            externalTimeRange={timeRange}
            externalCustomStart={customStart}
            externalCustomEnd={customEnd}
            externalRefreshInterval={refreshInterval}
            onExternalTimeRangeChange={setTimeRange}
            onExternalCustomStartChange={setCustomStart}
            onExternalCustomEndChange={setCustomEnd}
            onExternalRefreshIntervalChange={setRefreshInterval}
            refreshSignal={ndRefreshSignal}
          />
        </div>
      ) : (
        <>
          {/* Page tabs */}
          {config && config.pages.length > 1 && (
        <div className="shrink-0 px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center gap-2 overflow-x-auto">
          {config.pages.map(page => (
            <button
              key={page.id}
              onClick={() => setActivePageId(page.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs whitespace-nowrap ${
                activePageId === page.id
                  ? 'bg-[var(--accent-color)]/10 border-[var(--accent-color)]/40 text-[var(--accent-color)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {page.name}
            </button>
          ))}
        </div>
      )}

      {/* Content */}
      <div ref={containerRef} className="flex-1 min-h-0 overflow-auto p-4">
        {templates.length === 0 || hasPanelConfig === null ? (
          <div className="text-center text-xs text-[var(--text-muted)] py-12">加载中...</div>
        ) : loading && Object.keys(previewData).length === 0 ? (
          <div className="text-center text-xs text-[var(--text-muted)] py-12">加载中...</div>
        ) : error ? (
          <div className="px-3 py-2 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>
        ) : activePage && width > 0 ? (
          <GridLayout
            layout={activePage.layouts.length > 0 ? activePage.layouts : buildDefaultLayouts(activePage.cards)}
            width={width - 32}
            gridConfig={{ cols: 12, rowHeight: 30, margin: [10, 10], containerPadding: [0, 0], maxRows: Infinity }}
            dragConfig={{ enabled: false }}
            resizeConfig={{ enabled: false }}
            compactor={verticalCompactor}
          >
            {activePage.cards.map(card => {
              const data = previewData[card.id]
              return (
                <div key={card.id} className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3 h-full flex flex-col hover:border-[var(--accent-color)]/30 transition-colors">
                  {card.showTitle !== false && (
                    <div className="text-xs font-medium text-[var(--text-primary)] mb-2 truncate" title={card.title}>{card.title}</div>
                  )}
                  <div className="flex-1 min-h-0">
                    {data ? (
                      <PanelCardWidget
                        data={{
                          title: data.title,
                          type: data.type,
                          value: data.value,
                          raw: data.raw,
                          units: data.units,
                          itemName: data.itemName,
                          gaugeTheme: card.gaugeTheme,
                          normalValues: card.normalValues,
                          items: data.items,
                          ports: data.ports,
                          hostid: data.hostid || hostid,
                          model: data.model,
                          serial: data.serial,
                          history: data.history,
                          series: data.series,
                          seriesGroups: data.seriesGroups,
                          disks: data.disks,
                          columns: data.columns,
                          rows: data.rows,
                          timeFrom: currentFrom,
                          timeTill: currentTo,
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] text-[var(--text-muted)]">
                        未匹配到指标
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </GridLayout>
        ) : (
          <div className="text-center text-xs text-[var(--text-muted)] py-12">暂无生效模板或面板配置</div>
        )}
      </div>
        </>
      )}
    </div>
  )
}
