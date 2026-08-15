import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { ArrowLeft, Clock, LineChart, History, List, RefreshCw } from 'lucide-react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import { formatValueWithUnit } from '@/utils/formatValue'
import { getCssVar, hexToRgba } from './NetworkDeviceOverview'
import { useThemeStore } from '@/stores/themeStore'

export interface LatestDataItem {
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

export interface HistoryPoint {
  clock: number
  value: number | string
}

type TimeRange = '5m' | '15m' | '30m' | '1h' | 'custom'
type RefreshInterval = 30 | 60 | 120 | 300
export type HistoryView = 'graph' | 'values' | 'latest500'

const TIME_RANGE_OPTIONS: { value: TimeRange; label: string }[] = [
  { value: '5m', label: '5分钟' },
  { value: '15m', label: '15分钟' },
  { value: '30m', label: '30分钟' },
  { value: '1h', label: '1小时' },
  { value: 'custom', label: '自定义' },
]

const VIEW_OPTIONS_NUMERIC: { value: HistoryView; label: string }[] = [
  { value: 'graph', label: '图形' },
  { value: 'values', label: '值' },
  { value: 'latest500', label: '最近500个值' },
]

const VIEW_OPTIONS_TEXT: { value: HistoryView; label: string }[] = [
  { value: 'values', label: '值' },
  { value: 'latest500', label: '最近500个值' },
]

const REFRESH_OPTIONS: { value: RefreshInterval; label: string }[] = [
  { value: 30, label: '30秒' },
  { value: 60, label: '1分钟' },
  { value: 120, label: '2分钟' },
  { value: 300, label: '5分钟' },
]

function getTimeRangeSeconds(range: TimeRange): number {
  const map: Record<TimeRange, number> = { '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, 'custom': 3600 }
  return map[range]
}

function toDatetimeLocal(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocal(str: string): number {
  const d = new Date(str)
  return Math.floor(d.getTime() / 1000)
}

function formatLastClock(ts: number): string {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', { hour12: false })
}

function isNumericType(valueType: string): boolean {
  return valueType === '0' || valueType === '3'
}

const THEME_CHART_DEFAULTS: Record<string, { textPrimary: string; textSecondary: string; bgCard: string; borderColor: string; accentColor: string }> = {
  dark: { textPrimary: '#e0e8f0', textSecondary: '#8899aa', bgCard: '#0d1421', borderColor: '#1e2d4a', accentColor: '#00d4ff' },
  light: { textPrimary: '#0f172a', textSecondary: '#334155', bgCard: '#ffffff', borderColor: '#e2e8f0', accentColor: '#0ea5e9' },
  ocean: { textPrimary: '#e0f2fe', textSecondary: '#7dd3fc', bgCard: '#0a1f35', borderColor: '#0c4a6e', accentColor: '#38bdf8' },
}

function buildLineChartOption(data: HistoryPoint[], theme: string, units?: string): EChartsOption {
  const defaults = THEME_CHART_DEFAULTS[theme] || THEME_CHART_DEFAULTS.dark
  const textPrimary = getCssVar('--text-primary', defaults.textPrimary)
  const textSecondary = getCssVar('--text-secondary', defaults.textSecondary)
  const bgCard = getCssVar('--bg-card', defaults.bgCard)
  const borderColor = getCssVar('--border-color', defaults.borderColor)
  const accentColor = getCssVar('--accent-color', defaults.accentColor)

  // 简洁白背景下需要更高的网格/坐标轴对比度
  const isLight = theme === 'light'
  const axisAlpha = isLight ? 0.35 : 0.25
  const splitAlpha = isLight ? 0.22 : 0.12
  const areaTopAlpha = isLight ? 0.35 : 0.3
  const areaBottomAlpha = isLight ? 0.08 : 0.04

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: bgCard,
      borderColor: borderColor,
      textStyle: { color: textPrimary, fontSize: 11 },
      formatter: (params: unknown) => {
        const list = params as Array<{ axisValue: string; value: number | string }>
        if (!list || list.length === 0) return ''
        const v = list[0].value
        return `${list[0].axisValue}<br/>值: ${formatValueWithUnit(v, units)}`
      },
    },
    grid: { left: '3%', right: '4%', bottom: '8%', top: '15%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: data.map(d => formatLastClock(d.clock)),
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, axisAlpha) } },
      axisLabel: { color: textSecondary, fontSize: 10 },
      splitLine: { show: true, lineStyle: { color: hexToRgba(textSecondary, splitAlpha), type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      name: units || '',
      nameTextStyle: { color: textSecondary, fontSize: 10 },
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, axisAlpha) } },
      axisLabel: {
        color: textSecondary,
        fontSize: 10,
        formatter: (value: number) => formatValueWithUnit(value, units),
      },
      splitLine: { lineStyle: { color: hexToRgba(textSecondary, splitAlpha), type: 'dashed' } },
    },
    series: [{
      name: '值',
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: data.map(d => d.value),
      lineStyle: { color: accentColor, width: 2.2 },
      itemStyle: { color: accentColor },
      areaStyle: {
        color: {
          type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: hexToRgba(accentColor, areaTopAlpha) },
            { offset: 1, color: hexToRgba(accentColor, areaBottomAlpha) },
          ],
        },
      },
    }],
  }
}

interface ItemHistoryPageProps {
  item: LatestDataItem
  initialView?: HistoryView
  onClose: () => void
}

