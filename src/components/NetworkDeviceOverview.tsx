import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import type { ReactNode } from 'react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import { X, Clock, RefreshCw, Calendar, Thermometer, Zap, Fan, Edit2 } from 'lucide-react'
import { formatValueWithUnit, formatUptimeSeconds, convertToBaseUnit, convertUnit, findBestUnitFromBase, getUnitType } from '../utils/formatValue'
import { getPortColor, buildPortTooltip, formatUtil, AlertBadge } from './PortStatusGrid'
import { useThresholdStore } from '@/stores/thresholdStore'

export type NetworkPortType = 'FE' | 'GE' | 'TE' | 'OTHER'

export interface NetworkPort {
  itemid: string
  index: number
  name: string
  status: number
  member?: number
  type: NetworkPortType
  portNumber: number
  speedMbps: number
  alias?: string
  hasAlert?: boolean
  alertDescs?: string[]
  sendUtil?: number
  recvUtil?: number
  sendValue?: number
  recvValue?: number
  sendUnit?: string
  recvUnit?: string
  // 预解析的流量/丢包错误监控项 itemid，供 port-traffic 直接 history.get 使用
  sendItemid?: string
  recvItemid?: string
  sendDropsItemid?: string
  sendErrorsItemid?: string
  recvDropsItemid?: string
  recvErrorsItemid?: string
}

interface SensorItem {
  itemid: string
  name: string
  value: string
  units?: string
  raw?: number
}

interface OverviewData {
  hostid: string
  name: string
  cpuValue: number
  memValue: number
  uptime: number
  temps: SensorItem[]
  power: SensorItem[]
  fanStatus: SensorItem[]
  fanSpeed: SensorItem[]
  ports: NetworkPort[]
  model?: string
  serial?: string
}

export interface TrafficHistoryPoint {
  clock: number
  value: number
}

export interface PortTrafficHistory {
  portIndex: number
  portName: string
  in: TrafficHistoryPoint[]
  out: TrafficHistoryPoint[]
  inUnit: string
  outUnit: string
  bandwidthMbps?: number
  sendDrops?: TrafficHistoryPoint[]
  sendErrors?: TrafficHistoryPoint[]
  recvDrops?: TrafficHistoryPoint[]
  recvErrors?: TrafficHistoryPoint[]
}

type TimeRange = '5m' | '15m' | '30m' | '1h' | 'custom'
type RefreshInterval = 30 | 60 | 120 | 300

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

