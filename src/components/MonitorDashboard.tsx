import { useState, useCallback, useRef, useEffect } from 'react'
import { X, Save, LayoutDashboard, Maximize, Minimize, Settings, ChevronDown, ChevronRight, Sliders, Clock, RefreshCw, PanelLeft, Image } from 'lucide-react'
import { useDashboardStore, type WidgetConfig, type WidgetType, type LayoutItem, widgetCategories, chartNeedsData, type GlobalTimeRange, type AutoRefreshInterval } from '@/stores/dashboardStore'
// 系统监控组件
import HostStatsWidget from './widgets/HostStatsWidget'
import HostResourceWidget from './widgets/HostResourceWidget'
import AlertWidget from './widgets/AlertWidget'
import TopologyWidget from './widgets/TopologyWidget'
import CpuTop5Widget from './widgets/CpuTop5Widget'
import MemoryTop5Widget from './widgets/MemoryTop5Widget'
import GaugeWidget from './widgets/GaugeWidget'
import SystemMetricsWidget from './widgets/SystemMetricsWidget'
// ECharts图表组件（统一入口）
import EChartsWidget from './widgets/EChartsWidget'
import { 
  Picture, DeVideo, DeStreamMedia, DeFrame, DeTimeClock,
  RectShape, CircleShape, SvgTriangle, CanvasIcon,
  CanvasBoard, DeDecoration, DynamicBackground
} from './widgets/DataEaseWidgets'
import WidgetConfigPanel from './WidgetConfigPanel'

// Map widget type to component - 基于DataEase组件
function getWidgetComponent(type: string) {
  switch (type) {
    // 系统监控组件
    case 'host-stats': return HostStatsWidget
    case 'host-resource': return HostResourceWidget
    case 'alerts': return AlertWidget
    case 'topology': return TopologyWidget
    case 'cpu-top5': return CpuTop5Widget
    case 'memory-top5': return MemoryTop5Widget
    case 'cpu-gauge': return GaugeWidget
    case 'memory-gauge': return GaugeWidget
    case 'net-stack': return EChartsWidget
    case 'system-metrics': return SystemMetricsWidget
    // ECharts图表组件
    case 'Gauge': case 'LiquidFill': case 'IndicatorCard':
    case 'TableInfo': case 'TableSummary': case 'TablePivot': case 'Heatmap':
    case 'LineBasic': case 'AreaBasic': case 'LineStack':
    case 'BarBasic': case 'BarStack': case 'BarPercent': case 'BarGroup': case 'BarGroupStack': case 'Waterfall':
    case 'BarHBasic': case 'BarHStack': case 'BarHPercent': case 'BarHRange': case 'BarHSymmetric':
    case 'Progress': case 'Candlestick': case 'Bullet':
    case 'PieBasic': case 'PieRing': case 'PieRose': case 'PieRoseRing':
    case 'Radar': case 'Treemap': case 'WordCloud':
    case 'Scatter': case 'Quadrant': case 'Funnel': case 'Sankey': case 'CirclePacking':
    case 'LineBarCombo': case 'LineBarComboGroup': case 'LineBarComboStack': case 'LineCombo':
      return EChartsWidget
    // DataEase风格组件
    case 'Picture': return Picture
    case 'DeVideo': return DeVideo
    case 'DeStreamMedia': return DeStreamMedia
    case 'DeFrame': return DeFrame
    case 'DeTimeClock': return DeTimeClock
    case 'RectShape': return RectShape
    case 'CircleShape': return CircleShape
    case 'SvgTriangle': return SvgTriangle
    case 'CanvasIcon': return CanvasIcon
    case 'CanvasBoard': return CanvasBoard
    case 'DeDecoration': return DeDecoration
    case 'DynamicBackground': return DynamicBackground
    default: return null
  }
}

// Get default widget info
function getDefaultWidgetInfo(type: WidgetType) {
  for (const category of widgetCategories) {
    const widget = category.widgets.find(w => w.type === type)
    if (widget) return widget
  }
  return { name: '', icon: '📦', defaultW: 4, defaultH: 2 }
}

// DataEase主题颜色定义
const DATAEASE_DARK_THEME = {
  BACKGROUND: '#030B2E',
  COMPONENT_BG: '#131E42',
  MAIN_COLOR: '#FFFFFF',
  SLAVE_COLOR: '#858383',
}

