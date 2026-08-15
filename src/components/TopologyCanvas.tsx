import { useState, useEffect, useRef, useCallback } from 'react'
import { Plus, RefreshCw, ZoomIn, ZoomOut, Maximize, Edit, Eye, Download, Upload, Image } from 'lucide-react'
import DeviceModal from './DeviceModal'
import LinkModal from './LinkModal'
import { useUIStore } from '../stores/uiStore'

// 背景类型定义
type BackgroundType = 'gradient' | 'grid' | 'dots' | 'dark' | 'custom'

const BACKGROUND_OPTIONS: { value: BackgroundType; label: string; style: React.CSSProperties }[] = [
  {
    value: 'gradient',
    label: '渐变背景',
    style: {
      background: 'linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-card) 50%, var(--bg-secondary) 100%)',
    }
  },
  {
    value: 'grid',
    label: '网格背景',
    style: {
      backgroundColor: 'var(--bg-primary)',
      backgroundImage: 'linear-gradient(color-mix(in srgb, var(--border-color) 50%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--border-color) 50%, transparent) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    }
  },
  {
    value: 'dots',
    label: '点阵背景',
    style: {
      backgroundColor: 'var(--bg-primary)',
      backgroundImage: 'radial-gradient(circle, color-mix(in srgb, var(--border-color) 50%, transparent) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    }
  },
  {
    value: 'dark',
    label: '纯黑背景',
    style: {
      backgroundColor: 'var(--bg-primary)',
    }
  },
]

interface Device {
  id: string
  name: string
  hostid: string | null
  ip: string | null
  iconId: string | null
  iconData: string | null
  x: number
  y: number
  size: number
}

interface Link {
  id: string
  sourceId: string
  targetId: string
  label: string | null
  triggers: string[]
  triggerSide: string
  bandwidthItemids: string[]
  bandwidthSide: string
  sendItemids: string[]
  sendSide: string
  recvItemids: string[]
  recvSide: string
  flowStyle: string
  edgeCombo: string
  sendDir: string
  recvDir: string
  sendColor: string
  recvColor: string
  sendThresholds: Array<{ value: number; color: string }>
  recvThresholds: Array<{ value: number; color: string }>
}

interface Icon { id: string; name: string; data: string }

interface LinkStatus {
  triggers: Array<{ triggerid: string; value: number | null }>
  bandwidthValue: string | null
  sendValue: string | null
  recvValue: string | null
}

interface DeviceStatus {
  count: number
  triggers: Array<{ triggerid: string; description: string; priority: string }>
}

const PRIO_LABEL: Record<string, string> = {
  '0': '未分类', '1': '信息', '2': '警告', '3': '一般严重', '4': '严重', '5': '灾难',
}
const PRIO_COLOR: Record<string, string> = {
  '0': '#facc15', '1': '#facc15', '2': '#fb923c', '3': '#f97316', '4': '#ef4444', '5': '#dc2626',
}

const DEFAULT_ICON_SVGS: Record<string, string> = {
  '__server': '<rect x="6" y="14" width="36" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="6" y="26" width="36" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/><circle cx="12" cy="31" r="1.5" fill="currentColor"/>',
  '__switch': '<rect x="4" y="20" width="40" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="10" y1="30" x2="10" y2="38" stroke="currentColor" stroke-width="2"/><line x1="20" y1="30" x2="20" y2="38" stroke="currentColor" stroke-width="2"/><line x1="30" y1="30" x2="30" y2="38" stroke="currentColor" stroke-width="2"/><line x1="40" y1="30" x2="40" y2="38" stroke="currentColor" stroke-width="2"/>',
  '__router': '<circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="2"/><line x1="24" y1="10" x2="24" y2="14" stroke="currentColor" stroke-width="2"/><line x1="24" y1="34" x2="24" y2="38" stroke="currentColor" stroke-width="2"/><line x1="10" y1="24" x2="14" y2="24" stroke="currentColor" stroke-width="2"/><line x1="34" y1="24" x2="38" y2="24" stroke="currentColor" stroke-width="2"/><polygon points="24,14 22,18 26,18" fill="currentColor"/>',
  '__firewall': '<rect x="8" y="14" width="32" height="22" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="8" y1="25" x2="40" y2="25" stroke="currentColor" stroke-width="2"/><line x1="24" y1="14" x2="24" y2="36" stroke="currentColor" stroke-width="2"/>',
  '__cloud': '<path d="M14 32 Q6 32 6 24 Q6 18 14 18 Q14 12 22 12 Q30 12 32 18 Q40 18 40 26 Q40 32 32 32 Z" fill="none" stroke="currentColor" stroke-width="2"/>',
  '__pc': '<rect x="8" y="10" width="32" height="22" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="20" y1="36" x2="28" y2="36" stroke="currentColor" stroke-width="2"/><line x1="14" y1="40" x2="34" y2="40" stroke="currentColor" stroke-width="2"/>',
}

function formatSpeed(value: string | null): string {
  if (value === null || value === undefined || value === '') return '-'
  const n = parseFloat(value)
  if (isNaN(n)) return value
  if (n < 1000) return n + ' bps'
  if (n < 1000000) return (n / 1000).toFixed(1) + ' Kbps'
  if (n < 1000000000) return (n / 1000000).toFixed(1) + ' Mbps'
  return (n / 1000000000).toFixed(2) + ' Gbps'
}

function getThresholdColor(value: string | null, baseColor: string, thresholds: Array<{ value: number; color: string }>): string {
  if (!value || thresholds.length === 0) return baseColor
  const num = parseFloat(value)
  if (isNaN(num)) return baseColor
  const mbps = num / 1000000  // raw bps → Mbps
  const sorted = [...thresholds].sort((a, b) => b.value - a.value)
  for (const t of sorted) {
    if (mbps >= t.value) return t.color
  }
  return baseColor
}

function wrapText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text]
  const out: string[] = []
  let rem = text
  while (rem.length > maxChars) {
    out.push(rem.slice(0, maxChars))
    rem = rem.slice(maxChars)
  }
  if (rem.length > 0) out.push(rem)
  return out
}

