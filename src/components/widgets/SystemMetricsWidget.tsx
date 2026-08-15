import { useState, useEffect, useMemo, useRef } from 'react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import type { WidgetConfig, GlobalTimeRange } from '@/stores/dashboardStore'

interface RawHistoryPoint {
  clock: number | string
  value: string | number
}

interface HistoryPoint {
  clock: number
  value: number
}

interface SystemMetricsWidgetProps {
  config?: WidgetConfig
  refreshTrigger?: number
}

const DATAEASE_DARK_THEME = {
  MAIN_COLOR: '#e0e6ed',
  SLAVE_COLOR: '#9aa3b2',
}

const defaultColorScheme = ['#00ff88', '#00d4ff', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81']

function getGlobalTimeRangeSeconds(range: GlobalTimeRange, startTime?: string, endTime?: string): { from: number; to: number } {
  const now = Math.floor(Date.now() / 1000)
  if (range === 'custom' && startTime && endTime) {
    return {
      from: Math.floor(new Date(startTime).getTime() / 1000),
      to: Math.floor(new Date(endTime).getTime() / 1000)
    }
  }
  const seconds: Record<GlobalTimeRange, number> = {
    '5m': 300,
    '15m': 900,
    '30m': 1800,
    '1h': 3600,
    '3h': 10800,
    '6h': 21600,
    '12h': 43200,
    '1d': 86400,
    'custom': 3600,
  }
  return { from: now - (seconds[range] || 3600), to: now }
}

function getColorByValue(value: number, theme: 'cpu' | 'memory'): string {
  if (theme === 'cpu') {
    if (value >= 90) return '#ff6b6b'
    if (value >= 70) return '#ff9f43'
    return '#00d4ff'
  }
  if (value >= 90) return '#ff6b6b'
  if (value >= 75) return '#ff9f43'
  return '#a55eea'
}

function buildMiniGaugeOption(value: number, title: string, theme: 'cpu' | 'memory'): EChartsOption {
  const color = getColorByValue(value, theme)
  return {
    backgroundColor: 'transparent',
    title: {
      text: title,
      left: 'center',
      bottom: '2%',
      textStyle: {
        color: 'rgba(255, 255, 255, 0.8)',
        fontSize: 12,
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
          width: 10,
          roundCap: true,
        },
        pointer: {
          show: true,
          length: '55%',
          width: 4,
          itemStyle: {
            color,
            shadowColor: color,
            shadowBlur: 6,
          },
        },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 10,
            color: [[1, 'rgba(255, 255, 255, 0.08)']],
          },
        },
        axisTick: { show: false },
        splitLine: {
          length: 6,
          lineStyle: { width: 1, color: 'rgba(255, 255, 255, 0.15)' },
        },
        axisLabel: { show: false },
        detail: {
          valueAnimation: true,
          fontSize: 22,
          fontWeight: 'bold',
          offsetCenter: [0, '40%'],
          formatter: (val: number) => `${Math.round(val)}%`,
          color,
          textShadowColor: color,
          textShadowBlur: 10,
        },
        data: [{ value: Math.min(100, Math.max(0, value)) }],
      },
    ],
  }
}

// 网络单位相关工具函数
function convertToBaseUnit(value: number, originalUnit: string): number {
  const bpsUnits = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const bpsFactors = { 'bps': 1, 'Kbps': 1000, 'Mbps': 1000000, 'Gbps': 1000000000 }
  if (bpsUnits.includes(originalUnit)) {
    return value * bpsFactors[originalUnit as keyof typeof bpsFactors]
  }

  const byteUnits = ['B', 'KB', 'MB', 'GB']
  const byteFactors = { 'B': 1, 'KB': 1024, 'MB': 1048576, 'GB': 1073741824 }
  if (byteUnits.includes(originalUnit)) {
    return value * byteFactors[originalUnit as keyof typeof byteFactors]
  }

  return value
}

