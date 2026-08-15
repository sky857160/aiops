import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import TopHostsView from '@/components/TopHostsView'
import type { HostWidgetConfig, ColumnConfig } from '@/components/hostConfigTypes'

type WidgetConfig = HostWidgetConfig & { id: string }

interface HostResourceWidgetProps {
  id?: string
  config?: {
    title?: string
    settings?: {
      selectedWidgetConfigIds?: string[]
      selectedWidgetConfigNames?: string[]
      scrollSpeed?: number
    }
  }
  onConfigChange?: (config: unknown) => void
  width?: number
  height?: number
  refreshTrigger?: number
  isAutoScroll?: boolean
  onAutoScrollChange?: (auto: boolean) => void
  onStateChange?: (state: { configName: string; rowsCount: number; currentIndex: number; totalConfigs: number }) => void
}

const defaultColumns: ColumnConfig[] = [
  { id: 'name', name: '主机名称', dataSourceType: 'hostName', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'text', displayType: 'asis', thresholds: [], decimals: 1 },
  { id: 'status', name: '状态', dataSourceType: 'builtin', builtinKey: 'status', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'text', displayType: 'asis', thresholds: [], decimals: 1 },
  { id: 'availability', name: '可用', dataSourceType: 'builtin', builtinKey: 'availability', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'text', displayType: 'asis', thresholds: [], decimals: 1 },
  { id: 'cpu', name: 'CPU', dataSourceType: 'builtin', builtinKey: 'cpu', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'numeric', displayType: 'bar', thresholds: [], decimals: 1 },
  { id: 'memory', name: '内存', dataSourceType: 'builtin', builtinKey: 'memory', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'numeric', displayType: 'bar', thresholds: [], decimals: 1 },
  { id: 'disk', name: '磁盘', dataSourceType: 'builtin', builtinKey: 'disk', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'numeric', displayType: 'bar', thresholds: [], decimals: 1 },
  { id: 'network', name: '网络', dataSourceType: 'builtin', builtinKey: 'network', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'numeric', displayType: 'asis', thresholds: [], decimals: 1 },
  { id: 'uptime', name: '运行时间', dataSourceType: 'builtin', builtinKey: 'uptime', data: '', text: '', itemName: '', color: '#00d4ff', displayValueAs: 'numeric', displayType: 'asis', thresholds: [], decimals: 1 },
]