type DragMode =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
  | { kind: 'device'; id: string; offsetX: number; offsetY: number; moved: boolean }
  | { kind: 'linkDrag'; sourceId: string; sourceX: number; sourceY: number; curX: number; curY: number }

export default function TopologyCanvas() {
  const currentTopologyId = useUIStore((state) => state.currentTopologyId)
  const topologyEditMode = useUIStore((state) => state.topologyEditMode)
  const setTopologyEditMode = useUIStore((state) => state.setTopologyEditMode)

  const [devices, setDevices] = useState<Device[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [icons, setIcons] = useState<Icon[]>([])
  const [linkStatus, setLinkStatus] = useState<Record<string, LinkStatus>>({})
  const [deviceStatus, setDeviceStatus] = useState<Record<string, DeviceStatus>>({})
  const [hoveredDevice, setHoveredDevice] = useState<string | null>(null)
  const [deviceModalOpen, setDeviceModalOpen] = useState(false)
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [editDevice, setEditDevice] = useState<Device | null>(null)
  const [editLink, setEditLink] = useState<Link | null>(null)
  const [fixedEndpoints, setFixedEndpoints] = useState<{ sourceId: string; targetId: string } | null>(null)
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragMode>({ kind: 'none' })
  const [refreshing, setRefreshing] = useState(false)
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 })
  const [backgroundType, setBackgroundType] = useState<BackgroundType>('gradient')  // 默认渐变背景
  const [showBackgroundMenu, setShowBackgroundMenu] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchData = useCallback(async () => {
    if (!currentTopologyId) {
      setDevices([])
      setLinks([])
      return
    }
    const [d, l, i] = await Promise.all([
      fetch(`/api/topology/devices?topologyId=${currentTopologyId}`).then(r => r.json()),
      fetch(`/api/topology/links?topologyId=${currentTopologyId}`).then(r => r.json()),
      fetch('/api/topology/icons').then(r => r.json()),
    ])
    if (d.success) setDevices(d.data)
    if (l.success) setLinks(l.data)
    if (i.success) setIcons(i.data)
  }, [currentTopologyId])

  const fetchStatus = useCallback(async () => {
    if (links.length === 0) return
    const res = await fetch('/api/topology/links/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ links: links.map(l => ({ id: l.id, triggers: l.triggers, bandwidthItemids: l.bandwidthItemids, sendItemids: l.sendItemids, recvItemids: l.recvItemids })) }),
    })
    const d = await res.json()
    if (d.success) setLinkStatus(d.data)
  }, [links])

  const fetchDeviceStatus = useCallback(async () => {
    const hostids = Array.from(new Set(devices.map(d => d.hostid).filter(Boolean))) as string[]
    if (hostids.length === 0) {
      setDeviceStatus({})
      return
    }
    const res = await fetch('/api/topology/devices/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostids }),
    })
    const d = await res.json()
    if (d.success) setDeviceStatus(d.data)
  }, [devices])

  // Load topology background setting from server
  useEffect(() => {
    if (!currentTopologyId) return
    let cancelled = false
    fetch(`/api/topology/topologies/${currentTopologyId}`)
      .then(r => r.json())
      .then(d => {
        if (!cancelled && d.success && d.data?.backgroundType) {
          setBackgroundType(d.data.backgroundType as BackgroundType)
        }
      })
      .catch(e => console.error('Failed to load topology background:', e))
    return () => { cancelled = true }
  }, [currentTopologyId])

  useEffect(() => { fetchData() }, [fetchData])

  useEffect(() => {
    fetchStatus()
    const t = setInterval(fetchStatus, 15000)
    return () => clearInterval(t)
  }, [fetchStatus])

  useEffect(() => {
    fetchDeviceStatus()
    const t = setInterval(fetchDeviceStatus, 15000)
    return () => clearInterval(t)
  }, [fetchDeviceStatus])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchStatus(), fetchDeviceStatus()])
    setTimeout(() => setRefreshing(false), 500)
  }

  const saveBackgroundType = async (type: BackgroundType) => {
    if (!currentTopologyId) return
    try {
      await fetch(`/api/topology/topologies/${currentTopologyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backgroundType: type }),
      })
    } catch (e) {
      console.error('Failed to save topology background:', e)
    }
  }

  // Convert screen coords to world coords
  const toWorld = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - viewport.x) / viewport.scale,
      y: (clientY - rect.top - viewport.y) / viewport.scale,
    }
  }

  // Pan canvas (on empty area mousedown)
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    // Only left button, and only if clicking empty area
    if (e.button !== 0) return
    setSelectedDevice(null)
    setDrag({ kind: 'pan', startX: e.clientX, startY: e.clientY, origX: viewport.x, origY: viewport.y })
  }

  // Device drag start (on device mousedown)
  const handleDeviceMouseDown = (e: React.MouseEvent, device: Device) => {
    e.stopPropagation()
    if (e.button !== 0) return
    if (!topologyEditMode) return // 预览模式下禁用拖拽
    const world = toWorld(e.clientX, e.clientY)
    setDrag({ kind: 'device', id: device.id, offsetX: world.x - device.x, offsetY: world.y - device.y, moved: false })
    setSelectedDevice(device.id)
  }

  // Link drag start (on device edge mousedown - we use a separate handle)
  const handleLinkDragStart = (e: React.MouseEvent, device: Device) => {
    e.stopPropagation()
    if (e.button !== 0) return
    if (!topologyEditMode) return // 预览模式下禁用连线
    const world = toWorld(e.clientX, e.clientY)
    setDrag({ kind: 'linkDrag', sourceId: device.id, sourceX: device.x, sourceY: device.y, curX: world.x, curY: world.y })
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (drag.kind === 'none') return
    if (drag.kind === 'pan') {
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      setViewport(v => ({ ...v, x: drag.origX + dx, y: drag.origY + dy }))
    } else if (drag.kind === 'device') {
      const world = toWorld(e.clientX, e.clientY)
      const nx = world.x - drag.offsetX
      const ny = world.y - drag.offsetY
      setDevices(prev => prev.map(d => d.id === drag.id ? { ...d, x: nx, y: ny } : d))
      if (!drag.moved) setDrag({ ...drag, moved: true })
    } else if (drag.kind === 'linkDrag') {
      const world = toWorld(e.clientX, e.clientY)
      setDrag({ ...drag, curX: world.x, curY: world.y })
    }
  }

  const handleMouseUp = (e: React.MouseEvent) => {
    if (drag.kind === 'device') {
      if (drag.moved) {
        const d = devices.find(x => x.id === drag.id)
        if (d) {
          fetch(`/api/topology/devices/${d.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ x: d.x, y: d.y }),
          })
        }
      }
    } else if (drag.kind === 'linkDrag') {
      // Check if released on a device
      const target = e.target as Element
      const deviceGroup = target.closest('[data-device-id]') as Element | null
      if (deviceGroup) {
        const targetId = deviceGroup.getAttribute('data-device-id')
        if (targetId && targetId !== drag.sourceId) {
          // Open link modal with fixed endpoints
          setFixedEndpoints({ sourceId: drag.sourceId, targetId })
          setEditLink(null)
          setLinkModalOpen(true)
        }
      }
    }
    setDrag({ kind: 'none' })
  }

  // Wheel zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const delta = -e.deltaY * 0.001
    const newScale = Math.max(0.3, Math.min(3, viewport.scale * (1 + delta)))
    // Zoom toward mouse position
    const newX = mx - (mx - viewport.x) * (newScale / viewport.scale)
    const newY = my - (my - viewport.y) * (newScale / viewport.scale)
    setViewport({ x: newX, y: newY, scale: newScale })
  }

  const handleDeviceClick = (e: React.MouseEvent, device: Device) => {
    e.stopPropagation()
    // Only select if not dragging
    if (drag.kind === 'device' && drag.moved) return
    setSelectedDevice(device.id)
  }

  const handleDeleteDevice = async (id: string) => {
    if (!confirm('删除该设备？相关连线也会被删除。')) return
    await fetch(`/api/topology/devices/${id}`, { method: 'DELETE' })
    setSelectedDevice(null)
    fetchData()
  }

  const handleDeleteLink = async (id: string) => {
    if (!confirm('删除该连线？')) return
    await fetch(`/api/topology/links/${id}`, { method: 'DELETE' })
    fetchData()
  }

  const resetViewport = () => setViewport({ x: 0, y: 0, scale: 1 })

  const handleExport = async () => {
    if (!currentTopologyId) return
    try {
      const res = await fetch(`/api/topology/topologies/${currentTopologyId}/export`)
      const data = await res.json()
      if (data.success) {
        const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `topology-${currentTopologyId}.json`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      } else {
        alert('导出失败：' + (data.error || '未知错误'))
      }
    } catch (err) {
      alert('导出失败：' + (err as Error).message)
    }
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      // 导出格式: { success: true, data: { topology: { id, name, createdAt }, devices, links } }
      // 或直接: { topology: { id, name, createdAt }, devices, links }
      // 导入 API 期望: { name, devices, links }
      let importData: { name: string; devices?: unknown[]; links?: unknown[] }
      if (parsed.data) {
        importData = {
          name: parsed.data.topology?.name || '导入的拓扑图',
          devices: parsed.data.devices || [],
          links: parsed.data.links || [],
        }
      } else if (parsed.topology) {
        importData = {
          name: parsed.topology.name || '导入的拓扑图',
          devices: parsed.devices || [],
          links: parsed.links || [],
        }
      } else {
        importData = {
          name: parsed.name || '导入的拓扑图',
          devices: parsed.devices || [],
          links: parsed.links || [],
        }
      }
      const res = await fetch('/api/topology/topologies/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(importData),
      })
      const result = await res.json()
      if (result.success) {
        alert('导入成功')
        fetchData()
      } else {
        alert('导入失败：' + (result.message || '未知错误'))
      }
    } catch (err) {
      alert('导入失败：' + (err as Error).message)
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0">
      {/* Toolbar - 默认隐藏，鼠标移入显示 */}
      <div className="px-4 py-2 border-b border-[var(--border-color)] flex items-center gap-2 shrink-0 opacity-0 hover:opacity-100 transition-opacity duration-200 group">
        {/* 工具栏内容 */}
        <div className="flex items-center gap-2">
          {!topologyEditMode && currentTopologyId && (
            <button
              onClick={() => setTopologyEditMode(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30 text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
            >
              <Edit size={14} /> 编辑
            </button>
          )}
          {topologyEditMode && currentTopologyId && (
            <button
              onClick={() => setTopologyEditMode(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-secondary)]/10 border border-[var(--accent-secondary)]/30 text-xs text-[var(--accent-secondary)] hover:bg-[var(--accent-secondary)]/20 transition-colors"
            >
              <Eye size={14} /> 预览
            </button>
          )}
          {currentTopologyId && (
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
            >
              <Download size={14} /> 导出
            </button>
          )}
          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer">
            <Upload size={14} /> 导入
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImport}
              className="hidden"
            />
          </label>
          {topologyEditMode && currentTopologyId && (
            <button
              onClick={() => { setEditDevice(null); setDeviceModalOpen(true) }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/30 text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
            >
              <Plus size={14} /> 添加设备
            </button>
          )}
        </div>
        {/* 提示信息 */}
        <div className="text-[10px] text-[var(--text-muted)] px-2 py-1 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]">
          提示：从设备边缘十字处按住拖拽到另一设备可创建连线
        </div>
        <div className="flex-1" />
        {/* Zoom controls */}
        <div className="flex items-center gap-1 mr-2">
          <button onClick={() => setViewport(v => ({ ...v, scale: Math.max(0.3, v.scale * 0.8) }))} className="w-7 h-7 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)] flex items-center justify-center"><ZoomOut size={13} /></button>
          <span className="text-[10px] text-[var(--text-muted)] w-10 text-center">{Math.round(viewport.scale * 100)}%</span>
          <button onClick={() => setViewport(v => ({ ...v, scale: Math.min(3, v.scale * 1.25) }))} className="w-7 h-7 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)] flex items-center justify-center"><ZoomIn size={13} /></button>
          <button onClick={resetViewport} className="w-7 h-7 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)] flex items-center justify-center" title="重置视图"><Maximize size={13} /></button>
        </div>
        <button
          onClick={handleRefresh}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> 刷新状态
        </button>
        
        {/* 更换背景按钮 */}
        <div className="relative">
          <button
            onClick={() => setShowBackgroundMenu(!showBackgroundMenu)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
          >
            <Image size={14} /> 更换背景
          </button>
          {showBackgroundMenu && (
            <div className="absolute top-full right-0 mt-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-lg z-50 overflow-hidden">
              {BACKGROUND_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => { setBackgroundType(opt.value); setShowBackgroundMenu(false); saveBackgroundType(opt.value) }}
                  className={`w-full flex items-center gap-2 px-4 py-2 text-xs text-left transition-colors ${
                    backgroundType === opt.value ? 'bg-[var(--accent-color)]/10 text-[var(--accent-color)]' : 'text-[var(--text-secondary)] hover:bg-[var(--border-color)]/50'
                  }`}
                >
                  <span className="w-4 h-4 rounded border border-[var(--border-color)]" style={opt.style}></span>
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div 
        className="flex-1 relative overflow-hidden min-h-0" 
        style={{
          // 根据背景类型设置背景样式
          ...(BACKGROUND_OPTIONS.find(o => o.value === backgroundType)?.style || {}),
          // 编辑模式下显示格子（用于定位辅助）
          ...(topologyEditMode && backgroundType !== 'grid' && backgroundType !== 'dots' ? {
            backgroundImage: 'linear-gradient(color-mix(in srgb, var(--border-color) 30%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--border-color) 30%, transparent) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          } : {}),
          // 点阵和网格背景需要跟随缩放
          ...(backgroundType === 'dots' ? {
            backgroundSize: `${24 * viewport.scale}px ${24 * viewport.scale}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          } : {}),
          ...(backgroundType === 'grid' ? {
            backgroundSize: `${24 * viewport.scale}px ${24 * viewport.scale}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          } : {}),
        }}
      >
        <svg
          ref={svgRef}
          className="w-full h-full"
          style={{ cursor: drag.kind === 'pan' ? 'grabbing' : 'default' }}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        >
          <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.scale})`}>
            {/* Links */}
            {links.map(link => {
              const src = devices.find(d => d.id === link.sourceId)
              const tgt = devices.find(d => d.id === link.targetId)
              if (!src || !tgt) return null
              const status = linkStatus[link.id]
              const style = link.flowStyle || 'dash'
              const midX = (src.x + tgt.x) / 2
              const midY = (src.y + tgt.y) / 2
              const dx = tgt.x - src.x
              const dy = tgt.y - src.y
              const len = Math.max(1, Math.hypot(dx, dy))
              const ux = dx / len
              const uy = dy / len
              const px = -uy
              const py = ux
              const srcR = (src.size || 40) / 2 + 6
              const tgtR = (tgt.size || 40) / 2 + 6
              const spacing = 12
              const N = link.triggers.length
              const lines = N === 0
                ? [{ off: 0, isProblem: false }]
                : link.triggers.map((tid, i) => {
                    const v = status?.triggers.find(t => t.triggerid === tid)?.value
                    return { off: (i - (N - 1) / 2) * spacing, isProblem: v === 1 }
                  })
              const anyProblem = lines.some(l => l.isProblem)
              const labelColor = anyProblem ? '#ef4444' : '#00ff88'
              // Use saved edgeCombo from database, or compute if missing (legacy links)
              const orient = link.edgeCombo || (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'hr' : 'hl') : (dy >= 0 ? 'vd' : 'vu'))
              const useHoriz = orient === 'hr' || orient === 'hl'
              const sgnX = orient === 'hr' ? 1 : orient === 'hl' ? -1 : 0
              const sgnY = orient === 'vd' ? 1 : orient === 'vu' ? -1 : 0
              const pathForOffset = (off: number) => {
                let sx: number, sy: number, tx: number, ty: number
                if (useHoriz) {
                  if (sgnX >= 0) { sx = src.x + srcR; sy = src.y; tx = tgt.x - tgtR; ty = tgt.y }
                  else { sx = src.x - srcR; sy = src.y; tx = tgt.x + tgtR; ty = tgt.y }
                } else {
                  if (sgnY >= 0) { sx = src.x; sy = src.y + srcR; tx = tgt.x; ty = tgt.y - tgtR }
                  else { sx = src.x; sy = src.y - srcR; tx = tgt.x; ty = tgt.y + tgtR }
                }
                let c1x: number, c1y: number, c2x: number, c2y: number
                if (useHoriz) {
                  const mcx = (sx + tx) / 2
                  c1x = mcx + px * off; c1y = sy + py * off
                  c2x = mcx + px * off; c2y = ty + py * off
                } else {
                  const mcy = (sy + ty) / 2
                  c1x = sx + px * off; c1y = mcy + py * off
                  c2x = tx + px * off; c2y = mcy + py * off
                }
                return `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`
              }
              return (
                <g key={link.id} className="group">
                  {/* Invisible thick hit area - click to edit */}
                  <path d={pathForOffset(0)} fill="none" stroke="transparent" strokeWidth={20} className="cursor-pointer" onClick={(e) => { if (!topologyEditMode) return; e.stopPropagation(); setEditLink(link); setFixedEndpoints(null); setLinkModalOpen(true) }} />
                  {lines.map((ln, i) => {
                    const pathD = pathForOffset(ln.off)
                    const color = ln.isProblem ? '#ef4444' : '#00ff88'
                    return (
                      <g key={i}>
                        {/* Base curve (thicker) - only for dot and alert styles */}
                        {(style === 'dot' || ln.isProblem) && (
                          <path d={pathD} fill="none" stroke={color} strokeWidth={4} strokeOpacity={0.35} vectorEffect="non-scaling-stroke" />
                        )}
                        {/* Animated flow - round-trip (source → target → source) */}
                        {!ln.isProblem && style === 'dash' && (
                          <path d={pathD} fill="none" stroke={color} strokeWidth={2.5} strokeDasharray="3 12" className="topology-flow" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                        )}
                        {!ln.isProblem && style === 'long' && (
                          <path d={pathD} fill="none" stroke={color} strokeWidth={3} strokeDasharray="24 14" className="topology-flow-long" strokeLinecap="butt" vectorEffect="non-scaling-stroke" />
                        )}
                        {!ln.isProblem && style === 'dot' && (
                          <>
                            <path d={pathD} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.3} vectorEffect="non-scaling-stroke" />
                            <circle r={4} fill={color} style={{ offsetPath: `path('${pathD}')`, animationDuration: `${Math.max(1, len / 100)}s` }} className="topology-dot" />
                          </>
                        )}
                        {ln.isProblem && (
                          <path d={pathD} fill="none" stroke="#ef4444" strokeWidth={3} strokeDasharray="6 6" className="topology-flow-alert" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                        )}
                      </g>
                    )
                  })}
                  {/* Label + metrics (dynamic layout) */}
                  {(() => {
                    const textLines: { text: string; color: string; fontSize: number; weight?: number }[] = []
                    if (link.label) textLines.push({ text: link.label, color: 'var(--text-secondary)', fontSize: 11, weight: 600 })
                    if (link.bandwidthItemids.length > 0) textLines.push({ text: `≡ ${formatSpeed(status?.bandwidthValue ?? null)}`, color: '#facc15', fontSize: 10 })
                    if (link.sendItemids.length > 0) {
                      const sArrow = link.sendDir === 'right' ? '→' : '↑'
                      const sColor = getThresholdColor(status?.sendValue ?? null, link.sendColor || '#00d4ff', link.sendThresholds || [])
                      textLines.push({ text: `${sArrow} ${formatSpeed(status?.sendValue ?? null)}`, color: sColor, fontSize: 10 })
                    }
                    if (link.recvItemids.length > 0) {
                      const rArrow = link.recvDir === 'left' ? '←' : '↓'
                      const rColor = getThresholdColor(status?.recvValue ?? null, link.recvColor || '#00ff88', link.recvThresholds || [])
                      textLines.push({ text: `${rArrow} ${formatSpeed(status?.recvValue ?? null)}`, color: rColor, fontSize: 10 })
                    }
                    if (textLines.length === 0) textLines.push({ text: '点击编辑', color: 'var(--text-muted)', fontSize: 10 })
                    const lh = 13
                    const pad = 6
                    const estW = (text: string, fontSize: number) => {
                      let w = 0
                      for (const ch of text) {
                        w += ch.charCodeAt(0) > 127 ? fontSize * 1.0 : fontSize * 0.6
                      }
                      return w
                    }
                    const maxLineW = Math.max(...textLines.map(ln => estW(ln.text, ln.fontSize)), 40)
                    const h = textLines.length * lh + pad
                    const w = maxLineW + pad * 2
                    const topY = -h / 2 + pad
                    return (
                      <g transform={`translate(${midX}, ${midY})`} className="pointer-events-none">
                        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={6} fill="var(--bg-card)" stroke={labelColor} strokeWidth={1} strokeOpacity={0.5} />
                        {textLines.map((ln, i) => (
                          <text key={i} x={0} y={topY + i * lh + 8} textAnchor="middle" fill={ln.color} fontSize={ln.fontSize} fontWeight={ln.weight || 400}>{ln.text}</text>
                        ))}
                      </g>
                    )
                  })()}
                  {/* Delete button (hover) - only show in edit mode */}
                  {topologyEditMode && (
                    <g transform={`translate(${midX + 60}, ${midY - 18})`} className="opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                      <circle r={9} fill="var(--bg-card)" stroke="var(--text-danger)" strokeWidth={1} onClick={(e) => { e.stopPropagation(); handleDeleteLink(link.id) }} />
                      <text x={0} y={3} textAnchor="middle" fill="var(--text-danger)" fontSize={12} style={{ pointerEvents: 'none' }}>×</text>
                    </g>
                  )}
                </g>
              )
            })}

            {/* Link drag preview */}
            {drag.kind === 'linkDrag' && (
              <line x1={drag.sourceX} y1={drag.sourceY} x2={drag.curX} y2={drag.curY} stroke="#facc15" strokeWidth={2} strokeDasharray="5 5" pointerEvents="none" />
            )}

            {/* Devices */}
            {devices.map(device => {
              const isSelected = selectedDevice === device.id
              const isLinkSource = drag.kind === 'linkDrag' && drag.sourceId === device.id
              const size = device.size || 40
              const half = size / 2
              const bgR = half + 6
              const status = device.hostid ? deviceStatus[device.hostid] : undefined
              const isProblem = !!status && status.count > 0
              return (
                <g
                  key={device.id}
                  data-device-id={device.id}
                  transform={`translate(${device.x}, ${device.y})`}
                  className="cursor-pointer"
                  onMouseDown={(e) => handleDeviceMouseDown(e, device)}
                  onClick={(e) => handleDeviceClick(e, device)}
                  onMouseEnter={() => setHoveredDevice(device.id)}
                  onMouseLeave={() => setHoveredDevice(null)}
                >
                  {/* Selection ring */}
                  {(isSelected || isLinkSource) && (
                    <rect x={-(bgR + 6)} y={-(bgR + 6)} width={(bgR + 6) * 2} height={(bgR + 6) * 2} rx={10} fill="none" stroke={isLinkSource ? '#facc15' : 'var(--accent-color)'} strokeWidth={2} strokeDasharray="4 3" className="animate-pulse" />
                  )}
                  {/* Icon background */}
                  <rect x={-bgR} y={-bgR} width={bgR * 2} height={bgR * 2} rx={8} fill="var(--bg-card)" stroke={isProblem ? '#ef4444' : 'var(--border-color)'} strokeWidth={isProblem ? 2 : 1} className={isProblem ? 'animate-pulse' : undefined} />
                  {/* Icon */}
                  <g transform={`translate(${-half}, ${-half})`}>
                    {device.iconId && device.iconId.startsWith('__') ? (
                      <svg viewBox="0 0 48 48" width={size} height={size} className="text-[var(--accent-color)]" dangerouslySetInnerHTML={{ __html: DEFAULT_ICON_SVGS[device.iconId] || DEFAULT_ICON_SVGS['__server'] }} />
                    ) : device.iconData ? (
                      <image href={device.iconData} x={0} y={0} width={size} height={size} preserveAspectRatio="xMidYMid meet" />
                    ) : (
                      <svg viewBox="0 0 48 48" width={size} height={size} className="text-[var(--accent-color)]" dangerouslySetInnerHTML={{ __html: DEFAULT_ICON_SVGS['__server'] }} />
                    )}
                  </g>
                  {/* Edge handles for link drag (4 directions) - show on hover and in edit mode */}
                  {topologyEditMode && (
                    <g className="opacity-0 group-hover:opacity-100 transition-opacity">
                      {[
                        { x: 0, y: -bgR - 8, cursor: 'crosshair' },
                        { x: bgR + 8, y: 0, cursor: 'crosshair' },
                        { x: 0, y: bgR + 8, cursor: 'crosshair' },
                        { x: -bgR - 8, y: 0, cursor: 'crosshair' },
                      ].map((p, i) => (
                        <g key={i} transform={`translate(${p.x}, ${p.y})`} style={{ cursor: p.cursor }}>
                          <circle r={6} fill="var(--bg-card)" stroke="var(--accent-secondary)" strokeWidth={1.5} onMouseDown={(e) => handleLinkDragStart(e, device)} />
                          <text x={0} y={3} textAnchor="middle" fill="var(--accent-secondary)" fontSize={9} style={{ pointerEvents: 'none', userSelect: 'none' }}>+</text>
                        </g>
                      ))}
                    </g>
                  )}
                  {/* Name */}
                  <text x={0} y={bgR + 16} textAnchor="middle" fill="var(--text-primary)" fontSize={11} fontWeight={500}>{device.name}</text>
                  {/* IP */}
                  {device.ip && (
                    <text x={0} y={bgR + 28} textAnchor="middle" fill="var(--text-primary)" fontSize={9}>{device.ip}</text>
                  )}
                  {/* Zabbix host status */}
                  {status && (() => {
                    let text = ''
                    let color = '#00ff88'
                    if (status.count === 0) {
                      text = '● 正常'
                    } else if (status.count === 1) {
                      const desc = status.triggers[0].description || '告警'
                      text = '● ' + desc
                      color = '#ef4444'
                    } else {
                      text = '● 告警 ×' + status.count
                      color = '#ef4444'
                    }
                    const statusY = device.ip ? bgR + 42 : bgR + 30
                    return (
                      <text x={0} y={statusY} textAnchor="middle" fill={color} fontSize={10}>{text}</text>
                    )
                  })()}
                  {/* Alert tooltip card on hover */}
                  {hoveredDevice === device.id && status && status.count > 0 && (() => {
                    const lh = 14
                    const pad = 6
                    const maxChars = 46
                    const maxW = 460
                    const wrapped: { text: string; color: string }[] = []
                    status.triggers.forEach(t => {
                      const full = `[${PRIO_LABEL[t.priority] || t.priority}] ${t.description || '告警'}`
                      const color = PRIO_COLOR[t.priority] || '#ef4444'
                      wrapText(full, maxChars).forEach(line => wrapped.push({ text: line, color }))
                    })
                    const maxLen = Math.max(...wrapped.map(r => r.text.length), 8)
                    const w = Math.min(maxLen * 7 + pad * 2, maxW)
                    const h = wrapped.length * lh + pad * 2
                    const topY = -(bgR + h + 10)
                    return (
                      <g transform={`translate(${-w / 2}, ${topY})`} style={{ pointerEvents: 'none' }}>
                        <rect x={0} y={0} width={w} height={h} rx={6} fill="var(--bg-card)" stroke="var(--text-danger)" strokeWidth={1} strokeOpacity={0.6} />
                        {wrapped.map((row, i) => (
                          <text key={i} x={pad} y={pad + i * lh + 11} textAnchor="start" fill={row.color} fontSize={10}>{row.text}</text>
                        ))}
                      </g>
                    )
                  })()}
                  {/* Action buttons when selected - only show in edit mode */}
                  {isSelected && topologyEditMode && (
                    <g transform={`translate(${bgR + 6}, ${-bgR - 6})`}>
                      <circle r={10} fill="var(--bg-card)" stroke="var(--border-color)" onClick={(e) => { e.stopPropagation(); setEditDevice(device); setDeviceModalOpen(true) }} />
                      <text x={0} y={4} textAnchor="middle" fill="var(--accent-color)" fontSize={11} style={{ pointerEvents: 'none' }}>✎</text>
                    </g>
                  )}
                  {isSelected && topologyEditMode && (
                    <g transform={`translate(${bgR + 6}, ${-bgR + 18})`}>
                      <circle r={10} fill="var(--bg-card)" stroke="var(--border-color)" onClick={(e) => { e.stopPropagation(); handleDeleteDevice(device.id) }} />
                      <text x={0} y={4} textAnchor="middle" fill="var(--text-danger)" fontSize={11} style={{ pointerEvents: 'none' }}>×</text>
                    </g>
                  )}
                </g>
              )
            })}

            {/* Empty state */}
            {currentTopologyId === null && (
              <text x="400" y="300" textAnchor="middle" fill="var(--text-muted)" fontSize={14}>
                请先创建或选择一个拓扑图
              </text>
            )}
            {currentTopologyId !== null && devices.length === 0 && (
              <text x="400" y="300" textAnchor="middle" fill="var(--text-muted)" fontSize={14}>
                点击上方"添加设备"开始创建拓扑图
              </text>
            )}
          </g>
        </svg>
        {/* Legend - 已移除 */}
        {/* 鼠标移入时显示的工具栏提示 */}
        {drag.kind === 'linkDrag' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-yellow-400/10 border border-yellow-400/30 text-yellow-400 text-xs px-3 py-1.5 rounded-lg">
            拖拽到目标设备上释放以创建连线
          </div>
        )}
      </div>

      <DeviceModal
        open={deviceModalOpen}
        onClose={() => { setDeviceModalOpen(false); setEditDevice(null) }}
        onSaved={() => fetchData()}
        editItem={editDevice}
        icons={icons}
        onIconUploaded={fetchData}
        topologyId={currentTopologyId}
      />
      <LinkModal
        open={linkModalOpen}
        onClose={() => { setLinkModalOpen(false); setEditLink(null); setFixedEndpoints(null) }}
        onSaved={() => fetchData()}
        editItem={editLink}
        devices={devices}
        fixedEndpoints={fixedEndpoints}
        topologyId={currentTopologyId}
      />
    </div>
  )
}
