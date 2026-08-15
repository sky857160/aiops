import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Widget types - 监控组件
export type WidgetType =
  | 'host-stats'      // 主机统计
  | 'host-resource'   // 主机资源
  | 'alerts'          // 当前告警
  | 'cpu-top5'        // CPU TOP5
  | 'memory-top5'     // 内存 TOP5
  | 'line-stack'      // 堆叠监控趋势
  | 'traffic'         // 流量监控
  | 'cpu-gauge'       // CPU使用率仪表盘
  | 'memory-gauge'    // 内存使用率仪表盘
  | 'net-stack'       // 网速堆叠折线图
  | 'system-metrics'  // CPU/内存/网速组合卡片

// 需要从后端获取数据的图表组件类型
export const chartNeedsData: WidgetType[] = ['line-stack', 'net-stack', 'system-metrics']

// 公共样式 - 来自DataEase
export interface CommonStyle {
  rotate?: number
  opacity?: number
  borderActive?: boolean
  borderWidth?: number
  borderRadius?: number
  borderStyle?: 'solid' | 'dashed' | 'dotted'
  borderColor?: string
  backgroundColor?: string
  backdropFilter?: string
  color?: string  // 主色调（用于时钟、画板等组件）
  width?: number
  height?: number
}

// 媒体链接配置 - 来自DataEase
export interface VideoLinksConfig {
  videoType: 'web' | 'flv'
  poster?: string
  web?: {
    src?: string
    autoplay?: boolean
    muted?: boolean
    loop?: boolean
    preload?: 'auto' | 'metadata' | 'none'
  }
  flv?: {
    type: 'flv'
    isLive: boolean
    cors: boolean
    loop: boolean
    autoplay: boolean
    url?: string
  }
}

// 超链接配置
export interface HyperlinksConfig {
  enable?: boolean
  hyperlinks?: {
    linkType?: 'web' | 'dashboard'
    linkContent?: string
    openNewWindow?: boolean
  }
}

// 时间格式配置
export interface TimeFormatConfig {
  openMode: '0' | '1' // 0: 数字时钟, 1: 指针表盘
  showWeek: boolean
  showDate: boolean
  dateFormat: string
  timeFormat: string
}

// 图表数据配置
export interface ChartDataConfig {
  dimensionField?: string[]   // 维度字段
  quotaField?: string[]       // 指标字段
  sortField?: string          // 排序字段
  sortOrder?: 'asc' | 'desc'  // 排序方式
  limit?: number              // 数据条数限制
}

// Layout item for react-grid-layout
export interface LayoutItem {
  i: string        // widget id
  x: number        // grid x position
  y: number        // grid y position
  w: number        // width in grid units
  h: number        // height in grid units
  minW?: number    // minimum width
  minH?: number    // minimum height
  maxW?: number    // maximum width
  maxH?: number    // maximum height
  static?: boolean // if true, widget cannot be moved/resized
}