// SVG边框样式映射（参考DataEase Board组件）
const BORDER_SVGS: Record<string, string> = {
  board_1: `<svg preserveAspectRatio="none meet" viewBox="0 0 1644 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1640.887937 1021.823295H2.217725V3.070588h1204.352664l1.02353 0.682352 75.741159 57.317634h357.552859v960.752721zM8.017724 1016.023296h1627.070214V66.870573H1281.629196L1204.523331 8.870586H8.017724v1007.15271z" />
    <path fill="currentColor" d="M1593.123242 1013.635061h50.152929v9.894116h-50.152929z" />
    <path fill="currentColor" d="M1643.289819 973.250012v50.152929h-9.894116v-50.152929zM10.276311 973.84707v50.15293h-9.894115v-50.15293z" />
    <path fill="currentColor" d="M50.436185 1023.447294H0.283255v-9.894115h50.15293zM50.436185 10.620821H0.283255v-9.894115h50.15293z" />
    <path fill="currentColor" d="M0.000078 50.743165V0.590235h9.894116v50.15293zM1396.264464 54.247046h-73.011748l-45.376461-34.117639h73.011748z" />
    <path fill="currentColor" d="M1485.311502 54.247046h-63.799985l-45.376461-34.117639H1439.935042z" />
    <path fill="currentColor" d="M1565.146778 54.247046h-54.588223l-45.37646-34.117639h54.929399z" />
    <path fill="currentColor" d="M1636.111467 54.247046h-45.717636l-45.035284-34.117639h90.75292z" />
  </svg>`,
  board_2: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M0 295.936l3.754667 3.754667v15.36l-1.706667 1.365333v143.018667H0z" />
    <path fill="currentColor" d="M16.042667 106.496v-15.701333L27.306667 80.213333v15.701334z" />
    <path fill="currentColor" d="M1614.165333 25.6h-23.210666L1565.696 0H72.704l-25.258667 25.6H24.576L0 49.834667v239.957333l4.778667 4.778667V212.309333l7.168-7.168V77.824l2.048 1.706667v7.850666l12.288-11.605333v-12.629333L75.093333 15.018667h53.930667l9.557333-10.581334H1499.818667l9.557333 10.581334H1563.306667l48.810666 48.128v12.629333l12.288 11.605333v-7.850666l2.048-1.706667v127.317333l7.168 7.168v82.261334l4.778667-4.778667V49.834667z" />
  </svg>`,
  board_3: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1453.672972 11.602085H704.997267L694.077658 0.682476H1463.910105z" />
    <path fill="currentColor" d="M1637.600139 170.960131h-2.047427v-163.794137h-166.182802l-11.602085 12.625798H700.902414l-12.28456-12.625798h-651.764173L3.412378 41.63101v12.28456H1.364951v-13.308273L35.829968 4.777329h653.811599l12.28456 12.625798h754.817985l11.602084-12.625798h169.253943z" />
    <path fill="currentColor" d="M1027.797977 1024h-900.52652v-10.919609h900.52652z" />
  </svg>`,
  board_4: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M10.581333 109.226667h-10.24V53.589333L53.930667 0h68.266666v10.24H58.026667L10.581333 58.026667zM1638.058667 122.197333h-10.24V58.026667L1580.373333 10.24h-51.541333V0h55.637333l53.589334 53.589333z" />
    <path fill="currentColor" d="M1569.109333 1001.472h-335.189333L1225.386667 986.453333H419.84l-8.533333 14.677334h-344.746667L24.576 959.488V70.314667L66.56 28.330667h344.746667l8.533333 14.677333h805.546667l8.533333-14.677333h338.602667L1611.093333 70.314667V959.146667l-41.984 42.325333z" />
  </svg>`,
  board_5: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1624.064 1009.664H14.677333V18.090667h1609.386667v991.573333z m-1604.266667-5.12h1599.146667V23.210667H19.797333v981.333333z" />
    <path fill="currentColor" d="M148.48 16.042667H11.264v137.216h10.922667V90.794667l6.485333-4.437334V33.450667h52.906667l4.437333-6.485334h62.464zM11.264 874.154667v137.216h137.216v-10.922667H86.016l-4.437333-6.485333H28.672v-52.906667l-6.485333-4.437333v-62.464z" />
  </svg>`,
  board_6: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1203.882667 23.893333l74.752 66.56 2.048 1.706667H1614.506667v881.322667l-19.797334 23.210666H44.714667L23.893333 976.554667V48.810667L46.08 23.893333h1157.802667m2.389333-6.826666H43.008L17.066667 46.08V979.626667l24.917333 23.893333h1556.138667l23.210666-27.306667V85.333333h-338.261333L1206.272 17.066667z" />
    <path fill="currentColor" d="M30.378667 106.837333l-17.066667 13.994667V38.570667l24.234667-23.893334h185.685333l-19.114667 17.066667H44.373333l-13.994666 13.994667z" />
  </svg>`,
  board_7: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1626.453333 1012.053333H11.946667V11.946667h1614.506666v1000.106666z m-1611.093333-3.413333h1607.68V15.36H15.36v993.28z" />
    <path fill="currentColor" d="M18.773333 47.104h-10.24V8.533333h38.570667v10.24H18.773333zM47.104 1015.466667H8.533333v-38.570667h10.24v28.330667h28.330667z" />
  </svg>`,
  board_8: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M1596.416 1018.88H8.533333V85.333333l41.301334-44.373333h344.746666l33.450667-34.133333h1205.248v965.632l-36.864 46.421333z m-1584.469333-3.413333h1582.762666l35.157334-44.373334V10.24H429.397333L395.946667 44.373333H51.2L11.946667 86.698667v928.768z" />
    <path fill="currentColor" d="M243.712 3.413333l-30.72 30.72h27.306667l30.72-30.72z" />
  </svg>`,
  board_9: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;">
    <path fill="currentColor" d="M30.72 121.856H23.893333V21.162667h664.576v6.826666H30.72z" />
    <path fill="currentColor" d="M44.373333 154.965333l-20.48 16.042667V16.725333h196.266667l-18.773333 20.48H44.373333z" />
    <path fill="currentColor" d="M1390.933333 983.04H22.186667V564.224l23.210666-18.432v-138.581333l-11.264-11.605334V155.648h6.826667V392.533333l11.264 11.946667v144.725333l-23.210667 18.432V976.213333H1389.226667l51.2-24.576 3.072 6.144z" />
  </svg>`
}