function findBestUnitFromBase(baseValue: number, unitType: 'bps' | 'B' | 'other'): string {
  if (unitType === 'bps') {
    if (baseValue >= 1000000000) return 'Gbps'
    if (baseValue >= 1000000) return 'Mbps'
    if (baseValue >= 1000) return 'Kbps'
    return 'bps'
  }
  if (unitType === 'B') {
    if (baseValue >= 1073741824) return 'GB'
    if (baseValue >= 1048576) return 'MB'
    if (baseValue >= 1024) return 'KB'
    return 'B'
  }
  return ''
}

function getUnitType(unit: string): 'bps' | 'B' | 'other' {
  const bpsUnits = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const byteUnits = ['B', 'KB', 'MB', 'GB']

  if (bpsUnits.includes(unit) || unit.toLowerCase().includes('bps') || unit === 'bit/s') {
    return 'bps'
  }
  if (byteUnits.includes(unit) || unit === 'bytes' || unit.toLowerCase() === 'byte') {
    return 'B'
  }
  return 'other'
}

function convertUnit(value: number, originalUnit: string, targetUnit: string): number {
  const base = convertToBaseUnit(value, originalUnit)
  const type = getUnitType(targetUnit)
  if (type === 'bps') {
    const factors = { 'bps': 1, 'Kbps': 1000, 'Mbps': 1000000, 'Gbps': 1000000000 }
    return base / (factors[targetUnit as keyof typeof factors] || 1)
  }
  if (type === 'B') {
    const factors = { 'B': 1, 'KB': 1024, 'MB': 1048576, 'GB': 1073741824 }
    return base / (factors[targetUnit as keyof typeof factors] || 1)
  }
  return base
}

function formatSpeed(value: number, unit: string): string {
  const type = getUnitType(unit)
  if (type === 'other') return `${value.toFixed(1)}${unit}`
  const base = convertToBaseUnit(value, unit)
  const bestUnit = findBestUnitFromBase(base, type)
  const converted = convertUnit(value, unit, bestUnit)
  return `${converted.toFixed(1)}${bestUnit}`
}

interface SeriesData {
  values: number[]
  name: string
  unit: string
}

function buildNetTrendOption(
  uploadData: HistoryPoint[],
  downloadData: HistoryPoint[],
  uploadUnit: string,
  downloadUnit: string,
  colorScheme: string[]
): EChartsOption {
  const colors = colorScheme
  const categories = uploadData.map(d => {
    const date = new Date(d.clock * 1000)
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  })

  // 统一单位：基于所有数据的最大值
  let globalMaxBaseValue = 0
  let globalUnitType: 'bps' | 'B' | 'other' = 'other'
  const candidateTypes = [getUnitType(uploadUnit), getUnitType(downloadUnit)]
  for (const t of candidateTypes) {
    if (t !== 'other') {
      globalUnitType = t
      break
    }
  }

  ;[uploadData, downloadData].forEach(data => {
    data.forEach(d => {
      const baseValue = convertToBaseUnit(d.value, globalUnitType === 'bps' ? uploadUnit : downloadUnit)
      if (baseValue > globalMaxBaseValue) globalMaxBaseValue = baseValue
    })
  })

  const globalBestUnit = findBestUnitFromBase(globalMaxBaseValue, globalUnitType)

  const uploadValues = uploadData.map(d => convertUnit(d.value, uploadUnit, globalBestUnit))
  const downloadValues = downloadData.map(d => convertUnit(d.value, downloadUnit, globalBestUnit))

  const seriesData: SeriesData[] = [
    { name: '上行', values: uploadValues, unit: globalBestUnit },
    { name: '下行', values: downloadValues, unit: globalBestUnit },
  ]

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        if (!params || params.length === 0) return ''
        const time = params[0].axisValue
        const lines = params.map((p, idx) => {
          const unit = seriesData[idx]?.unit || ''
          const originalValue = seriesData[idx]?.values[p.dataIndex] ?? p.value
          return `${p.seriesName}: ${originalValue.toFixed(1)}${unit ? ' ' + unit : ''}`
        })
        return `${time}<br/>${lines.join('<br/>')}`
      }
    },
    legend: { show: false },
    grid: { left: '3%', right: '4%', bottom: '3%', top: '12%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: categories,
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
      axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 10 }
    },
    yAxis: {
      type: 'value',
      name: globalBestUnit,
      nameTextStyle: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 11 },
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, onZero: false },
      axisTick: { show: true, lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, length: 4 },
      axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 10, formatter: (value: number) => `${value}` },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)', type: 'dashed' } }
    },
    series: seriesData.map((s, i) => ({
      type: 'line',
      name: s.name,
      smooth: true,
      showSymbol: false,
      data: s.values,
      lineStyle: { color: colors[i % colors.length], width: 2 },
      itemStyle: { color: colors[i % colors.length] },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: colors[i % colors.length] + '50' },
            { offset: 1, color: colors[i % colors.length] + '08' }
          ]
        },
        opacity: 0.5
      },
      z: seriesData.length - i
    }))
  }
}