// Widget configuration
export interface WidgetConfig {
  id: string
  type: WidgetType
  title?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  propValue?: any  // 组件属性值（DataEase风格）
  style?: CommonStyle
  settings?: {
    // For topology widgets（系统组件）
    hostId?: string
    hostName?: string
    itemIds?: string[]
    itemNames?: string[]
    itemUnits?: string[]
    // 全局时间范围（运行时传递，不存储）
    globalTimeRange?: GlobalTimeRange
    customStartTime?: string
    customEndTime?: string
    refreshTimestamp?: number  // 刷新时间戳（运行时传递）
    topologyId?: string
    topologyName?: string
    autoScroll?: boolean
    severity?: string[]
    // DataEase风格组件配置
    videoLinks?: VideoLinksConfig
    hyperlinks?: HyperlinksConfig
    formatInfo?: TimeFormatConfig
    frameLinks?: {
      src?: string
      frameName?: string
    }
    // 图片配置
    url?: string
    flip?: {
      horizontal: boolean
      vertical: boolean
    }
    // 装饰配置
    color0?: string
    color1?: string
    color2?: string
    dur?: number
    reverse?: boolean
    // 文本配置
    fontSize?: number
    fontWeight?: 'normal' | 'bold'
    fontStyle?: 'normal' | 'italic'
    fontColor?: string
    textAlign?: 'left' | 'center' | 'right'
    // 图表数据配置
    chartData?: ChartDataConfig
    // 图表样式配置
    colorScheme?: string[]  // 颜色方案
    showLegend?: boolean    // 显示图例
    showLabel?: boolean     // 显示标签
    showAxis?: boolean      // 显示坐标轴
    smooth?: boolean        // 平滑曲线
    areaStyle?: boolean     // 面积样式
    // 图表标题配置
    chartTitle?: string     // 图表标题
    showTitle?: boolean     // 显示标题
    // 边框样式配置
    glowStyle?: string      // 发光样式 (cyan/green/purple/orange/white/board_1-9)
    borderColor?: string    // SVG边框颜色
    // 主机资源组件配置
    selectedWidgetConfigIds?: string[]   // 选中的主机配置ID列表
    selectedWidgetConfigNames?: string[] // 选中的主机配置名称列表
    rowsPerPage?: number    // 每页行数
    scrollSpeed?: number    // 滚动速度（秒）
    // 颜色配置
    color?: string
    // 流量监控配置
    uploadItemId?: string   // 上传监控项ID
    downloadItemId?: string // 下载监控项ID
    uploadUnit?: string     // 上传监控项单位
    downloadUnit?: string   // 下载监控项单位
    // 系统资源组合卡片配置
    cpuItemId?: string
    cpuItemName?: string
    memoryItemId?: string
    memoryItemName?: string
    // uploadItemId/downloadItemId/uploadUnit/downloadUnit 复用流量监控配置字段
    // 以下旧字段名仅做兼容，新配置请使用 uploadUnit/downloadUnit
    uploadItemUnit?: string
    downloadItemUnit?: string
  }
}

// Component category for UI grouping
export interface WidgetCategory {
  name: string
  icon: string
  widgets: { type: WidgetType; name: string; icon: string; defaultW: number; defaultH: number }[]
}

// Widget categories for component library - 基于DataEase完整图表类型
export const widgetCategories: WidgetCategory[] = [
  {
    name: '监控组件',
    icon: '📊',
    widgets: [
      { type: 'host-stats', name: '主机统计', icon: '📊', defaultW: 6, defaultH: 2 },
      { type: 'host-resource', name: '主机资源', icon: '🖥️', defaultW: 6, defaultH: 4 },
      { type: 'alerts', name: '当前告警', icon: '🔔', defaultW: 6, defaultH: 4 },
      { type: 'cpu-top5', name: 'CPU TOP5', icon: '📈', defaultW: 3, defaultH: 3 },
      { type: 'memory-top5', name: '内存 TOP5', icon: '📈', defaultW: 3, defaultH: 3 },
      { type: 'cpu-gauge', name: 'CPU 仪表盘', icon: '🎚️', defaultW: 3, defaultH: 3 },
      { type: 'memory-gauge', name: '内存 仪表盘', icon: '🎚️', defaultW: 3, defaultH: 3 },
      { type: 'line-stack', name: '堆叠监控趋势', icon: '📈', defaultW: 6, defaultH: 4 },
      { type: 'net-stack', name: '网速堆叠趋势', icon: '📡', defaultW: 6, defaultH: 4 },
      { type: 'system-metrics', name: '系统资源监控', icon: '🖥️', defaultW: 6, defaultH: 4 },
      { type: 'traffic', name: '流量监控', icon: '📡', defaultW: 3, defaultH: 2 },
    ]
  },
]

// 全局时间范围类型
export type GlobalTimeRange = '5m' | '15m' | '30m' | '1h' | '3h' | '6h' | '12h' | '1d' | 'custom'
// 自动刷新间隔类型
export type AutoRefreshInterval = '30s' | '1m' | 'off'

// Dashboard state
interface DashboardState {
  editMode: boolean
  layouts: LayoutItem[]
  widgets: WidgetConfig[]
  globalTimeRange: GlobalTimeRange
  customStartTime?: string
  customEndTime?: string
  autoRefreshInterval: AutoRefreshInterval
  refreshTimestamp: number  // 刷新时间戳，用于触发组件刷新
  setEditMode: (edit: boolean) => void
  setLayouts: (layouts: LayoutItem[]) => void
  setWidgets: (widgets: WidgetConfig[]) => void
  addWidget: (widget: WidgetConfig, layout: LayoutItem) => void
  removeWidget: (id: string) => void
  updateWidgetConfig: (id: string, config: Partial<WidgetConfig>) => void
  resetToDefault: () => void
  setGlobalTimeRange: (range: GlobalTimeRange, startTime?: string, endTime?: string) => void
  setAutoRefreshInterval: (interval: AutoRefreshInterval) => void
  triggerRefresh: () => void  // 手动触发刷新
}

