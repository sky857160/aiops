import { useState, useEffect, useCallback, useMemo } from 'react'
import { GridLayout, useContainerWidth, verticalCompactor } from 'react-grid-layout'
import {
  Pencil, Check, X, RefreshCw, Settings, Plus, Trash2,
  Activity, Bell, Cpu, HardDrive, PieChart as PieIcon,
  Server, Search, Maximize2, Minimize2, ChevronLeft, ChevronRight, Clock, Wifi
} from 'lucide-react'
import HostStatsWidget from './widgets/HostStatsWidget'
import HostResourceWidget from './widgets/HostResourceWidget'
import CpuTop5Widget from './widgets/CpuTop5Widget'
import MemoryTop5Widget from './widgets/MemoryTop5Widget'
import AlertWidget from './widgets/AlertWidget'
import EChartsWidget from './widgets/EChartsWidget'
import TrafficWidget from './widgets/TrafficWidget'
import GaugeWidget from './widgets/GaugeWidget'
import SystemMetricsWidget from './widgets/SystemMetricsWidget'
import type { WidgetConfig as DashboardWidgetConfig, GlobalTimeRange } from '@/stores/dashboardStore'

import 'react-grid-layout/css/styles.css'

// ============== 类型定义 ==============
type ZabbixWidgetType =
  | 'host-stats' | 'host-resource' | 'alerts'
  | 'cpu-top5' | 'memory-top5' | 'line-stack'
  | 'traffic' | 'cpu-gauge' | 'system-metrics'

interface ZabbixWidget {
  id: string
  type: ZabbixWidgetType
  title: string
  glowColor?: 'cyan' | 'green' | 'purple' | 'orange' | 'white' | 'red'
  settings?: {
    // 堆叠折线图配置
    hostId?: string
    hostName?: string
    itemIds?: string[]
    itemNames?: string[]
    itemUnits?: string[]
    globalTimeRange?: GlobalTimeRange
    chartTitle?: string
    showTitle?: boolean
    showLegend?: boolean
    smooth?: boolean
    colorScheme?: string[]
    // 主机资源配置
    selectedWidgetConfigIds?: string[]
    selectedWidgetConfigNames?: string[]
    scrollSpeed?: number
    // 告警配置
    autoScroll?: boolean
    // 流量监控配置
    uploadItemId?: string
    downloadItemId?: string
    uploadUnit?: string
    downloadUnit?: string
    // 系统资源组合卡片配置
    cpuItemId?: string
    cpuItemName?: string
    memoryItemId?: string
    memoryItemName?: string
    // uploadItemId/downloadItemId/uploadUnit/downloadUnit 复用流量监控配置字段
    // 以下旧字段名仅做兼容
    uploadItemUnit?: string
    downloadItemUnit?: string
  }
}

interface ZabbixLayoutItem {
  i: string
  x: number
  y: number
  w: number
  h: number
  minW?: number
  minH?: number
  maxW?: number
}

interface ZabbixScreenState {
  title: string
  widgets: ZabbixWidget[]
  layouts: ZabbixLayoutItem[]
}

// ============== 常量 ==============
const STORAGE_KEY = 'zabbix-visual-screen-storage-v1'

// 深空深蓝科技风配色
const COLORS = {
  BG_DEEP: '#030B2E',     // 深空背景
  BG_COMPONENT: '#0a1640', // 组件背景
  CYAN: '#00d4ff',        // 青色霓虹
  GREEN: '#00ff88',       // 绿色霓虹
  ORANGE: '#ff9f43',      // 橙色霓虹
  RED: '#ff6b6b',          // 红色霓虹
  PURPLE: '#a55eea',      // 紫色霓虹
}

