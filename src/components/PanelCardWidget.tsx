import { useMemo, useState, useEffect, useCallback, useRef } from 'react'
import { Thermometer, Zap, Fan, Clock, Network, X, ChevronLeft, ChevronRight } from 'lucide-react'
import ReactECharts from 'echarts-for-react'
import { formatUptimeSeconds, formatBytes, formatBitrate, getUnitType, convertToBaseUnit, findBestUnitFromBase, convertUnit } from '../utils/formatValue'
import PortStatusGrid, { AlertBadge, type NetworkPort } from './PortStatusGrid'
import { buildStackedTrafficOption, buildDropErrorOption, buildGaugeOption, formatBandwidth, hexToRgba, type PortTrafficHistory, type GaugeTheme } from './NetworkDeviceOverview'
import { useThresholdStore } from '@/stores/thresholdStore'
import type { EChartsOption } from 'echarts'

export type PanelCardType = 'gauge' | 'wave' | 'temp' | 'power' | 'fanStatus' | 'fanSpeed' | 'uptime' | 'portStatus' | 'line' | 'stackedLine' | 'stackedLine2' | 'diskCapacity' | 'table' | 'ring'

export interface PanelCardData {
  title: string
  type: PanelCardType
  value: string
  raw: number
  units: string
  itemName?: string
  gaugeTheme?: string
  normalValues?: string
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
  timeFrom?: number
  timeTill?: number
}

function clamp(n: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, n))
}

function formatChartValue(value: number, units?: string): string {
  const u = (units || '').toLowerCase().trim()
  if (u === '%' || u === 'percent' || u === 'percentage') return `${Math.round(value)}%`
  if (u === 'bps' || u === 'bit/s' || u === 'bits/s' || u === 'bit' || u === 'bits') return formatBitrate(value)
  if (u === 'b' || u === 'byte' || u === 'bytes') return formatBytes(value)
  if (units) return `${Math.round(value)} ${units}`
  return String(Math.round(value))
}

function parsePercent(value: string, raw: number, units?: string): number {
  const num = Number.isFinite(raw) ? raw : parseFloat(value)
  if (!Number.isFinite(num)) return 0
  // 单位已经是 % 时，值本身就是百分比，不做 0-1 转换
  const isPercentUnit = (units || '').toLowerCase().trim() === '%' || (units || '').toLowerCase().trim() === 'percent'
  if (!isPercentUnit && num > 0 && num <= 1 && (value.includes('.') || value === '0' || value === '1')) return Math.round(num * 100)
  return Math.round(clamp(num))
}

const SENSOR_META: Record<'temp' | 'power' | 'fanStatus' | 'fanSpeed', { label: string; icon: React.ReactNode; isStatus: boolean }> = {
  temp: { label: '温度', icon: <Thermometer size={12} className="text-[var(--text-warning)]" />, isStatus: false },
  power: { label: '电源状态', icon: <Zap size={12} className="text-green-400" />, isStatus: true },
  fanStatus: { label: '风扇状态', icon: <Fan size={12} className="text-[var(--accent-color)]" />, isStatus: true },
  fanSpeed: { label: '风扇转速', icon: <Fan size={12} className="animate-spin text-[var(--text-secondary)]" />, isStatus: false },
}