// Default layout configuration
const defaultWidgets: WidgetConfig[] = [
  { id: 'widget-1', type: 'host-stats', title: '主机统计' },
  { id: 'widget-2', type: 'host-resource', title: '主机资源', settings: { autoScroll: true } },
  { id: 'widget-3', type: 'alerts', title: '当前告警' },
  { id: 'widget-4', type: 'cpu-top5', title: 'CPU TOP5' },
  { id: 'widget-5', type: 'memory-top5', title: '内存 TOP5' },
]

const defaultLayouts: LayoutItem[] = [
  { i: 'widget-1', x: 0, y: 0, w: 6, h: 2, minW: 2, minH: 1 },
  { i: 'widget-2', x: 0, y: 2, w: 6, h: 4, minW: 3, minH: 2 },
  { i: 'widget-3', x: 6, y: 2, w: 6, h: 4, minW: 3, minH: 2 },
  { i: 'widget-4', x: 6, y: 6, w: 3, h: 3, minW: 2, minH: 2 },
  { i: 'widget-5', x: 9, y: 6, w: 3, h: 3, minW: 2, minH: 2 },
]

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      editMode: false,
      layouts: defaultLayouts,
      widgets: defaultWidgets,
      globalTimeRange: '1h',
      customStartTime: undefined,
      customEndTime: undefined,
      autoRefreshInterval: '1m',
      refreshTimestamp: Date.now(),
      setEditMode: (edit) => set({ editMode: edit }),
      setLayouts: (layouts) => set({ layouts }),
      setWidgets: (widgets) => set({ widgets }),
      addWidget: (widget, layout) => set((state) => ({
        widgets: [...state.widgets, widget],
        layouts: [...state.layouts, layout],
      })),
      removeWidget: (id) => set((state) => ({
        widgets: state.widgets.filter(w => w.id !== id),
        layouts: state.layouts.filter(l => l.i !== id),
      })),
      updateWidgetConfig: (id, config) => set((state) => {
        console.log('[DashboardStore] updateWidgetConfig called:', { id, config, currentWidgets: state.widgets.map(w => ({ id: w.id, settings: w.settings })) })
        return {
          widgets: state.widgets.map(w => w.id === id ? { ...w, ...config, settings: { ...w.settings, ...config.settings } } : w),
        }
      }),
      resetToDefault: () => set({ widgets: defaultWidgets, layouts: defaultLayouts }),
      setGlobalTimeRange: (range, startTime, endTime) => set({ globalTimeRange: range, customStartTime: startTime, customEndTime: endTime, refreshTimestamp: Date.now() }),
      setAutoRefreshInterval: (interval) => set({ autoRefreshInterval: interval }),
      triggerRefresh: () => set({ refreshTimestamp: Date.now() }),
    }),
    {
      name: 'monitor-dashboard-storage',
      version: 3,
      partialize: (state) => ({
        widgets: state.widgets,
        layouts: state.layouts,
        globalTimeRange: state.globalTimeRange,
        customStartTime: state.customStartTime,
        customEndTime: state.customEndTime,
        autoRefreshInterval: state.autoRefreshInterval,
        // refreshTimestamp 不持久化，每次加载都重新初始化
      }),
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as Partial<DashboardState> | undefined
        console.log('[DashboardStore] migrate called:', { version, persistedStateWidgets: state?.widgets?.map(w => ({ id: w.id, settings: w.settings })) })
        if (version !== 3) {
          console.log('[DashboardStore] version mismatch, returning default')
          return { widgets: defaultWidgets, layouts: defaultLayouts, globalTimeRange: '1h', autoRefreshInterval: '1m' }
        }
        console.log('[DashboardStore] version match, returning persistedState')
        return state
      },
    }
  )
)