import { useState, useEffect, useRef } from 'react'
import { Wifi, ArrowUp, ArrowDown } from 'lucide-react'
import type { WidgetConfig, GlobalTimeRange } from '@/stores/dashboardStore'

interface RawHistoryPoint {
  clock: number | string
  value: string | number
}

interface TrafficWidgetProps {
  id: string
  config?: WidgetConfig
  onConfigChange?: (config: WidgetConfig) => void
  width?: number
  height?: number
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

function formatTraffic(value: number, unit: string): { displayValue: string; displayUnit: string } {
  if (unit.toLowerCase().includes('bps')) {
    const bps = value
    if (bps >= 1000000000) {
      return { displayValue: (bps / 1000000000).toFixed(1), displayUnit: 'Gbps' }
    } else if (bps >= 1000000) {
      return { displayValue: (bps / 1000000).toFixed(1), displayUnit: 'Mbps' }
    } else if (bps >= 1000) {
      return { displayValue: (bps / 1000).toFixed(1), displayUnit: 'Kbps' }
    }
    return { displayValue: bps.toFixed(0), displayUnit: 'bps' }
  } else if (unit.toLowerCase().includes('byte') || unit.toLowerCase().includes('b')) {
    const bytes = value
    if (bytes >= 1000000000) {
      return { displayValue: (bytes / 1000000000).toFixed(2), displayUnit: 'GB/s' }
    } else if (bytes >= 1000000) {
      return { displayValue: (bytes / 1000000).toFixed(2), displayUnit: 'MB/s' }
    } else if (bytes >= 1000) {
      return { displayValue: (bytes / 1000).toFixed(2), displayUnit: 'KB/s' }
    }
    return { displayValue: bytes.toFixed(0), displayUnit: 'B/s' }
  }
  return { displayValue: value.toFixed(2), displayUnit: unit }
}

export default function TrafficWidget({ config, refreshTrigger }: TrafficWidgetProps) {
  const [uploadValue, setUploadValue] = useState<number>(0)
  const [downloadValue, setDownloadValue] = useState<number>(0)

  const settings = config?.settings || {}
  const selectedHostId = settings.hostId || ''
  const uploadItemId = settings.uploadItemId || ''
  const downloadItemId = settings.downloadItemId || ''
  const uploadUnit = settings.uploadUnit || ''
  const downloadUnit = settings.downloadUnit || ''
  const globalTimeRange = (settings.globalTimeRange as GlobalTimeRange) || '1h'
  const customStartTime = settings.customStartTime || ''
  const customEndTime = settings.customEndTime || ''

  const prevConfigRef = useRef<string>('')
  const currentConfigStr = `${selectedHostId}|${uploadItemId}|${downloadItemId}|${globalTimeRange}|${customStartTime}|${customEndTime}|${refreshTrigger}`

  useEffect(() => {
    if (prevConfigRef.current === currentConfigStr) {
      return
    }
    prevConfigRef.current = currentConfigStr

    if (!selectedHostId || (!uploadItemId && !downloadItemId)) {
      setUploadValue(0)
      setDownloadValue(0)
      return
    }

    const fetchData = async () => {
      try {
        const { from, to } = getGlobalTimeRangeSeconds(globalTimeRange, customStartTime, customEndTime)

        if (uploadItemId) {
          const res = await fetch(`/api/items/${uploadItemId}/history?from=${from}&to=${to}`)
          const d = await res.json()
          if (d.success && d.data) {
            const points = (d.data as RawHistoryPoint[])
            if (points.length > 0) {
              const lastPoint = points[points.length - 1]
              setUploadValue(typeof lastPoint.value === 'string' ? parseFloat(lastPoint.value) : lastPoint.value)
            }
          }
        }

        if (downloadItemId) {
          const res = await fetch(`/api/items/${downloadItemId}/history?from=${from}&to=${to}`)
          const d = await res.json()
          if (d.success && d.data) {
            const points = (d.data as RawHistoryPoint[])
            if (points.length > 0) {
              const lastPoint = points[points.length - 1]
              setDownloadValue(typeof lastPoint.value === 'string' ? parseFloat(lastPoint.value) : lastPoint.value)
            }
          }
        }
      } catch (e) {
        console.error('Failed to fetch traffic history:', e)
      }
    }

    fetchData()
  }, [currentConfigStr, selectedHostId, uploadItemId, downloadItemId, globalTimeRange, customStartTime, customEndTime])

  const uploadFormatted = formatTraffic(uploadValue, uploadUnit)
  const downloadFormatted = formatTraffic(downloadValue, downloadUnit)

  if (!selectedHostId || (!uploadItemId && !downloadItemId)) {
    return (
      <div className="h-full flex flex-col items-center justify-center">
        <Wifi size={32} className="text-[#4a6a8a] mb-2" />
        <div className="text-xs text-[#4a6a8a]">请配置数据源</div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="shrink-0 px-2 py-1.5 flex items-center gap-1.5 border-b" style={{ borderColor: 'rgba(30, 58, 90, 0.4)' }}>
        <Wifi size={12} className="text-[#00d4ff] flex-shrink-0" />
        <span className="text-[10px] font-semibold text-[#e0e8f0] truncate flex-1 min-w-0">{config?.title || '流量监控'}</span>
      </div>
      <div className="flex-1 flex items-center justify-center gap-1 p-1 overflow-hidden min-h-0">
        <div className="flex-1 flex flex-col items-center justify-center p-1.5 rounded bg-[#00ff88]/5 border border-[#00ff88]/20 min-w-0">
          <div className="flex items-center gap-0.5 mb-0.5">
            <ArrowUp size={12} className="text-[#00ff88] flex-shrink-0" />
            <span className="text-[9px] text-[#8899aa]">上传</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-lg font-bold text-[#00ff88] leading-none">{uploadFormatted.displayValue}</span>
            <span className="text-[9px] text-[#4a6a8a] flex-shrink-0">{uploadFormatted.displayUnit}</span>
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-1.5 rounded bg-[#00d4ff]/5 border border-[#00d4ff]/20 min-w-0">
          <div className="flex items-center gap-0.5 mb-0.5">
            <ArrowDown size={12} className="text-[#00d4ff] flex-shrink-0" />
            <span className="text-[9px] text-[#8899aa]">下载</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-lg font-bold text-[#00d4ff] leading-none">{downloadFormatted.displayValue}</span>
            <span className="text-[9px] text-[#4a6a8a] flex-shrink-0">{downloadFormatted.displayUnit}</span>
          </div>
        </div>
      </div>
    </div>
  )
}