function SensorCard({ data }: { data: PanelCardData }) {
  const meta = SENSOR_META[data.type as keyof typeof SENSOR_META]
  const items = data.items || []
  const getThresholdColor = useThresholdStore(s => s.getThresholdColor)

  const normalValueSet = useMemo(() => {
    if (!meta?.isStatus || !data.normalValues) return null
    const set = data.normalValues.split(',').map(v => v.trim().toLowerCase()).filter(Boolean)
    return set.length > 0 ? set : null
  }, [meta?.isStatus, data.normalValues])

  return (
    <div className="w-full h-full flex flex-col p-2">
      <div className="flex items-center gap-1.5 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
        {meta?.icon}
        <span>{meta?.label || data.title}</span>
      </div>
      <div className="flex-1 overflow-auto space-y-1">
        {items.length === 0 ? (
          <div className="text-[var(--text-muted)] text-xs">-</div>
        ) : (
          items.map((item, idx) => {
            const raw = item.raw ?? parseFloat(item.value)
            const valLower = String(item.value).toLowerCase()
            let colorClass = 'text-[var(--text-primary)]'
            let colorStyle: React.CSSProperties | undefined
            if (meta?.isStatus) {
              const isNormal = normalValueSet
                ? (normalValueSet.includes(valLower) || normalValueSet.includes(String(raw)))
                : (raw === 1 || valLower === 'ok' || valLower === 'on')
              colorClass = isNormal ? 'text-green-400' : 'text-[var(--text-danger)]'
            } else if (data.type === 'temp') {
              const hexColor = getThresholdColor(item.name, '', Number.isFinite(raw) ? raw : null, undefined, data.hostid)
              colorStyle = { color: hexColor }
            }
            return (
              <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)] truncate flex-1" title={item.name}>{item.name}</span>
                <span className={`font-semibold whitespace-nowrap ${colorClass}`} style={colorStyle}>
                  {item.value}{item.units ? ` ${item.units}` : ''}
                </span>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function TableCard({ data }: { data: PanelCardData }) {
  const columns = data.columns || []
  const rows = data.rows || []
  const containerRef = useRef<HTMLDivElement>(null)
  const calculatePageSize = useCallback((h: number) => {
    const padding = 16
    const headerHeight = 32
    const paginationHeight = 36
    const rowHeight = 28
    return Math.max(5, Math.floor((h - padding - headerHeight - paginationHeight) / rowHeight))
  }, [])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const start = (page - 1) * pageSize
  const pageRows = rows.slice(start, start + pageSize)

  useEffect(() => {
    if (!containerRef.current) return
    const el = containerRef.current
    const update = () => {
      const rect = el.getBoundingClientRect()
      setPageSize(calculatePageSize(rect.height))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [calculatePageSize])

  useEffect(() => {
    setPage(1)
  }, [rows.length, pageSize])

  return (
    <div ref={containerRef} className="w-full h-full flex flex-col p-2">
      <div className="flex-1 overflow-auto">
        {columns.length === 0 || rows.length === 0 ? (
          <div className="flex items-center justify-center h-full text-[10px] text-[var(--text-muted)]">暂无数据</div>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead className="bg-[var(--bg-card)] sticky top-0 z-10">
              <tr className="text-[var(--text-secondary)] border-b border-[var(--table-border)]">
                {columns.map((col, idx) => (
                  <th key={idx} className="py-1 px-1 text-left font-medium">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[var(--table-border)] text-[var(--text-secondary)]">
                  <td className="py-1 px-1 font-medium">{row.name}</td>
                  {row.cells.map((cell, cIdx) => (
                    <td key={cIdx} className="py-1 px-1 whitespace-nowrap">
                      {cell.value}{cell.units ? ` ${cell.units}` : ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length > 0 && (
        <div className="shrink-0 flex items-center justify-between pt-1.5 border-t border-[var(--table-border)] text-sm text-[var(--text-secondary)]">
          <div className="flex items-center gap-1">
            <span>共 {rows.length} 条</span>
            <select
              value={pageSize}
              onChange={e => setPageSize(parseInt(e.target.value, 10))}
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-1 py-0.5 text-sm outline-none"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
            <span>/ 页</span>
          </div>
          <div className="flex items-center gap-1">
            <span>{page} / {totalPages}</span>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={12} />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronRight size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function buildStackedLineOption(rawSeries: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }>): EChartsOption {
  const palette = ['#5fc5a0', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#f97316', '#ec4899']
  const formatHM = (ts: number) => new Date(ts * 1000).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const categories = rawSeries[0]?.data.map(d => formatHM(d.clock)) || []

  // 统一单位：流量/字节类监控项转换为同一最佳显示单位
  let displaySeries = rawSeries
  let yAxisUnit = ''
  const hasBitrate = rawSeries.some(s => getUnitType(s.units) === 'bps')
  const hasByte = rawSeries.some(s => getUnitType(s.units) === 'B')
  const unitType = hasBitrate ? 'bps' : hasByte ? 'B' : 'other'
  if (unitType !== 'other' && rawSeries.length > 0) {
    let maxBase = 0
    const baseUnit = unitType === 'bps' ? 'bps' : 'B'
    const baseSeries = rawSeries.map(s => ({
      ...s,
      baseValues: s.data.map(d => {
        const v = parseFloat(d.value)
        const base = convertToBaseUnit(v, s.units)
        maxBase = Math.max(maxBase, Math.abs(base))
        return base
      }),
    }))
    yAxisUnit = findBestUnitFromBase(maxBase, unitType)
    displaySeries = baseSeries.map(s => ({
      ...s,
      units: yAxisUnit,
      data: s.data.map((d, i) => ({
        clock: d.clock,
        value: String(convertUnit(s.baseValues[i], baseUnit, yAxisUnit)),
      })),
    }))
  }

  return {
    backgroundColor: 'transparent',
    grid: { top: 28, right: 16, bottom: 24, left: 40 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'var(--bg-card)',
      borderColor: 'var(--border-color)',
      textStyle: { color: 'var(--text-primary)' },
      formatter: params => {
        const arr = Array.isArray(params) ? params : [params]
        const first = arr[0]
        if (!first) return ''
        const rows = arr.map(p => {
          const val = typeof p.value === 'number' ? p.value : 0
          const units = displaySeries[p.seriesIndex]?.units || ''
          return `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:4px;"></span>${p.seriesName}: ${formatChartValue(Number(val), units)}`
        }).join('<br/>')
        return `${first.axisValue}<br/>${rows}`
      },
    },
    legend: {
      show: true,
      top: 0,
      textStyle: { color: 'var(--text-muted)', fontSize: 10 },
      itemWidth: 10,
      itemHeight: 6,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: categories,
      axisLine: { lineStyle: { color: 'var(--text-muted)' } },
      axisLabel: { color: 'var(--text-muted)', interval: 'auto', showMaxLabel: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisLabel: { color: 'var(--text-muted)', formatter: v => formatChartValue(Number(v), yAxisUnit) },
      splitLine: { lineStyle: { color: 'var(--border-color)' } },
    },
    series: displaySeries.map((s, idx) => {
      const color = palette[idx % palette.length]
      return {
        name: s.name,
        type: 'line',
        smooth: true,
        symbol: 'none',
        areaStyle: { color: hexToRgba(color, 0.25) },
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        data: s.data.map(d => parseFloat(d.value)),
      }
    }),
  }
}

function StackedLineChart({ series }: { series: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }> }) {
  const option = useMemo(() => buildStackedLineOption(series), [series])
  return (
    <div className="flex-1 min-h-0">
      <ReactECharts option={option} style={{ width: '100%', height: '100%' }} opts={{ renderer: 'svg' }} />
    </div>
  )
}

function RingCard({ data }: { data: PanelCardData }) {
  const items = data.items || []
  // 指标A=图中绿色，指标B=网络设备端口状态未知颜色
  const palette = ['#22c55e', '#4a6a8a', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#f97316', '#ec4899']
  const chartData = items.map((item, idx) => ({
    name: item.name,
    value: Number.isFinite(item.raw) ? item.raw : parseFloat(item.value) || 0,
    units: item.units,
    itemStyle: { color: palette[idx % palette.length] },
  }))
  const total = chartData.reduce((sum, d) => sum + d.value, 0)
  const option: EChartsOption = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'item',
      backgroundColor: 'var(--bg-card)',
      borderColor: 'var(--border-color)',
      textStyle: { color: 'var(--text-primary)' },
      formatter: p => {
        const d = chartData[p.dataIndex]
        return `${d.name}<br/>${formatChartValue(d.value, d.units)} (${p.percent}%)`
      },
    },
    legend: {
      type: 'scroll',
      orient: 'vertical',
      right: 4,
      top: 8,
      bottom: 8,
      textStyle: { color: 'var(--text-secondary)', fontSize: 13 },
      itemWidth: 12,
      itemHeight: 12,
      formatter: name => name.length > 8 ? `${name.slice(0, 8)}...` : name,
    },
    series: [{
      type: 'pie',
      radius: ['50%', '64%'],
      center: ['34%', '50%'],
      avoidLabelOverlap: true,
      label: {
        show: true,
        position: 'outside',
        color: 'var(--text-secondary)',
        fontSize: 12,
        formatter: p => {
          const d = chartData[p.dataIndex]
          return `${d.name}\n${formatChartValue(d.value, d.units)} (${p.percent}%)`
        },
      },
      labelLine: { show: true, lineStyle: { color: 'var(--border-color)' } },
      emphasis: { label: { fontSize: 13, color: 'var(--text-primary)' } },
      data: chartData,
    }],
  }
  return (
    <div className="w-full h-full flex flex-col p-2">
      <div className="flex-1 min-h-0 relative">
        {chartData.length > 0 ? (
          <ReactECharts option={option} style={{ width: '100%', height: '100%' }} opts={{ renderer: 'svg' }} />
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-[var(--text-muted)]">暂无数据</div>
        )}
        {total > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ left: '-32%' }}>
            <div className="text-center">
              <div className="text-xs text-[var(--text-muted)]">合计</div>
              <div className="text-sm font-bold text-[var(--text-primary)]">{formatChartValue(total, items[0]?.units)}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function PanelCardWidget({ data, width = 280, height = 200 }: { data: PanelCardData; width?: number; height?: number }) {
  const percent = useMemo(() => parsePercent(data.value, data.raw, data.units), [data.value, data.raw, data.units])
  const [activeGroupIndex, setActiveGroupIndex] = useState(0)

  useEffect(() => {
    const groups = data.seriesGroups || []
    if (activeGroupIndex >= groups.length) setActiveGroupIndex(0)
  }, [data.seriesGroups, activeGroupIndex])

  if (data.type === 'temp' || data.type === 'power' || data.type === 'fanStatus' || data.type === 'fanSpeed') {
    return <SensorCard data={data} />
  }

  if (data.type === 'uptime') {
    const seconds = Number.isFinite(data.raw) ? data.raw : parseFloat(data.value)
    return (
      <div className="w-full h-full flex flex-col justify-center p-2">
        <div className="flex items-center gap-1.5 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <Clock size={12} className="text-[var(--accent-color)]" />
          <span>运行时间</span>
        </div>
        <div className="text-base font-bold text-[var(--text-primary)] truncate" title={formatUptimeSeconds(seconds)}>
          {formatUptimeSeconds(seconds)}
        </div>
        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
          {Number.isFinite(seconds) && seconds > 0 ? `${seconds} s` : '-'}
        </div>
      </div>
    )
  }

  if (data.type === 'gauge') {
    const theme = (data.gaugeTheme as GaugeTheme) || 'cpu'
    const option = buildGaugeOption(percent, data.title, theme, data.units, false)
    return (
      <div className="w-full h-full flex flex-col">
        <div className="flex-1 min-h-0">
          <ReactECharts option={option} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} opts={{ renderer: 'svg' }} />
        </div>
        {data.itemName && (
          <div className="text-center text-[10px] text-[var(--text-muted)] truncate px-2 pb-1" title={data.itemName}>{data.itemName}</div>
        )}
      </div>
    )
  }

  if (data.type === 'line') {
    const accent = '#5fc5a0'
    const history = data.history || []
    const formatHM = (ts: number) => new Date(ts * 1000).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    const categories = history.map(h => formatHM(h.clock))
    const option: EChartsOption = {
      backgroundColor: 'transparent',
      grid: { top: 8, right: 16, bottom: 24, left: 40 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-color)',
        textStyle: { color: 'var(--text-primary)' },
        formatter: params => {
          const p = Array.isArray(params) ? params[0] : params
          if (!p) return ''
          const val = typeof p.value === 'number' ? p.value : 0
          return `${p.axisValue}<br/>${data.itemName || data.title}: ${formatChartValue(Number(val), data.units)}`
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: categories,
        axisLine: { lineStyle: { color: 'var(--text-muted)' } },
        axisLabel: { color: 'var(--text-muted)', interval: 'auto', showMaxLabel: true },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        axisLine: { show: false },
        axisLabel: { color: 'var(--text-muted)', formatter: v => formatChartValue(Number(v), data.units) },
        splitLine: { lineStyle: { color: 'var(--border-color)' } },
      },
      series: [{
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: history.map(h => parseFloat(h.value)),
        lineStyle: { color: accent, width: 2 },
        itemStyle: { color: accent },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(accent, 0.3) },
              { offset: 1, color: hexToRgba(accent, 0.01) },
            ],
          },
        },
      }],
    }
    return (
      <div className="w-full h-full flex flex-col p-2">
        {history.length > 0 ? (
          <div className="flex-1 min-h-0">
            <ReactECharts option={option} style={{ width: '100%', height: '100%' }} opts={{ renderer: 'svg' }} />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-[10px] text-[var(--text-muted)]">
            暂无历史数据
          </div>
        )}
      </div>
    )
  }

  if (data.type === 'stackedLine') {
    return (
      <div className="w-full h-full flex flex-col p-2">
        {(data.series || []).length > 0 ? (
          <StackedLineChart series={data.series || []} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-[10px] text-[var(--text-muted)]">
            未匹配到指标
          </div>
        )}
      </div>
    )
  }

  if (data.type === 'stackedLine2') {
    const groups = data.seriesGroups || []
    return (
      <div className="w-full h-full flex flex-col p-2">
        {groups.length > 0 ? (
          <>
            {groups.length > 1 && (
              <div className="shrink-0 flex flex-wrap gap-1 mb-2">
                {groups.map((g, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveGroupIndex(idx)}
                    className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                      activeGroupIndex === idx
                        ? 'bg-[var(--accent-color)]/10 border-[var(--accent-color)] text-[var(--accent-color)]'
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title={g.name}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}
            <StackedLineChart series={groups[activeGroupIndex]?.series || []} />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-[10px] text-[var(--text-muted)]">
            未匹配到指标
          </div>
        )}
      </div>
    )
  }

  if (data.type === 'diskCapacity') {
    return (
      <div className="w-full h-full flex flex-col p-3">
        {data.disks && data.disks.length > 0 ? (
          <div className="flex-1 overflow-auto space-y-3">
            {data.disks.map((disk, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-primary)] truncate" title={disk.label}>{disk.label}</span>
                  <span className="font-medium text-[var(--text-primary)]">{Math.round(disk.usedPercent)}%</span>
                </div>
                <div className="h-2 w-full bg-[var(--border-color)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#5fc5a0] to-[#3b82f6]"
                    style={{ width: `${Math.min(100, Math.max(0, disk.usedPercent))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>可用: {formatBytes(disk.freeBytes)}</span>
                  <span>共: {formatBytes(disk.totalBytes)}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-[10px] text-[var(--text-muted)]">
            暂无磁盘数据
          </div>
        )}
      </div>
    )
  }

  if (data.type === 'table') {
    return <TableCard data={data} />
  }

  if (data.type === 'ring') {
    return <RingCard data={data} />
  }

  if (data.type === 'portStatus') {
    return <PortStatusCard data={data} />
  }

  // wave - 水波图百分比
  const waveSize = Math.min(width, height) * 0.65
  return (
    <div className="w-full h-full flex flex-col items-center justify-center relative overflow-hidden">
      <div
        className="relative rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] flex items-center justify-center overflow-hidden"
        style={{ width: waveSize, height: waveSize }}
      >
        {/* 波浪层 - 高度随百分比变化，波浪位于顶部作为液面 */}
        <div
          className="absolute left-[-50%] right-[-50%] bottom-0 overflow-hidden"
          style={{
            height: `${percent}%`,
            transition: 'height 0.7s ease',
          }}
        >
          <div className="flex w-[200%] h-full wave-flow">
            <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="w-1/2 h-full">
              <path
                d="M0,0 C30,15 70,-15 100,0 C130,15 170,-15 200,0 C230,15 270,-15 300,0 C330,15 370,-15 400,0 L400,200 L0,200 Z"
                fill="#38bdf8"
                fillOpacity="0.45"
              />
            </svg>
            <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="w-1/2 h-full">
              <path
                d="M0,0 C30,15 70,-15 100,0 C130,15 170,-15 200,0 C230,15 270,-15 300,0 C330,15 370,-15 400,0 L400,200 L0,200 Z"
                fill="#38bdf8"
                fillOpacity="0.45"
              />
            </svg>
          </div>
        </div>
        <div className="relative z-10 text-center">
          <div className="text-2xl font-bold" style={{ color: '#38bdf8' }}>{percent}{data.units || '%'}</div>
        </div>
      </div>
      {data.itemName && (
        <div className="text-center text-[10px] text-[var(--text-muted)] truncate px-2 mt-1" title={data.itemName}>{data.itemName}</div>
      )}
    </div>
  )
}

// ─── 端口状态卡片 ───────────────────────────────────────────────────────────

function PortStatusCard({ data }: { data: PanelCardData }) {
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([])
  const [trafficData, setTrafficData] = useState<PortTrafficHistory[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const ports = data.ports || []
  const hostid = data.hostid

  const selectedPorts = useMemo(() => {
    return selectedIndexes.map(idx => ports.find(p => p.index === idx)).filter((p): p is NetworkPort => !!p)
  }, [selectedIndexes, ports])

  const handleToggle = useCallback((port: NetworkPort, multi: boolean) => {
    setSelectedIndexes(prev => {
      const exists = prev.includes(port.index)
      if (multi) {
        return exists ? prev.filter(idx => idx !== port.index) : [...prev, port.index]
      }
      return exists ? [] : [port.index]
    })
  }, [])

  const removePort = useCallback((index: number) => {
    setSelectedIndexes(prev => prev.filter(idx => idx !== index))
  }, [])

  const trafficOptions = useMemo(() => {
    const map = new Map<number, EChartsOption>()
    for (const h of trafficData) {
      map.set(h.portIndex, buildStackedTrafficOption(h, h.bandwidthMbps))
    }
    return map
  }, [trafficData])

  const dropErrorOptions = useMemo(() => {
    const map = new Map<number, EChartsOption>()
    for (const h of trafficData) {
      map.set(h.portIndex, buildDropErrorOption(h))
    }
    return map
  }, [trafficData])

  useEffect(() => {
    if (!hostid || selectedPorts.length === 0) {
      setTrafficData([])
      setError('')
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    const now = Math.floor(Date.now() / 1000)
    const from = data.timeFrom || now - 3600
    const to = data.timeTill || now
    fetch(`/api/network-devices/${hostid}/port-traffic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ports: selectedPorts.map(p => ({
          index: p.index,
          name: p.name,
          sendItemid: p.sendItemid,
          recvItemid: p.recvItemid,
          sendDropsItemid: p.sendDropsItemid,
          sendErrorsItemid: p.sendErrorsItemid,
          recvDropsItemid: p.recvDropsItemid,
          recvErrorsItemid: p.recvErrorsItemid,
        })),
        from,
        to,
      }),
    })
      .then(r => r.json())
      .then((res: { success: boolean; data?: PortTrafficHistory[]; error?: string }) => {
        if (cancelled) return
        if (res.success && Array.isArray(res.data)) {
          setTrafficData(res.data)
        } else {
          setTrafficData([])
          setError(res.error || '加载流量数据失败')
        }
      })
      .catch(() => setError('加载流量数据失败'))
      .finally(() => setLoading(false))
    return () => { cancelled = true }
  }, [hostid, selectedPorts, data.timeFrom, data.timeTill])

  return (
    <div className="w-full h-full flex flex-col overflow-auto">
      {/* 端口状态面板 */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
              <Network size={12} className="text-[var(--accent-color)]" />
              <span>端口状态</span>
            </div>
            {(data.model || data.serial) && (
              <div className="flex items-center gap-x-4 text-xs text-[var(--text-muted)]">
                {data.model && <span>型号：<span className="text-[var(--text-secondary)]">{data.model}</span></span>}
                {data.serial && <span>序列号：<span className="text-[var(--text-secondary)]">{data.serial}</span></span>}
              </div>
            )}
            <AlertBadge ports={ports} />
          </div>
          <div className="text-[10px] text-[var(--text-muted)]">
            已选 {selectedPorts.length} 个端口 · Ctrl/⌘ + 点击可多选
          </div>
        </div>
        <PortStatusGrid ports={ports} selectedPorts={selectedPorts} onToggle={handleToggle} />
      </div>

      {/* 选中端口的流量折线图 */}
      {selectedPorts.length > 0 && (
        <div className="mt-3 space-y-3">
          {loading && trafficData.length === 0 && (
            <div className="flex items-center justify-center h-24 text-xs text-[var(--text-muted)]">
              加载流量数据...
            </div>
          )}
          {error && (
            <div className="px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{error}</div>
          )}
          {selectedPorts.map(port => {
            const history = trafficData.find(t => t.portIndex === port.index)
            const trafficOption = trafficOptions.get(port.index)
            const dropErrorOption = dropErrorOptions.get(port.index)
            const hasDropErrorData = !!(history && (history.sendDrops?.length || history.sendErrors?.length || history.recvDrops?.length || history.recvErrors?.length))
            return (
              <div key={port.index} className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    端口流量：{port.alias ? `${port.name}(${port.alias})` : port.name}（{port.index}）
                    <span className="ml-2 text-[var(--text-warning)]">带宽：{formatBandwidth(port.speedMbps)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removePort(port.index)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-danger)] transition-colors"
                    title="关闭"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)] mb-1">流量</div>
                    <div className="h-40">
                      {trafficOption ? (
                        <ReactECharts
                          option={trafficOption}
                          style={{ width: '100%', height: '100%' }}
                          opts={{ renderer: 'svg' }}
                        />
                      ) : (
                        <div className="flex items-center justify-center h-full text-xs text-[var(--text-muted)]">
                          {loading ? '加载中...' : history === undefined ? '无流量数据' : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)] mb-1">丢包 / 错误包</div>
                    <div className="h-40">
                      {dropErrorOption && hasDropErrorData ? (
                        <ReactECharts
                          option={dropErrorOption}
                          style={{ width: '100%', height: '100%' }}
                          opts={{ renderer: 'svg' }}
                        />
                      ) : (
                        <div className="flex items-center justify-center h-full text-xs text-[var(--text-muted)]">
                          {loading ? '加载中...' : '无丢包/错误包数据'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
