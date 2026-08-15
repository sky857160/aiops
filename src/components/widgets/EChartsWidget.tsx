import { useState, useEffect, useMemo, useRef } from 'react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import type { WidgetConfig, GlobalTimeRange } from '@/stores/dashboardStore'

// DataEase主题颜色定义
const DATAEASE_DARK_THEME = {
  BACKGROUND: '#030B2E',
  COMPONENT_BG: '#131E42',
  MAIN_COLOR: '#FFFFFF',
  SLAVE_COLOR: '#858383',
}

// 注册必要的组件 - DataEase暗色主题
echarts.registerTheme('dark', {
  backgroundColor: 'transparent',
  textColor: DATAEASE_DARK_THEME.MAIN_COLOR,
  axisLineColor: 'rgba(255, 255, 255, 0.15)',
  splitLineColor: 'rgba(255, 255, 255, 0.08)',
  itemColor: '#00d4ff',
})

// 默认颜色方案
const defaultColorScheme = ['#00d4ff', '#00ff88', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81', '#fd9644', '#45aaf2']

interface HistoryPoint {
  clock: number
  value: string | number
}

interface RawHistoryPoint {
  clock: number | string
  value: string | number
}

interface EChartsWidgetProps {
  config?: WidgetConfig
  refreshTrigger?: number
}

// 单位转换函数 - 将bps等流量单位转换为合适的单位（统一单位）
function convertUnit(value: number, originalUnit: string, targetUnit: string): number {
  // 如果目标单位和原始单位相同，不转换
  if (originalUnit === targetUnit) {
    return value
  }

  // 流量单位转换
  const bpsUnits = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const bpsFactors = { 'bps': 1, 'Kbps': 1000, 'Mbps': 1000000, 'Gbps': 1000000000 }
  if (bpsUnits.includes(originalUnit) && bpsUnits.includes(targetUnit)) {
    // 先转换到bps，再转换到目标单位
    const bpsValue = value * bpsFactors[originalUnit as keyof typeof bpsFactors]
    return bpsValue / bpsFactors[targetUnit as keyof typeof bpsFactors]
  }

  // 字节单位转换
  const byteUnits = ['B', 'KB', 'MB', 'GB']
  const byteFactors = { 'B': 1, 'KB': 1024, 'MB': 1048576, 'GB': 1073741824 }
  if (byteUnits.includes(originalUnit) && byteUnits.includes(targetUnit)) {
    // 先转换到B，再转换到目标单位
    const byteValue = value * byteFactors[originalUnit as keyof typeof byteFactors]
    return byteValue / byteFactors[targetUnit as keyof typeof byteFactors]
  }

  // 其他情况不转换
  return value
}

// 将值转换为基准单位（bps或B）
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

// 根据基准单位的值确定最佳单位
function findBestUnitFromBase(baseValue: number, unitType: 'bps' | 'B' | 'other'): string {
  // 流量单位
  if (unitType === 'bps') {
    if (baseValue >= 1000000000) return 'Gbps'
    if (baseValue >= 1000000) return 'Mbps'
    if (baseValue >= 1000) return 'Kbps'
    return 'bps'
  }

  // 字节单位
  if (unitType === 'B') {
    if (baseValue >= 1073741824) return 'GB'
    if (baseValue >= 1048576) return 'MB'
    if (baseValue >= 1024) return 'KB'
    return 'B'
  }

  return ''
}

// 判断单位类型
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

interface SeriesData {
  values: number[]
  name: string
  unit: string
}

// 构建ECharts配置
function buildOption(
  type: string,
  historyData: Map<string, HistoryPoint[]>,
  settings?: WidgetConfig['settings'],
  itemNames?: string[],
  itemUnits?: string[]
): EChartsOption {
  const colors = settings?.colorScheme || defaultColorScheme
  const showLegend = settings?.showLegend ?? true
  const smooth = settings?.smooth ?? true
  const chartTitle = settings?.chartTitle || ''
  const showTitle = settings?.showTitle ?? false

  // 从历史数据构建图表数据
  const itemIds = Array.from(historyData.keys())
  const firstItemData = historyData.get(itemIds[0]) || []

  // 时间轴数据
  const categories = firstItemData.map(d => {
    const date = new Date(d.clock * 1000)
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  })

  // 第一步：确定单位类型并计算所有监控项的最大值（以基准单位表示）
  const allOriginalUnits = itemUnits || []
  let globalMaxBaseValue = 0
  let globalUnitType: 'bps' | 'B' | 'other' = 'other'

  // 确定单位类型（所有监控项应该使用相同的单位类型）
  for (let i = 0; i < allOriginalUnits.length; i++) {
    const unitType = getUnitType(allOriginalUnits[i])
    if (unitType !== 'other') {
      globalUnitType = unitType
      break
    }
  }

  // 计算所有监控项的最大值（以基准单位表示）
  itemIds.forEach((id, i) => {
    const data = historyData.get(id) || []
    const originalUnit = allOriginalUnits[i] || ''
    data.forEach(d => {
      const val = typeof d.value === 'string' ? parseFloat(d.value) : d.value
      const numVal = isNaN(val) ? 0 : val
      // 转换为基准单位
      const baseValue = convertToBaseUnit(numVal, originalUnit)
      if (baseValue > globalMaxBaseValue) {
        globalMaxBaseValue = baseValue
      }
    })
  })

  // 第二步：根据最大值确定最佳单位
  const globalBestUnit = findBestUnitFromBase(globalMaxBaseValue, globalUnitType)

  // 第三步：应用统一的单位转换
  const seriesData: SeriesData[] = []
  itemIds.forEach((id, i) => {
    const data = historyData.get(id) || []
    const originalUnit = allOriginalUnits[i] || ''

    // 转换所有数据点的值
    const convertedValues = data.map(d => {
      const val = typeof d.value === 'string' ? parseFloat(d.value) : d.value
      const numVal = isNaN(val) ? 0 : val
      return convertUnit(numVal, originalUnit, globalBestUnit)
    })

    seriesData.push({
      values: convertedValues,
      name: itemNames?.[i] || `监控项${i + 1}`,
      unit: globalBestUnit
    })
  })

  // 获取单位（用于Y轴）
  const yAxisUnit = globalBestUnit

  switch (type) {
    case 'line-stack':
      return {
        title: {
          show: showTitle && chartTitle ? true : false,
          text: chartTitle,
          left: 'center',
          top: '2%',
          textStyle: {
            color: DATAEASE_DARK_THEME.MAIN_COLOR,
            fontSize: 14,
            fontWeight: 'bold'
          }
        },
        tooltip: { trigger: 'axis', formatter: (params) => {
          if (!params || params.length === 0) return ''
          const time = params[0].axisValue
          const lines = params.map((p, idx) => {
            const unit = seriesData.find(s => s.name === p.seriesName)?.unit || ''
            const originalValue = seriesData[idx]?.values[p.dataIndex] ?? p.value
            return `${p.seriesName}: ${originalValue}${unit ? ' ' + unit : ''}`
          })
          return `${time}<br/>${lines.join('<br/>')}`
        }},
        legend: { show: showLegend, top: (showTitle && chartTitle) ? '10%' : '5%', textStyle: { color: DATAEASE_DARK_THEME.SLAVE_COLOR } },
        grid: { left: '3%', right: '4%', bottom: '3%', top: (showTitle && chartTitle) ? '20%' : '15%', containLabel: true },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: categories,
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 11 }
        },
        yAxis: {
          type: 'value',
          name: yAxisUnit,
          nameTextStyle: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 12 },
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, onZero: false },
          axisTick: { show: true, lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, length: 5 },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, formatter: (value: number) => `${value}${yAxisUnit ? ' ' + yAxisUnit : ''}` },
          splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)', type: 'dashed' } }
        },
        series: seriesData.map((s, i) => ({
          type: 'line',
          name: s.name,
          smooth: smooth,
          showSymbol: false,
          data: s.values,
          lineStyle: { color: colors[i], width: 2 },
          itemStyle: { color: colors[i] },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: colors[i] + '60' },
                { offset: 1, color: colors[i] + '05' }
              ]
            },
            opacity: 0.7
          },
          z: seriesData.length - i
        }))
      }

    case 'net-stack':
      return {
        title: {
          show: showTitle && chartTitle ? true : false,
          text: chartTitle,
          left: 'center',
          top: '2%',
          textStyle: {
            color: DATAEASE_DARK_THEME.MAIN_COLOR,
            fontSize: 14,
            fontWeight: 'bold'
          }
        },
        tooltip: {
          trigger: 'axis',
          formatter: (params) => {
            if (!params || params.length === 0) return ''
            const time = params[0].axisValue
            const lines = params.map((p) => {
              const unit = seriesData.find(s => s.name === p.seriesName)?.unit || ''
              return `${p.seriesName}: ${p.value}${unit ? ' ' + unit : ''}`
            })
            return `${time}<br/>${lines.join('<br/>')}`
          }
        },
        legend: { show: showLegend, top: (showTitle && chartTitle) ? '10%' : '5%', textStyle: { color: DATAEASE_DARK_THEME.SLAVE_COLOR } },
        grid: { left: '3%', right: '4%', bottom: '3%', top: (showTitle && chartTitle) ? '20%' : '15%', containLabel: true },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: categories,
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 11 }
        },
        yAxis: {
          type: 'value',
          name: yAxisUnit,
          nameTextStyle: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 12 },
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, onZero: false },
          axisTick: { show: true, lineStyle: { color: 'rgba(255, 255, 255, 0.15)' }, length: 5 },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, formatter: (value: number) => `${value}${yAxisUnit ? ' ' + yAxisUnit : ''}` },
          splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)', type: 'dashed' } }
        },
        series: seriesData.map((s, i) => ({
          type: 'line',
          name: s.name,
          smooth: smooth,
          showSymbol: false,
          stack: 'net',
          data: s.values,
          lineStyle: { color: colors[i], width: 2 },
          itemStyle: { color: colors[i] },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: colors[i] + '50' },
                { offset: 1, color: colors[i] + '08' }
              ]
            },
            opacity: 0.6
          },
          z: seriesData.length - i
        }))
      }

    default:
      return {
        tooltip: { trigger: 'axis' },
        legend: { show: showLegend && itemIds.length > 1, top: '5%', textStyle: { color: DATAEASE_DARK_THEME.SLAVE_COLOR } },
        grid: { left: '3%', right: '4%', bottom: '3%', top: showLegend && itemIds.length > 1 ? '15%' : '10%', containLabel: true },
        xAxis: {
          type: 'category',
          data: categories,
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR, fontSize: 11 }
        },
        yAxis: {
          type: 'value',
          axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.15)' } },
          axisLabel: { color: DATAEASE_DARK_THEME.MAIN_COLOR },
          splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)', type: 'dashed' } }
        },
        series: seriesData.map((s, i) => ({
          type: 'bar',
          name: s.name,
          data: s.values,
          itemStyle: { color: colors[i], borderRadius: [4, 4, 0, 0] }
        }))
      }
  }
}