export default function SystemMetricsWidget({ config, refreshTrigger }: SystemMetricsWidgetProps) {
  const settings = config?.settings || {}
  const selectedHostId = settings.hostId || ''
  const globalTimeRange = (settings.globalTimeRange as GlobalTimeRange) || '1h'
  const customStartTime = settings.customStartTime || ''
  const customEndTime = settings.customEndTime || ''

  const cpuItemId = settings.cpuItemId || settings.itemIds?.[0] || ''
  const memoryItemId = settings.memoryItemId || settings.itemIds?.[1] || ''
  const uploadItemId = settings.uploadItemId || ''
  const uploadUnit = settings.uploadUnit || settings.uploadItemUnit || 'bps'
  const downloadItemId = settings.downloadItemId || ''
  const downloadUnit = settings.downloadUnit || settings.downloadItemUnit || 'bps'

  const [cpuValue, setCpuValue] = useState<number>(0)
  const [memoryValue, setMemoryValue] = useState<number>(0)
  const [uploadHistory, setUploadHistory] = useState<HistoryPoint[]>([])
  const [downloadHistory, setDownloadHistory] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(false)

  const prevConfigRef = useRef<string>('')
  const currentConfigStr = `${selectedHostId}|${cpuItemId}|${memoryItemId}|${uploadItemId}|${downloadItemId}|${globalTimeRange}|${customStartTime}|${customEndTime}|${refreshTrigger}`

  useEffect(() => {
    if (prevConfigRef.current === currentConfigStr) return
    prevConfigRef.current = currentConfigStr

    if (!selectedHostId || !cpuItemId || !memoryItemId) {
      setCpuValue(0)
      setMemoryValue(0)
      setUploadHistory([])
      setDownloadHistory([])
      return
    }

    const fetchData = async () => {
      setLoading(true)
      try {
        const { from, to } = getGlobalTimeRangeSeconds(globalTimeRange, customStartTime, customEndTime)

        const requests: Promise<Response>[] = [
          fetch(`/api/items/${cpuItemId}/history?from=${from}&to=${to}`),
          fetch(`/api/items/${memoryItemId}/history?from=${from}&to=${to}`),
        ]
        if (uploadItemId) requests.push(fetch(`/api/items/${uploadItemId}/history?from=${from}&to=${to}`))
        if (downloadItemId) requests.push(fetch(`/api/items/${downloadItemId}/history?from=${from}&to=${to}`))

        const [cpuRes, memoryRes, ...netResList] = await Promise.all(requests)

        const cpuData = await cpuRes.json()
        if (cpuData.success && cpuData.data?.length > 0) {
          const last = cpuData.data[cpuData.data.length - 1] as RawHistoryPoint
          const raw = typeof last.value === 'string' ? parseFloat(last.value) : last.value
          setCpuValue(isNaN(raw) ? 0 : raw)
        }

        const memoryData = await memoryRes.json()
        if (memoryData.success && memoryData.data?.length > 0) {
          const last = memoryData.data[memoryData.data.length - 1] as RawHistoryPoint
          const raw = typeof last.value === 'string' ? parseFloat(last.value) : last.value
          setMemoryValue(isNaN(raw) ? 0 : raw)
        }

        const parseHistory = (d: { success: boolean; data: RawHistoryPoint[] }): HistoryPoint[] => {
          if (!d.success || !d.data) return []
          return d.data.map((p: RawHistoryPoint) => ({
            clock: typeof p.clock === 'string' ? parseInt(p.clock) : p.clock,
            value: typeof p.value === 'string' ? parseFloat(p.value) : p.value,
          }))
        }

        let netIdx = 0
        if (uploadItemId) {
          const uploadData = await netResList[netIdx++].json()
          setUploadHistory(parseHistory(uploadData))
        } else {
          setUploadHistory([])
        }
        if (downloadItemId) {
          const downloadData = await netResList[netIdx++].json()
          setDownloadHistory(parseHistory(downloadData))
        } else {
          setDownloadHistory([])
        }
      } catch (e) {
        console.error('Failed to fetch system metrics:', e)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [currentConfigStr, selectedHostId, cpuItemId, memoryItemId, uploadItemId, downloadItemId, globalTimeRange, customStartTime, customEndTime])

  const cpuOption = useMemo(() => buildMiniGaugeOption(cpuValue, 'CPU', 'cpu'), [cpuValue])
  const memoryOption = useMemo(() => buildMiniGaugeOption(memoryValue, '内存', 'memory'), [memoryValue])
  const netOption = useMemo(() => {
    if (uploadHistory.length === 0 && downloadHistory.length === 0) return null
    return buildNetTrendOption(uploadHistory, downloadHistory, uploadUnit, downloadUnit, settings.colorScheme || defaultColorScheme)
  }, [uploadHistory, downloadHistory, uploadUnit, downloadUnit, settings.colorScheme])

  const latestUpload = uploadHistory.length > 0 ? uploadHistory[uploadHistory.length - 1].value : 0
  const latestDownload = downloadHistory.length > 0 ? downloadHistory[downloadHistory.length - 1].value : 0

  if (!selectedHostId || !cpuItemId || !memoryItemId) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center">
        <div className="text-xs text-[#4a6a8a]">请配置数据源</div>
        <div className="text-[10px] text-[#4a6a8a] mt-1">选择主机、CPU、内存和网络监控项</div>
      </div>
    )
  }

  if (loading && cpuValue === 0 && memoryValue === 0 && uploadHistory.length === 0 && downloadHistory.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-xs text-[#00d4ff]">加载中...</div>
      </div>
    )
  }

  return (
    <div className="flex flex-col w-full h-full bg-transparent overflow-hidden">
      {/* 顶部行：左侧实时网速，右侧两个仪表盘 */}
      <div className="flex justify-between items-start shrink-0 h-[120px] px-3 pt-3">
        {/* 左侧：上行 / 下行两行速率 */}
        <div className="flex flex-col gap-0.5 z-10">
          <div className="text-sm font-bold tracking-wide" style={{ color: '#00ff88', textShadow: '0 0 6px rgba(0,255,136,0.5)' }}>
            ↑ {formatSpeed(latestUpload, uploadUnit)}
          </div>
          <div className="text-sm font-bold tracking-wide" style={{ color: '#00d4ff', textShadow: '0 0 6px rgba(0,212,255,0.5)' }}>
            ↓ {formatSpeed(latestDownload, downloadUnit)}
          </div>
        </div>

        {/* 右侧：CPU / 内存仪表盘并排 */}
        <div className="flex gap-2 z-10" style={{ width: '220px', height: '110px' }}>
          <div style={{ width: '50%', height: '100%' }}>
            <ReactECharts echarts={echarts} option={cpuOption} style={{ width: '100%', height: '100%' }} theme="dark" notMerge={true} lazyUpdate={true} />
          </div>
          <div style={{ width: '50%', height: '100%' }}>
            <ReactECharts echarts={echarts} option={memoryOption} style={{ width: '100%', height: '100%' }} theme="dark" notMerge={true} lazyUpdate={true} />
          </div>
        </div>
      </div>

      {/* 底部：网速趋势图（限制高度，不遮挡上方内容） */}
      <div className="flex-1 min-h-0 px-3 pb-3">
        {netOption ? (
          <ReactECharts echarts={echarts} option={netOption} style={{ width: '100%', height: '100%' }} theme="dark" notMerge={true} lazyUpdate={true} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[#4a6a8a]">请选择上行/下行监控项</div>
        )}
      </div>
    </div>
  )
}