export default function ItemHistoryPage({ item, initialView, onClose }: ItemHistoryPageProps) {
  const theme = useThemeStore(s => s.theme)
  const isNumeric = isNumericType(item.value_type)
  const defaultView: HistoryView = initialView ?? (isNumeric ? 'graph' : 'values')
  const validInitialView = isNumeric ? defaultView : (defaultView === 'graph' ? 'values' : defaultView)

  const [view, setView] = useState<HistoryView>(validInitialView)
  const [timeRange, setTimeRange] = useState<TimeRange>('5m')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [refreshInterval, setRefreshInterval] = useState<RefreshInterval>(60)

  const [rangeData, setRangeData] = useState<HistoryPoint[]>([])
  const [latestData, setLatestData] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const viewOptions = isNumeric ? VIEW_OPTIONS_NUMERIC : VIEW_OPTIONS_TEXT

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

  const getRangeTimestamps = useCallback((): { from: number; to: number } => {
    const to = Math.floor(Date.now() / 1000)
    if (timeRange === 'custom' && customStart && customEnd) {
      return {
        from: fromDatetimeLocal(customStart),
        to: fromDatetimeLocal(customEnd),
      }
    }
    return { from: to - getTimeRangeSeconds(timeRange), to }
  }, [timeRange, customStart, customEnd])

  const fetchRangeData = useCallback(async (options?: { silent?: boolean }) => {
    if (view === 'latest500') return
    if (customTimeError) return
    if (!options?.silent) setLoading(true)
    setError('')
    try {
      const { from, to } = getRangeTimestamps()
      const res = await fetch(`/api/hosts/items/${item.itemid}/graph-history?from=${from}&to=${to}`)
      const d = await res.json()
      setRangeData(d.success ? d.data || [] : [])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
      setRangeData([])
    } finally {
      if (!options?.silent) setLoading(false)
      setLastRefresh(new Date())
    }
  }, [item.itemid, view, getRangeTimestamps, customTimeError])

  const fetchLatest500 = useCallback(async () => {
    if (view !== 'latest500') return
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/hosts/items/${item.itemid}/latest-values?limit=500`)
      const d = await res.json()
      setLatestData(d.success ? d.data || [] : [])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : '网络错误')
      setLatestData([])
    } finally {
      setLoading(false)
      setLastRefresh(new Date())
    }
  }, [item.itemid, view])

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    if (view === 'latest500') {
      await fetchLatest500()
    } else {
      await fetchRangeData(options)
    }
  }, [view, fetchRangeData, fetchLatest500])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // 自动刷新
  useEffect(() => {
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    refreshTimerRef.current = setInterval(() => {
      fetchData({ silent: true })
      setLastRefresh(new Date())
    }, refreshInterval * 1000)
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    }
  }, [fetchData, refreshInterval])

  const handleManualRefresh = useCallback(async () => {
    if (customTimeError) return
    setLoading(true)
    await fetchData({ silent: true })
    setLoading(false)
  }, [fetchData, customTimeError])

  const chartOption = useMemo(() => {
    if (view !== 'graph' || rangeData.length === 0) return null
    return buildLineChartOption(rangeData, theme, item.units)
  }, [view, rangeData, theme, item.units])

  const tableData = useMemo(() => {
    if (view === 'latest500') return latestData
    if (view === 'values') return rangeData
    return []
  }, [view, latestData, rangeData])

  const renderContent = () => {
    if (loading && tableData.length === 0 && !chartOption) {
      return <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">加载中...</div>
    }
    if (error) {
      return <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-danger)]">{error}</div>
    }

    if (view === 'graph') {
      if (!chartOption) {
        return <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">无数据</div>
      }
      return (
        <div className="flex-1 min-h-0 p-4">
          <ReactECharts echarts={echarts} option={chartOption} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} />
        </div>
      )
    }

    return (
      <div className="flex-1 min-h-0 overflow-auto p-4">
        <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
              <tr>
                <th className="text-left px-4 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">时间</th>
                <th className="text-left px-4 py-2.5 text-[var(--text-muted)] font-semibold border-b border-[var(--table-border)] whitespace-nowrap">值</th>
              </tr>
            </thead>
            <tbody>
              {tableData.length === 0 ? (
                <tr><td colSpan={2} className="py-8 text-center text-[var(--text-muted)]">无数据</td></tr>
              ) : (
                tableData.map((d, i) => (
                  <tr key={i} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-2 text-[var(--text-secondary)] whitespace-nowrap">{formatLastClock(d.clock)}</td>
                    <td className="px-4 py-2 text-[var(--accent-color)] font-mono whitespace-nowrap">{formatValueWithUnit(d.value, item.units)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-primary)]">
      {/* 顶部栏 */}
      <div className="shrink-0 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onClose}
            className="flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] transition-colors shrink-0"
          >
            <ArrowLeft size={14} /> 返回
          </button>
          <span className="text-xs text-[var(--text-muted)]">/</span>
          <span className="text-sm font-medium text-[var(--text-primary)] truncate" title={item.name}>{item.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* 视图下拉 */}
          <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
            <List size={12} className="text-[var(--text-muted)]" />
            <select
              value={view}
              onChange={e => setView(e.target.value as HistoryView)}
              className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
            >
              {viewOptions.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
            </select>
          </div>

          {/* 时间范围 */}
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

          {/* 刷新间隔 */}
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

          {/* 刷新 */}
          <button
            onClick={handleManualRefresh}
            disabled={loading || !!customTimeError}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            刷新
          </button>

          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <Clock size={10} />
            上次刷新：{lastRefresh.toLocaleTimeString('zh-CN')}
          </div>
        </div>
      </div>

      {/* 内容区 */}
      {renderContent()}
    </div>
  )
}
