import { useState, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw, Cpu, HardDrive, X } from 'lucide-react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'

interface HostMetric {
  hostid: string
  name: string
  cpuUtil?: number | null
  memUtil?: number | null
  cpuItemid?: string | null
  memItemid?: string | null
}

interface HistoryPoint {
  clock: number
  value: number
}

interface MetricTop5WidgetConfig {
  title?: string
}

interface MetricTop5WidgetProps {
  id: string
  config?: MetricTop5WidgetConfig
  metric: 'cpu' | 'memory'
  onConfigChange?: (config: MetricTop5WidgetConfig) => void
  width?: number
  height?: number
  refreshTrigger?: number
}

const metricMeta = {
  cpu: {
    label: 'CPU',
    unit: '%',
    color: '#00d4ff',
    icon: Cpu,
    getValue: (h: HostMetric) => h.cpuUtil ?? 0,
    getItemid: (h: HostMetric) => h.cpuItemid ?? null,
  },
  memory: {
    label: '内存',
    unit: '%',
    color: '#ff9f43',
    icon: HardDrive,
    getValue: (h: HostMetric) => h.memUtil ?? 0,
    getItemid: (h: HostMetric) => h.memItemid ?? null,
  },
}

const timeRanges = [
  { label: '最近5分钟', value: '5m', seconds: 300 },
  { label: '最近30分钟', value: '30m', seconds: 1800 },
  { label: '最近1小时', value: '1h', seconds: 3600 },
  { label: '最近1天', value: '1d', seconds: 86400 },
] as const

type TimeRange = typeof timeRanges[number]['value']

function getThresholdColor(value: number): string {
  if (value >= 90) return '#ef4444' // 红
  if (value >= 80) return '#f97316' // 橙
  if (value >= 70) return '#facc15' // 黄
  return '#22c55e' // 绿
}

function formatTimeLabel(clock: number): string {
  const date = new Date(clock * 1000)
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function buildLineOption(data: HistoryPoint[], name: string, color: string): EChartsOption {
  const categories = data.map(d => formatTimeLabel(d.clock))
  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const p = (params as Array<{ axisValue: string; value: number }>)[0]
        if (!p) return ''
        return `${p.axisValue}<br/>${name}: ${p.value}%`
      },
    },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '10%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: categories,
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
      axisLabel: { color: 'rgba(255, 255, 255, 0.7)', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '%',
      max: 100,
      min: 0,
      nameTextStyle: { color: 'rgba(255, 255, 255, 0.7)', fontSize: 12 },
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
      axisLabel: { color: 'rgba(255, 255, 255, 0.7)', formatter: '{value}%' },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)', type: 'dashed' } },
    },
    series: [
      {
        type: 'line',
        name,
        smooth: true,
        showSymbol: false,
        data: data.map(d => d.value),
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: color + '50' },
              { offset: 1, color: color + '08' },
            ],
          },
        },
      },
    ],
  }
}