export function formatTime(ts: number) {
  const d = new Date(ts * 1000)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

// 将时间戳对齐到分钟（去掉秒），用于合并同一分钟内的数据点
function floorToMinute(clock: number): number {
  const d = new Date(clock * 1000)
  d.setSeconds(0, 0)
  return Math.floor(d.getTime() / 1000)
}

export function formatBandwidth(mbps?: number): string {
  if (!mbps || mbps <= 0) return '-'
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(2)} Gbps`
  return `${mbps.toFixed(0)} Mbps`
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

function formatSensorValue(item: SensorItem): string {
  if (!item.value) return '-'
  const units = item.units || ''
  const num = parseFloat(item.value)
  if (!isNaN(num)) {
    if (Number.isInteger(num)) return `${num}${units ? ' ' + units : ''}`
    return `${num.toFixed(1)}${units ? ' ' + units : ''}`
  }
  return `${item.value}${units ? ' ' + units : ''}`
}

function SensorPanel({
  title,
  icon,
  items,
  theme = 'default',
  hostid,
  normalValues,
}: {
  title: string
  icon: ReactNode
  items: SensorItem[]
  theme?: 'default' | 'status'
  hostid?: string
  normalValues?: string
}) {
  const isStatus = theme === 'status'
  const isTemp = title === '温度'
  const getThresholdColor = useThresholdStore(s => s.getThresholdColor)

  const normalValueSet = useMemo(() => {
    if (!isStatus || !normalValues) return null
    const set = normalValues.split(',').map(v => v.trim().toLowerCase()).filter(Boolean)
    return set.length > 0 ? set : null
  }, [isStatus, normalValues])

  return (
    <div className="h-28 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2.5 flex flex-col">
      <div className="flex items-center gap-1.5 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
        {icon}
        <span>{title}</span>
      </div>
      <div className="flex-1 overflow-auto space-y-1">
        {items.length === 0 ? (
          <div className="text-[var(--text-muted)] text-xs">-</div>
        ) : (
          items.map(item => {
            const raw = item.raw ?? parseFloat(item.value)
            const valLower = String(item.value).toLowerCase()
            let colorClass = 'text-[var(--text-primary)]'
            let colorStyle: React.CSSProperties | undefined
            if (isStatus) {
              const isNormal = normalValueSet
                ? (normalValueSet.includes(valLower) || normalValueSet.includes(String(raw)))
                : (raw === 1 || valLower === 'ok' || valLower === 'on')
              colorClass = isNormal ? 'text-green-400' : 'text-[var(--text-danger)]'
            } else if (isTemp) {
              const hexColor = getThresholdColor(item.name, '', Number.isFinite(raw) ? raw : null, undefined, hostid)
              colorStyle = { color: hexColor }
            }
            return (
              <div key={item.itemid} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)] truncate flex-1" title={item.name}>{item.name}</span>
                <span className={`font-semibold whitespace-nowrap ${colorClass}`} style={colorStyle}>{formatSensorValue(item)}</span>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export function getCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return hex
  const r = parseInt(clean.substring(0, 2), 16)
  const g = parseInt(clean.substring(2, 4), 16)
  const b = parseInt(clean.substring(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export type GaugeTheme = 'cpu' | 'memory' | 'green' | 'blue' | 'orange' | 'pink'

export const GAUGE_THEME_OPTIONS: { value: GaugeTheme; label: string; sample: string }[] = [
  { value: 'cpu', label: '青色', sample: '#00d4ff' },
  { value: 'memory', label: '紫色', sample: '#a55eea' },
  { value: 'green', label: '绿色', sample: '#22c55e' },
  { value: 'blue', label: '蓝色', sample: '#3b82f6' },
  { value: 'orange', label: '橙色', sample: '#f59e0b' },
  { value: 'pink', label: '粉色', sample: '#ec4899' },
]

const GAUGE_THEME_NORMAL: Record<string, string> = {
  cpu: '#00d4ff',
  memory: '#a55eea',
  green: '#22c55e',
  blue: '#3b82f6',
  orange: '#f59e0b',
  pink: '#ec4899',
}

export function getColorByValue(value: number, theme: GaugeTheme): string {
  if (value >= 90) return getCssVar('--text-danger', '#ff6b6b')
  const warningAt = theme === 'memory' ? 75 : 70
  if (value >= warningAt) return getCssVar('--text-warning', '#ff9f43')
  return GAUGE_THEME_NORMAL[theme] || getCssVar('--accent-color', '#00d4ff')
}

export function buildGaugeOption(value: number, title: string, theme: GaugeTheme, units?: string, showTitle?: boolean): EChartsOption {
  const color = getColorByValue(value, theme)
  const trackColor = hexToRgba(getCssVar('--text-secondary', '#8899aa'), 0.2)
  const tickColor = hexToRgba(getCssVar('--text-secondary', '#8899aa'), 0.3)
  const titleColor = getCssVar('--text-secondary', '#8899aa')
  return {
    backgroundColor: 'transparent',
    title: {
      show: showTitle !== false,
      text: title,
      left: 'center',
      bottom: '2%',
      textStyle: {
        color: titleColor,
        fontSize: 11,
        fontWeight: 500,
      },
    },
    series: [
      {
        type: 'gauge',
        startAngle: 200,
        endAngle: -20,
        min: 0,
        max: 100,
        radius: '90%',
        center: ['50%', '50%'],
        splitNumber: 5,
        itemStyle: {
          color,
          shadowColor: color,
          shadowBlur: 10,
        },
        progress: {
          show: true,
          width: 8,
          roundCap: true,
        },
        pointer: {
          show: true,
          length: '55%',
          width: 3,
          itemStyle: {
            color,
            shadowColor: color,
            shadowBlur: 6,
          },
        },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 8,
            color: [[1, trackColor]],
          },
        },
        axisTick: { show: false },
        splitLine: {
          length: 5,
          lineStyle: { width: 1, color: tickColor },
        },
        axisLabel: { show: false },
        detail: {
          valueAnimation: true,
          fontSize: 18,
          fontWeight: 'bold',
          offsetCenter: [0, '40%'],
          formatter: (val: number) => `${Math.round(val)}${units || '%'}`,
          color,
          textShadowColor: color,
          textShadowBlur: 10,
        },
        data: [{ value: Math.min(100, Math.max(0, value)) }],
      },
    ],
  }
}

export function buildStackedTrafficOption(history: PortTrafficHistory, bandwidthMbps?: number): EChartsOption {
  const inData = history.in
  const outData = history.out

  // 按分钟对齐时间戳，合并同一分钟内的数据点（发送/接收采集时间可能有几秒偏差）
  const groupByMinute = (data: TrafficHistoryPoint[]) => {
    const map = new Map<number, TrafficHistoryPoint>()
    for (const d of data) {
      map.set(floorToMinute(d.clock), d)
    }
    return map
  }
  const inGrouped = groupByMinute(inData)
  const outGrouped = groupByMinute(outData)
  const timeSet = new Set<number>([...inGrouped.keys(), ...outGrouped.keys()])
  const times = Array.from(timeSet).sort((a, b) => a - b)
  const categories = times.map(t => formatTime(t))

  // 统一单位：将发送/接收数据转换到同一单位，避免 900Kbps 显示在 7Kbps 下方
  const inUnitType = getUnitType(history.inUnit || '')
  const outUnitType = getUnitType(history.outUnit || '')
  const globalUnitType = inUnitType !== 'other' ? inUnitType : (outUnitType !== 'other' ? outUnitType : 'other')

  let globalMaxBase = 0
  const calcBase = (d: TrafficHistoryPoint, unit: string) => {
    const base = globalUnitType === 'other' ? d.value : convertToBaseUnit(d.value, unit || '')
    if (base > globalMaxBase) globalMaxBase = base
    return base
  }
  const inBaseMap = new Map(times.map(t => [t, inGrouped.has(t) ? calcBase(inGrouped.get(t)!, history.inUnit || '') : 0]))
  const outBaseMap = new Map(times.map(t => [t, outGrouped.has(t) ? calcBase(outGrouped.get(t)!, history.outUnit || '') : 0]))
  const bestUnit = globalUnitType === 'other' ? '' : findBestUnitFromBase(globalMaxBase, globalUnitType)

  const inValues = times.map(t => globalUnitType === 'other' ? (inBaseMap.get(t) ?? 0) : convertUnit(inBaseMap.get(t) ?? 0, history.inUnit || '', bestUnit))
  const outValues = times.map(t => globalUnitType === 'other' ? (outBaseMap.get(t) ?? 0) : convertUnit(outBaseMap.get(t) ?? 0, history.outUnit || '', bestUnit))
  const unit = bestUnit || history.inUnit || history.outUnit || ''
  const bandwidthLine = (bandwidthMbps && globalUnitType === 'bps' && bestUnit) ? convertUnit(bandwidthMbps, 'Mbps', bestUnit) : undefined

  const sendColor = '#00d4ff'
  const recvColor = '#00ff88'
  const warningColor = '#ff9800'
  const textPrimary = getCssVar('--text-primary', '#e0e8f0')
  const textSecondary = getCssVar('--text-secondary', '#8899aa')
  const bgCard = getCssVar('--bg-card', '#0d1421')
  const borderColor = getCssVar('--border-color', '#1e2d4a')

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: bgCard,
      borderColor: borderColor,
      textStyle: { color: textPrimary, fontSize: 11 },
      formatter: (params: unknown) => {
        const list = (params as Array<{ axisValue: string; seriesName: string; value: number }>)
        if (!list || list.length === 0) return ''
        const lines = list.map(p => `${p.seriesName}: ${formatValueWithUnit(p.value, unit)}`)
        return `${list[0].axisValue}<br/>${lines.join('<br/>')}`
      },
    },
    legend: {
      data: ['发送', '接收'],
      textStyle: { color: textSecondary, fontSize: 11 },
      top: 4,
    },
    grid: { left: '3%', right: '4%', bottom: '8%', top: '18%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: categories,
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, 0.2) } },
      axisLabel: { color: textSecondary, fontSize: 10 },
    },
    yAxis: {
      type: 'value',
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, 0.2) } },
      axisLabel: {
        color: textSecondary,
        fontSize: 10,
        formatter: (value: number) => formatValueWithUnit(value, unit),
      },
      splitLine: { lineStyle: { color: hexToRgba(textSecondary, 0.1), type: 'dashed' } },
    },
    series: [
      {
        name: '发送',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: outValues,
        lineStyle: { color: sendColor, width: 2 },
        itemStyle: { color: sendColor },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(sendColor, 0.5) },
              { offset: 1, color: hexToRgba(sendColor, 0.05) },
            ],
          },
        },
        ...(bandwidthLine !== undefined ? {
          markLine: {
            symbol: ['none', 'none'],
            lineStyle: { color: warningColor, type: 'dashed', width: 1.5 },
            label: {
              formatter: `带宽 ${formatBandwidth(bandwidthMbps)}`,
              color: warningColor,
              fontSize: 10,
            },
            data: [{ yAxis: bandwidthLine }],
          },
        } : {}),
      },
      {
        name: '接收',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: inValues,
        lineStyle: { color: recvColor, width: 2 },
        itemStyle: { color: recvColor },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(recvColor, 0.5) },
              { offset: 1, color: hexToRgba(recvColor, 0.05) },
            ],
          },
        },
      },
    ],
  }
}

// 构建丢包数/错误包数折线图（4 条线：发送丢包、发送错误、接收丢包、接收错误）
export function buildDropErrorOption(history: PortTrafficHistory): EChartsOption {
  const sendDrops = history.sendDrops || []
  const sendErrors = history.sendErrors || []
  const recvDrops = history.recvDrops || []
  const recvErrors = history.recvErrors || []

  // 按分钟对齐时间戳，合并同一分钟内的数据点
  const groupByMinute = (data: TrafficHistoryPoint[]) => {
    const map = new Map<number, number>()
    for (const d of data) {
      map.set(floorToMinute(d.clock), d.value)
    }
    return map
  }
  const sendDropsMap = groupByMinute(sendDrops)
  const sendErrorsMap = groupByMinute(sendErrors)
  const recvDropsMap = groupByMinute(recvDrops)
  const recvErrorsMap = groupByMinute(recvErrors)
  const timeSet = new Set<number>([
    ...sendDropsMap.keys(),
    ...sendErrorsMap.keys(),
    ...recvDropsMap.keys(),
    ...recvErrorsMap.keys(),
  ])
  const times = Array.from(timeSet).sort((a, b) => a - b)
  const categories = times.map(t => formatTime(t))

  const toSeries = (valueMap: Map<number, number>, name: string, color: string) => {
    return {
      name,
      type: 'line' as const,
      smooth: true,
      showSymbol: false,
      data: times.map(t => valueMap.get(t) ?? 0),
      lineStyle: { color, width: 1.8 },
      itemStyle: { color },
      areaStyle: {
        color: {
          type: 'linear' as const,
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: hexToRgba(color, 0.35) },
            { offset: 1, color: hexToRgba(color, 0.03) },
          ],
        },
      },
    }
  }

  // 检查是否存在数据，避免空图
  const hasData = sendDrops.length > 0 || sendErrors.length > 0 || recvDrops.length > 0 || recvErrors.length > 0

  const sendDropsColor = '#ff6b6b'
  const sendErrorsColor = '#ffcd3c'
  const recvDropsColor = '#a55eea'
  const recvErrorsColor = '#ff9f43'
  const textPrimary = getCssVar('--text-primary', '#e0e8f0')
  const textSecondary = getCssVar('--text-secondary', '#8899aa')
  const bgCard = getCssVar('--bg-card', '#0d1421')
  const borderColor = getCssVar('--border-color', '#1e2d4a')

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: bgCard,
      borderColor: borderColor,
      textStyle: { color: textPrimary, fontSize: 11 },
      formatter: (params: unknown) => {
        const list = (params as Array<{ axisValue: string; seriesName: string; value: number }>)
        if (!list || list.length === 0) return ''
        const lines = list.map(p => {
          const v = typeof p.value === 'number' ? p.value : 0
          return `${p.seriesName}: ${Math.round(v * 100) / 100}`
        })
        return `${list[0].axisValue}<br/>${lines.join('<br/>')}`
      },
    },
    legend: {
      data: ['发送丢包', '发送错误', '接收丢包', '接收错误'],
      textStyle: { color: textSecondary, fontSize: 10 },
      top: 4,
      type: 'scroll',
    },
    grid: { left: '3%', right: '4%', bottom: '8%', top: '18%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: categories,
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, 0.2) } },
      axisLabel: { color: textSecondary, fontSize: 10 },
    },
    yAxis: {
      type: 'value',
      axisLine: { lineStyle: { color: hexToRgba(textSecondary, 0.2) } },
      axisLabel: {
        color: textSecondary,
        fontSize: 10,
        formatter: (value: number) => {
          if (Math.abs(value) >= 1000) return (value / 1000).toFixed(1) + 'k'
          return String(value)
        },
      },
      splitLine: { lineStyle: { color: hexToRgba(textSecondary, 0.1), type: 'dashed' } },
    },
    series: hasData ? [
      toSeries(sendDropsMap, '发送丢包', sendDropsColor),
      toSeries(sendErrorsMap, '发送错误', sendErrorsColor),
      toSeries(recvDropsMap, '接收丢包', recvDropsColor),
      toSeries(recvErrorsMap, '接收错误', recvErrorsColor),
    ] : [],
  }
}

function groupPortsByMember(ports: NetworkPort[]) {
  const memberMap = new Map<number, NetworkPort[]>()
  for (const p of ports) {
    const member = p.member || 0
    if (!memberMap.has(member)) memberMap.set(member, [])
    memberMap.get(member)!.push(p)
  }
  for (const list of memberMap.values()) {
    list.sort((a, b) => a.portNumber - b.portNumber)
  }
  return memberMap
}

function chunkPorts<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size))
  }
  return chunks
}

function getUtilization(port: NetworkPort): number {
  const send = port.sendUtil ?? 0
  const recv = port.recvUtil ?? 0
  return Math.max(send, recv)
}

function UtilBar({ util }: { util: number }) {
  const width = Math.min(Math.max(util, 0), 100)
  return (
    <div className="w-8 h-[5px] bg-[var(--bg-active)] rounded-full overflow-hidden" title={`利用率：${formatUtil(util)}`}>
      <div className="h-full bg-[var(--accent-color)] rounded-full" style={{ width: `${width}%` }} />
    </div>
  )
}

function PortGrid({ ports, selectedPorts, onToggle }: { ports: NetworkPort[]; selectedPorts: NetworkPort[]; onToggle: (port: NetworkPort, multi: boolean) => void }) {
  if (ports.length === 0) {
    return <div className="text-xs text-[var(--text-muted)]">暂无端口数据</div>
  }

  const selectedItemIdSet = new Set(selectedPorts.map(p => p.itemid))
  const grouped = groupPortsByMember(ports)

  const portBlock = (p: NetworkPort | undefined) => {
    if (!p) return <div className="w-8 h-8 rounded-sm bg-transparent" />
    const selected = selectedItemIdSet.has(p.itemid)
    const label = String(p.portNumber)
    const color = getPortColor(p)
    const isUp = p.status === 1
    return (
      <div className="flex flex-col items-center gap-0.5">
        <button
          onClick={e => onToggle(p, e.metaKey || e.ctrlKey)}
          className={`w-8 h-8 rounded-sm flex items-center justify-center text-[9px] font-medium text-white ${
            selected ? 'ring-2 ring-[var(--accent-color)] ring-offset-1 ring-offset-[var(--bg-secondary)]' : ''
          } hover:ring-2 hover:ring-[var(--accent-color)]/50 cursor-pointer transition-all ${isUp ? 'animate-[port-blink_1s_ease-in-out_infinite]' : ''}`}
          style={{ backgroundColor: color }}
          title={buildPortTooltip(p) + (selected ? '\n已选中' : '')}
        >
          {label}
        </button>
        <UtilBar util={getUtilization(p)} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {Array.from(grouped.entries()).map(([member, list]) => {
        const chunks = chunkPorts(list, 12)
        return (
          <div key={member} className="flex flex-col gap-3">
            {member > 0 && <div className="text-xs font-medium text-[var(--text-secondary)]">成员 {member}</div>}
            <div className="flex flex-wrap gap-4">
              {chunks.map((chunk, ci) => {
                const cols = Math.ceil(chunk.length / 2)
                return (
                  <div key={ci} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {Array.from({ length: cols }).map((_, colIdx) => {
                      const top = chunk[colIdx * 2]
                      const bottom = chunk[colIdx * 2 + 1]
                      return (
                        <div key={colIdx} className="flex flex-col gap-1 items-center">
                          {portBlock(top)}
                          {portBlock(bottom)}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

interface NetworkDeviceOverviewProps {
  hostid: string
  hostName: string
  hideControls?: boolean
  externalTimeRange?: TimeRange
  externalCustomStart?: string
  externalCustomEnd?: string
  externalRefreshInterval?: RefreshInterval
  onExternalTimeRangeChange?: (v: TimeRange) => void
  onExternalCustomStartChange?: (v: string) => void
  onExternalCustomEndChange?: (v: string) => void
  onExternalRefreshIntervalChange?: (v: RefreshInterval) => void
  onEdit?: () => void
  refreshSignal?: number
}

export default function NetworkDeviceOverview({
  hostid, hostName, hideControls,
  externalTimeRange, externalCustomStart, externalCustomEnd, externalRefreshInterval,
  onExternalTimeRangeChange, onExternalCustomStartChange, onExternalCustomEndChange, onExternalRefreshIntervalChange,
  onEdit, refreshSignal,
}: NetworkDeviceOverviewProps) {
  const [data, setData] = useState<OverviewData | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([])
  const [trafficData, setTrafficData] = useState<PortTrafficHistory[]>([])
  const [trafficLoading, setTrafficLoading] = useState(false)
  const [trafficError, setTrafficError] = useState('')

  const selectedPorts = useMemo(() => {
    const ports = data?.ports || []
    return selectedIndexes.map(idx => ports.find(p => p.index === idx)).filter((p): p is NetworkPort => !!p)
  }, [selectedIndexes, data?.ports])

  // 内部状态（当外部控件未提供时使用）
  const [internalTimeRange, setInternalTimeRange] = useState<TimeRange>('5m')
  const [internalCustomStart, setInternalCustomStart] = useState<string>('')
  const [internalCustomEnd, setInternalCustomEnd] = useState<string>('')
  const [internalRefreshInterval, setInternalRefreshInterval] = useState<RefreshInterval>(60)
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())

  // 电源/风扇状态卡片的正常值（从模板面板配置中获取）
  const [powerNormalValues, setPowerNormalValues] = useState<string | undefined>(undefined)
  const [fanNormalValues, setFanNormalValues] = useState<string | undefined>(undefined)

  // 加载阈值配置
  const loadThresholds = useThresholdStore(s => s.loadFromServer)
  const thresholdsLoaded = useThresholdStore(s => s.loaded)

  // 使用外部值或内部值
  const timeRange = externalTimeRange ?? internalTimeRange
  const customStart = externalCustomStart ?? internalCustomStart
  const customEnd = externalCustomEnd ?? internalCustomEnd
  const refreshInterval = externalRefreshInterval ?? internalRefreshInterval
  const setTimeRange = onExternalTimeRangeChange ?? setInternalTimeRange
  const setCustomStart = onExternalCustomStartChange ?? setInternalCustomStart
  const setCustomEnd = onExternalCustomEndChange ?? setInternalCustomEnd
  const setRefreshInterval = onExternalRefreshIntervalChange ?? setInternalRefreshInterval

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
  }, [customStart, customEnd, setCustomStart, setCustomEnd])

  const handleTimeRangeChange = useCallback((v: TimeRange) => {
    setTimeRange(v)
    if (v === 'custom') {
      fillCustomTimeRange()
    }
  }, [setTimeRange, fillCustomTimeRange])

  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const trafficRequestIdRef = useRef(0)
  const trafficDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedPortsRef = useRef<NetworkPort[]>(selectedPorts)
  const [showDropError, setShowDropError] = useState(false)

  selectedPortsRef.current = selectedPorts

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

  const fetchOverview = useCallback(async () => {
    // 刷新时不显示加载中，只有首次加载显示
    setError('')
    try {
      const res = await fetch(`/api/network-devices/${hostid}/overview`)
      const d = await res.json()
      if (d.success) {
        setData(d.data)
      } else {
        setError(d.error || '获取概览失败')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '网络错误')
    } finally {
      setInitialLoading(false)
    }
  }, [hostid])

  const fetchTraffic = useCallback(async (ports: NetworkPort[]) => {
    if (ports.length === 0) {
      setTrafficData([])
      return
    }
    const requestId = ++trafficRequestIdRef.current
    setTrafficLoading(true)
    setTrafficError('')
    try {
      const { from, to } = getRangeTimestamps()
      const res = await fetch(`/api/network-devices/${hostid}/port-traffic`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ports: ports.map(p => ({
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
      const d = await res.json()
      if (requestId !== trafficRequestIdRef.current) return
      if (d.success) {
        setTrafficData(d.data || [])
      } else {
        setTrafficError(d.error || '获取流量数据失败')
      }
    } catch (e) {
      if (requestId !== trafficRequestIdRef.current) return
      setTrafficError(e instanceof Error ? e.message : '网络错误')
    } finally {
      if (requestId === trafficRequestIdRef.current) {
        setTrafficLoading(false)
      }
    }
  }, [hostid, getRangeTimestamps])

  // 初始加载 + 自动刷新
  useEffect(() => {
    fetchOverview()
  }, [fetchOverview])

  // 加载阈值配置
  useEffect(() => {
    if (!thresholdsLoaded) loadThresholds()
  }, [thresholdsLoaded, loadThresholds])

  // 获取模板面板配置中的电源/风扇正常值
  useEffect(() => {
    if (!hostid) return
    let cancelled = false
    ;(async () => {
      try {
        const tplRes = await fetch(`/api/hosts/${hostid}/effective-templates`)
        const tplData = await tplRes.json()
        const tpls = tplData.data || []
        for (const t of tpls) {
          if (cancelled) return
          try {
            const cfgRes = await fetch(`/api/templates/${t.templateid}/panel-config`)
            const cfgData = await cfgRes.json()
            if (!cfgData.success) continue
            const pages = cfgData.data?.pages || []
            for (const page of pages) {
              for (const card of (page.cards || [])) {
                if (card.type === 'power' && card.normalValues && !powerNormalValues) {
                  !cancelled && setPowerNormalValues(card.normalValues)
                }
                if (card.type === 'fanStatus' && card.normalValues && !fanNormalValues) {
                  !cancelled && setFanNormalValues(card.normalValues)
                }
              }
            }
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    })()
    return () => { cancelled = true }
  }, [hostid])

  useEffect(() => {
    if (hideControls) {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
      refreshTimerRef.current = null
      return
    }
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    refreshTimerRef.current = setInterval(() => {
      fetchOverview()
      if (selectedPorts.length > 0 && !customTimeError) {
        fetchTraffic(selectedPorts)
      }
      setLastRefresh(new Date())
    }, refreshInterval * 1000)
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current)
    }
  }, [fetchOverview, fetchTraffic, hostid, refreshInterval, timeRange, customStart, customEnd, selectedPorts, customTimeError, hideControls])

  // 时间范围变化时立即刷新流量（不依赖 selectedPorts 引用，避免用户点端口时触发）
  useEffect(() => {
    if (customTimeError) return
    if (selectedPortsRef.current.length > 0) {
      fetchTraffic(selectedPortsRef.current)
    }
  }, [fetchTraffic, timeRange, customStart, customEnd, customTimeError])

  // 选中端口变化时防抖刷新流量（用户连续多选时只发一次请求）
  useEffect(() => {
    if (customTimeError) return
    if (selectedPorts.length === 0) {
      setTrafficData([])
      return
    }
    if (trafficDebounceRef.current) clearTimeout(trafficDebounceRef.current)
    trafficDebounceRef.current = setTimeout(() => {
      fetchTraffic(selectedPorts)
    }, 300)
    return () => {
      if (trafficDebounceRef.current) clearTimeout(trafficDebounceRef.current)
    }
  }, [fetchTraffic, selectedPorts, customTimeError])

  const handleTogglePort = (port: NetworkPort, multi: boolean) => {
    setShowDropError(true)
    setSelectedIndexes(prev => {
      const exists = prev.includes(port.index)
      if (multi) {
        return exists ? prev.filter(idx => idx !== port.index) : [...prev, port.index]
      }
      return exists && prev.length === 1 ? [] : [port.index]
    })
  }

  const removePort = (index: number) => {
    setSelectedIndexes(prev => prev.filter(idx => idx !== index))
  }

  const handleManualRefresh = () => {
    fetchOverview()
    if (selectedPorts.length > 0 && !customTimeError) fetchTraffic(selectedPorts)
    setLastRefresh(new Date())
  }

  // 外部触发刷新
  useEffect(() => {
    if (refreshSignal && refreshSignal > 0) {
      fetchOverview()
      if (selectedPorts.length > 0 && !customTimeError) fetchTraffic(selectedPorts)
      setLastRefresh(new Date())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal, customTimeError])

  const cpuOption = useMemo(() => buildGaugeOption(data?.cpuValue || 0, 'CPU', 'cpu'), [data?.cpuValue])
  const memOption = useMemo(() => buildGaugeOption(data?.memValue || 0, '内存', 'memory'), [data?.memValue])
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

  if (initialLoading) return <div className="flex items-center justify-center h-40 text-xs text-[var(--text-muted)]">加载中...</div>
  if (error) return <div className="px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{error}</div>
  if (!data) return null

  return (
    <div className="space-y-4">
      {/* 顶部：主机名 + 时间范围/刷新控制 */}
      {!hideControls && (
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-sm font-medium text-[var(--text-primary)]">{hostName}</div>
        <div className="flex flex-wrap items-center gap-2">
          {onEdit && (
            <button
              onClick={onEdit}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors"
            >
              <Edit2 size={12} />
              编辑
            </button>
          )}
          <div className="flex items-center gap-1.5 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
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
          <div className="flex items-center gap-1.5 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-2 py-1.5">
            <RefreshCw size={12} className="text-[var(--text-muted)]" />
            <select
              value={refreshInterval}
              onChange={e => setRefreshInterval(Number(e.target.value) as RefreshInterval)}
              className="bg-transparent text-xs text-[var(--text-primary)] outline-none"
            >
              {REFRESH_OPTIONS.map(opt => <option key={opt.value} value={opt.value} className="bg-[var(--bg-secondary)]">{opt.label}</option>)}
            </select>
          </div>
          <button
            onClick={handleManualRefresh}
            disabled={!!customTimeError}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/40 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={12} />
            刷新
          </button>
          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <Calendar size={10} />
            上次刷新：{lastRefresh.toLocaleTimeString('zh-CN')}
          </div>
        </div>
      </div>
      )}

      {/* 核心指标卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="h-28 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-1">
          <ReactECharts echarts={echarts} option={cpuOption} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} />
        </div>
        <div className="h-28 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-1">
          <ReactECharts echarts={echarts} option={memOption} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} />
        </div>
        <SensorPanel title="温度" icon={<Thermometer size={12} className="text-[var(--text-warning)]" />} items={data.temps} hostid={hostid} />
        <SensorPanel title="电源状态" icon={<Zap size={12} className="text-green-400" />} items={data.power} theme="status" normalValues={powerNormalValues} />
        <SensorPanel title="风扇状态" icon={<Fan size={12} className="text-[var(--accent-color)]" />} items={data.fanStatus} theme="status" normalValues={fanNormalValues} />
        <SensorPanel title="风扇转速" icon={<Fan size={12} className="animate-spin text-[var(--text-secondary)]" />} items={data.fanSpeed} />
        <div className="h-28 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2.5 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <Clock size={12} className="text-[var(--accent-color)]" />
            <span>运行时间</span>
          </div>
          <div className="text-base font-bold text-[var(--text-primary)] truncate" title={formatUptimeSeconds(data.uptime)}>{formatUptimeSeconds(data.uptime)}</div>
          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{data.uptime > 0 ? `${data.uptime} s` : '-'}</div>
        </div>
      </div>

      {/* 端口状态 */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-4">
            <div className="text-xs font-medium text-[var(--text-primary)]">端口状态</div>
            {(data.model || data.serial) && (
              <div className="flex items-center gap-x-4 text-xs text-[var(--text-muted)]">
                {data.model && <span>型号：<span className="text-[var(--text-secondary)]">{data.model}</span></span>}
                {data.serial && <span>序列号：<span className="text-[var(--text-secondary)]">{data.serial}</span></span>}
              </div>
            )}
            <AlertBadge ports={data.ports} />
          </div>
          <div className="text-[10px] text-[var(--text-muted)]">
            已选 {selectedPorts.length} 个端口 · Ctrl/⌘ + 点击可多选 · 点击端口显示丢包/错误包
          </div>
        </div>
        <PortGrid ports={data.ports} selectedPorts={selectedPorts} onToggle={handleTogglePort} />

        {/* 选中端口的流量折线图（内联显示在端口状态下方） */}
        {selectedPorts.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[var(--border-color)] space-y-3 max-h-[480px] overflow-y-auto pr-1">
            {trafficLoading && trafficData.length === 0 && (
              <div className="flex items-center justify-center h-24 text-xs text-[var(--text-muted)]">
                <RefreshCw size={16} className="animate-spin mr-2" /> 加载流量数据...
              </div>
            )}
            {trafficError && (
              <div className="px-3 py-2 rounded bg-[var(--text-danger)]/10 border border-[var(--text-danger)]/30 text-xs text-[var(--text-danger)]">{trafficError}</div>
            )}
            {selectedPorts.map(port => {
              const history = trafficData.find(t => t.portIndex === port.index)
              const option = trafficOptions.get(port.index)
              const dropErrorOption = dropErrorOptions.get(port.index)
              const hasDropErrorData = !!(history && (history.sendDrops?.length || history.sendErrors?.length || history.recvDrops?.length || history.recvErrors?.length))
              return (
                <div key={port.index} className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      端口流量：{port.alias ? `${port.name}(${port.alias})` : port.name}（{port.index}）<span className="ml-2 text-[var(--text-warning)]">带宽：{formatBandwidth(port.speedMbps)}</span>
                    </div>
                    <button
                      onClick={() => removePort(port.index)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-danger)] transition-colors"
                      title="关闭"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className={`grid gap-3 ${showDropError ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)] mb-1">流量</div>
                      <div className="h-40">
                        {option ? (
                          <ReactECharts echarts={echarts} option={option} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} />
                        ) : (
                          <div className="flex items-center justify-center h-full text-xs text-[var(--text-muted)]">
                            {trafficLoading ? '加载中...' : history === undefined ? '无流量数据' : ''}
                          </div>
                        )}
                      </div>
                    </div>
                    {showDropError && (
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)] mb-1">丢包 / 错误包</div>
                        <div className="h-40">
                          {dropErrorOption && hasDropErrorData ? (
                            <ReactECharts echarts={echarts} option={dropErrorOption} style={{ width: '100%', height: '100%' }} notMerge={true} lazyUpdate={true} />
                          ) : (
                            <div className="flex items-center justify-center h-full text-xs text-[var(--text-muted)]">
                              {trafficLoading ? '加载中...' : '无丢包/错误包数据'}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