// 计算全局时间范围对应的秒数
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

export default function EChartsWidget({ config, refreshTrigger }: EChartsWidgetProps) {
  const type = config?.type || 'BarBasic'

  // 使用 useMemo 稳定从 config 中提取的配置项，避免每次渲染创建新对象/数组
  const settings = useMemo(() => config?.settings || {}, [config?.settings])
  const selectedHostId = settings.hostId || ''
  const selectedItemIds = useMemo(() => settings.itemIds || [], [settings.itemIds])
  const selectedItemNames = useMemo(() => settings.itemNames || [], [settings.itemNames])
  const selectedItemUnits = useMemo(() => settings.itemUnits || [], [settings.itemUnits])
  const globalTimeRange = (settings.globalTimeRange as GlobalTimeRange) || '1h'
  const customStartTime = settings.customStartTime || ''
  const customEndTime = settings.customEndTime || ''

  const [historyData, setHistoryData] = useState<Map<string, HistoryPoint[]>>(new Map())
  const [loading, setLoading] = useState(false)

  // 使用ref存储上一次的配置，避免无限循环
  const prevConfigRef = useRef<string>('')
  const currentConfigStr = `${selectedHostId}|${selectedItemIds.join(',')}|${globalTimeRange}|${customStartTime}|${customEndTime}|${refreshTrigger}`

  // 获取历史数据
  useEffect(() => {
    // 只有当配置真正改变时才获取数据
    if (prevConfigRef.current === currentConfigStr) {
      return
    }
    prevConfigRef.current = currentConfigStr

    if (!selectedHostId || selectedItemIds.length === 0) {
      setHistoryData(new Map())
      return
    }

    const fetchData = async () => {
      setLoading(true)
      try {
        // 使用全局时间范围
        const { from, to } = getGlobalTimeRangeSeconds(globalTimeRange, customStartTime, customEndTime)

        const dataMap = new Map<string, HistoryPoint[]>()

        // 获取每个监控项的历史数据
        for (const itemid of selectedItemIds) {
          const res = await fetch(`/api/items/${itemid}/history?from=${from}&to=${to}`)
          const d = await res.json()
          if (d.success && d.data) {
            // 转换数据类型
            const historyPoints: HistoryPoint[] = (d.data as RawHistoryPoint[]).map(point => ({
              clock: typeof point.clock === 'string' ? parseInt(point.clock, 10) : point.clock,
              value: typeof point.value === 'string' ? parseFloat(point.value) : point.value
            }))
            dataMap.set(itemid, historyPoints)
          }
        }

        setHistoryData(dataMap)
        console.log('[EChartsWidget] History data loaded:', { type, itemIds: selectedItemIds, itemCount: dataMap.size, timeRange: globalTimeRange })
      } catch (e) {
        console.error('Failed to fetch history:', e)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [currentConfigStr, type, selectedHostId, selectedItemIds, globalTimeRange, customStartTime, customEndTime])

  // 移除组件内部的自动刷新，使用全局刷新机制

  const option = useMemo(() => {
    console.log('[EChartsWidget] Building option with units:', { type, selectedItemNames, selectedItemUnits })
    return buildOption(type, historyData, settings, selectedItemNames, selectedItemUnits)
  }, [type, historyData, settings, selectedItemNames, selectedItemUnits])

  // 未配置数据时显示提示
  if (!selectedHostId || selectedItemIds.length === 0) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-transparent rounded-xl">
        <div className="text-xs text-[#4a6a8a]">请配置数据源</div>
        <div className="text-[10px] text-[#4a6a8a] mt-1">选择主机和监控项</div>
      </div>
    )
  }

  // 加载中
  if (loading && historyData.size === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-transparent rounded-xl">
        <div className="text-xs text-[#00d4ff]">加载中...</div>
      </div>
    )
  }

  return (
    <div className="w-full h-full bg-transparent rounded-xl overflow-hidden">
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