// 边框颜色映射
const BORDER_COLORS: Record<string, string> = {
  cyan: 'rgba(0, 212, 255, 0.8)',
  green: 'rgba(0, 255, 136, 0.8)',
  purple: 'rgba(165, 94, 234, 0.8)',
  orange: 'rgba(255, 159, 67, 0.8)',
  white: 'rgba(255, 255, 255, 0.6)',
}

// 根据发光样式获取CSS（参考DataEase设计）
function getGlowStyle(glowStyle?: string) {
  // 如果是 SVG 边框
  if (glowStyle?.startsWith('board_')) {
    return {
      background: 'transparent',
      padding: 0,
    }
  }
  
  // 发光边框样式
  switch (glowStyle) {
    case 'green':
      return {
        boxShadow: '0 0 20px rgba(0, 255, 136, 0.25), inset 0 0 20px rgba(0, 255, 136, 0.05)',
        border: '1px solid rgba(0, 255, 136, 0.35)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
    case 'purple':
      return {
        boxShadow: '0 0 20px rgba(165, 94, 234, 0.25), inset 0 0 20px rgba(165, 94, 234, 0.05)',
        border: '1px solid rgba(165, 94, 234, 0.35)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
    case 'orange':
      return {
        boxShadow: '0 0 20px rgba(255, 159, 67, 0.25), inset 0 0 20px rgba(255, 159, 67, 0.05)',
        border: '1px solid rgba(255, 159, 67, 0.35)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
    case 'white':
      return {
        boxShadow: '0 0 20px rgba(255, 255, 255, 0.15), inset 0 0 20px rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(255, 255, 255, 0.25)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
    case 'none':
      return {
        boxShadow: 'none',
        border: '1px solid rgba(204, 204, 204, 0.15)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
    case 'cyan':
    default:
      return {
        boxShadow: '0 0 20px rgba(0, 212, 255, 0.25), inset 0 0 20px rgba(0, 212, 255, 0.05)',
        border: '1px solid rgba(0, 212, 255, 0.35)',
        borderRadius: '5px',
        background: 'rgba(19, 28, 66, 0.6)',
      }
  }
}

// 需要配置的组件类型 - 更新为完整图表类型
const CONFIGURABLE_TYPES: string[] = [
  'host-resource',
  'topology',
  ...chartNeedsData,
  'Picture', 'DeVideo', 'DeStreamMedia', 'DeFrame', 'DeTimeClock',
  'RectShape', 'CircleShape', 'SvgTriangle', 'DeDecoration', 'CanvasBoard'
]

interface WidgetPosition {
  id: string
  x: number
  y: number
  w: number
  h: number
}

// 时间范围选项
const timeRangeOptions: { value: GlobalTimeRange; label: string }[] = [
  { value: '5m', label: '5分钟' },
  { value: '15m', label: '15分钟' },
  { value: '30m', label: '30分钟' },
  { value: '1h', label: '1小时' },
  { value: '3h', label: '3小时' },
  { value: '6h', label: '6小时' },
  { value: '12h', label: '12小时' },
  { value: '1d', label: '1天' },
  { value: 'custom', label: '自定义' },
]

// 刷新间隔选项
const refreshIntervalOptions: { value: AutoRefreshInterval; label: string }[] = [
  { value: '30s', label: '30秒' },
  { value: '1m', label: '1分钟' },
  { value: 'off', label: '关闭' },
]

export default function MonitorDashboard() {
  const { editMode, widgets, layouts, setEditMode, addWidget, removeWidget, updateWidgetConfig, setLayouts,
    globalTimeRange, customStartTime, customEndTime, autoRefreshInterval, setGlobalTimeRange, setAutoRefreshInterval, refreshTimestamp, triggerRefresh } = useDashboardStore()
  
  // Debug: 检查 widgets 是否正确加载
  console.log('[MonitorDashboard] widgets from store:', widgets.map(w => ({ id: w.id, type: w.type, settings: w.settings })))
  
  const [positions, setPositions] = useState<WidgetPosition[]>([])
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [editingTitle, setEditingTitle] = useState<string | null>(null)
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<string[]>(widgetCategories.map(c => c.name))
  const [sidebarTab, setSidebarTab] = useState<'library' | 'config'>('library')
  const [sidebarExpanded, setSidebarExpanded] = useState(true)  // 侧边栏展开状态
  const [showCustomTimeModal, setShowCustomTimeModal] = useState(false)
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [backgroundImage, setBackgroundImage] = useState<string>('')
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef<{ id: string; startX: number; startY: number; startPosX: number; startPosY: number } | null>(null)
  const resizingRef = useRef<{ id: string; startX: number; startY: number; startW: number; startH: number } | null>(null)
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 自动刷新逻辑 - 使用 triggerRefresh 触发组件刷新
  useEffect(() => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current)
    }
    if (autoRefreshInterval !== 'off' && !editMode) {
      const intervalMs = autoRefreshInterval === '30s' ? 30000 : 60000
      refreshTimerRef.current = setInterval(() => {
        triggerRefresh()
      }, intervalMs)
    }
    return () => {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current)
      }
    }
  }, [autoRefreshInterval, editMode, triggerRefresh])

  // 处理自定义时间
  const handleCustomTimeApply = () => {
    if (customStart && customEnd) {
      setGlobalTimeRange('custom', customStart, customEnd)
      setShowCustomTimeModal(false)
    }
  }

  // Initialize positions from widgets
  useEffect(() => {
    setPositions(prev => {
      if (widgets.length === 0) return []
      return widgets.map((w, index) => {
        const existing = prev.find(p => p.id === w.id)
        if (existing) return existing
        const info = getDefaultWidgetInfo(w.type)
        const layout = layouts.find(l => l.i === w.id)
        // 新组件按顺序排列
        const yOffset = index === 0 ? 0 : (prev.find(p => p.id === widgets[index - 1]?.id)?.y || 0) + (prev.find(p => p.id === widgets[index - 1]?.id)?.h || info.defaultH)
        return { 
          id: w.id, 
          x: layout?.x ?? (index % 2) * 6, 
          y: layout?.y ?? yOffset, 
          w: layout?.w ?? info.defaultW, 
          h: layout?.h ?? info.defaultH 
        }
      })
    })
  }, [widgets, layouts])

  // Handle add widget
  const handleAddWidget = (type: WidgetType) => {
    const id = `widget-${Date.now()}`
    const info = getDefaultWidgetInfo(type)
    // 图表组件默认不显示标题
    const isChartType = chartNeedsData.includes(type)
    const widget: WidgetConfig = { id, type, title: isChartType ? '' : info.name }
    const maxY = positions.length > 0 ? Math.max(...positions.map(p => p.y + p.h)) : 0
    const layout: LayoutItem = { i: id, x: 0, y: maxY, w: info.defaultW, h: info.defaultH }
    addWidget(widget, layout)
    // 添加后自动选中
    if (CONFIGURABLE_TYPES.includes(type)) {
      setSelectedWidgetId(id)
      setSidebarTab('config')
    }
  }

  // Handle remove widget
  const handleRemoveWidget = (id: string) => {
    removeWidget(id)
    setPositions(prev => prev.filter(p => p.id !== id))
    if (selectedWidgetId === id) setSelectedWidgetId(null)
  }

  // Handle title change
  const handleTitleChange = (id: string, newTitle: string) => {
    updateWidgetConfig(id, { title: newTitle })
    setEditingTitle(null)
  }

  // Toggle category expansion
  const toggleCategory = (name: string) => {
    setExpandedCategories(prev => prev.includes(name) ? prev.filter(c => c !== name) : [...prev, name])
  }

  // Mouse move handler
  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (draggingRef.current) {
      const { id, startX, startY, startPosX, startPosY } = draggingRef.current
      const dx = (e.clientX - startX) / 150
      const dy = (e.clientY - startY) / 100
      setPositions(prev => prev.map(p => p.id === id ? { ...p, x: Math.max(0, startPosX + dx), y: Math.max(0, startPosY + dy) } : p))
    }
    if (resizingRef.current) {
      const { id, startX, startY, startW, startH } = resizingRef.current
      const dx = (e.clientX - startX) / 150
      const dy = (e.clientY - startY) / 100
      setPositions(prev => prev.map(p => p.id === id ? { ...p, w: Math.max(2, startW + dx), h: Math.max(1, startH + dy) } : p))
    }
  }, [])

  const handleMouseUp = useCallback(() => {
    draggingRef.current = null
    resizingRef.current = null
  }, [])

  useEffect(() => {
    if (editMode) {
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
      return () => {
        window.removeEventListener('mousemove', handleMouseMove)
        window.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [editMode, handleMouseMove, handleMouseUp])

  const startDrag = (id: string, e: React.MouseEvent) => {
    if (!editMode) return
    e.preventDefault()
    const pos = positions.find(p => p.id === id)
    if (!pos) return
    draggingRef.current = { id, startX: e.clientX, startY: e.clientY, startPosX: pos.x, startPosY: pos.y }
  }

  const startResize = (id: string, e: React.MouseEvent) => {
    if (!editMode) return
    e.preventDefault()
    e.stopPropagation()
    const pos = positions.find(p => p.id === id)
    if (!pos) return
    resizingRef.current = { id, startX: e.clientX, startY: e.clientY, startW: pos.w, startH: pos.h }
  }

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.()
      setIsFullscreen(true)
    } else {
      document.exitFullscreen?.()
      setIsFullscreen(false)
    }
  }, [])

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // 获取选中的widget
  const selectedWidget = widgets.find(w => w.id === selectedWidgetId)
  
  // Debug: 检查 selectedWidget 是否正确
  if (selectedWidgetId) {
    console.log('[MonitorDashboard] selectedWidget:', selectedWidget)
  }
  
  // 处理背景图上传
  const handleBackgroundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => {
        const base64 = reader.result as string
        setBackgroundImage(base64)
      }
      reader.readAsDataURL(file)
    }
  }
  
  const handleRemoveBackground = () => {
    setBackgroundImage('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }
  
  return (
    <div 
      ref={containerRef} 
      className="h-full flex relative"
      style={{
        background: backgroundImage 
          ? `url(${backgroundImage}) center/cover no-repeat` 
          : DATAEASE_DARK_THEME.BACKGROUND,
      }}
    >
      {/* 背景遮罩层 */}
      {backgroundImage && (
        <div className="absolute inset-0 bg-black/40 pointer-events-none" />
      )}
      
      {/* 隐藏的文件上传input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleBackgroundUpload}
        className="hidden"
      />
      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Header */}
        <div className="shrink-0 h-14 flex items-center justify-between relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-[#00d4ff]/5 via-transparent to-[#00ff88]/5 pointer-events-none" />
          <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#00d4ff]/50 to-transparent pointer-events-none" />
          
          <div className="relative z-10 flex items-center gap-3 px-6">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#00d4ff] to-[#00ff88] flex items-center justify-center shadow-lg shadow-[#00d4ff]/20">
              <LayoutDashboard size={16} className="text-[#0a1628]" />
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-bold text-white tracking-wide">监控大屏</span>
              <span className="text-[10px] text-[#4a6a8a]">实时监控数据可视化</span>
            </div>
            {editMode && (
              <span className="ml-2 text-[11px] text-[#ff9f43] px-2 py-1 rounded-full bg-[#ff9f43]/10 border border-[#ff9f43]/30 animate-pulse">编辑模式</span>
            )}
          </div>
          
          <div className="relative z-10 flex items-center gap-2 px-6">
            {/* 全局时间范围选择 */}
            {!editMode && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0d1a30] border border-[#1e3a5a]/50">
                  <Clock size={14} className="text-[#00d4ff]" />
                  <select
                    value={globalTimeRange}
                    onChange={(e) => {
                      const value = e.target.value as GlobalTimeRange
                      if (value === 'custom') {
                        setShowCustomTimeModal(true)
                      } else {
                        setGlobalTimeRange(value)
                      }
                    }}
                    className="bg-transparent text-xs text-white border-none outline-none cursor-pointer"
                  >
                    {timeRangeOptions.map(opt => (
                      <option key={opt.value} value={opt.value} className="bg-[#0d1a30]">{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0d1a30] border border-[#1e3a5a]/50">
                  <RefreshCw size={14} className={`${autoRefreshInterval !== 'off' ? 'text-[#00ff88] animate-spin' : 'text-[#4a6a8a]'}`} style={{ animationDuration: '2s' }} />
                  <select
                    value={autoRefreshInterval}
                    onChange={(e) => setAutoRefreshInterval(e.target.value as AutoRefreshInterval)}
                    className="bg-transparent text-xs text-white border-none outline-none cursor-pointer"
                  >
                    {refreshIntervalOptions.map(opt => (
                      <option key={opt.value} value={opt.value} className="bg-[#0d1a30]">{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            {editMode && (
              <button onClick={() => {
                // 取消修改，恢复到存储的状态
                setPositions(layouts.map(l => ({ id: l.i, x: l.x, y: l.y, w: l.w, h: l.h })))
                setEditMode(false)
                setSelectedWidgetId(null)
              }} className="flex items-center gap-1 px-3 py-1.5 text-xs transition-all"
                style={{
                  color: DATAEASE_DARK_THEME.SLAVE_COLOR,
                  background: DATAEASE_DARK_THEME.COMPONENT_BG,
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '5px'
                }}
              >
                <X size={14} />取消
              </button>
            )}
            <button
              onClick={() => {
                if (editMode) {
                  // 保存positions到layouts
                  setLayouts(positions.map(p => ({ i: p.id, x: p.x, y: p.y, w: p.w, h: p.h })))
                  setEditMode(false)
                } else {
                  setEditMode(true)
                }
              }}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium transition-all ${
                editMode ? 'shadow-lg' : ''
              }`}
              style={editMode ? {
                background: 'linear-gradient(to right, #00d4ff, #00ff88)',
                color: '#030B2E',
                borderRadius: '5px',
                boxShadow: '0 4px 12px rgba(0, 212, 255, 0.3)'
              } : {
                background: DATAEASE_DARK_THEME.COMPONENT_BG,
                border: '1px solid rgba(255, 255, 255, 0.15)',
                borderRadius: '5px',
                color: DATAEASE_DARK_THEME.SLAVE_COLOR
              }}
            >
              {editMode ? <Save size={16} /> : <Settings size={16} />}
              {editMode ? '保存' : '编辑'}
            </button>
            {!editMode && (
              <>
                {/* 背景图上传按钮 */}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs transition-all"
                  style={{
                    background: DATAEASE_DARK_THEME.COMPONENT_BG,
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: '5px',
                    color: DATAEASE_DARK_THEME.SLAVE_COLOR
                  }}
                >
                  <Image size={16} />
                </button>
                {backgroundImage && (
                  <button
                    onClick={handleRemoveBackground}
                    className="flex items-center gap-1 px-2 py-2 text-xs transition-all"
                    style={{
                      background: DATAEASE_DARK_THEME.COMPONENT_BG,
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: '5px',
                      color: DATAEASE_DARK_THEME.SLAVE_COLOR
                    }}
                    title="移除背景图"
                  >
                    <X size={16} />
                  </button>
                )}
                <button onClick={toggleFullscreen} className="flex items-center gap-1.5 px-3 py-2 text-xs transition-all"
                  style={{
                    background: DATAEASE_DARK_THEME.COMPONENT_BG,
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: '5px',
                    color: DATAEASE_DARK_THEME.SLAVE_COLOR
                  }}
                >
                  {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Canvas */}
        <div ref={canvasRef} className="flex-1 min-h-0 p-4 overflow-auto relative">
          {editMode && (
            <div className="absolute inset-0 pointer-events-none opacity-20">
              <svg width="100%" height="100%">
                <defs>
                  <pattern id="grid" width="150" height="100" patternUnits="userSpaceOnUse">
                    <path d="M 150 0 L 0 0 0 100" fill="none" stroke="#1e3a5a" strokeWidth="1"/>
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#grid)" />
              </svg>
            </div>
          )}
          
          {widgets.map(widget => {
            const WidgetComponent = getWidgetComponent(widget.type)
            if (!WidgetComponent) return null

            const pos = positions.find(p => p.id === widget.id)
            if (!pos) return null

            const isSelected = selectedWidgetId === widget.id
            const isConfigurable = CONFIGURABLE_TYPES.includes(widget.type)

            const style: React.CSSProperties = {
              position: 'absolute',
              left: pos.x * 150,
              top: pos.y * 100,
              width: pos.w * 150 - 12,
              height: pos.h * 100 - 12,
              minWidth: 150,
              minHeight: 50,
            }

            return (
              <div key={widget.id} style={style} className="relative group">
                {editMode && (
                  <>
                    {/* 标题栏 - 用于拖动 */}
                    <div 
                      className="absolute top-0 left-0 right-0 h-8 cursor-move z-20 flex items-center justify-between px-2 bg-gradient-to-b from-[#0d1a30]/90 to-transparent"
                      onMouseDown={(e) => {
                        e.stopPropagation()
                        startDrag(widget.id, e)
                      }}
                    >
                      <div className="px-2 py-1 bg-[#0d1a30]/80 backdrop-blur border border-[#1e3a5a]/50 rounded text-[11px] text-[#e0e8f0]" onDoubleClick={() => setEditingTitle(widget.id)} onMouseDown={e => e.stopPropagation()}>
                        {editingTitle === widget.id ? (
                          <input autoFocus defaultValue={widget.title} onBlur={(e) => handleTitleChange(widget.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleTitleChange(widget.id, e.currentTarget.value); if (e.key === 'Escape') setEditingTitle(null) }} className="bg-transparent border-none outline-none text-[11px] text-[#e0e8f0] w-24" />
                        ) : (widget.title || '双击编辑')}
                      </div>
                      <div className="flex items-center gap-1">
                        {isConfigurable && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); setSelectedWidgetId(widget.id); setSidebarTab('config') }} 
                            onMouseDown={e => e.stopPropagation()} 
                            className={`p-1 rounded transition-colors ${isSelected ? 'text-[#00d4ff]' : 'text-[#4a6a8a] hover:text-[#00d4ff]'}`}
                          >
                            <Sliders size={14} />
                          </button>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); handleRemoveWidget(widget.id) }} onMouseDown={e => e.stopPropagation()} className="p-1 rounded text-red-400 hover:bg-red-500/30 transition-colors">
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                    {/* 调整大小手柄 */}
                    <div 
                      onMouseDown={(e) => startResize(widget.id, e)} 
                      className="absolute bottom-0 right-0 w-6 h-6 cursor-se-resize z-20 flex items-center justify-center group/handle"
                    >
                      <div className="w-3 h-3 border-r-2 border-b-2 border-[#00d4ff] group-hover/handle:border-[#00ff88] transition-colors" />
                    </div>
                    {/* 边框 - DataEase风格 */}
                    <div className={`absolute inset-0 pointer-events-none ${isSelected ? 'border-2 border-[#00d4ff]' : 'border border-[#cccccc]/15'}`} style={{ borderRadius: '5px' }} />
                  </>
                )}
                {/* 组件内容 */}
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{
                    borderRadius: '5px',
                    padding: editMode ? 0 : '12px',
                    ...(() => {
                      if (!chartNeedsData.includes(widget.type as WidgetType) || editMode) {
                        return {}
                      }
                      const glowStyleSetting = widget.settings?.glowStyle || 'cyan'
                      return getGlowStyle(glowStyleSetting)
                    })()
                  }}
                >
                  {/* SVG边框层 */}
                  {!editMode && chartNeedsData.includes(widget.type as WidgetType) && widget.settings?.glowStyle?.startsWith('board_') && (
                    <div 
                      className="absolute inset-0 pointer-events-none z-10"
                      style={{ 
                        color: BORDER_COLORS[widget.settings?.borderColor || 'cyan'] || BORDER_COLORS.cyan
                      }}
                      dangerouslySetInnerHTML={{ 
                        __html: BORDER_SVGS[widget.settings.glowStyle] || BORDER_SVGS.board_1 
                      }}
                    />
                  )}
                  {/* 组件内容 */}
                  <div className="relative z-0 w-full h-full">
                    <WidgetComponent id={widget.id} config={{
                      id: widget.id,
                      type: widget.type,
                      title: widget.title,
                      settings: {
                        ...widget.settings,
                        // 传递全局时间范围和刷新时间戳
                        globalTimeRange,
                        customStartTime,
                      customEndTime,
                      refreshTimestamp,
                    },
                    style: widget.style
                  }} onConfigChange={(config: Partial<WidgetConfig>) => updateWidgetConfig(widget.id, config)} width={pos.w} height={pos.h} />
                  </div>
                </div>
              </div>
            )
          })}

          {widgets.length === 0 && !editMode && (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-[#0d1a30] border border-[#1e3a5a]/50 flex items-center justify-center">
                  <LayoutDashboard size={32} className="text-[#4a6a8a]" />
                </div>
                <div className="text-sm text-[#4a6a8a]">暂无组件</div>
                <div className="text-[11px] text-[#4a6a8a]/70 mt-1">请点击右上角"编辑"按钮添加组件</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Sidebar Toggle Button */}
      <div className="shrink-0 relative z-10">
        <button
          onClick={() => setSidebarExpanded(!sidebarExpanded)}
          className={`absolute right-0 top-1/2 -translate-y-1/2 w-8 h-16 flex items-center justify-center rounded-l-lg transition-all z-50 ${
            sidebarExpanded 
              ? 'bg-[#0d1a30] border border-r-0 border-[#1e3a5a]/50 text-[#4a6a8a] hover:text-[#00d4ff]' 
              : 'bg-gradient-to-b from-[#00d4ff] to-[#00ff88] text-[#0a1628] shadow-lg shadow-[#00d4ff]/30'
          }`}
        >
          {sidebarExpanded ? <ChevronRight size={18} /> : <PanelLeft size={18} />}
        </button>
      </div>

      {/* Right Sidebar - DataEase风格 */}
      <div
        className={`shrink-0 border-l backdrop-blur flex flex-col relative transition-all duration-300 ${
          sidebarExpanded ? 'w-72' : 'w-0 overflow-hidden'
        }`}
        style={{
          borderColor: 'rgba(255, 255, 255, 0.15)',
          background: `${DATAEASE_DARK_THEME.COMPONENT_BG}ee`,
        }}
      >
        {/* Tabs - DataEase风格 */}
        <div className="flex border-b shrink-0" style={{ borderColor: 'rgba(255, 255, 255, 0.15)' }}>
          <button
            onClick={() => setSidebarTab('library')}
            className={`flex-1 px-4 py-3 text-xs font-medium transition-colors ${sidebarTab === 'library' ? 'text-[#00d4ff]' : 'text-[#858383] hover:text-white'}`}
            style={sidebarTab === 'library' ? { background: 'rgba(0, 212, 255, 0.1)' } : {}}
          >
            组件库
          </button>
          <button
            onClick={() => setSidebarTab('config')}
            className={`flex-1 px-4 py-3 text-xs font-medium transition-colors ${sidebarTab === 'config' ? 'text-[#00d4ff]' : 'text-[#858383] hover:text-white'}`}
            style={sidebarTab === 'config' ? { background: 'rgba(0, 212, 255, 0.1)' } : {}}
          >
            配置 {selectedWidget ? `(${selectedWidget.title || '未命名'})` : ''}
          </button>
        </div>

          {/* Library Tab */}
          {sidebarTab === 'library' && (
            <>
              <div className="px-4 py-2 shrink-0">
                <div className="text-[10px]" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>点击添加到画布</div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {widgetCategories.map(category => (
                  <div key={category.name} className="border-b" style={{ borderColor: 'rgba(255, 255, 255, 0.1)' }}>
                    <button onClick={() => toggleCategory(category.name)} className="w-full flex items-center justify-between px-4 py-2 text-xs text-white hover:bg-[rgba(255,255,255,0.05)] transition-colors">
                      <div className="flex items-center gap-2">
                        <span>{category.icon}</span>
                        <span>{category.name}</span>
                        <span className="text-[10px]" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>({category.widgets.length})</span>
                      </div>
                      {expandedCategories.includes(category.name) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    {expandedCategories.includes(category.name) && (
                      <div className="px-2 pb-2 space-y-1">
                        {category.widgets.map(wt => (
                          <button
                            key={wt.type}
                            onClick={() => handleAddWidget(wt.type)}
                            className="w-full group flex items-center gap-2 px-3 py-2 cursor-pointer transition-all text-left"
                            style={{
                              background: 'rgba(255, 255, 255, 0.03)',
                              border: '1px solid rgba(255, 255, 255, 0.1)',
                              borderRadius: '5px'
                            }}
                          >
                            <div className="w-8 h-8 rounded flex items-center justify-center group-hover:from-[#00d4ff]/20 group-hover:to-[#00ff88]/20 transition-all shrink-0" style={{ background: 'rgba(0, 212, 255, 0.1)' }}>
                              <span className="text-base">{wt.icon}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-medium text-white group-hover:text-[#00d4ff] transition-colors">{wt.name}</div>
                              <div className="text-[9px]" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>{wt.defaultW}×{wt.defaultH}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Config Tab */}
          {sidebarTab === 'config' && (
            <div className="flex-1 overflow-y-auto">
              {selectedWidget ? (
                <WidgetConfigPanel
                  widget={selectedWidget}
                  onConfigChange={(config: Partial<WidgetConfig>) => updateWidgetConfig(selectedWidget.id, config)}
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center">
                    <Sliders size={32} style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }} className="mx-auto mb-2" />
                    <div className="text-sm" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>请选择一个组件</div>
                    <div className="text-[10px] mt-1" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR, opacity: 0.7 }}>点击组件上的配置按钮</div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="px-4 py-3 border-t bg-[rgba(255,255,255,0.02)]" style={{ borderColor: 'rgba(255, 255, 255, 0.15)' }}>
            <div className="text-[10px]" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>💡 拖动调整位置，右下角调整大小</div>
          </div>
      </div>

      {/* 自定义时间范围模态框 - DataEase风格 */}
      {showCustomTimeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="p-4 w-80"
            style={{
              background: DATAEASE_DARK_THEME.COMPONENT_BG,
              border: '1px solid rgba(255, 255, 255, 0.15)',
              borderRadius: '5px'
            }}
          >
            <div className="text-sm font-semibold text-white mb-4">自定义时间范围</div>
            <div className="space-y-3">
              <div>
                <label className="text-xs" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>开始时间</label>
                <input
                  type="datetime-local"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 text-xs text-white"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: '5px'
                  }}
                />
              </div>
              <div>
                <label className="text-xs" style={{ color: DATAEASE_DARK_THEME.SLAVE_COLOR }}>结束时间</label>
                <input
                  type="datetime-local"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 text-xs text-white"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: '5px'
                  }}
                />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => setShowCustomTimeModal(false)}
                className="flex-1 px-3 py-1.5 text-xs"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '5px',
                  color: DATAEASE_DARK_THEME.SLAVE_COLOR
                }}
              >
                取消
              </button>
              <button
                onClick={handleCustomTimeApply}
                className="flex-1 px-3 py-1.5 text-xs"
                style={{
                  background: 'linear-gradient(to right, #00d4ff, #00ff88)',
                  borderRadius: '5px',
                  color: '#030B2E'
                }}
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}