export default function HostResourceWidget({ config, refreshTrigger, isAutoScroll = true, onStateChange }: HostResourceWidgetProps) {
  const [hostConfigs, setHostConfigs] = useState<WidgetConfig[]>([])
  const [internalRowsCount, setInternalRowsCount] = useState(0)
  const [currentConfigIndex, setCurrentConfigIndex] = useState(0)
  const [isSwitching, setIsSwitching] = useState(false)
  const [dataReady, setDataReady] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [configsLoading, setConfigsLoading] = useState(true)
  const tableRef = useRef<HTMLDivElement>(null)
  const scrollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pendingSwitchRef = useRef<string | null>(null)

  const settings = config?.settings || {}
  const selectedWidgetConfigIds = useMemo(() => settings.selectedWidgetConfigIds || [], [settings.selectedWidgetConfigIds])
  const scrollSpeedSeconds = settings.scrollSpeed || 5

  // 默认“所有主机”配置
  const defaultConfig = useMemo<HostWidgetConfig>(() => ({
    id: 'all',
    name: '所有主机',
    showTitle: true,
    refreshInterval: '60',
    hostGroupIds: [],
    hostIds: [],
    tagEvalType: 'and',
    tags: [],
    showMaintenance: true,
    columns: defaultColumns,
    orderBy: '',
    orderDir: 'top',
    hostLimit: 100,
  }), [])

  // 获取主机配置
  const fetchConfigs = useCallback(async () => {
    try {
      const res = await fetch('/api/host-config/widgets')
      const d = await res.json()
      if (d.success) {
        const configs = (d.data || []).map((c: Partial<HostWidgetConfig> & { id: string }) => ({
          id: c.id,
          name: c.name,
          showTitle: c.showTitle ?? true,
          refreshInterval: c.refreshInterval ?? '60',
          hostGroupIds: c.hostGroupIds || [],
          hostIds: c.hostIds || [],
          tagEvalType: c.tagEvalType || 'and',
          tags: c.tags || [],
          showMaintenance: c.showMaintenance ?? true,
          columns: c.columns || [],
          orderBy: c.orderBy || '',
          orderDir: c.orderDir || 'top',
          hostLimit: c.hostLimit || 100,
        }))
        setHostConfigs(configs)
      }
    } catch (e) {
      console.error('Failed to fetch host configs:', e)
    } finally {
      setConfigsLoading(false)
    }
  }, [])

  useEffect(() => { fetchConfigs() }, [fetchConfigs])
  useEffect(() => {
    const timer = setInterval(fetchConfigs, 60000)
    return () => clearInterval(timer)
  }, [fetchConfigs])

  useEffect(() => {
    if (refreshTrigger) {
      setReloadKey(k => k + 1)
    }
  }, [refreshTrigger])

  // 当前配置
  const currentConfig = useMemo(() => {
    if (selectedWidgetConfigIds.length === 0 || selectedWidgetConfigIds.includes('all')) {
      return null
    }
    const configId = selectedWidgetConfigIds[currentConfigIndex % selectedWidgetConfigIds.length]
    return hostConfigs.find(c => c.id === configId)
  }, [hostConfigs, selectedWidgetConfigIds, currentConfigIndex])

  // 修复竞态条件：
  // 当用户选择了具体的主机配置（非"所有主机"），且配置列表还在加载时，
  // 不应该回退到 defaultConfig（"所有主机"，会拉取全部83台主机，很慢），
  // 否则慢请求会在用户切换到正确配置后返回，覆盖正确的数据。
  // 此时返回 null，让组件显示加载中状态，等配置加载完成后再开始拉取数据。
  const effectiveConfig = useMemo(() => {
    if (configsLoading
      && selectedWidgetConfigIds.length > 0
      && !selectedWidgetConfigIds.includes('all')
      && !currentConfig) {
      return null
    }
    return currentConfig || defaultConfig
  }, [configsLoading, selectedWidgetConfigIds, currentConfig, defaultConfig])

  const totalConfigs = selectedWidgetConfigIds.length > 0 && !selectedWidgetConfigIds.includes('all')
    ? selectedWidgetConfigIds.length
    : 1

  // 自动滚动表格
  useEffect(() => {
    if (!isAutoScroll || internalRowsCount === 0 || isSwitching || !dataReady) {
      if (scrollIntervalRef.current) { clearInterval(scrollIntervalRef.current); scrollIntervalRef.current = null }
      return
    }

    const scrollStep = 1
    const scrollDelay = 50
    let noScrollWaitTime = 0

    scrollIntervalRef.current = setInterval(() => {
      if (!tableRef.current) return

      const { scrollTop, scrollHeight, clientHeight } = tableRef.current

      if (scrollHeight <= clientHeight + 5) {
        noScrollWaitTime += scrollDelay
        if (noScrollWaitTime >= scrollSpeedSeconds * 1000) {
          if (totalConfigs > 1) {
            setIsSwitching(true)
            setCurrentConfigIndex(prev => (prev + 1) % totalConfigs)
          }
          noScrollWaitTime = 0
        }
        return
      }

      noScrollWaitTime = 0

      if (scrollTop + clientHeight >= scrollHeight - 5) {
        if (totalConfigs > 1) {
          setIsSwitching(true)
          setCurrentConfigIndex(prev => (prev + 1) % totalConfigs)
        } else {
          if (tableRef.current) {
            tableRef.current.scrollTop = 0
          }
        }
      } else {
        tableRef.current.scrollTop += scrollStep
      }
    }, scrollDelay)

    return () => {
      if (scrollIntervalRef.current) { clearInterval(scrollIntervalRef.current); scrollIntervalRef.current = null }
    }
  }, [isAutoScroll, internalRowsCount, scrollSpeedSeconds, totalConfigs, isSwitching, dataReady])

  // 切换配置后重置滚动位置，并等待新配置数据加载完成
  const prevConfigIndexRef = useRef(currentConfigIndex)
  useEffect(() => {
    if (prevConfigIndexRef.current !== currentConfigIndex) {
      prevConfigIndexRef.current = currentConfigIndex
      const targetId = ('id' in effectiveConfig ? (effectiveConfig as WidgetConfig).id : undefined)
      pendingSwitchRef.current = targetId || null
      setIsSwitching(true)
      setDataReady(false)
      if (tableRef.current) {
        tableRef.current.scrollTop = 0
      }
    }
  }, [currentConfigIndex, effectiveConfig])

  const handleDataChange = useCallback((rows, cfg) => {
    setInternalRowsCount(rows.length)
    const configId = (cfg as Partial<{ id: string }>).id
    if (pendingSwitchRef.current && configId === pendingSwitchRef.current) {
      pendingSwitchRef.current = null
      setDataReady(true)
      setIsSwitching(false)
    }
  }, [])

  const configName = currentConfig?.name || '所有主机'
  const prevStateRef = useRef<{ configName: string; rowsCount: number; currentIndex: number; totalConfigs: number } | null>(null)

  useEffect(() => {
    const newState = { configName, rowsCount: internalRowsCount, currentIndex: currentConfigIndex, totalConfigs }
    const prev = prevStateRef.current
    if (!prev || 
        prev.configName !== newState.configName || 
        prev.rowsCount !== newState.rowsCount || 
        prev.currentIndex !== newState.currentIndex || 
        prev.totalConfigs !== newState.totalConfigs) {
      prevStateRef.current = newState
      onStateChange?.(newState)
    }
  }, [configName, internalRowsCount, currentConfigIndex, totalConfigs, onStateChange])

  return (
    <div className="h-full flex flex-col bg-transparent rounded-xl overflow-hidden">
      {/* Content */}
      <div className="flex-1 min-h-0">
        {effectiveConfig ? (
          <TopHostsView
            config={effectiveConfig}
            scrollRef={tableRef}
            embedded
            onDataChange={handleDataChange}
            reloadKey={reloadKey}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-xs text-[#4a6a8a]">
            <RefreshCw size={16} className="animate-spin mr-2" />加载主机配置...
          </div>
        )}
      </div>
    </div>
  )
}