// 发光边框样式
function getGlowStyle(color?: string): React.CSSProperties {
  const c = color || 'cyan'
  switch (c) {
    case 'red':
      return {
        boxShadow: '0 0 24px rgba(255, 107, 107, 0.35), inset 0 0 24px rgba(255, 107, 107, 0.06)',
        border: '1px solid rgba(255, 107, 107, 0.45)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
    case 'green':
      return {
        boxShadow: '0 0 24px rgba(0, 255, 136, 0.35), inset 0 0 24px rgba(0, 255, 136, 0.06)',
        border: '1px solid rgba(0, 255, 136, 0.45)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
    case 'purple':
      return {
        boxShadow: '0 0 24px rgba(165, 94, 234, 0.35), inset 0 0 24px rgba(165, 94, 234, 0.06)',
        border: '1px solid rgba(165, 94, 234, 0.45)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
    case 'orange':
      return {
        boxShadow: '0 0 24px rgba(255, 159, 67, 0.35), inset 0 0 24px rgba(255, 159, 67, 0.06)',
        border: '1px solid rgba(255, 159, 67, 0.45)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
    case 'white':
      return {
        boxShadow: '0 0 24px rgba(255, 255, 255, 0.25), inset 0 0 24px rgba(255, 255, 255, 0.04)',
        border: '1px solid rgba(255, 255, 255, 0.35)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
    case 'cyan':
    default:
      return {
        boxShadow: '0 0 24px rgba(0, 212, 255, 0.4), inset 0 0 24px rgba(0, 212, 255, 0.06)',
        border: '1px solid rgba(0, 212, 255, 0.5)',
        background: 'linear-gradient(135deg, rgba(19, 28, 66, 0.7) 0%, rgba(10, 22, 64, 0.85) 100%)',
      }
  }
}

// 默认 widgets 配置
const defaultWidgets: ZabbixWidget[] = [
  {
    id: 'zw-1', type: 'host-stats', title: '主机统计',
    glowColor: 'cyan',
  },
  {
    id: 'zw-2', type: 'host-resource', title: '主机资源',
    glowColor: 'green',
    settings: { scrollSpeed: 5, selectedWidgetConfigIds: [] },
  },
  {
    id: 'zw-3', type: 'cpu-top5', title: 'CPU TOP5',
    glowColor: 'cyan',
  },
  {
    id: 'zw-4', type: 'memory-top5', title: '内存 TOP5',
    glowColor: 'orange',
  },
  {
    id: 'zw-5', type: 'alerts', title: '当前告警',
    glowColor: 'red',
    settings: { autoScroll: true, scrollSpeed: 5 },
  },
  {
    id: 'zw-6', type: 'line-stack', title: '堆叠监控趋势',
    glowColor: 'purple',
    settings: {
      globalTimeRange: '1h', showLegend: true, smooth: true,
      chartTitle: '', showTitle: false,
      colorScheme: ['#00d4ff', '#00ff88', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81'],
    },
  },
  {
    id: 'zw-7', type: 'system-metrics', title: '系统资源监控',
    glowColor: 'cyan',
    settings: {
      globalTimeRange: '1h',
      colorScheme: ['#00ff88', '#00d4ff', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81'],
    },
  },
]

const defaultLayouts: ZabbixLayoutItem[] = [
  { i: 'zw-1', x: 0, y: 0, w: 3, h: 6, minW: 3, maxW: 6, minH: 4 },
  { i: 'zw-2', x: 3, y: 0, w: 6, h: 6, minW: 4, minH: 4 },
  { i: 'zw-3', x: 9, y: 0, w: 3, h: 6, minW: 3, maxW: 6, minH: 4 },
  { i: 'zw-6', x: 0, y: 6, w: 6, h: 9, minW: 4, maxW: 12, minH: 4 },
  { i: 'zw-5', x: 6, y: 6, w: 3, h: 6, minW: 3, minH: 4 },
  { i: 'zw-4', x: 9, y: 6, w: 3, h: 6, minW: 3, maxW: 6, minH: 4 },
  { i: 'zw-7', x: 0, y: 15, w: 9, h: 9, minW: 5, maxW: 12, minH: 5 },
]

const defaultState: ZabbixScreenState = {
  title: 'Zabbix可视化大屏',
  widgets: defaultWidgets,
  layouts: defaultLayouts,
}

// ============== 持久化工具 ==============
function loadState(): ZabbixScreenState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw)
    return normalizeState(parsed)
  } catch {
    return defaultState
  }
}

const REMOVED_WIDGET_TYPES = new Set(['memory-gauge', 'net-stack'])

function normalizeState(parsed: unknown): ZabbixScreenState {
  if (typeof parsed !== 'object' || parsed === null) return defaultState
  const p = parsed as Record<string, unknown>
  const widgets = (Array.isArray(p.widgets) ? p.widgets : defaultState.widgets) as ZabbixWidget[]
  const filteredWidgets = widgets.filter(w => !REMOVED_WIDGET_TYPES.has(w.type))
  const keptIds = new Set(filteredWidgets.map(w => w.id))
  return {
    title: typeof p.title === 'string' && p.title ? p.title : defaultState.title,
    widgets: filteredWidgets.length > 0 ? filteredWidgets : defaultState.widgets,
    layouts: (Array.isArray(p.layouts) ? p.layouts : defaultState.layouts)
      .filter((l: ZabbixLayoutItem) => keptIds.has(l.i)) as ZabbixLayoutItem[],
  }
}

function saveState(state: ZabbixScreenState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch (e) {
    console.error('Failed to save zabbix screen state:', e)
  }
}

async function fetchServerState(): Promise<ZabbixScreenState | null> {
  try {
    const res = await fetch('/api/host-config/zabbix-screen')
    const d = await res.json()
    if (d.success && d.data) {
      return normalizeState(d.data)
    }
    return null
  } catch (e) {
    console.error('Failed to fetch zabbix screen state:', e)
    return null
  }
}

async function saveServerState(state: ZabbixScreenState) {
  try {
    await fetch('/api/host-config/zabbix-screen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    })
  } catch (e) {
    console.error('Failed to save zabbix screen state to server:', e)
  }
}

// ============== 配置弹窗 ==============
function WidgetSettingsModal({
  widget, onClose, onSave
}: {
  widget: ZabbixWidget
  onClose: () => void
  onSave: (w: ZabbixWidget) => void
}) {
  const [draft, setDraft] = useState<ZabbixWidget>({ ...widget })
  const [hosts, setHosts] = useState<{ hostid: string; name: string }[]>([])
  const [items, setItems] = useState<{ itemid: string; name: string; key_: string; units: string; status: string }[]>([])
  const [hostWidgetConfigs, setHostWidgetConfigs] = useState<{ id: string; name: string; hostIds: string[] }[]>([])
  const [hostSearch, setHostSearch] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [loadingHosts, setLoadingHosts] = useState(false)
  const [loadingItems, setLoadingItems] = useState(false)

  // 加载主机列表
  useEffect(() => {
    const needsHost = ['line-stack', 'traffic', 'cpu-gauge', 'system-metrics'].includes(draft.type)
    if (!needsHost) return
    setLoadingHosts(true)
    fetch('/api/hosts')
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setHosts((d.data || []).map((h: { hostid: string | number; name: string }) => ({ hostid: String(h.hostid), name: h.name })))
        }
      })
      .catch(e => console.error('Failed to fetch hosts:', e))
      .finally(() => setLoadingHosts(false))
  }, [draft.type])

  // 加载主机配置列表
  useEffect(() => {
    if (draft.type !== 'host-resource') return
    fetch('/api/host-config/widgets')
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setHostWidgetConfigs((d.data || []).map((c: { id: string; name: string; hostIds?: string[] }) => ({
            id: c.id, name: c.name, hostIds: c.hostIds || []
          })))
        }
      })
      .catch(e => console.error('Failed to fetch host widget configs:', e))
  }, [draft.type])

  // 加载监控项
  useEffect(() => {
    const needsItems = ['line-stack', 'traffic', 'cpu-gauge', 'system-metrics'].includes(draft.type)
    if (!needsItems || !draft.settings?.hostId) {
      setItems([])
      return
    }
    setLoadingItems(true)
    fetch(`/api/hosts/${draft.settings.hostId}/items`)
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setItems((d.data || []).map((i: { itemid: string; name: string; key_: string; units?: string; status: string }) => ({
            itemid: i.itemid, name: i.name, key_: i.key_, units: i.units || '', status: i.status
          })))
        }
      })
      .catch(e => console.error('Failed to fetch items:', e))
      .finally(() => setLoadingItems(false))
  }, [draft.type, draft.settings?.hostId])

  const filteredHosts = hosts.filter(h =>
    !hostSearch.trim() || h.name.toLowerCase().includes(hostSearch.trim().toLowerCase())
  )

  const filteredItems = items.filter(i => {
    if (i.status !== '已启用') return false
    if (!itemSearch.trim()) return true
    return i.name.toLowerCase().includes(itemSearch.trim().toLowerCase()) ||
      i.key_.toLowerCase().includes(itemSearch.trim().toLowerCase())
  })

  const toggleItem = (itemid: string, name: string, units: string) => {
    const cur = draft.settings?.itemIds || []
    const curNames = draft.settings?.itemNames || []
    const curUnits = draft.settings?.itemUnits || []
    if (cur.includes(itemid)) {
      setDraft({
        ...draft,
        settings: {
          ...draft.settings,
          itemIds: cur.filter(id => id !== itemid),
          itemNames: curNames.filter((_, i) => cur[i] !== itemid),
          itemUnits: curUnits.filter((_, i) => cur[i] !== itemid),
        }
      })
    } else {
      setDraft({
        ...draft,
        settings: {
          ...draft.settings,
          itemIds: [...cur, itemid],
          itemNames: [...curNames, name],
          itemUnits: [...curUnits, units],
        }
      })
    }
  }

  const setCpuItem = (itemid: string, name: string) => {
    setDraft({
      ...draft,
      settings: { ...draft.settings, cpuItemId: itemid, cpuItemName: name }
    })
  }

  const setMemoryItem = (itemid: string, name: string) => {
    setDraft({
      ...draft,
      settings: { ...draft.settings, memoryItemId: itemid, memoryItemName: name }
    })
  }

  const setUploadItem = (itemid: string, _name: string, unit: string) => {
    setDraft({
      ...draft,
      settings: { ...draft.settings, uploadItemId: itemid, uploadUnit: unit }
    })
  }

  const setDownloadItem = (itemid: string, _name: string, unit: string) => {
    setDraft({
      ...draft,
      settings: { ...draft.settings, downloadItemId: itemid, downloadUnit: unit }
    })
  }

  const toggleHostConfig = (cfgId: string, cfgName: string) => {
    const cur = draft.settings?.selectedWidgetConfigIds || []
    const curNames = draft.settings?.selectedWidgetConfigNames || []
    if (cur.includes(cfgId)) {
      const idx = cur.indexOf(cfgId)
      setDraft({
        ...draft,
        settings: {
          ...draft.settings,
          selectedWidgetConfigIds: cur.filter(id => id !== cfgId),
          selectedWidgetConfigNames: curNames.filter((_, i) => i !== idx),
        }
      })
    } else {
      setDraft({
        ...draft,
        settings: {
          ...draft.settings,
          selectedWidgetConfigIds: [...cur, cfgId],
          selectedWidgetConfigNames: [...curNames, cfgName],
        }
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-[#0a0f1a] border border-[#00d4ff]/40 rounded-xl shadow-2xl w-[720px] max-h-[88vh] flex flex-col"
        style={{ boxShadow: '0 0 40px rgba(0, 212, 255, 0.3)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#1e3a5a]/60">
          <div className="flex items-center gap-2">
            <Settings size={16} className="text-[#00d4ff]" />
            <span className="text-sm font-semibold text-white">配置 - {draft.title}</span>
          </div>
          <button onClick={onClose} className="text-[#4a6a8a] hover:text-[#ff6b6b] transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* 标题 */}
          <div>
            <label className="block text-xs text-[#8899aa] mb-1">卡片标题</label>
            <input
              type="text"
              value={draft.title}
              onChange={e => setDraft({ ...draft, title: e.target.value })}
              className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
            />
          </div>

          {/* 发光颜色 */}
          <div>
            <label className="block text-xs text-[#8899aa] mb-2">发光边框颜色</label>
            <div className="flex gap-2">
              {(['cyan', 'green', 'purple', 'orange', 'white'] as const).map(c => (
                <button
                  key={c}
                  onClick={() => setDraft({ ...draft, glowColor: c })}
                  className={`px-3 py-1.5 rounded-lg text-xs transition-all ${
                    (draft.glowColor || 'cyan') === c
                      ? 'border-2 bg-white/5'
                      : 'border border-transparent bg-[#0d1421] text-[#8899aa]'
                  }`}
                  style={(draft.glowColor || 'cyan') === c ? {
                    borderColor: c === 'cyan' ? '#00d4ff' : c === 'green' ? '#00ff88' : c === 'purple' ? '#a55eea' : c === 'orange' ? '#ff9f43' : '#ffffff',
                    color: c === 'cyan' ? '#00d4ff' : c === 'green' ? '#00ff88' : c === 'purple' ? '#a55eea' : c === 'orange' ? '#ff9f43' : '#ffffff',
                  } : undefined}
                >
                  {c === 'cyan' ? '青色' : c === 'green' ? '绿色' : c === 'purple' ? '紫色' : c === 'orange' ? '橙色' : '白色'}
                </button>
              ))}
            </div>
          </div>

          {/* 堆叠折线图配置 */}
          {draft.type === 'line-stack' && (
            <>
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">时间范围</label>
                <select
                  value={draft.settings?.globalTimeRange || '1h'}
                  onChange={e => setDraft({
                    ...draft,
                    settings: { ...draft.settings, globalTimeRange: e.target.value as GlobalTimeRange }
                  })}
                  className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                >
                  <option value="5m">最近5分钟</option>
                  <option value="15m">最近15分钟</option>
                  <option value="30m">最近30分钟</option>
                  <option value="1h">最近1小时</option>
                  <option value="3h">最近3小时</option>
                  <option value="6h">最近6小时</option>
                  <option value="12h">最近12小时</option>
                  <option value="1d">最近1天</option>
                </select>
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-[#8899aa]">
                  <input
                    type="checkbox"
                    checked={draft.settings?.showLegend ?? true}
                    onChange={e => setDraft({ ...draft, settings: { ...draft.settings, showLegend: e.target.checked } })}
                    className="accent-[#00d4ff]"
                  />
                  显示图例
                </label>
                <label className="flex items-center gap-2 text-xs text-[#8899aa]">
                  <input
                    type="checkbox"
                    checked={draft.settings?.smooth ?? true}
                    onChange={e => setDraft({ ...draft, settings: { ...draft.settings, smooth: e.target.checked } })}
                    className="accent-[#00d4ff]"
                  />
                  平滑曲线
                </label>
              </div>

              {/* 主机选择 */}
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">选择主机</label>
                <div className="relative">
                  <input
                    type="text"
                    value={hostSearch}
                    onChange={e => setHostSearch(e.target.value)}
                    placeholder="搜索主机..."
                    className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                </div>
                <div className="mt-2 max-h-[140px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                  {loadingHosts ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                  ) : filteredHosts.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配主机</div>
                  ) : (
                    filteredHosts.slice(0, 60).map(h => (
                      <button
                        key={h.hostid}
                        onClick={() => setDraft({
                          ...draft,
                          settings: {
                            ...draft.settings,
                            hostId: h.hostid,
                            hostName: h.name,
                            itemIds: [], itemNames: [], itemUnits: [],
                          }
                        })}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                          draft.settings?.hostId === h.hostid
                            ? 'bg-[#00d4ff]/10 text-[#00d4ff]'
                            : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                        }`}
                      >
                        {h.name}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* 监控项多选 */}
              {draft.settings?.hostId && (
                <div>
                  <label className="block text-xs text-[#8899aa] mb-1">
                    选择监控项（可多选，堆叠显示） - 已选 {draft.settings?.itemIds?.length || 0} 项
                  </label>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={e => setItemSearch(e.target.value)}
                      placeholder="搜索监控项..."
                      className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                    />
                    <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                  </div>
                  <div className="max-h-[200px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                    {loadingItems ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                    ) : filteredItems.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                    ) : (
                      filteredItems.slice(0, 100).map(item => {
                        const selected = draft.settings?.itemIds?.includes(item.itemid)
                        return (
                          <button
                            key={item.itemid}
                            onClick={() => toggleItem(item.itemid, item.name, item.units)}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                              selected ? 'bg-[#00d4ff]/10 text-[#00d4ff]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                            }`}
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 仪表盘配置 */}
          {draft.type === 'cpu-gauge' && (
            <>
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">时间范围</label>
                <select
                  value={draft.settings?.globalTimeRange || '1h'}
                  onChange={e => setDraft({
                    ...draft,
                    settings: { ...draft.settings, globalTimeRange: e.target.value as GlobalTimeRange }
                  })}
                  className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                >
                  <option value="5m">最近5分钟</option>
                  <option value="15m">最近15分钟</option>
                  <option value="30m">最近30分钟</option>
                  <option value="1h">最近1小时</option>
                  <option value="3h">最近3小时</option>
                  <option value="6h">最近6小时</option>
                  <option value="12h">最近12小时</option>
                  <option value="1d">最近1天</option>
                </select>
              </div>

              {/* 主机选择 */}
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">选择主机</label>
                <div className="relative">
                  <input
                    type="text"
                    value={hostSearch}
                    onChange={e => setHostSearch(e.target.value)}
                    placeholder="搜索主机..."
                    className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                </div>
                <div className="mt-2 max-h-[140px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                  {loadingHosts ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                  ) : filteredHosts.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配主机</div>
                  ) : (
                    filteredHosts.slice(0, 60).map(h => (
                      <button
                        key={h.hostid}
                        onClick={() => setDraft({
                          ...draft,
                          settings: {
                            ...draft.settings,
                            hostId: h.hostid,
                            hostName: h.name,
                            itemIds: [], itemNames: [], itemUnits: [],
                          }
                        })}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                          draft.settings?.hostId === h.hostid
                            ? 'bg-[#00d4ff]/10 text-[#00d4ff]'
                            : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                        }`}
                      >
                        {h.name}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* 监控项单选 */}
              {draft.settings?.hostId && (
                <div>
                  <label className="block text-xs text-[#8899aa] mb-1">
                    选择监控项（单选）
                  </label>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={e => setItemSearch(e.target.value)}
                      placeholder="搜索监控项..."
                      className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                    />
                    <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                  </div>
                  <div className="max-h-[200px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                    {loadingItems ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                    ) : filteredItems.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                    ) : (
                      filteredItems.slice(0, 100).map(item => {
                        const selected = draft.settings?.itemIds?.[0] === item.itemid
                        return (
                          <button
                            key={item.itemid}
                            onClick={() => setDraft({
                              ...draft,
                              settings: {
                                ...draft.settings,
                                itemIds: [item.itemid],
                                itemNames: [item.name],
                                itemUnits: [item.units],
                              }
                            })}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                              selected ? 'bg-[#00d4ff]/10 text-[#00d4ff]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                            }`}
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 系统资源组合卡片配置 */}
          {draft.type === 'system-metrics' && (
            <>
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">时间范围</label>
                <select
                  value={draft.settings?.globalTimeRange || '1h'}
                  onChange={e => setDraft({
                    ...draft,
                    settings: { ...draft.settings, globalTimeRange: e.target.value as GlobalTimeRange }
                  })}
                  className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                >
                  <option value="5m">最近5分钟</option>
                  <option value="15m">最近15分钟</option>
                  <option value="30m">最近30分钟</option>
                  <option value="1h">最近1小时</option>
                  <option value="3h">最近3小时</option>
                  <option value="6h">最近6小时</option>
                  <option value="12h">最近12小时</option>
                  <option value="1d">最近1天</option>
                </select>
              </div>

              {/* 主机选择 */}
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">选择主机</label>
                <div className="relative">
                  <input
                    type="text"
                    value={hostSearch}
                    onChange={e => setHostSearch(e.target.value)}
                    placeholder="搜索主机..."
                    className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                </div>
                <div className="mt-2 max-h-[120px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                  {loadingHosts ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                  ) : filteredHosts.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配主机</div>
                  ) : (
                    filteredHosts.slice(0, 60).map(h => (
                      <button
                        key={h.hostid}
                        onClick={() => setDraft({
                          ...draft,
                          settings: {
                            ...draft.settings,
                            hostId: h.hostid,
                            hostName: h.name,
                            cpuItemId: '', cpuItemName: '',
                            memoryItemId: '', memoryItemName: '',
                            uploadItemId: '', uploadUnit: '',
                            downloadItemId: '', downloadUnit: '',
                          }
                        })}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                          draft.settings?.hostId === h.hostid
                            ? 'bg-[#00d4ff]/10 text-[#00d4ff]'
                            : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                        }`}
                      >
                        {h.name}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {draft.settings?.hostId && (
                <>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={e => setItemSearch(e.target.value)}
                      placeholder="搜索监控项..."
                      className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                    />
                    <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                  </div>

                  {/* CPU 监控项 */}
                  <div>
                    <label className="block text-xs text-[#8899aa] mb-1">CPU 监控项</label>
                    <div className="max-h-[120px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                      {loadingItems ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                      ) : filteredItems.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                      ) : (
                        filteredItems.slice(0, 100).map(item => {
                          const selected = draft.settings?.cpuItemId === item.itemid
                          return (
                            <button
                              key={`cpu-${item.itemid}`}
                              onClick={() => setCpuItem(item.itemid, item.name)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                                selected ? 'bg-[#00d4ff]/10 text-[#00d4ff]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                              }`}
                            >
                              <span className="truncate">{item.name}</span>
                              <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>

                  {/* 内存 监控项 */}
                  <div>
                    <label className="block text-xs text-[#8899aa] mb-1">内存 监控项</label>
                    <div className="max-h-[120px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                      {loadingItems ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                      ) : filteredItems.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                      ) : (
                        filteredItems.slice(0, 100).map(item => {
                          const selected = draft.settings?.memoryItemId === item.itemid
                          return (
                            <button
                              key={`mem-${item.itemid}`}
                              onClick={() => setMemoryItem(item.itemid, item.name)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                                selected ? 'bg-[#a55eea]/10 text-[#a55eea]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                              }`}
                            >
                              <span className="truncate">{item.name}</span>
                              <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>

                  {/* 上行 监控项 */}
                  <div>
                    <label className="block text-xs text-[#8899aa] mb-1">上行监控项</label>
                    <div className="max-h-[120px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                      {loadingItems ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                      ) : filteredItems.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                      ) : (
                        filteredItems.slice(0, 100).map(item => {
                          const selected = draft.settings?.uploadItemId === item.itemid
                          return (
                            <button
                              key={`up-${item.itemid}`}
                              onClick={() => setUploadItem(item.itemid, item.name, item.units)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                                selected ? 'bg-[#00ff88]/10 text-[#00ff88]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                              }`}
                            >
                              <span className="truncate">{item.name}</span>
                              <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>

                  {/* 下行 监控项 */}
                  <div>
                    <label className="block text-xs text-[#8899aa] mb-1">下行监控项</label>
                    <div className="max-h-[120px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                      {loadingItems ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                      ) : filteredItems.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                      ) : (
                        filteredItems.slice(0, 100).map(item => {
                          const selected = draft.settings?.downloadItemId === item.itemid
                          return (
                            <button
                              key={`down-${item.itemid}`}
                              onClick={() => setDownloadItem(item.itemid, item.name, item.units)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                                selected ? 'bg-[#00d4ff]/10 text-[#00d4ff]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                              }`}
                            >
                              <span className="truncate">{item.name}</span>
                              <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* 流量监控配置 */}
          {draft.type === 'traffic' && (
            <>
              {/* 主机选择 */}
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">选择主机</label>
                <div className="relative">
                  <input
                    type="text"
                    value={hostSearch}
                    onChange={e => setHostSearch(e.target.value)}
                    placeholder="搜索主机..."
                    className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                  />
                  <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                </div>
                <div className="mt-2 max-h-[140px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                  {loadingHosts ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                  ) : filteredHosts.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配主机</div>
                  ) : (
                    filteredHosts.slice(0, 60).map(h => (
                      <button
                        key={h.hostid}
                        onClick={() => setDraft({
                          ...draft,
                          settings: {
                            ...draft.settings,
                            hostId: h.hostid,
                            hostName: h.name,
                            uploadItemId: '', downloadItemId: '',
                            uploadUnit: '', downloadUnit: '',
                          }
                        })}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                          draft.settings?.hostId === h.hostid
                            ? 'bg-[#00d4ff]/10 text-[#00d4ff]'
                            : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                        }`}
                      >
                        {h.name}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* 上传监控项选择 */}
              {draft.settings?.hostId && (
                <div>
                  <label className="block text-xs text-[#00ff88] mb-1">↑ 选择上传监控项（出站流量）</label>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={e => setItemSearch(e.target.value)}
                      placeholder="搜索上传监控项..."
                      className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00ff88]"
                    />
                    <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                  </div>
                  <div className="max-h-[150px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                    {loadingItems ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                    ) : filteredItems.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                    ) : (
                      filteredItems.slice(0, 100).map(item => {
                        const selected = draft.settings?.uploadItemId === item.itemid
                        return (
                          <button
                            key={item.itemid}
                            onClick={() => setDraft({
                              ...draft,
                              settings: {
                                ...draft.settings,
                                uploadItemId: selected ? '' : item.itemid,
                                uploadUnit: selected ? '' : item.units,
                              }
                            })}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                              selected ? 'bg-[#00ff88]/10 text-[#00ff88]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                            }`}
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}

              {/* 下载监控项选择 */}
              {draft.settings?.hostId && (
                <div>
                  <label className="block text-xs text-[#00d4ff] mb-1">↓ 选择下载监控项（入站流量）</label>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={e => setItemSearch(e.target.value)}
                      placeholder="搜索下载监控项..."
                      className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                    />
                    <Search size={14} className="absolute right-3 top-2.5 text-[#4a6a8a]" />
                  </div>
                  <div className="max-h-[150px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                    {loadingItems ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">加载中...</div>
                    ) : filteredItems.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-[#4a6a8a]">无匹配监控项</div>
                    ) : (
                      filteredItems.slice(0, 100).map(item => {
                        const selected = draft.settings?.downloadItemId === item.itemid
                        return (
                          <button
                            key={item.itemid}
                            onClick={() => setDraft({
                              ...draft,
                              settings: {
                                ...draft.settings,
                                downloadItemId: selected ? '' : item.itemid,
                                downloadUnit: selected ? '' : item.units,
                              }
                            })}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                              selected ? 'bg-[#00d4ff]/10 text-[#00d4ff]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                            }`}
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{item.units}</span>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 主机资源配置 - 主机配置多选 */}
          {draft.type === 'host-resource' && (
            <div>
              <label className="block text-xs text-[#8899aa] mb-1">
                选择主机配置（从「监测-主机-主机配置」创建，多选会自动滚动循环切换）
              </label>
              <div className="max-h-[260px] overflow-y-auto border border-[#1e3a5a]/40 rounded-lg">
                <button
                  onClick={() => setDraft({
                    ...draft,
                    settings: {
                      ...draft.settings,
                      selectedWidgetConfigIds: [],
                      selectedWidgetConfigNames: [],
                    }
                  })}
                  className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                    (draft.settings?.selectedWidgetConfigIds?.length || 0) === 0
                      ? 'bg-[#00d4ff]/10 text-[#00d4ff]'
                      : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                  }`}
                >
                  所有主机（默认）
                </button>
                {hostWidgetConfigs.map(cfg => {
                  const selected = draft.settings?.selectedWidgetConfigIds?.includes(cfg.id)
                  return (
                    <button
                      key={cfg.id}
                      onClick={() => toggleHostConfig(cfg.id, cfg.name)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                        selected ? 'bg-[#00ff88]/10 text-[#00ff88]' : 'text-[#e0e8f0] hover:bg-[#121a2b]'
                      }`}
                    >
                      <span className="truncate">{cfg.name}</span>
                      <span className="text-[10px] text-[#4a6a8a] ml-2 shrink-0">{cfg.hostIds?.length || 0} 台</span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-2">
                <label className="block text-xs text-[#8899aa] mb-1">滚动循环速度（秒）</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draft.settings?.scrollSpeed || 5}
                  onChange={e => setDraft({
                    ...draft,
                    settings: { ...draft.settings, scrollSpeed: parseInt(e.target.value) || 5 }
                  })}
                  className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                />
              </div>
            </div>
          )}

          {/* 告警配置 */}
          {draft.type === 'alerts' && (
            <>
              <label className="flex items-center gap-2 text-xs text-[#8899aa]">
                <input
                  type="checkbox"
                  checked={draft.settings?.autoScroll ?? true}
                  onChange={e => setDraft({ ...draft, settings: { ...draft.settings, autoScroll: e.target.checked } })}
                  className="accent-[#00d4ff]"
                />
                自动滚动
              </label>
              <div>
                <label className="block text-xs text-[#8899aa] mb-1">滚动速度（秒，到底暂停时长）</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draft.settings?.scrollSpeed || 5}
                  onChange={e => setDraft({
                    ...draft,
                    settings: { ...draft.settings, scrollSpeed: parseInt(e.target.value) || 5 }
                  })}
                  className="w-full bg-[#0d1421] border border-[#1e3a5a] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00d4ff]"
                />
              </div>
              <div className="text-[10px] text-[#4a6a8a] bg-[#0d1421]/50 rounded-lg px-3 py-2">
                提示：告警已自动过滤监控项禁用、触发器禁用、触发器依赖（API 层级过滤）
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#1e3a5a]/60">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs text-[#8899aa] hover:bg-[#121a2b] transition-colors"
          >
            取消
          </button>
          <button
            onClick={() => onSave(draft)}
            className="px-4 py-1.5 rounded-lg text-xs bg-[#00d4ff]/20 text-[#00d4ff] border border-[#00d4ff]/40 hover:bg-[#00d4ff]/30 transition-colors"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  )
}

// ============== 单个 Widget 渲染 ==============
function WidgetRenderer({
  widget, width, height, refreshTrigger,
  isAutoScroll, onAutoScrollChange, onHostResourceStateChange, onAlertCountChange
}: {
  widget: ZabbixWidget
  width?: number
  height?: number
  refreshTrigger?: number
  isAutoScroll?: boolean
  onAutoScrollChange?: (auto: boolean) => void
  onHostResourceStateChange?: (state: { configName: string; rowsCount: number; currentIndex: number; totalConfigs: number }) => void
  onAlertCountChange?: (count: number) => void
}) {
  // 转换为 dashboardStore 的 WidgetConfig
  const dashboardConfig: DashboardWidgetConfig = useMemo(() => ({
    id: widget.id,
    type: widget.type,
    title: widget.title,
    settings: widget.settings,
  }), [widget])

  switch (widget.type) {
    case 'host-stats':
      return <HostStatsWidget id={widget.id} config={dashboardConfig} width={width} height={height} />
    case 'host-resource':
      return <HostResourceWidget id={widget.id} config={dashboardConfig} width={width} height={height} refreshTrigger={refreshTrigger} isAutoScroll={isAutoScroll} onAutoScrollChange={onAutoScrollChange} onStateChange={onHostResourceStateChange} />
    case 'cpu-top5':
      return <CpuTop5Widget id={widget.id} config={dashboardConfig} width={width} height={height} refreshTrigger={refreshTrigger} />
    case 'memory-top5':
      return <MemoryTop5Widget id={widget.id} config={dashboardConfig} width={width} height={height} refreshTrigger={refreshTrigger} />
    case 'alerts':
      return <AlertWidget id={widget.id} config={dashboardConfig} width={width} height={height} refreshTrigger={refreshTrigger} isAutoScroll={isAutoScroll} onAutoScrollChange={onAutoScrollChange} onCountChange={onAlertCountChange} />
    case 'line-stack':
      return <EChartsWidget config={dashboardConfig} refreshTrigger={refreshTrigger} />
    case 'traffic':
      return <TrafficWidget id={widget.id} config={dashboardConfig} width={width} height={height} refreshTrigger={refreshTrigger} />
    case 'cpu-gauge':
      return <GaugeWidget id={widget.id} config={dashboardConfig} refreshTrigger={refreshTrigger} />
    case 'system-metrics':
      return <SystemMetricsWidget config={dashboardConfig} refreshTrigger={refreshTrigger} />
    default:
      return <div className="text-xs text-[#4a6a8a]">未知组件: {widget.type}</div>
  }
}

// ============== 卡片容器 ==============
function WidgetCard({
  widget, editMode, onConfigClick, onRemoveClick, onRefresh, children, icon: Icon, iconColor,
  isAutoScroll, onAutoScrollChange, badgeCount, subtitle,
  hasMultipleConfigs, currentConfigIndex, totalConfigs, onPrevConfig, onNextConfig,
  hideHeader
}: {
  widget: ZabbixWidget
  editMode: boolean
  onConfigClick: () => void
  onRemoveClick: () => void
  onRefresh?: () => void
  children: React.ReactNode
  icon?: React.ElementType
  iconColor?: string
  isAutoScroll?: boolean
  onAutoScrollChange?: (auto: boolean) => void
  badgeCount?: number
  subtitle?: string
  hasMultipleConfigs?: boolean
  currentConfigIndex?: number
  totalConfigs?: number
  onPrevConfig?: () => void
  onNextConfig?: () => void
  hideHeader?: boolean
}) {
  const glowStyle = getGlowStyle(widget.glowColor)

  return (
    <div className="w-full h-full relative rounded-lg overflow-hidden flex flex-col" style={glowStyle}>
      {/* 顶部装饰条 */}
      <div
        className="absolute top-0 left-0 right-0 h-[2px] z-10 pointer-events-none"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${
            widget.glowColor === 'green' ? '#00ff88' :
            widget.glowColor === 'purple' ? '#a55eea' :
            widget.glowColor === 'orange' ? '#ff9f43' :
            widget.glowColor === 'white' ? '#ffffff' :
            '#00d4ff'
          } 50%, transparent 100%)`,
          opacity: 0.6,
        }}
      />
      {!hideHeader && (
        <div
          className={`shrink-0 px-3 py-2 flex items-center justify-between border-b ${
            editMode ? 'cursor-move drag-handle' : ''
          }`}
          style={{ borderColor: 'rgba(30, 58, 90, 0.4)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="relative shrink-0">
              {Icon ? (
                <Icon size={12} style={{ color: iconColor || widget.glowColor === 'green' ? '#00ff88' : widget.glowColor === 'purple' ? '#a55eea' : widget.glowColor === 'orange' ? '#ff9f43' : '#00d4ff' }} />
              ) : (
                <div
                  className="w-1 h-3 rounded-full"
                  style={{
                    backgroundColor:
                      widget.glowColor === 'green' ? '#00ff88' :
                      widget.glowColor === 'purple' ? '#a55eea' :
                      widget.glowColor === 'orange' ? '#ff9f43' :
                      widget.glowColor === 'white' ? '#ffffff' :
                      '#00d4ff',
                    boxShadow: `0 0 8px ${
                      widget.glowColor === 'green' ? '#00ff88' :
                      widget.glowColor === 'purple' ? '#a55eea' :
                      widget.glowColor === 'orange' ? '#ff9f43' :
                      widget.glowColor === 'white' ? '#ffffff' :
                      '#00d4ff'
                    }`,
                  }}
                />
              )}
              {badgeCount != null && badgeCount > 0 && (
                <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#ff6b6b] text-[7px] text-white flex items-center justify-center animate-pulse" style={{ boxShadow: '0 0 6px #ff6b6b' }}>
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </div>
            <span className="text-xs font-semibold text-white truncate">{widget.title}</span>
            {subtitle && (
              <span className="text-[10px] text-[#4a6a8a] truncate">{subtitle}</span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {hasMultipleConfigs && (
              <div className="flex items-center gap-1">
                <button
                  onClick={onPrevConfig}
                  disabled={currentConfigIndex === 0}
                  className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff] disabled:opacity-30 transition-colors"
                >
                  <ChevronLeft size={12} />
                </button>
                <span className="text-[10px] text-[#4a6a8a] min-w-[32px] text-center">
                  {currentConfigIndex + 1}/{totalConfigs}
                </span>
                <button
                  onClick={onNextConfig}
                  disabled={currentConfigIndex >= totalConfigs - 1}
                  className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff] disabled:opacity-30 transition-colors"
                >
                  <ChevronRight size={12} />
                </button>
              </div>
            )}
            {onAutoScrollChange !== undefined && (
              <label className="flex items-center gap-1 text-[10px] text-[#4a6a8a] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAutoScroll}
                  onChange={e => onAutoScrollChange(e.target.checked)}
                  className="accent-[#00d4ff] w-3 h-3 rounded"
                />
                自动
              </label>
            )}
            {editMode && (
              <>
                {onRefresh && (
                  <button
                    onClick={onRefresh}
                    className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff] hover:bg-[#00d4ff]/10 transition-colors"
                    title="刷新"
                  >
                    <RefreshCw size={12} />
                  </button>
                )}
                <button
                  onClick={onConfigClick}
                  className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff] hover:bg-[#00d4ff]/10 transition-colors"
                  title="配置"
                >
                  <Settings size={12} />
                </button>
                <button
                  onClick={onRemoveClick}
                  className="p-1 rounded text-[#4a6a8a] hover:text-[#ff6b6b] hover:bg-[#ff6b6b]/10 transition-colors"
                  title="移除"
                >
                  <X size={12} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {hideHeader && editMode && (
        <>
          <div
            className="absolute top-0 left-0 right-0 h-6 cursor-move drag-handle z-10"
            title="拖拽移动卡片"
          />
          <div className="absolute top-2 right-2 flex items-center gap-1 z-10">
          {onRefresh && (
            <button
              onClick={onRefresh}
              className="p-1 rounded bg-[#0d1421]/80 text-[#4a6a8a] hover:text-[#00d4ff] hover:bg-[#00d4ff]/10 transition-colors"
              title="刷新"
            >
              <RefreshCw size={12} />
            </button>
          )}
          <button
            onClick={onConfigClick}
            className="p-1 rounded bg-[#0d1421]/80 text-[#4a6a8a] hover:text-[#00d4ff] hover:bg-[#00d4ff]/10 transition-colors"
            title="配置"
          >
            <Settings size={12} />
          </button>
          <button
            onClick={onRemoveClick}
            className="p-1 rounded bg-[#0d1421]/80 text-[#4a6a8a] hover:text-[#ff6b6b] hover:bg-[#ff6b6b]/10 transition-colors"
            title="移除"
          >
            <X size={12} />
          </button>
        </div>
        </>
      )}
      {/* 内容区 */}
      <div className="flex-1 min-h-0 relative">
        {children}
      </div>
    </div>
  )
}

// ============== 添加 Widget 弹窗 ==============
function AddWidgetModal({
  onClose, onAdd
}: {
  onClose: () => void
  onAdd: (type: ZabbixWidgetType, title: string) => void
}) {
  const options: { type: ZabbixWidgetType; title: string; desc: string; icon: React.ElementType; color: string }[] = [
    { type: 'host-stats', title: '主机统计', desc: '主机总数/可用/已禁用饼图', icon: PieIcon, color: '#00d4ff' },
    { type: 'host-resource', title: '主机资源', desc: '主机列表（含主机配置循环切换）', icon: Server, color: '#00ff88' },
    { type: 'cpu-top5', title: 'CPU TOP5', desc: 'CPU 使用率前5主机', icon: Cpu, color: '#00d4ff' },
    { type: 'memory-top5', title: '内存 TOP5', desc: '内存使用率前5主机', icon: HardDrive, color: '#ff9f43' },
    { type: 'system-metrics', title: '系统资源监控', desc: 'CPU/内存仪表盘 + 网速堆叠折线', icon: Activity, color: '#00d4ff' },
    { type: 'cpu-gauge', title: '仪表盘', desc: '单主机使用率仪表盘', icon: Cpu, color: '#00d4ff' },
    { type: 'alerts', title: '当前告警', desc: '实时告警列表（自动滚动）', icon: Bell, color: '#ff6b6b' },
    { type: 'line-stack', title: '堆叠监控趋势', desc: '堆叠折线图（可选主机监控项）', icon: Activity, color: '#a55eea' },
    { type: 'traffic', title: '流量监控', desc: '入站/出站流量趋势图', icon: Wifi, color: '#00d4ff' },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-[#0a0f1a] border border-[#00d4ff]/40 rounded-xl shadow-2xl w-[560px] flex flex-col"
        style={{ boxShadow: '0 0 40px rgba(0, 212, 255, 0.3)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#1e3a5a]/60">
          <div className="flex items-center gap-2">
            <Plus size={16} className="text-[#00d4ff]" />
            <span className="text-sm font-semibold text-white">添加卡片</span>
          </div>
          <button onClick={onClose} className="text-[#4a6a8a] hover:text-[#ff6b6b] transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 grid grid-cols-2 gap-3">
          {options.map(opt => {
            const Icon = opt.icon
            return (
              <button
                key={opt.type}
                onClick={() => onAdd(opt.type, opt.title)}
                className="text-left p-3 rounded-lg border border-[#1e3a5a]/60 bg-[#0d1421] hover:bg-[#121a2b] hover:border-[#00d4ff]/40 transition-all group"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-all"
                    style={{ backgroundColor: `${opt.color}15`, color: opt.color }}
                  >
                    <Icon size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white">{opt.title}</div>
                    <div className="text-[10px] text-[#8899aa] mt-0.5">{opt.desc}</div>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ============== 主页面 ==============
export default function ZabbixVisualScreen() {
  const [state, setState] = useState<ZabbixScreenState>(loadState)
  const [loadedFromServer, setLoadedFromServer] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())
  const [configWidget, setConfigWidget] = useState<ZabbixWidget | null>(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(state.title)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [widgetRefreshTriggers, setWidgetRefreshTriggers] = useState<Record<string, number>>({})
  const [widgetAutoScroll, setWidgetAutoScroll] = useState<Record<string, boolean>>({})
  const [alertCounts, setAlertCounts] = useState<Record<string, number>>({})
  const [hostResourceState, setHostResourceState] = useState<Record<string, { configName: string; rowsCount: number; currentIndex: number; totalConfigs: number }>>({})

  const { width, containerRef } = useContainerWidth({ initialWidth: 1280, measureBeforeMount: false })

  const handleWidgetRefresh = useCallback((widgetId: string) => {
    setWidgetRefreshTriggers(prev => ({
      ...prev,
      [widgetId]: (prev[widgetId] || 0) + 1
    }))
  }, [])

  const handleAutoScrollChange = useCallback((widgetId: string, auto: boolean) => {
    setWidgetAutoScroll(prev => ({
      ...prev,
      [widgetId]: auto
    }))
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(e => console.error('Failed to enter fullscreen:', e))
    } else {
      document.exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(e => console.error('Failed to exit fullscreen:', e))
    }
  }, [])

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // 持久化（从服务端加载完成后再启用，避免把本地默认布局覆盖到服务端）
  useEffect(() => {
    if (!loadedFromServer) return
    saveState(state)
    saveServerState(state)
  }, [state, loadedFromServer])

  // 从服务端加载配置（跨设备同步）
  useEffect(() => {
    let cancelled = false
    fetchServerState().then(serverState => {
      if (!cancelled) {
        if (serverState) {
          setState(serverState)
        }
        setLoadedFromServer(true)
      }
    }).catch(() => {
      if (!cancelled) setLoadedFromServer(true)
    })
    return () => { cancelled = true }
  }, [])

  // 时钟更新
  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // 自动刷新（每60秒触发一次组件刷新）
  useEffect(() => {
    const t = setInterval(() => setRefreshTick(t => t + 1), 60000)
    return () => clearInterval(t)
  }, [])

  // 监听 ESC 退出编辑模式
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editMode) setEditMode(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [editMode])

  const onLayoutChange = useCallback((layout: { i: string; x: number; y: number; w: number; h: number; minW?: number; minH?: number }[]) => {
    setState(prev => ({
      ...prev,
      layouts: layout.map(l => ({
        i: l.i, x: l.x, y: l.y, w: l.w, h: l.h,
        minW: l.minW, minH: l.minH,
      }))
    }))
  }, [])

  const handleConfigSave = useCallback((updated: ZabbixWidget) => {
    setState(prev => ({
      ...prev,
      widgets: prev.widgets.map(w => w.id === updated.id ? updated : w),
    }))
    setConfigWidget(null)
  }, [])

  const handleRemoveWidget = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      widgets: prev.widgets.filter(w => w.id !== id),
      layouts: prev.layouts.filter(l => l.i !== id),
    }))
  }, [])

  const handleAddWidget = useCallback((type: ZabbixWidgetType, title: string) => {
    const id = `zw-${Date.now()}`
    const glowColor =
      type === 'alerts' ? 'red' :
      type === 'memory-top5' ? 'orange' :
      type === 'line-stack' ? 'purple' :
      type === 'system-metrics' ? 'cyan' :
      type === 'host-resource' ? 'green' : 'cyan'
    const settings =
      type === 'line-stack' ? {
        globalTimeRange: '1h' as GlobalTimeRange, showLegend: true, smooth: true,
        colorScheme: ['#00d4ff', '#00ff88', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81'],
      } :
      type === 'cpu-gauge' ? {
        globalTimeRange: '1h' as GlobalTimeRange,
      } :
      type === 'system-metrics' ? {
        globalTimeRange: '1h' as GlobalTimeRange,
        colorScheme: ['#00ff88', '#00d4ff', '#ff9f43', '#ff6b6b', '#a55eea', '#26de81'],
      } :
      type === 'host-resource' ? { scrollSpeed: 5, selectedWidgetConfigIds: [] } :
      type === 'alerts' ? { autoScroll: true, scrollSpeed: 5 } :
      type === 'traffic' ? {
        globalTimeRange: '1h' as GlobalTimeRange, showLegend: true, smooth: true,
      } : undefined
    const newWidget: ZabbixWidget = {
      id, type, title,
      glowColor,
      settings,
    }
    // 找到最底部的 y 位置
    const maxY = state.layouts.reduce((max, l) => Math.max(max, l.y + l.h), 0)
    const newLayout: ZabbixLayoutItem = {
      i: id, x: 0, y: maxY, w: 6, h: 6, minW: 3, minH: 4
    }
    setState(prev => ({
      ...prev,
      widgets: [...prev.widgets, newWidget],
      layouts: [...prev.layouts, newLayout],
    }))
    setShowAddModal(false)
  }, [state.layouts])

  const handleResetLayout = useCallback(() => {
    if (!window.confirm('确定要重置为默认布局吗？所有自定义布局和卡片将丢失。')) return
    setState(defaultState)
  }, [])

  const handleSaveTitle = useCallback(() => {
    setState(prev => ({ ...prev, title: titleDraft.trim() || 'Zabbix可视化大屏' }))
    setEditingTitle(false)
  }, [titleDraft])

  const formattedTime = useMemo(() => {
    const d = currentTime
    const pad = (n: number) => n.toString().padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  }, [currentTime])

  const weekDay = useMemo(() => {
    const days = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
    return days[currentTime.getDay()]
  }, [currentTime])

  return (
    <div
      className="w-screen h-screen overflow-hidden relative"
      style={{
        background: `radial-gradient(ellipse at top, ${COLORS.BG_DEEP} 0%, #020817 60%, #010414 100%)`,
      }}
    >
      {/* 背景装饰 - 网格 */}
      <div
        className="absolute inset-0 opacity-30 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(rgba(0, 212, 255, 0.05) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0, 212, 255, 0.05) 1px, transparent 1px)
          `,
          backgroundSize: '40px 40px',
        }}
      />
      {/* 背景装饰 - 光晕 */}
      <div
        className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(0, 212, 255, 0.08) 0%, transparent 70%)',
        }}
      />
      <div
        className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(165, 94, 234, 0.08) 0%, transparent 70%)',
        }}
      />

      {/* Header */}
      <header
        className="relative z-20 h-12 flex items-center justify-between px-4 border-b border-[#1e3a5a]/60 backdrop-blur-sm"
        style={{
          background: 'linear-gradient(180deg, rgba(3, 11, 46, 0.9) 0%, rgba(3, 11, 46, 0.6) 100%)',
        }}
      >
        {/* 左侧 - 空 */}
        <div className="w-12" />

        {/* 中央 - 标题 + 时间 + 控制按钮 */}
        <div className="flex-1 flex items-center justify-center gap-6">
          {editingTitle ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={titleDraft}
                onChange={e => setTitleDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleSaveTitle()
                  if (e.key === 'Escape') { setEditingTitle(false); setTitleDraft(state.title) }
                }}
                autoFocus
                className="bg-[#0d1421] border border-[#00d4ff]/60 rounded-lg px-4 py-1 text-xl font-bold text-white text-center focus:outline-none"
                style={{ width: '300px' }}
              />
              <button onClick={handleSaveTitle} className="p-1.5 rounded-lg bg-[#00ff88]/20 text-[#00ff88] hover:bg-[#00ff88]/30">
                <Check size={14} />
              </button>
              <button
                onClick={() => { setEditingTitle(false); setTitleDraft(state.title) }}
                className="p-1.5 rounded-lg bg-[#ff6b6b]/20 text-[#ff6b6b] hover:bg-[#ff6b6b]/30"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div
              className="flex items-center gap-2 cursor-pointer group"
              onClick={() => { setEditingTitle(true); setTitleDraft(state.title) }}
              title="点击编辑标题"
            >
              <div className="w-2 h-2 rotate-45 border border-[#00d4ff]/60" style={{ boxShadow: '0 0 6px rgba(0, 212, 255, 0.5)' }} />
              <h1
                className="text-xl font-bold tracking-widest"
                style={{
                  background: 'linear-gradient(90deg, #00d4ff 0%, #00ff88 50%, #00d4ff 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  textShadow: '0 0 20px rgba(0, 212, 255, 0.5)',
                }}
              >
                {state.title}
              </h1>
              <div className="w-2 h-2 rotate-45 border border-[#00d4ff]/60" style={{ boxShadow: '0 0 6px rgba(0, 212, 255, 0.5)' }} />
              <Pencil size={10} className="text-[#4a6a8a] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          )}

          {/* 时间 */}
          <div className="flex items-center gap-2 text-xs">
            <Clock size={12} className="text-[#00d4ff]" />
            <span className="text-[#00d4ff] font-mono tracking-wider">{formattedTime}</span>
            <span className="text-[#4a6a8a]">|</span>
            <span className="text-[#8899aa]">{weekDay}</span>
          </div>

          {/* 控制按钮 */}
          <div className="flex items-center gap-1">
            <button
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg bg-[#0d1421] border border-[#1e3a5a]/60 text-[#4a6a8a] hover:text-[#00d4ff] hover:border-[#00d4ff]/40 transition-all"
              title={isFullscreen ? '退出全屏' : '全屏'}
            >
              {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
            <button
              onClick={() => setRefreshTick(t => t + 1)}
              className="p-1.5 rounded-lg bg-[#0d1421] border border-[#1e3a5a]/60 text-[#4a6a8a] hover:text-[#00d4ff] hover:border-[#00d4ff]/40 transition-all"
              title="立即刷新"
            >
              <RefreshCw size={12} className={refreshTick % 2 === 0 ? '' : 'animate-spin'} />
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="p-1.5 rounded-lg bg-[#0d1421] border border-[#1e3a5a]/60 text-[#4a6a8a] hover:text-[#00ff88] hover:border-[#00ff88]/40 transition-all"
              title="添加卡片"
              disabled={!editMode}
              style={{ opacity: editMode ? 1 : 0.4, cursor: editMode ? 'pointer' : 'not-allowed' }}
            >
              <Plus size={12} />
            </button>
            <button
              onClick={() => setEditMode(!editMode)}
              className={`p-1.5 rounded-lg border transition-all ${
                editMode
                  ? 'bg-[#ff9f43]/20 text-[#ff9f43] border-[#ff9f43]/50'
                  : 'bg-[#0d1421] text-[#8899aa] border-[#1e3a5a]/60 hover:text-[#00d4ff] hover:border-[#00d4ff]/40'
              }`}
              title={editMode ? '完成编辑' : '编辑布局'}
            >
              {editMode ? <Check size={12} /> : <Pencil size={12} />}
            </button>
            {editMode && (
              <button
                onClick={handleResetLayout}
                className="p-1.5 rounded-lg bg-[#ff6b6b]/10 text-[#ff6b6b] border border-[#ff6b6b]/30 hover:bg-[#ff6b6b]/20 transition-all"
                title="重置为默认布局"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 主体 - Grid */}
      <div
        ref={containerRef}
        className="relative z-10 w-full"
        style={{ height: 'calc(100vh - 3rem)', padding: '8px' }}
      >
        {width > 0 && (
          <GridLayout
            layout={state.layouts}
            width={width}
            gridConfig={{ cols: 12, rowHeight: 30, margin: [8, 8], containerPadding: [0, 0], maxRows: Infinity }}
            dragConfig={{
              enabled: editMode,
              bounded: false,
              handle: '.drag-handle',
              threshold: 4,
            }}
            resizeConfig={{
              enabled: editMode,
              handles: ['se'],
            }}
            compactor={verticalCompactor}
            onLayoutChange={onLayoutChange}
            className="zabbix-grid-layout"
          >
            {state.widgets.map(widget => {
              const isHostResource = widget.type === 'host-resource'
              const isAlerts = widget.type === 'alerts'
              const isCpuTop5 = widget.type === 'cpu-top5'
              const isMemoryTop5 = widget.type === 'memory-top5'
              const isCpuGauge = widget.type === 'cpu-gauge'
              const isTraffic = widget.type === 'traffic'
              const hrState = hostResourceState[widget.id] || { configName: '所有主机', rowsCount: 0, currentIndex: 0, totalConfigs: 1 }

              return (
                <div key={widget.id} className="zabbix-grid-item">
                  <WidgetCard
                    widget={widget}
                    editMode={editMode}
                    onConfigClick={() => setConfigWidget(widget)}
                    onRemoveClick={() => handleRemoveWidget(widget.id)}
                    onRefresh={isCpuTop5 || isMemoryTop5 || isCpuGauge || isHostResource || isAlerts || isTraffic ? () => handleWidgetRefresh(widget.id) : undefined}
                    icon={isCpuTop5 || isCpuGauge ? Cpu : isMemoryTop5 ? HardDrive : isHostResource ? Server : isAlerts ? Bell : isTraffic ? Wifi : undefined}
                    iconColor={isCpuTop5 || isCpuGauge ? '#00d4ff' : isMemoryTop5 ? '#ff9f43' : isHostResource ? '#00ff88' : isAlerts ? '#ff9f43' : isTraffic ? '#00d4ff' : undefined}
                    isAutoScroll={widgetAutoScroll[widget.id] ?? true}
                    onAutoScrollChange={isHostResource || isAlerts ? (auto) => handleAutoScrollChange(widget.id, auto) : undefined}
                    badgeCount={isAlerts ? alertCounts[widget.id] : undefined}
                    subtitle={isHostResource ? `${hrState.configName} · ${hrState.rowsCount} 台` : undefined}
                    hasMultipleConfigs={isHostResource && hrState.totalConfigs > 1}
                    currentConfigIndex={hrState.currentIndex}
                    totalConfigs={hrState.totalConfigs}
                    onPrevConfig={() => setHostResourceState(prev => ({
                      ...prev,
                      [widget.id]: { ...prev[widget.id], currentIndex: Math.max(0, (prev[widget.id]?.currentIndex || 0) - 1) }
                    }))}
                    onNextConfig={() => setHostResourceState(prev => ({
                      ...prev,
                      [widget.id]: { ...prev[widget.id], currentIndex: Math.min((prev[widget.id]?.totalConfigs || 1) - 1, (prev[widget.id]?.currentIndex || 0) + 1) }
                    }))}
                    hideHeader={isTraffic}
                  >
                    <WidgetRenderer
                      widget={widget}
                      width={400}
                      height={300}
                      refreshTrigger={refreshTick + (widgetRefreshTriggers[widget.id] || 0)}
                      isAutoScroll={widgetAutoScroll[widget.id] ?? true}
                      onAutoScrollChange={isHostResource || isAlerts ? (auto) => handleAutoScrollChange(widget.id, auto) : undefined}
                      onHostResourceStateChange={isHostResource ? (state) => setHostResourceState(prev => ({
                        ...prev,
                        [widget.id]: state
                      })) : undefined}
                      onAlertCountChange={isAlerts ? (count) => setAlertCounts(prev => ({
                        ...prev,
                        [widget.id]: count
                      })) : undefined}
                    />
                  </WidgetCard>
                </div>
              )
            })}
          </GridLayout>
        )}
      </div>

      {/* 配置弹窗 */}
      {configWidget && (
        <WidgetSettingsModal
          widget={configWidget}
          onClose={() => setConfigWidget(null)}
          onSave={handleConfigSave}
        />
      )}

      {/* 添加 Widget 弹窗 */}
      {showAddModal && (
        <AddWidgetModal
          onClose={() => setShowAddModal(false)}
          onAdd={handleAddWidget}
        />
      )}

      {/* 内嵌样式 - react-grid-layout 必需的样式 */}
      <style>{`
        .zabbix-grid-layout {
          position: relative;
          transition: height 200ms ease;
          background: transparent;
        }
        .zabbix-grid-item {
          transition: all 200ms ease;
          transition-property: left, top, width, height;
        }
        .zabbix-grid-item.cssTransforms {
          transition-property: transform, width, height;
        }
        .zabbix-grid-item.resizing {
          transition: none;
          z-index: 1;
          will-change: width, height;
        }
        .zabbix-grid-item.react-draggable-dragging {
          transition: none;
          z-index: 3;
          will-change: transform;
        }
        .zabbix-grid-item.react-grid-placeholder {
          background: rgba(0, 212, 255, 0.2);
          border: 1px dashed rgba(0, 212, 255, 0.5);
          border-radius: 8px;
          transition-duration: 100ms;
          z-index: 2;
          user-select: none;
        }
        .zabbix-grid-item > .react-resizable-handle {
          position: absolute;
          width: 20px;
          height: 20px;
          opacity: 0;
          z-index: 5;
        }
        .zabbix-grid-item:hover > .react-resizable-handle {
          opacity: 1;
        }
        .zabbix-grid-item > .react-resizable-handle::after {
          content: "";
          position: absolute;
          right: 4px;
          bottom: 4px;
          width: 8px;
          height: 8px;
          border-right: 2px solid rgba(0, 212, 255, 0.6);
          border-bottom: 2px solid rgba(0, 212, 255, 0.6);
        }
        .zabbix-grid-item > .react-resizable-handle.react-resizable-handle-se {
          bottom: 0;
          right: 0;
          cursor: se-resize;
        }
        /* 滚动条 */
        .zabbix-grid-layout ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        .zabbix-grid-layout ::-webkit-scrollbar-track {
          background: rgba(30, 58, 90, 0.2);
        }
        .zabbix-grid-layout ::-webkit-scrollbar-thumb {
          background: rgba(0, 212, 255, 0.5);
          border-radius: 3px;
        }
        .zabbix-grid-layout ::-webkit-scrollbar-thumb:hover {
          background: rgba(0, 212, 255, 0.8);
        }
      `}</style>
    </div>
  )
}
