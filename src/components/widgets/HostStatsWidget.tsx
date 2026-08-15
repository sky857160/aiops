import { useState, useEffect, useCallback } from 'react'
import ReactECharts from 'echarts-for-react'
import type { EChartsOption } from 'echarts'

interface HostStats {
  total: number
  enabled: number
  disabled: number
}

interface HostStatsConfig {
  title?: string
}

interface HostStatsWidgetProps {
  id: string
  config?: HostStatsConfig
  onConfigChange?: (config: HostStatsConfig) => void
  width?: number
  height?: number
}

export default function HostStatsWidget({ id }: HostStatsWidgetProps) {
  const [stats, setStats] = useState<HostStats>({ total: 0, enabled: 0, disabled: 0 })
  const [loading, setLoading] = useState(true)

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/hosts')
      const d = await res.json()
      if (d.success && d.data) {
        const hosts = d.data || []
        const total = hosts.length
        const enabled = hosts.filter((h: { status: string }) => h.status === '0').length
        const disabled = hosts.filter((h: { status: string }) => h.status !== '0').length
        setStats({ total, enabled, disabled })
      }
    } catch (e) {
      console.error('Failed to fetch hosts:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStats()
    const timer = setInterval(fetchStats, 30000)
    return () => clearInterval(timer)
  }, [fetchStats])

  const option: EChartsOption = {
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c} ({d}%)',
      backgroundColor: 'rgba(19, 28, 66, 0.9)',
      borderColor: 'rgba(0, 212, 255, 0.3)',
      textStyle: { color: '#fff', fontSize: 12 }
    },
    legend: {
      orient: 'horizontal',
      bottom: '5%',
      textStyle: { color: '#8899aa', fontSize: 11 },
      itemWidth: 12,
      itemHeight: 12,
      itemGap: 20
    },
    series: [
      {
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['50%', '45%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: '#0a1628',
          borderWidth: 2
        },
        label: {
          show: true,
          position: 'center',
          formatter: () => `{a|${stats.total}}\n{b|主机总数}`,
          rich: {
            a: { color: '#00d4ff', fontSize: 32, fontWeight: 'bold', lineHeight: 40 },
            b: { color: '#8899aa', fontSize: 12, lineHeight: 20 }
          }
        },
        emphasis: {
          label: { show: true, fontSize: 14, fontWeight: 'bold' },
          itemStyle: {
            shadowBlur: 10,
            shadowOffsetX: 0,
            shadowColor: 'rgba(0, 0, 0, 0.5)'
          }
        },
        labelLine: { show: false },
        data: [
          {
            value: stats.enabled,
            name: '已启用',
            itemStyle: { color: '#00ff88' }
          },
          {
            value: stats.disabled,
            name: '已禁用',
            itemStyle: { color: '#ff6b6b' }
          }
        ]
      }
    ]
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-xs text-[#4a6a8a]">加载中...</div>
      </div>
    )
  }

  return (
    <div className="h-full w-full" data-widget-id={id}>
      <ReactECharts
        option={option}
        style={{ width: '100%', height: '100%' }}
        notMerge={true}
      />
    </div>
  )
}