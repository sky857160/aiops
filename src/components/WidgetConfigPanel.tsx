import { useState, useEffect, useRef } from 'react'
import { Database, Palette, Settings2, ChevronDown, ChevronRight, X, Search } from 'lucide-react'
import type { WidgetConfig, CommonStyle } from '@/stores/dashboardStore'
import { chartNeedsData } from '@/stores/dashboardStore'

interface WidgetConfigPanelProps {
  widget: WidgetConfig
  onConfigChange: (config: { settings?: WidgetConfig['settings']; style?: CommonStyle }) => void
}

// Tab类型
type ConfigTab = 'data' | 'style' | 'advanced'

// 样式配置选项
const styleOptions = {
  borderStyles: [
    { value: 'solid', label: '实线' },
    { value: 'dashed', label: '虚线' },
    { value: 'dotted', label: '点线' },
    { value: 'none', label: '无边框' },
  ],
  textAlign: [
    { value: 'left', label: '左对齐' },
    { value: 'center', label: '居中' },
    { value: 'right', label: '右对齐' },
  ],
  fontWeight: [
    { value: 'normal', label: '正常' },
    { value: 'bold', label: '粗体' },
  ],
}

// 高级配置选项
const advancedOptions = {
  linkTypes: [
    { value: 'web', label: '网页链接' },
    { value: 'dashboard', label: '大屏链接' },
  ],
}

