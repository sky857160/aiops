import { useState, useEffect, useMemo, useRef } from 'react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import type { WidgetConfig, GlobalTimeRange } from '@/stores/dashboardStore'

interface RawHistoryPoint {
  clock: number | string
  value: string | number
}

interface GaugeWidgetProps {
  id: string
  config?: WidgetConfig
  refreshTrigger?: number
}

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

function buildGaugeOption(value: number, title: string, theme: 'cpu' | 'memory'): EChartsOption {
  const color = getColorByValue(value, theme)
  return {
    backgroundColor: 'transparent',
    title: {
      text: title,
      left: 'center',
      bottom: '8%',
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
          shadowBlur: 12,
        },
        progress: {
          show: true,
          width: 14,
          roundCap: true,
        },
        pointer: {
          show: true,
          length: '55%',
          width: 4,
          itemStyle: {
            color,
            shadowColor: color,
            shadowBlur: 8,
          },
        },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 14,
            color: [[1, 'rgba(255, 255, 255, 0.08)']],
          },
        },
        axisTick: { show: false },
        splitLine: {
          length: 8,
          lineStyle: { width: 1, color: 'rgba(255, 255, 255, 0.2)' },
        },
        axisLabel: {
          distance: 16,
          color: 'rgba(255, 255, 255, 0.5)',
          fontSize: 10,
          formatter: '{value}',
        },
        detail: {
          valueAnimation: true,
          fontSize: 28,
          fontWeight: 'bold',
          offsetCenter: [0, '0%'],
          formatter: '{value}%',
          color,
          textShadowColor: color,
          textShadowBlur: 12,
        },
        data: [{ value: Math.min(100, Math.max(0, value)) }],
      },
    ],
  }
}

export default function GaugeWidget({ config, refreshTrigger }: GaugeWidgetProps) {
  const settings = config?.settings || {}
  const theme = (config?.type === 'memory-gauge' ? 'memory' : 'cpu') as 'cpu' | 'memory'
  const selectedHostId = settings.hostId || ''
  const itemIds = settings.itemIds || []
  const itemId = itemIds[0] || ''
  const itemName = settings.itemNames?.[0] || ''
  const globalTimeRange = (settings.globalTimeRange as GlobalTimeRange) || '1h'
  const customStartTime = settings.customStartTime || ''
  const customEndTime = settings.customEndTime || ''

  const [latestValue, setLatestValue] = useState<number>(0)
  const [loading, setLoading] = useState(false)

  const prevConfigRef = useRef<string>('')
  const currentConfigStr = `${selectedHostId}|${itemId}|${globalTimeRange}|${customStartTime}|${customEndTime}|${refreshTrigger}`

  useEffect(() => {
    if (prevConfigRef.current === currentConfigStr) return
    prevConfigRef.current = currentConfigStr

    if (!selectedHostId || !itemId) {
      setLatestValue(0)
      return
    }

    const fetchData = async () => {
      setLoading(true)
      try {
        const { from, to } = getGlobalTimeRangeSeconds(globalTimeRange, customStartTime, customEndTime)
        const res = await fetch(`/api/items/${itemId}/history?from=${from}&to=${to}`)
        const d = await res.json()
        if (d.success && d.data) {
          const points = (d.data as RawHistoryPoint[])
          if (points.length > 0) {
            const lastPoint = points[points.length - 1]
            const raw = typeof lastPoint.value === 'string' ? parseFloat(lastPoint.value) : lastPoint.value
            setLatestValue(isNaN(raw) ? 0 : raw)
          }
        }
      } catch (e) {
        console.error('Failed to fetch gauge history:', e)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [currentConfigStr, selectedHostId, itemId, globalTimeRange, customStartTime, customEndTime])

  const option = useMemo(() => {
    return buildGaugeOption(latestValue, itemName || config?.title || '', theme)
  }, [latestValue, itemName, config?.title, theme])

  if (!selectedHostId || !itemId) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center">
        <div className="text-xs text-[#4a6a8a]">请配置数据源</div>
        <div className="text-[10px] text-[#4a6a8a] mt-1">选择主机和监控项</div>
      </div>
    )
  }

  if (loading && latestValue === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-xs text-[#00d4ff]">加载中...</div>
      </div>
    )
  }

  return (
    <div className="w-full h-full bg-transparent overflow-hidden">
      <ReactECharts
        echarts={echarts}
        option={option}
        style={{ width: '100%', height: '100%' }}
        theme="dark"
        notMerge={true}
        lazyUpdate={true}
      />
    </div>
  )
}
