import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { BarChart3, RefreshCw } from 'lucide-react'

interface ChartConfig {
  title?: string
  hostId?: string
  hostName?: string
  itemIds?: string[]
  itemNames?: string[]
  timeRange?: '1h' | '6h' | '12h' | '24h' | '7d'
}

interface ChartWidgetProps {
  id: string
  type: 'chart-line' | 'chart-bar' | 'chart-pie' | 'chart-gauge'
  config?: ChartConfig
  onConfigChange?: (config: ChartConfig) => void
  width?: number
  height?: number
}

export default function ChartWidget({ type, config }: ChartWidgetProps) {
  const [data, setData] = useState<{ name: string; value: number }[]>([])
  const [loading, setLoading] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const hostId = config?.hostId
  const itemIds = useMemo(() => config?.itemIds || [], [config?.itemIds])

  // Fetch data
  const fetchData = useCallback(async () => {
    if (!hostId || itemIds.length === 0) return
    setLoading(true)
    try {
      const itemId = itemIds[0]
      const timeRangeSeconds = {
        '1h': 3600,
        '6h': 21600,
        '12h': 43200,
        '24h': 86400,
        '7d': 604800,
      }
      const seconds = timeRangeSeconds[config?.timeRange || '1h']
      const to = Math.floor(Date.now() / 1000)
      const from = to - seconds
      
      const res = await fetch(`/api/items/${itemId}/history?from=${from}&to=${to}`)
      const d = await res.json()
      if (d.success && d.data) {
        setData(d.data.slice(-50).map((p: { clock: number; value: number }) => ({ name: new Date(p.clock * 1000).toLocaleTimeString(), value: p.value })))
      }
    } catch (e) {
      console.error('Failed to fetch data:', e)
    } finally {
      setLoading(false)
    }
  }, [hostId, itemIds, config?.timeRange])

  useEffect(() => { fetchData() }, [fetchData])

  // Draw chart
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.parentElement?.getBoundingClientRect()
    if (rect) {
      canvas.width = rect.width
      canvas.height = rect.height
    }

    ctx.fillStyle = '#0a1628'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    if (!hostId || itemIds.length === 0) {
      ctx.fillStyle = '#4a6a8a'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('请在右侧配置主机和监控项', canvas.width / 2, canvas.height / 2)
      return
    }

    if (data.length === 0) {
      ctx.fillStyle = '#4a6a8a'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(loading ? '加载中...' : '暂无数据', canvas.width / 2, canvas.height / 2)
      return
    }

    const colors = ['#00d4ff', '#00ff88', '#ff9f43', '#ff6b6b', '#ffc107']
    const padding = 40
    const chartWidth = canvas.width - padding * 2
    const chartHeight = canvas.height - padding * 2

    if (type === 'chart-bar') {
      // Bar chart
      const barWidth = chartWidth / data.length - 10
      const maxVal = Math.max(...data.map(d => d.value))
      
      data.forEach((d, i) => {
        const barHeight = (d.value / maxVal) * chartHeight
        const x = padding + i * (chartWidth / data.length) + 5
        const y = padding + chartHeight - barHeight
        
        ctx.fillStyle = colors[i % colors.length]
        ctx.fillRect(x, y, barWidth, barHeight)
        
        ctx.fillStyle = '#4a6a8a'
        ctx.font = '10px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(d.value.toFixed(0), x + barWidth / 2, y - 5)
      })
    } else if (type === 'chart-pie') {
      // Pie chart
      const total = data.reduce((sum, d) => sum + d.value, 0)
      let startAngle = 0
      const cx = canvas.width / 2
      const cy = canvas.height / 2
      const radius = Math.min(chartWidth, chartHeight) / 2 - 20
      
      data.slice(0, 5).forEach((d, i) => {
        const sliceAngle = (d.value / total) * 2 * Math.PI
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle)
        ctx.closePath()
        ctx.fillStyle = colors[i]
        ctx.fill()
        startAngle += sliceAngle
      })
    } else if (type === 'chart-gauge') {
      // Gauge chart
      const value = data[data.length - 1]?.value || 0
      const maxVal = 100
      const cx = canvas.width / 2
      const cy = canvas.height / 2 + 20
      const radius = Math.min(chartWidth, chartHeight) / 2 - 20
      
      // Background arc
      ctx.beginPath()
      ctx.arc(cx, cy, radius, Math.PI * 0.75, Math.PI * 2.25, false)
      ctx.strokeStyle = '#1e3a5a'
      ctx.lineWidth = 15
      ctx.stroke()
      
      // Value arc
      const angle = Math.PI * 0.75 + (value / maxVal) * Math.PI * 1.5
      ctx.beginPath()
      ctx.arc(cx, cy, radius, Math.PI * 0.75, angle, false)
      ctx.strokeStyle = value > 80 ? '#ff6b6b' : value > 60 ? '#ff9f43' : '#00ff88'
      ctx.lineWidth = 15
      ctx.stroke()
      
      // Value text
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 32px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(value.toFixed(0), cx, cy)
      
      ctx.fillStyle = '#4a6a8a'
      ctx.font = '12px sans-serif'
      ctx.fillText('%', cx + 30, cy)
    } else {
      // Line chart (default)
      const maxVal = Math.max(...data.map(d => d.value))
      const minVal = Math.min(...data.map(d => d.value))
      const range = maxVal - minVal || 1
      
      ctx.strokeStyle = '#00d4ff'
      ctx.lineWidth = 2
      ctx.beginPath()
      
      data.forEach((d, i) => {
        const x = padding + (i / (data.length - 1)) * chartWidth
        const y = padding + chartHeight - ((d.value - minVal) / range) * chartHeight
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
      
      // Grid lines
      ctx.strokeStyle = '#1e3a5a'
      ctx.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        const y = padding + (chartHeight / 4) * i
        ctx.beginPath()
        ctx.moveTo(padding, y)
        ctx.lineTo(canvas.width - padding, y)
        ctx.stroke()
      }
    }
  }, [data, type, hostId, itemIds, loading])

  return (
    <div className="h-full flex flex-col bg-gradient-to-br from-[#0a1628] to-[#0d1a30] rounded-xl overflow-hidden border border-[#1e3a5a]/30">
      {/* Header */}
      <div className="shrink-0 px-4 py-2 border-b border-[#1e3a5a]/30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 size={14} className="text-[#00d4ff]" />
          <span className="text-sm font-semibold text-white">{config?.title || '图表'}</span>
        </div>
        <button onClick={fetchData} disabled={loading} className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff]">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Chart */}
      <div className="flex-1 min-h-0 p-2">
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
    </div>
  )
}