export default function MetricTop5Widget({ metric, refreshTrigger }: MetricTop5WidgetProps) {
  const [hosts, setHosts] = useState<HostMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedHost, setSelectedHost] = useState<HostMetric | null>(null)
  const [timeRange, setTimeRange] = useState<TimeRange>('30m')
  const [historyData, setHistoryData] = useState<HistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const meta = metricMeta[metric]

  const fetchHosts = useCallback(async () => {
    try {
      const res = await fetch('/api/hosts?status=enabled')
      const d = await res.json()
      if (d.success) {
        const list = (d.data || []) as HostMetric[]
        const sorted = list
          .filter(h => meta.getValue(h) > 0)
          .sort((a, b) => meta.getValue(b) - meta.getValue(a))
          .slice(0, 5)
        setHosts(sorted)
      }
    } catch (e) {
      console.error(`Failed to fetch ${metric} top hosts:`, e)
    } finally {
      setLoading(false)
    }
  }, [metric, meta])

  useEffect(() => {
    fetchHosts()
    const timer = setInterval(fetchHosts, 30000)
    return () => clearInterval(timer)
  }, [fetchHosts])

  useEffect(() => {
    if (refreshTrigger) {
      fetchHosts()
    }
  }, [refreshTrigger, fetchHosts])

  const fetchHistory = useCallback(async (host: HostMetric, range: TimeRange) => {
    const itemid = meta.getItemid(host)
    if (!itemid) return
    const seconds = timeRanges.find(r => r.value === range)?.seconds || 1800
    const to = Math.floor(Date.now() / 1000)
    const from = to - seconds
    setHistoryLoading(true)
    try {
      const res = await fetch(`/api/items/${itemid}/history?from=${from}&to=${to}`)
      const d = await res.json()
      if (d.success && d.data) {
        const points: HistoryPoint[] = (d.data as Array<{ clock: number | string; value: number | string }>)
          .map(p => ({
            clock: typeof p.clock === 'string' ? parseInt(p.clock, 10) : p.clock,
            value: typeof p.value === 'string' ? parseFloat(p.value) : p.value,
          }))
          .filter(p => !isNaN(p.value))
        setHistoryData(points)
      } else {
        setHistoryData([])
      }
    } catch (e) {
      console.error('Failed to fetch history:', e)
      setHistoryData([])
    } finally {
      setHistoryLoading(false)
    }
  }, [meta])

  const openTrend = useCallback((host: HostMetric) => {
    setSelectedHost(host)
    setTimeRange('30m')
    setModalOpen(true)
    fetchHistory(host, '30m')
  }, [fetchHistory])

  useEffect(() => {
    if (selectedHost && modalOpen) {
      fetchHistory(selectedHost, timeRange)
    }
  }, [selectedHost, timeRange, modalOpen, fetchHistory])

  const maxValue = useMemo(() => {
    if (hosts.length === 0) return 100
    return Math.max(100, ...hosts.map(h => meta.getValue(h)))
  }, [hosts, meta])

  const chartOption = useMemo(() => {
    if (!selectedHost) return {}
    return buildLineOption(historyData, `${selectedHost.name} ${meta.label}使用率`, meta.color)
  }, [historyData, selectedHost, meta])

  return (
    <div className="h-full flex flex-col bg-transparent rounded-xl overflow-hidden">
      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto px-4 py-3">
        {loading && hosts.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-[#4a6a8a]">
            <RefreshCw size={16} className="animate-spin mr-2" />加载中...
          </div>
        ) : hosts.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-[#4a6a8a]">暂无数据</div>
        ) : (
          <div className="flex flex-col h-full justify-between">
            {hosts.map((host, index) => {
              const value = Math.round(meta.getValue(host))
              const thresholdColor = getThresholdColor(value)
              return (
                <div key={host.hostid} className="flex flex-col gap-1 py-1">
                  {/* 排名 + 主机名 */}
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span
                      className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                      style={{ color: meta.color, backgroundColor: `${meta.color}20` }}
                    >
                      {index + 1}
                    </span>
                    <button
                      className="text-white truncate hover:text-[var(--accent-color)] hover:underline text-left"
                      title={`${host.name} - 点击查看历史趋势`}
                      onClick={() => openTrend(host)}
                    >
                      {host.name}
                    </button>
                  </div>
                  {/* 柱状图 + 百分比 */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 bg-[#0a0f1a] rounded overflow-hidden border border-[#1e2d4a]">
                      <div
                        className="h-full rounded transition-all duration-500"
                        style={{
                          width: `${Math.min(100, (value / maxValue) * 100)}%`,
                          background: `linear-gradient(90deg, ${thresholdColor}66 0%, ${thresholdColor} 100%)`,
                        }}
                      />
                    </div>
                    <span className="text-xs font-medium shrink-0 w-9 text-right" style={{ color: thresholdColor }}>
                      {value}{meta.unit}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 历史趋势弹窗 */}
      {modalOpen && selectedHost && createPortal(
        <div className="fixed inset-0 bg-black/30 backdrop-blur-md flex items-center justify-center z-[100] p-4">
          <div className="bg-white/5 backdrop-blur-2xl border border-white/20 rounded-2xl shadow-2xl w-[50vw] h-[60vh] flex flex-col overflow-hidden">
            {/* Header：主机信息 + 时间范围 + 关闭 */}
            <div className="shrink-0 flex items-center justify-between gap-4 p-5 border-b border-white/10">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold text-white truncate">
                  {selectedHost.name} - {meta.label}使用率历史趋势
                </h2>
                <p className="text-sm text-white/60 mt-1">
                  当前 {Math.round(meta.getValue(selectedHost))}{meta.unit}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {timeRanges.map(r => (
                  <button
                    key={r.value}
                    onClick={() => setTimeRange(r.value)}
                    className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                      timeRange === r.value
                        ? 'bg-[var(--accent-color)] text-white shadow-lg'
                        : 'bg-white/10 text-white/80 hover:text-white hover:bg-white/15 border border-white/15'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setModalOpen(false)}
                className="shrink-0 text-white/60 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>
            </div>

            {/* Chart */}
            <div className="flex-1 min-h-0 p-5">
              {historyLoading && historyData.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-sm text-white/50">
                  <RefreshCw size={18} className="animate-spin mr-2" />加载中...
                </div>
              ) : historyData.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-sm text-white/50">暂无历史数据</div>
              ) : (
                <ReactECharts
                  echarts={echarts}
                  option={chartOption}
                  style={{ width: '100%', height: '100%' }}
                  theme="dark"
                  notMerge={true}
                  lazyUpdate={true}
                />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