export default function WidgetConfigPanel({ widget, onConfigChange }: WidgetConfigPanelProps) {
  const [activeTab, setActiveTab] = useState<ConfigTab>('data')
  const [expandedSections, setExpandedSections] = useState<string[]>(['basic', 'border', 'link', 'host', 'items', 'chart', 'pagination'])

  // 时间序列配置
  const [hosts, setHosts] = useState<{ hostid: string; name: string }[]>([])
  const [items, setItems] = useState<{ itemid: string; name: string; key_: string; units?: string }[]>([])
  const [topologies, setTopologies] = useState<{ id: string; name: string }[]>([])
  const [searchHost, setSearchHost] = useState('')
  const [searchItem, setSearchItem] = useState('')
  const [loading, setLoading] = useState(false)
  
  const [selectedHostId, setSelectedHostId] = useState('')
  const [selectedHostName, setSelectedHostName] = useState('')
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([])
  const [selectedItemNames, setSelectedItemNames] = useState<string[]>([])
  const [selectedItemUnits, setSelectedItemUnits] = useState<string[]>([])
  const [selectedTopologyId, setSelectedTopologyId] = useState('')
  const [selectedTopologyName, setSelectedTopologyName] = useState('')
  const [chartTitle, setChartTitle] = useState('')
  const [showTitle, setShowTitle] = useState(true)
  const [glowStyle, setGlowStyle] = useState<string>('cyan')
  const [borderColor, setBorderColor] = useState<string>('cyan')

  // 主机资源组件配置 - 从主机配置列表选择
  const [hostWidgetConfigs, setHostWidgetConfigs] = useState<{ id: string; name: string; hostIds?: string[] }[]>([])
  const [selectedWidgetConfigIds, setSelectedWidgetConfigIds] = useState<string[]>([])
  const [selectedWidgetConfigNames, setSelectedWidgetConfigNames] = useState<string[]>([])
  const [rowsPerPage, setRowsPerPage] = useState(8)
  const [scrollSpeed, setScrollSpeed] = useState(5)
  const [searchConfig, setSearchConfig] = useState('')

  // 使用 ref 持有最新的 widget，避免 useEffect 依赖整个 widget 对象导致循环
  const widgetRef = useRef(widget)
  widgetRef.current = widget

  // 同步widget.settings到组件状态 - 只依赖 widget.id 避免无限循环
  useEffect(() => {
    const currentWidget = widgetRef.current
    const settings = currentWidget.settings || {}
    const style = currentWidget.style || {}

    // 检查配置是否真的变化了
    const currentConfig = JSON.stringify({ settings, style })
    if (prevConfigRef.current === currentConfig) {
      return // 配置没变化，跳过
    }

    console.log('[WidgetConfigPanel] Syncing settings:', { 
      widgetId: currentWidget.id, 
      widgetType: currentWidget.type,
      settings: JSON.stringify(settings),
    })

    // 只在有实际配置时才同步，避免空配置覆盖已保存的数据
    // 如果 settings 中有有效的 hostId 和 itemIds，才同步
    if (settings.hostId && settings.itemIds && settings.itemIds.length > 0) {
      setSelectedHostId(settings.hostId || '')
      setSelectedHostName(settings.hostName || '')
      setSelectedItemIds(settings.itemIds || [])
      setSelectedItemNames(settings.itemNames || [])
      setSelectedItemUnits(settings.itemUnits || [])
    }

    setSelectedTopologyId(settings.topologyId || '')
    setSelectedTopologyName(settings.topologyName || '')
    setChartTitle(settings.chartTitle || '')
    setShowTitle(settings.showTitle ?? true)
    setGlowStyle(settings.glowStyle || 'cyan')
    setBorderColor(settings.borderColor || 'cyan')

    // 同步主机资源组件配置
    if (currentWidget.type === 'host-resource') {
      setSelectedWidgetConfigIds(settings.selectedWidgetConfigIds || [])
      setSelectedWidgetConfigNames(settings.selectedWidgetConfigNames || [])
      setRowsPerPage(settings.rowsPerPage || 8)
      setScrollSpeed(settings.scrollSpeed || 5)
    }

    // 同步数据配置
    if (settings.videoLinks?.web) {
      setDataUrl(settings.videoLinks.web.src || '')
      setVideoConfig(settings.videoLinks.web as VideoConfig)
    } else if (settings.frameLinks) {
      setDataUrl(settings.frameLinks.src || '')
      setFrameConfig(settings.frameLinks)
    } else if (settings.url) {
      setDataUrl(settings.url)
    }

    // 同步样式配置
    if (style) {
      setStyleConfig({
        opacity: style.opacity ?? 1,
        borderActive: style.borderActive ?? false,
        borderWidth: style.borderWidth ?? 1,
        borderRadius: style.borderRadius ?? 8,
        borderStyle: style.borderStyle ?? 'solid',
        borderColor: style.borderColor ?? '#1e3a5a',
        backgroundColor: style.backgroundColor ?? 'rgba(236, 231, 231, 0.1)',
      })
    }

    // 同步颜色配置
    if (settings.color0) {
      setColorConfig({
        color: settings.color || '#00d4ff',
        color0: settings.color0 || '#00ff88',
        color1: settings.color1 || '#00d4ff',
        color2: settings.color2 || '#0099ff',
      })
    }

    // 同步高级配置
    if (settings.hyperlinks) {
      setHyperlinksConfig(settings.hyperlinks as HyperlinksConfig)
    }
    if (settings.formatInfo) {
      setTimeFormatConfig(settings.formatInfo as TimeFormatConfig)
    }

    prevConfigRef.current = currentConfig
    console.log('[WidgetConfigPanel] Synced settings to state')
  }, [widget.id])

  // 数据配置
  const [dataUrl, setDataUrl] = useState('')
  interface VideoConfig {
    autoplay: boolean
    muted: boolean
    loop: boolean
    preload: 'auto' | 'metadata' | 'none'
  }
  const [videoConfig, setVideoConfig] = useState<VideoConfig>({
    autoplay: true,
    muted: true,
    loop: true,
    preload: 'auto'
  })
  const [frameConfig, setFrameConfig] = useState<Record<string, unknown>>({})

  // 样式配置
  const [styleConfig, setStyleConfig] = useState<CommonStyle>({
    opacity: 1,
    borderActive: false,
    borderWidth: 1,
    borderRadius: 8,
    borderStyle: 'solid',
    borderColor: '#1e3a5a',
    backgroundColor: 'rgba(236, 231, 231, 0.1)',
  })
  const [colorConfig, setColorConfig] = useState({
    color: '#00d4ff',
    color0: '#00ff88',
    color1: '#00d4ff',
    color2: '#0099ff',
  })

  // 高级配置
  interface HyperlinksConfig {
    enable: boolean
    linkType: 'web' | 'dashboard'
    linkContent: string
    openNewWindow: boolean
  }
  const [hyperlinksConfig, setHyperlinksConfig] = useState<HyperlinksConfig>({
    enable: false,
    linkType: 'web',
    linkContent: '',
    openNewWindow: true,
  })
  interface TimeFormatConfig {
    openMode: '0' | '1'
    showWeek: boolean
    showDate: boolean
    dateFormat: string
    timeFormat: string
  }
  const [timeFormatConfig, setTimeFormatConfig] = useState<TimeFormatConfig>({
    openMode: '0',
    showWeek: false,
    showDate: true,
    dateFormat: 'yyyy-MM-dd',
    timeFormat: 'HH:mm:ss',
  })

  // 当widget切换时，同步配置 - 已合并到上面的useEffect中
  // 保留此注释以说明历史

  // 判断是否为图表组件 - 移到这里在使用之前定义
  const isChartType = chartNeedsData.includes(widget.type)

  // 获取主机列表 - 支持时间序列和图表组件
  useEffect(() => {
    const fetchHosts = async () => {
      try {
        const res = await fetch('/api/hosts')
        const d = await res.json()
        if (d.success) {
          setHosts(d.data?.map((h: { hostid: string | number; name: string }) => ({ hostid: String(h.hostid), name: h.name })) || [])
        }
      } catch (e) {
        console.error('Failed to fetch hosts:', e)
      }
    }
    if (isChartType || widget.type === 'host-resource') {
      fetchHosts()
    }
  }, [widget.type, isChartType])

  // 获取主机配置列表 - 主机资源组件
  useEffect(() => {
    const fetchHostWidgetConfigs = async () => {
      try {
        const res = await fetch('/api/host-config/widgets')
        const d = await res.json()
        if (d.success) {
          setHostWidgetConfigs((d.data || []).map((c: { id: string; name: string; hostIds?: string[] }) => ({
            id: c.id,
            name: c.name,
            hostIds: c.hostIds || []
          })))
        }
      } catch (e) {
        console.error('Failed to fetch host widget configs:', e)
      }
    }
    if (widget.type === 'host-resource') {
      fetchHostWidgetConfigs()
    }
  }, [widget.type])

  // 获取监控项列表 - 图表组件
  useEffect(() => {
    const fetchItems = async () => {
      if (!selectedHostId) {
        console.log('[WidgetConfigPanel] No selectedHostId, clearing items')
        setItems([])
        return
      }
      setLoading(true)
      console.log('[WidgetConfigPanel] Fetching items for host:', selectedHostId)
      try {
        const res = await fetch(`/api/hosts/${selectedHostId}/items`)
        const d = await res.json()
        console.log('[WidgetConfigPanel] Items response:', d)
        if (d.success) {
          const allItems = d.data || []
          console.log('[WidgetConfigPanel] Total items:', allItems.length)
          const enabledItems = allItems.filter((i: { status: string }) => i.status === '已启用')
          console.log('[WidgetConfigPanel] Enabled items:', enabledItems.length)
          setItems(enabledItems.map((i: { itemid: string; name: string; key_: string; units?: string }) => ({ itemid: i.itemid, name: i.name, key_: i.key_, units: i.units || '' })))
        } else {
          console.error('[WidgetConfigPanel] Failed to get items:', d.error)
        }
      } catch (e) {
        console.error('[WidgetConfigPanel] Failed to fetch items:', e)
      } finally {
        setLoading(false)
      }
    }
    console.log('[WidgetConfigPanel] Checking if should fetch items:', { selectedHostId, widgetType: widget.type, isChartType })
    if (selectedHostId && isChartType) {
      fetchItems()
    }
  }, [selectedHostId, widget.type, isChartType])

  // 获取拓扑图列表
  useEffect(() => {
    const fetchTopologies = async () => {
      try {
        const res = await fetch('/api/topology/topologies')
        const d = await res.json()
        if (d.success) {
          setTopologies(d.data?.map((t: { id: string; name: string }) => ({ id: t.id, name: t.name })) || [])
        }
      } catch (e) {
        console.error('Failed to fetch topologies:', e)
      }
    }
    if ((widget.type as string) === 'topology') {
      fetchTopologies()
    }
  }, [widget.type])

  // 更新配置 - 使用ref避免无限循环
  const prevConfigRef = useRef<string>('')

  // 使用 ref 持有最新的 onConfigChange，避免 useEffect 依赖该回调导致循环
  const onConfigChangeRef = useRef(onConfigChange)
  onConfigChangeRef.current = onConfigChange

  useEffect(() => {
    console.log('[WidgetConfigPanel] Building config - current state:', { 
      isChartType,
      selectedHostId, 
      selectedItemIds, 
      selectedItemNames, 
      selectedItemUnits 
    })
    
    const newSettings: WidgetConfig['settings'] = {}
    const newStyle: CommonStyle = { ...styleConfig }

    // 根据组件类型构建配置
    if (isChartType) {
      // 图表组件共用主机/监控项配置
      newSettings.hostId = selectedHostId
      newSettings.hostName = selectedHostName
      newSettings.itemIds = selectedItemIds
      newSettings.itemNames = selectedItemNames
      newSettings.itemUnits = selectedItemUnits

      // 图表标题配置（所有图表类型）
      newSettings.chartTitle = chartTitle
      newSettings.showTitle = showTitle
      newSettings.glowStyle = glowStyle
      newSettings.borderColor = borderColor
    } else {
      switch (widget.type as string) {
        case 'topology':
          newSettings.topologyId = selectedTopologyId
          newSettings.topologyName = selectedTopologyName
          break

        case 'host-resource':
          newSettings.selectedWidgetConfigIds = selectedWidgetConfigIds
          newSettings.selectedWidgetConfigNames = selectedWidgetConfigNames
          newSettings.rowsPerPage = rowsPerPage
          newSettings.scrollSpeed = scrollSpeed
          break


      }
    }

    const newConfig = { settings: newSettings, style: newStyle }
    const newConfigStr = JSON.stringify(newConfig)

    if (prevConfigRef.current !== newConfigStr) {
      prevConfigRef.current = newConfigStr
      onConfigChangeRef.current(newConfig)
    }
  }, [selectedHostId, selectedHostName, selectedItemIds, selectedItemNames, selectedItemUnits, selectedTopologyId, selectedTopologyName, chartTitle, showTitle, glowStyle, borderColor, dataUrl, videoConfig, frameConfig, styleConfig, colorConfig, hyperlinksConfig, timeFormatConfig, widget.type, isChartType, selectedWidgetConfigIds, selectedWidgetConfigNames, rowsPerPage, scrollSpeed])

  // Toggle section
  const toggleSection = (section: string) => {
    setExpandedSections(prev =>
      prev.includes(section) ? prev.filter(s => s !== section) : [...prev, section]
    )
  }

  // 需要配置的组件 - 包含所有图表类型
  const needsConfig = ['host-resource', 'topology', ...chartNeedsData] as string[]

  if (!needsConfig.includes(widget.type)) {
    return (
      <div className="p-4">
        <div className="text-xs text-[var(--text-muted)] text-center py-4">
          此组件无需配置
        </div>
      </div>
    )
  }

  // 过滤主机/监控项/拓扑图
  const filteredHosts = hosts.filter(h => h.name.toLowerCase().includes(searchHost.toLowerCase()))
  const filteredItems = items.filter(i => i.name.toLowerCase().includes(searchItem.toLowerCase()) || i.key_.toLowerCase().includes(searchItem.toLowerCase()))

  // 选择主机
  const handleSelectHost = (hostid: string, name: string) => {
    setSelectedHostId(hostid)
    setSelectedHostName(name)
    setItems([])
    setSelectedItemIds([])
    setSelectedItemNames([])
    setSelectedItemUnits([])
  }

  // 添加监控项
  const handleAddItem = (itemid: string, name: string, units?: string) => {
    if (!selectedItemIds.includes(itemid)) {
      setSelectedItemIds([...selectedItemIds, itemid])
      setSelectedItemNames([...selectedItemNames, name])
      setSelectedItemUnits([...selectedItemUnits, units || ''])
    }
  }

  // 移除监控项
  const handleRemoveItem = (itemid: string) => {
    const index = selectedItemIds.indexOf(itemid)
    if (index > -1) {
      setSelectedItemIds(selectedItemIds.filter(id => id !== itemid))
      setSelectedItemNames(selectedItemNames.filter((_, i) => i !== index))
      setSelectedItemUnits(selectedItemUnits.filter((_, i) => i !== index))
    }
  }

  // 选择拓扑图
  const handleSelectTopology = (id: string, name: string) => {
    setSelectedTopologyId(id)
    setSelectedTopologyName(name)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Tab Header - DataEase风格 */}
      <div className="flex border-b border-[var(--border-color)] shrink-0">
        <button
          onClick={() => setActiveTab('data')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs transition-colors ${
            activeTab === 'data'
              ? 'text-[var(--accent-color)] border-b-2 border-[var(--accent-color)] bg-[var(--bg-card)]/50'
              : 'text-[var(--text-secondary)] hover:text-[var(--accent-color)]'
          }`}
        >
          <Database size={14} />
          数据
        </button>
        <button
          onClick={() => setActiveTab('style')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs transition-colors ${
            activeTab === 'style'
              ? 'text-[var(--accent-color)] border-b-2 border-[var(--accent-color)] bg-[var(--bg-card)]/50'
              : 'text-[var(--text-secondary)] hover:text-[var(--accent-color)]'
          }`}
        >
          <Palette size={14} />
          样式
        </button>
        <button
          onClick={() => setActiveTab('advanced')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs transition-colors ${
            activeTab === 'advanced'
              ? 'text-[var(--accent-color)] border-b-2 border-[var(--accent-color)] bg-[var(--bg-card)]/50'
              : 'text-[var(--text-secondary)] hover:text-[var(--accent-color)]'
          }`}
        >
          <Settings2 size={14} />
          高级
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ========== 数据Tab ========== */}
        {activeTab === 'data' && (
          <>
            {/* 图表配置 */}
            {isChartType && (
              <>
                {/* 主机选择 */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('host')}>
                    <span className="text-xs font-semibold text-[var(--text-primary)]">选择主机</span>
                    {expandedSections.includes('host') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                  </div>

                  {expandedSections.includes('host') && (
                    <div className="space-y-3 pl-2">
                      <div className="relative">
                        <Search size={14} className="absolute left-2 top-2 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={searchHost}
                          onChange={e => setSearchHost(e.target.value)}
                          placeholder="搜索主机..."
                          className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded pl-7 pr-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                        />
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {filteredHosts.map(h => (
                          <button
                            key={h.hostid}
                            onClick={() => handleSelectHost(h.hostid, h.name)}
                            className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                              selectedHostId === h.hostid ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)] border border-[var(--accent-color)]/30' : 'bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--border-color)]/30'
                            }`}
                          >
                            {h.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 监控项选择 */}
                {selectedHostId && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('items')}>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        选择监控项 {loading && <span className="text-[var(--accent-color)]">(加载中...)</span>}
                      </span>
                      {expandedSections.includes('items') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                    </div>

                    {expandedSections.includes('items') && (
                      <div className="space-y-3 pl-2">
                        <div className="relative">
                          <Search size={14} className="absolute left-2 top-2 text-[var(--text-muted)]" />
                          <input
                            type="text"
                            value={searchItem}
                            onChange={e => setSearchItem(e.target.value)}
                            placeholder="搜索监控项..."
                            className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded pl-7 pr-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                          />
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-1 border border-[var(--border-color)]/30 rounded p-1">
                          {filteredItems.map(i => (
                            <button
                              key={i.itemid}
                              onClick={() => handleAddItem(i.itemid, i.name, i.units)}
                              disabled={selectedItemIds.includes(i.itemid)}
                              className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                                selectedItemIds.includes(i.itemid) ? 'bg-[#00ff88]/20 text-[#00ff88] border border-[#00ff88]/30' : 'bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--border-color)]/30'
                              }`}
                            >
                              <div className="truncate">{i.name}</div>
                              <div className="text-[9px] text-[var(--text-muted)] truncate">{i.key_}</div>
                            </button>
                          ))}
                        </div>

                        {/* 已选监控项 */}
                        {selectedItemIds.length > 0 && (
                          <div className="space-y-1">
                            <label className="text-xs text-[var(--text-muted)] block">已选监控项 ({selectedItemIds.length})</label>
                            {selectedItemIds.map((id, index) => (
                              <div key={id} className="flex items-center justify-between px-2 py-1 bg-[#00ff88]/10 border border-[#00ff88]/20 rounded">
                                <span className="text-xs text-[#00ff88]">{selectedItemNames[index]}</span>
                                <button onClick={() => handleRemoveItem(id)} className="text-[var(--text-danger)] hover:text-[var(--text-danger)]">
                                  <X size={12} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* 拓扑图配置 */}
            {(widget.type as string) === 'topology' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('topology')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">选择拓扑图</span>
                  {expandedSections.includes('topology') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('topology') && (
                  <div className="space-y-3 pl-2">
                    <div className="max-h-48 overflow-y-auto space-y-1">
                      {topologies.map(t => (
                        <button
                          key={t.id}
                          onClick={() => handleSelectTopology(t.id, t.name)}
                          className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                            selectedTopologyId === t.id ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)] border border-[var(--accent-color)]/30' : 'bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--border-color)]/30'
                          }`}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>

                    {selectedTopologyName && (
                      <div className="text-xs text-[#00ff88]">
                        已选择: {selectedTopologyName}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 主机资源组件配置 */}
            {widget.type === 'host-resource' && (
              <div className="space-y-4">
                {/* 选择主机配置 */}
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('host')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">选择主机配置</span>
                  {expandedSections.includes('host') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('host') && (
                  <div className="space-y-3 pl-2">
                    <div className="text-[10px] text-[var(--text-muted)] bg-[var(--bg-card)] rounded p-2">
                      从「监测-主机-主机配置」中选择配置，按顺序滚动显示
                    </div>
                    <div className="relative">
                      <Search size={14} className="absolute left-2 top-2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={searchConfig}
                        onChange={e => setSearchConfig(e.target.value)}
                        placeholder="搜索配置..."
                        className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded pl-7 pr-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 border border-[var(--border-color)]/30 rounded p-1">
                      {/* 所有主机选项 */}
                      <button
                        onClick={() => {
                          if (selectedWidgetConfigIds.includes('all')) {
                            setSelectedWidgetConfigIds([])
                            setSelectedWidgetConfigNames([])
                          } else {
                            setSelectedWidgetConfigIds(['all'])
                            setSelectedWidgetConfigNames(['所有主机'])
                          }
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                          selectedWidgetConfigIds.includes('all') ? 'bg-[#00ff88]/20 text-[#00ff88] border border-[#00ff88]/30' : 'bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--border-color)]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span>所有主机</span>
                          {selectedWidgetConfigIds.includes('all') && <X size={12} />}
                        </div>
                      </button>
                      {/* 已保存的配置列表 */}
                      {hostWidgetConfigs
                        .filter(c => c.name.toLowerCase().includes(searchConfig.toLowerCase()))
                        .map(c => {
                          const isSelected = selectedWidgetConfigIds.includes(c.id)
                          return (
                            <button
                              key={c.id}
                              onClick={() => {
                                // 如果已选择"所有主机"，先清除
                                if (selectedWidgetConfigIds.includes('all')) {
                                  setSelectedWidgetConfigIds([])
                                  setSelectedWidgetConfigNames([])
                                }
                                if (isSelected) {
                                  const idx = selectedWidgetConfigIds.indexOf(c.id)
                                  setSelectedWidgetConfigIds(prev => prev.filter(id => id !== c.id))
                                  setSelectedWidgetConfigNames(prev => prev.filter((_, i) => i !== idx))
                                } else {
                                  setSelectedWidgetConfigIds(prev => [...prev, c.id])
                                  setSelectedWidgetConfigNames(prev => [...prev, c.name])
                                }
                              }}
                              className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                                isSelected ? 'bg-[#00ff88]/20 text-[#00ff88] border border-[#00ff88]/30' : 'bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--border-color)]/30'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span>{c.name}</span>
                                {isSelected && <X size={12} />}
                              </div>
                            </button>
                          )
                        })}
                    </div>

                    {/* 已选配置 */}
                    {selectedWidgetConfigIds.length > 0 && (
                      <div className="space-y-1">
                        <label className="text-xs text-[var(--text-muted)] block">已选配置 ({selectedWidgetConfigIds.length})</label>
                        <div className="max-h-24 overflow-y-auto space-y-1">
                          {selectedWidgetConfigIds.map((id, index) => (
                            <div key={id} className="flex items-center justify-between px-2 py-1 bg-[#00ff88]/10 border border-[#00ff88]/20 rounded">
                              <span className="text-xs text-[#00ff88] truncate">{selectedWidgetConfigNames[index]}</span>
                              <button
                                onClick={() => {
                                  setSelectedWidgetConfigIds(prev => prev.filter((_, i) => i !== index))
                                  setSelectedWidgetConfigNames(prev => prev.filter((_, i) => i !== index))
                                }}
                                className="text-[var(--text-danger)] hover:text-[var(--text-danger)] shrink-0 ml-2"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                        {/* 切换速度 */}
                        <div className="pt-2">
                          <label className="text-xs text-[var(--text-muted)] mb-1 block">切换速度</label>
                          <select
                            value={scrollSpeed}
                            onChange={e => setScrollSpeed(Number(e.target.value))}
                            className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="3">3秒</option>
                            <option value="5">5秒</option>
                            <option value="8">8秒</option>
                            <option value="10">10秒</option>
                            <option value="15">15秒</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

          </>
        )}

        {/* ========== 样式Tab ========== */}
        {activeTab === 'style' && (
          <>
            {/* 图表标题配置 */}
            {isChartType && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('chart')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">图表设置</span>
                  {expandedSections.includes('chart') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('chart') && (
                  <div className="space-y-3 pl-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showTitle}
                        onChange={e => setShowTitle(e.target.checked)}
                        className="w-4 h-4 rounded border-[var(--border-color)]"
                      />
                      <label className="text-xs text-[var(--text-secondary)]">显示标题</label>
                    </div>

                    {showTitle && (
                      <div>
                        <label className="text-xs text-[var(--text-muted)] mb-1 block">图表标题</label>
                        <input
                          type="text"
                          value={chartTitle}
                          onChange={e => setChartTitle(e.target.value)}
                          placeholder="输入图表标题"
                          className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-xs text-[var(--text-muted)] mb-1 block">边框样式</label>
                      <select
                        value={glowStyle}
                        onChange={e => setGlowStyle(e.target.value)}
                        className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <optgroup label="发光边框">
                          <option value="cyan">青色光晕</option>
                          <option value="green">绿色光晕</option>
                          <option value="purple">紫色光晕</option>
                          <option value="orange">橙色光晕</option>
                          <option value="white">白色光晕</option>
                          <option value="none">无发光</option>
                        </optgroup>
                        <optgroup label="SVG装饰边框">
                          <option value="board_1">边框样式1</option>
                          <option value="board_2">边框样式2</option>
                          <option value="board_3">边框样式3</option>
                          <option value="board_4">边框样式4</option>
                          <option value="board_5">边框样式5</option>
                          <option value="board_6">边框样式6</option>
                          <option value="board_7">边框样式7</option>
                          <option value="board_8">边框样式8</option>
                          <option value="board_9">边框样式9</option>
                        </optgroup>
                      </select>
                    </div>

                    {/* SVG边框颜色配置 */}
                    {glowStyle.startsWith('board_') && (
                      <div>
                        <label className="text-xs text-[var(--text-muted)] mb-1 block">边框颜色</label>
                        <select
                          value={borderColor}
                          onChange={e => setBorderColor(e.target.value)}
                          className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                        >
                          <option value="cyan">青色</option>
                          <option value="green">绿色</option>
                          <option value="purple">紫色</option>
                          <option value="orange">橙色</option>
                          <option value="white">白色</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 边框设置 */}
            {['Picture', 'DeVideo', 'DeStreamMedia', 'DeFrame', 'DeTimeClock', 'RectShape', 'CircleShape', 'SvgTriangle'].includes(widget.type) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('border')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">边框设置</span>
                  {expandedSections.includes('border') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('border') && (
                  <div className="space-y-3 pl-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={styleConfig.borderActive}
                        onChange={e => setStyleConfig({ ...styleConfig, borderActive: e.target.checked })}
                        className="w-4 h-4 rounded border-[var(--border-color)]"
                      />
                      <label className="text-xs text-[var(--text-secondary)]">启用边框</label>
                    </div>

                    {styleConfig.borderActive && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-[var(--text-muted)] mb-1 block">边框颜色</label>
                            <input
                              type="color"
                              value={styleConfig.borderColor || '#1e3a5a'}
                              onChange={e => setStyleConfig({ ...styleConfig, borderColor: e.target.value })}
                              className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-[var(--text-muted)] mb-1 block">边框宽度</label>
                            <input
                              type="number"
                              value={styleConfig.borderWidth || 1}
                              onChange={e => setStyleConfig({ ...styleConfig, borderWidth: Number(e.target.value) })}
                              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-[var(--text-muted)] mb-1 block">边框样式</label>
                            <select
                              value={styleConfig.borderStyle || 'solid'}
                              onChange={e => setStyleConfig({ ...styleConfig, borderStyle: e.target.value as CommonStyle['borderStyle'] })}
                              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                            >
                              {styleOptions.borderStyles.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-[var(--text-muted)] mb-1 block">圆角大小</label>
                            <input
                              type="number"
                              value={styleConfig.borderRadius || 8}
                              onChange={e => setStyleConfig({ ...styleConfig, borderRadius: Number(e.target.value) })}
                              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 填充颜色 */}
            {['RectShape', 'CircleShape', 'SvgTriangle', 'CanvasBoard', 'DynamicBackground'].includes(widget.type) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('fill')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">填充设置</span>
                  {expandedSections.includes('fill') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('fill') && (
                  <div className="space-y-3 pl-2">
                    <div>
                      <label className="text-xs text-[var(--text-muted)] mb-1 block">背景颜色</label>
                      <input
                        type="color"
                        value={styleConfig.backgroundColor?.replace(/rgba?\([^)]+\)/, '#1e3a5a') || '#1e3a5a'}
                        onChange={e => setStyleConfig({ ...styleConfig, backgroundColor: e.target.value })}
                        className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 装饰颜色配置 */}
            {(widget.type as string) === 'DeDecoration' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('decoration')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">装饰颜色</span>
                  {expandedSections.includes('decoration') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('decoration') && (
                  <div className="space-y-3 pl-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs text-[var(--text-muted)] mb-1 block">颜色1</label>
                        <input
                          type="color"
                          value={colorConfig.color0}
                          onChange={e => setColorConfig({ ...colorConfig, color0: e.target.value })}
                          className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[var(--text-muted)] mb-1 block">颜色2</label>
                        <input
                          type="color"
                          value={colorConfig.color1}
                          onChange={e => setColorConfig({ ...colorConfig, color1: e.target.value })}
                          className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[var(--text-muted)] mb-1 block">颜色3</label>
                        <input
                          type="color"
                          value={colorConfig.color2}
                          onChange={e => setColorConfig({ ...colorConfig, color2: e.target.value })}
                          className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 时钟/边框颜色 */}
            {['DeTimeClock', 'CanvasBoard'].includes(widget.type) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('color')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">颜色设置</span>
                  {expandedSections.includes('color') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('color') && (
                  <div className="space-y-3 pl-2">
                    <div>
                      <label className="text-xs text-[var(--text-muted)] mb-1 block">主色调</label>
                      <input
                        type="color"
                        value={colorConfig.color}
                        onChange={e => setColorConfig({ ...colorConfig, color: e.target.value })}
                        className="w-full h-8 bg-[var(--bg-input)] border border-[var(--border-color)] rounded cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 透明度 */}
            {['Picture', 'DeVideo', 'DeStreamMedia', 'DeFrame'].includes(widget.type) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('opacity')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">透明度</span>
                  {expandedSections.includes('opacity') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('opacity') && (
                  <div className="space-y-3 pl-2">
                    <div>
                      <label className="text-xs text-[var(--text-muted)] mb-1 block">不透明度: {Math.round((styleConfig.opacity || 1) * 100)}%</label>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={(styleConfig.opacity || 1) * 100}
                        onChange={e => setStyleConfig({ ...styleConfig, opacity: Number(e.target.value) / 100 })}
                        className="w-full"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ========== 高级Tab ========== */}
        {activeTab === 'advanced' && (
          <>
            {/* 超链接配置 */}
            {['Picture', 'DeTimeClock', 'RectShape', 'CircleShape', 'SvgTriangle'].includes(widget.type) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between cursor-pointer py-1" onClick={() => toggleSection('link')}>
                  <span className="text-xs font-semibold text-[var(--text-primary)]">超链接设置</span>
                  {expandedSections.includes('link') ? <ChevronDown size={14} className="text-[var(--text-muted)]" /> : <ChevronRight size={14} className="text-[var(--text-muted)]" />}
                </div>

                {expandedSections.includes('link') && (
                  <div className="space-y-3 pl-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={hyperlinksConfig.enable}
                        onChange={e => setHyperlinksConfig({ ...hyperlinksConfig, enable: e.target.checked })}
                        className="w-4 h-4 rounded border-[var(--border-color)]"
                      />
                      <label className="text-xs text-[var(--text-secondary)]">启用超链接</label>
                    </div>

                    {hyperlinksConfig.enable && (
                      <>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] mb-1 block">链接类型</label>
                          <select
                            value={hyperlinksConfig.linkType}
                            onChange={e => setHyperlinksConfig({ ...hyperlinksConfig, linkType: e.target.value as HyperlinksConfig['linkType'] })}
                            className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            {advancedOptions.linkTypes.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-xs text-[var(--text-muted)] mb-1 block">链接地址</label>
                          <input
                            type="text"
                            value={hyperlinksConfig.linkContent}
                            onChange={e => setHyperlinksConfig({ ...hyperlinksConfig, linkContent: e.target.value })}
                            placeholder="请输入链接地址"
                            className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hyperlinksConfig.openNewWindow}
                            onChange={e => setHyperlinksConfig({ ...hyperlinksConfig, openNewWindow: e.target.checked })}
                            className="w-4 h-4 rounded border-[var(--border-color)]"
                          />
                          <label className="text-xs text-[var(--text-secondary)]">新窗口打开</label>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 其他组件无高级配置 */}
            {['DeVideo', 'DeStreamMedia', 'DeFrame', 'DeDecoration', 'CanvasBoard', 'DynamicBackground'].includes(widget.type) && (
              <div className="text-xs text-[var(--text-muted)] text-center py-8">
                该组件无高级配置项
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}