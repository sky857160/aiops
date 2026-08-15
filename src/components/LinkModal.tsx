import { useState, useEffect } from 'react'
import { X, Link2, Activity, ArrowUp, ArrowDown, Zap, Gauge } from 'lucide-react'

interface Device { id: string; name: string; hostid: string | null; x: number; y: number }

interface ZabbixTrigger { triggerid: string; description: string; priority: string; value: string }
interface ZabbixItem { itemid: string; name: string; lastvalue: string; units: string; key_: string }

interface TopologyLink {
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
  sendDir: string
  recvDir: string
  sendColor: string
  recvColor: string
  sendThresholds: Array<{ value: number; color: string }>
  recvThresholds: Array<{ value: number; color: string }>
}

interface SaveLinkBody {
  sourceId: string
  targetId: string
  label: string | null
  triggers: string[]
  triggerSide: Side
  bandwidthItemids: string[]
  bandwidthSide: Side
  sendItemids: string[]
  sendSide: Side
  recvItemids: string[]
  recvSide: Side
  flowStyle: string
  sendDir: 'up' | 'right'
  recvDir: 'down' | 'left'
  sendColor: string
  recvColor: string
  sendThresholds: Array<{ value: number; color: string }>
  recvThresholds: Array<{ value: number; color: string }>
  topologyId?: string | null
  edgeCombo?: string
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
  editItem?: TopologyLink | null
  devices: Device[]
  fixedEndpoints?: { sourceId: string; targetId: string } | null
  topologyId: string | null
}

const PRIORITY_LABELS: Record<string, string> = {
  '0': '未分类', '1': '信息', '2': '警告', '3': '一般严重', '4': '严重', '5': '灾难',
}

const FLOW_STYLES = [
  { id: 'dot', name: '圆点流', desc: '圆点沿路径运动' },
  { id: 'dash', name: '蚂蚁线', desc: '短虚线快速流动' },
  { id: 'long', name: '长线条', desc: '长虚线慢速流动' },
]

type Side = 'source' | 'target'

export default function LinkModal({ open, onClose, onSaved, editItem, devices, fixedEndpoints, topologyId }: Props) {
  const [sourceId, setSourceId] = useState('')
  const [targetId, setTargetId] = useState('')
  const [label, setLabel] = useState('')
  const [triggers, setTriggers] = useState<string[]>([])
  const [pendingTrigger, setPendingTrigger] = useState('')
  const [triggerSide, setTriggerSide] = useState<Side>('source')
  const [bandwidthItemids, setBandwidthItemids] = useState<string[]>([])
  const [pendingBandwidth, setPendingBandwidth] = useState('')
  const [bandwidthSide, setBandwidthSide] = useState<Side>('source')
  const [sendItemids, setSendItemids] = useState<string[]>([])
  const [pendingSend, setPendingSend] = useState('')
  const [sendSide, setSendSide] = useState<Side>('source')
  const [recvItemids, setRecvItemids] = useState<string[]>([])
  const [pendingRecv, setPendingRecv] = useState('')
  const [recvSide, setRecvSide] = useState<Side>('source')
  const [flowStyle, setFlowStyle] = useState('dot')

  // Send/Recv display settings: direction, color, thresholds
  const [sendDir, setSendDir] = useState<'up' | 'right'>('up')
  const [recvDir, setRecvDir] = useState<'down' | 'left'>('down')
  const [sendColor, setSendColor] = useState('#00d4ff')
  const [recvColor, setRecvColor] = useState('#00ff88')
  const [sendThresholds, setSendThresholds] = useState<Array<{ value: number; color: string }>>([])
  const [recvThresholds, setRecvThresholds] = useState<Array<{ value: number; color: string }>>([])

  const [sourceTriggers, setSourceTriggers] = useState<ZabbixTrigger[]>([])
  const [targetTriggers, setTargetTriggers] = useState<ZabbixTrigger[]>([])
  const [sourceItems, setSourceItems] = useState<ZabbixItem[]>([])
  const [targetItems, setTargetItems] = useState<ZabbixItem[]>([])
  const [loadingSource, setLoadingSource] = useState(false)
  const [loadingTarget, setLoadingTarget] = useState(false)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const isEdit = !!editItem

  useEffect(() => {
    if (editItem) {
      setSourceId(editItem.sourceId || '')
      setTargetId(editItem.targetId || '')
      setLabel(editItem.label || '')
      setTriggers(Array.isArray(editItem.triggers) ? editItem.triggers : [])
      setTriggerSide((editItem.triggerSide || 'source') as Side)
      setBandwidthItemids(Array.isArray(editItem.bandwidthItemids) ? editItem.bandwidthItemids : [])
      setBandwidthSide((editItem.bandwidthSide || 'source') as Side)
      setSendItemids(Array.isArray(editItem.sendItemids) ? editItem.sendItemids : [])
      setSendSide((editItem.sendSide || 'source') as Side)
      setRecvItemids(Array.isArray(editItem.recvItemids) ? editItem.recvItemids : [])
      setRecvSide((editItem.recvSide || 'source') as Side)
      setFlowStyle(editItem.flowStyle || 'dot')
      setSendDir((editItem.sendDir === 'right' ? 'right' : 'up'))
      setRecvDir((editItem.recvDir === 'left' ? 'left' : 'down'))
      setSendColor(editItem.sendColor || '#00d4ff')
      setRecvColor(editItem.recvColor || '#00ff88')
      setSendThresholds(Array.isArray(editItem.sendThresholds) ? editItem.sendThresholds : [])
      setRecvThresholds(Array.isArray(editItem.recvThresholds) ? editItem.recvThresholds : [])
    } else if (fixedEndpoints) {
      setSourceId(fixedEndpoints.sourceId)
      setTargetId(fixedEndpoints.targetId)
      setLabel(''); setTriggers([]); setTriggerSide('source')
      setBandwidthItemids([]); setPendingBandwidth(''); setBandwidthSide('source')
      setSendItemids([]); setPendingSend(''); setSendSide('source')
      setRecvItemids([]); setPendingRecv(''); setRecvSide('source')
      setFlowStyle('dot')
      setSendDir('up'); setRecvDir('down')
      setSendColor('#00d4ff'); setRecvColor('#00ff88')
      setSendThresholds([]); setRecvThresholds([])
    } else {
      setSourceId(''); setTargetId(''); setLabel('')
      setTriggers([]); setTriggerSide('source')
      setBandwidthItemids([]); setPendingBandwidth(''); setBandwidthSide('source')
      setSendItemids([]); setPendingSend(''); setSendSide('source')
      setRecvItemids([]); setPendingRecv(''); setRecvSide('source')
      setFlowStyle('dot')
      setSendDir('up'); setRecvDir('down')
      setSendColor('#00d4ff'); setRecvColor('#00ff88')
      setSendThresholds([]); setRecvThresholds([])
    }
    setError('')
  }, [editItem, open, fixedEndpoints])

  const sourceDevice = devices.find(d => d.id === sourceId)
  const targetDevice = devices.find(d => d.id === targetId)

  useEffect(() => {
    if (!open || !sourceDevice?.hostid) {
      setSourceTriggers([]); setSourceItems([]); return
    }
    setLoadingSource(true)
    Promise.all([
      fetch(`/api/topology/zabbix/triggers?hostid=${sourceDevice.hostid}`).then(r => r.json()).catch(() => ({ success: false })),
      fetch(`/api/topology/zabbix/items?hostid=${sourceDevice.hostid}`).then(r => r.json()).catch(() => ({ success: false })),
    ]).then(([t, i]) => {
      setSourceTriggers(t.success ? (t.data || []) : [])
      setSourceItems(i.success ? (i.data || []) : [])
    }).finally(() => setLoadingSource(false))
  }, [sourceId, open, sourceDevice])

  useEffect(() => {
    if (!open || !targetDevice?.hostid) {
      setTargetTriggers([]); setTargetItems([]); return
    }
    setLoadingTarget(true)
    Promise.all([
      fetch(`/api/topology/zabbix/triggers?hostid=${targetDevice.hostid}`).then(r => r.json()).catch(() => ({ success: false })),
      fetch(`/api/topology/zabbix/items?hostid=${targetDevice.hostid}`).then(r => r.json()).catch(() => ({ success: false })),
    ]).then(([t, i]) => {
      setTargetTriggers(t.success ? (t.data || []) : [])
      setTargetItems(i.success ? (i.data || []) : [])
    }).finally(() => setLoadingTarget(false))
  }, [targetId, open, targetDevice])

  if (!open) return null

  const handleSave = async () => {
    setError('')
    if (!sourceId || !targetId) {
      setError('请选择源设备和目标设备')
      return
    }
    if (sourceId === targetId) {
      setError('源设备和目标设备不能相同')
      return
    }
    if (!isEdit && !topologyId) {
      setError('拓扑图ID不能为空')
      return
    }
    setSaving(true)
    const url = isEdit ? `/api/topology/links/${editItem.id}` : '/api/topology/links'
    const method = isEdit ? 'PUT' : 'POST'
    // Calculate edgeCombo based on source/target device positions
    const srcDev = devices.find(d => d.id === sourceId)
    const tgtDev = devices.find(d => d.id === targetId)
    let edgeCombo = 'hr'
    if (srcDev && tgtDev) {
      const dx = tgtDev.x - srcDev.x
      const dy = tgtDev.y - srcDev.y
      if (Math.abs(dx) >= Math.abs(dy)) edgeCombo = dx >= 0 ? 'hr' : 'hl'
      else edgeCombo = dy >= 0 ? 'vd' : 'vu'
    }
    const body: SaveLinkBody = {
      sourceId, targetId,
      label: label || null,
      triggers,
      triggerSide,
      bandwidthItemids,
      bandwidthSide,
      sendItemids,
      sendSide,
      recvItemids,
      recvSide,
      flowStyle,
      sendDir, recvDir,
      sendColor, recvColor,
      sendThresholds, recvThresholds,
    }
    if (!isEdit) { body.topologyId = topologyId; body.edgeCombo = edgeCombo }
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json()
    setSaving(false)
    if (d.success) { onSaved(); onClose() }
    else setError(d.message || '保存失败')
  }

  const filterTraffic = (items: ZabbixItem[]) => items.filter(i =>
    /traffic|net|流量|带宽|发送|接收|in|out|bps/i.test(i.name) || /net\.if|ifHC/i.test(i.key_)
  )

  const filterBandwidth = (items: ZabbixItem[]) => items.filter(i =>
    /speed|bandwidth|带宽|速率|端口|duplex|双工|link/i.test(i.name) || /ifSpeed|ifType|net\.if\.speed/i.test(i.key_)
  )

  // Per-item side data
  const triggersFor = (side: Side) => side === 'source' ? sourceTriggers : targetTriggers
  const itemsFor = (side: Side) => side === 'source' ? sourceItems : targetItems
  const loadingFor = (side: Side) => side === 'source' ? loadingSource : loadingTarget
  const hostOkFor = (side: Side) => !!((side === 'source' ? sourceDevice : targetDevice)?.hostid)
  const deviceNameFor = (side: Side) => (side === 'source' ? sourceDevice : targetDevice)?.name || '未选择'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[600px] shadow-2xl shadow-[var(--accent-secondary)]/5 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2">
            <Link2 size={18} className="text-[var(--accent-secondary)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">{isEdit ? '编辑连线' : '配置连线'}</h3>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Endpoints display (read-only) */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">连接设备</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-2 rounded-lg bg-[var(--accent-color)]/5 border border-[var(--accent-color)]/20 text-xs">
                <div className="text-[10px] text-[var(--text-muted)]">源设备 <span className="text-[var(--accent-color)]">●</span></div>
                <div className="text-[var(--accent-color)] font-medium truncate">{sourceDevice?.name || '未选择'}</div>
              </div>
              <Link2 size={16} className="text-[var(--text-muted)] shrink-0" />
              <div className="flex-1 px-3 py-2 rounded-lg bg-[var(--accent-secondary)]/5 border border-[var(--accent-secondary)]/20 text-xs">
                <div className="text-[10px] text-[var(--text-muted)]">目标设备 <span className="text-[var(--accent-secondary)]">●</span></div>
                <div className="text-[var(--accent-secondary)] font-medium truncate">{targetDevice?.name || '未选择'}</div>
              </div>
            </div>
            {(!sourceDevice?.hostid || !targetDevice?.hostid) && (
              <p className="text-[10px] text-yellow-400 mt-1.5">
                提示：{!sourceDevice?.hostid && '源设备'}{!sourceDevice?.hostid && !targetDevice?.hostid && '、'}{!targetDevice?.hostid && '目标设备'}未关联 Zabbix 主机，对应侧不可选。
              </p>
            )}
            <p className="text-[10px] text-[var(--text-muted)] mt-1.5">下方每个监控项可点击 <span className="text-[var(--accent-color)]">●源</span> / <span className="text-[var(--accent-secondary)]">●目标</span> 独立切换来源设备</p>
          </div>

          {/* Label */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">连线标签（可选）</label>
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="例如：eth0、上联链路、GE0/0/1"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)]" />
          </div>

          {/* Flow style */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">数据流动样式</label>
            <select
              value={flowStyle}
              onChange={(e) => setFlowStyle(e.target.value)}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)]"
            >
              {FLOW_STYLES.map(s => (
                <option key={s.id} value={s.id}>{s.name} — {s.desc}</option>
              ))}
            </select>
            <svg viewBox="0 0 80 8" className="w-full h-2 mt-2">
              {flowStyle === 'dash' && <line x1="0" y1="4" x2="80" y2="4" stroke="var(--accent-secondary)" strokeWidth="2" strokeDasharray="4 6"><animate attributeName="stroke-dashoffset" from="0" to="-20" dur="0.8s" repeatCount="indefinite" /></line>}
              {flowStyle === 'long' && <line x1="0" y1="4" x2="80" y2="4" stroke="var(--accent-secondary)" strokeWidth="2" strokeDasharray="20 16"><animate attributeName="stroke-dashoffset" from="0" to="-36" dur="1.5s" repeatCount="indefinite" /></line>}
              {flowStyle === 'dot' && <>
                <line x1="0" y1="4" x2="80" y2="4" stroke="var(--accent-secondary)" strokeWidth="1.5" strokeOpacity="0.4" />
                <circle r="2.5" fill="var(--accent-secondary)"><animateMotion dur="1.6s" repeatCount="indefinite" path="M0,0 L80,0" /></circle>
              </>}
            </svg>
          </div>

          {/* Trigger - multi-select with per-link side switch */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
                <Zap size={11} /> 触发器（触发时对应连线变红，可添加多条）
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => { setTriggerSide('source'); setTriggers([]); setPendingTrigger('') }}
                  disabled={!hostOkFor('source')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${triggerSide === 'source' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                  title={deviceNameFor('source')}
                >● 源</button>
                <button
                  type="button"
                  onClick={() => { setTriggerSide('target'); setTriggers([]); setPendingTrigger('') }}
                  disabled={!hostOkFor('target')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${triggerSide === 'target' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                  title={deviceNameFor('target')}
                >● 目标</button>
              </div>
            </div>

            {/* Added triggers list */}
            <div className="space-y-1 mb-2">
              {triggers.length === 0 && (
                <p className="text-[10px] text-[var(--text-muted)] px-1">未添加触发器（连线始终绿色，1 条线）</p>
              )}
              {triggers.map(tid => {
                const t = triggersFor(triggerSide).find(x => x.triggerid === tid)
                return (
                  <div key={tid} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)]">
                    <Zap size={11} className="text-[#ef4444] shrink-0" />
                    <span className="flex-1 text-xs text-[var(--text-secondary)] truncate">
                      {t ? `[${PRIORITY_LABELS[t.priority] || t.priority}] ${t.description}` : `触发器 ${tid}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTriggers(triggers.filter(x => x !== tid))}
                      className="text-[var(--text-muted)] hover:text-red-400 shrink-0"
                    >×</button>
                  </div>
                )
              })}
            </div>

            {/* Add trigger select */}
            <select
              value={pendingTrigger}
              onChange={(e) => {
                const v = e.target.value
                if (v && !triggers.includes(v)) setTriggers([...triggers, v])
                setPendingTrigger('')
              }}
              disabled={!hostOkFor(triggerSide)}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)] disabled:opacity-50"
            >
              <option value="">+ 添加触发器…</option>
              {triggersFor(triggerSide).filter(t => !triggers.includes(t.triggerid)).map(t => (
                <option key={t.triggerid} value={t.triggerid}>[{PRIORITY_LABELS[t.priority] || t.priority}] {t.description}</option>
              ))}
            </select>
            {loadingFor(triggerSide) && <p className="text-[10px] text-[var(--text-muted)] mt-1">加载中...</p>}
          </div>

          {/* Bandwidth / Port speed section (multi-item, summed) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
                <Gauge size={12} className="text-[var(--accent-color)]" /> 带宽 / 端口速率（多个相加）
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => { setBandwidthSide('source'); setBandwidthItemids([]); setPendingBandwidth('') }}
                  disabled={!hostOkFor('source')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${bandwidthSide === 'source' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                  title={deviceNameFor('source')}
                >● 源</button>
                <button
                  type="button"
                  onClick={() => { setBandwidthSide('target'); setBandwidthItemids([]); setPendingBandwidth('') }}
                  disabled={!hostOkFor('target')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${bandwidthSide === 'target' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                  title={deviceNameFor('target')}
                >● 目标</button>
              </div>
            </div>
            <div className="space-y-1 mb-2">
              {bandwidthItemids.length === 0 && <p className="text-[10px] text-[var(--text-muted)] px-1">未添加监控项</p>}
              {bandwidthItemids.map(iid => {
                const it = itemsFor(bandwidthSide).find(x => x.itemid === iid)
                return (
                  <div key={iid} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)]">
                    <Gauge size={11} className="text-[var(--accent-color)] shrink-0" />
                    <span className="flex-1 text-xs text-[var(--text-secondary)] truncate">{it ? it.name : `监控项 ${iid}`}</span>
                    <button type="button" onClick={() => setBandwidthItemids(bandwidthItemids.filter(x => x !== iid))} className="text-[var(--text-muted)] hover:text-red-400 shrink-0">×</button>
                  </div>
                )
              })}
            </div>
            <select value={pendingBandwidth} onChange={(e) => { const v = e.target.value; if (v && !bandwidthItemids.includes(v)) setBandwidthItemids([...bandwidthItemids, v]); setPendingBandwidth('') }} disabled={!hostOkFor(bandwidthSide)}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)] disabled:opacity-50">
              <option value="">+ 添加监控项…</option>
              {filterBandwidth(itemsFor(bandwidthSide)).filter(i => !bandwidthItemids.includes(i.itemid)).length > 0 && (
                <optgroup label="=== 速率/带宽相关 ===">
                  {filterBandwidth(itemsFor(bandwidthSide)).filter(i => !bandwidthItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
                </optgroup>
              )}
              <optgroup label="=== 全部监控项 ===">
                {itemsFor(bandwidthSide).slice(0, 100).filter(i => !bandwidthItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
              </optgroup>
            </select>
            {loadingFor(bandwidthSide) && <p className="text-[10px] text-[var(--text-muted)] mt-1">加载中...</p>}
          </div>

          {/* Traffic section (Send TX / Recv RX, multi-item summed) */}
          <div className="p-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)]">
            <div className="flex items-center gap-1.5 mb-3">
              <Activity size={12} className="text-[var(--accent-color)]" />
              <span className="text-xs font-medium text-[var(--text-secondary)]">流量监控（多个相加）</span>
            </div>

            {/* Send (TX) */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] text-[var(--text-secondary)] flex items-center gap-1">
                  <ArrowUp size={10} className="text-[var(--accent-color)]" /> 发送流量（TX）
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setSendSide('source'); setSendItemids([]); setPendingSend('') }}
                    disabled={!hostOkFor('source')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${sendSide === 'source' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                    title={deviceNameFor('source')}
                  >● 源</button>
                  <button
                    type="button"
                    onClick={() => { setSendSide('target'); setSendItemids([]); setPendingSend('') }}
                    disabled={!hostOkFor('target')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${sendSide === 'target' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                    title={deviceNameFor('target')}
                  >● 目标</button>
                </div>
              </div>
              <div className="space-y-1 mb-2">
                {sendItemids.length === 0 && <p className="text-[10px] text-[var(--text-muted)] px-1">未添加监控项</p>}
                {sendItemids.map(iid => {
                  const it = itemsFor(sendSide).find(x => x.itemid === iid)
                  return (
                    <div key={iid} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
                      <ArrowUp size={10} className="text-[var(--accent-color)] shrink-0" />
                      <span className="flex-1 text-xs text-[var(--text-secondary)] truncate">{it ? it.name : `监控项 ${iid}`}</span>
                      <button type="button" onClick={() => setSendItemids(sendItemids.filter(x => x !== iid))} className="text-[var(--text-muted)] hover:text-red-400 shrink-0">×</button>
                    </div>
                  )
                })}
              </div>
              <select value={pendingSend} onChange={(e) => { const v = e.target.value; if (v && !sendItemids.includes(v)) setSendItemids([...sendItemids, v]); setPendingSend('') }} disabled={!hostOkFor(sendSide)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-color)] disabled:opacity-50">
                <option value="">+ 添加监控项…</option>
                {filterTraffic(itemsFor(sendSide)).filter(i => !sendItemids.includes(i.itemid)).length > 0 && (
                  <optgroup label="=== 流量相关 ===">
                    {filterTraffic(itemsFor(sendSide)).filter(i => !sendItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="=== 全部监控项 ===">
                  {itemsFor(sendSide).slice(0, 100).filter(i => !sendItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
                </optgroup>
              </select>
              {/* Send display: direction + color + thresholds */}
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="text-[10px] text-[var(--text-muted)]">方向</span>
                <button type="button" onClick={() => setSendDir('up')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${sendDir === 'up' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>↑</button>
                <button type="button" onClick={() => setSendDir('right')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${sendDir === 'right' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>→</button>
                <span className="text-[10px] text-[var(--text-muted)] ml-1">颜色</span>
                <input type="color" value={sendColor} onChange={(e) => setSendColor(e.target.value)} className="w-5 h-5 rounded cursor-pointer bg-transparent border border-[var(--border-color)]" />
                <span className="text-[10px] text-[var(--text-muted)] ml-1">阈值变色 (Mbps)</span>
                <button type="button" onClick={() => setSendThresholds([...sendThresholds, { value: 0, color: '#facc15' }])} className="text-[10px] text-[var(--accent-color)] hover:text-[var(--accent-secondary)]">+ 添加</button>
              </div>
              {sendThresholds.map((t, i) => (
                <div key={i} className="flex items-center gap-1.5 mt-1 px-2 py-1 rounded bg-[var(--bg-input)] border border-[var(--border-color)]">
                  <span className="text-[10px] text-[var(--text-muted)]">≥</span>
                  <input type="number" value={t.value} onChange={(e) => setSendThresholds(sendThresholds.map((th, idx) => idx === i ? { ...th, value: parseFloat(e.target.value) || 0 } : th))} className="w-20 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-0.5 text-[10px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-color)]" placeholder="Mbps" />
                  <input type="color" value={t.color} onChange={(e) => setSendThresholds(sendThresholds.map((th, idx) => idx === i ? { ...th, color: e.target.value } : th))} className="w-5 h-5 rounded cursor-pointer bg-transparent border border-[var(--border-color)]" />
                  <button type="button" onClick={() => setSendThresholds(sendThresholds.filter((_, idx) => idx !== i))} className="text-[var(--text-muted)] hover:text-red-400 ml-auto text-xs">×</button>
                </div>
              ))}
            </div>

            {/* Recv (RX) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] text-[var(--text-secondary)] flex items-center gap-1">
                  <ArrowDown size={10} className="text-[var(--accent-secondary)]" /> 接收流量（RX）
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setRecvSide('source'); setRecvItemids([]); setPendingRecv('') }}
                    disabled={!hostOkFor('source')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${recvSide === 'source' ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                    title={deviceNameFor('source')}
                  >● 源</button>
                  <button
                    type="button"
                    onClick={() => { setRecvSide('target'); setRecvItemids([]); setPendingRecv('') }}
                    disabled={!hostOkFor('target')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors disabled:opacity-30 ${recvSide === 'target' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}
                    title={deviceNameFor('target')}
                  >● 目标</button>
                </div>
              </div>
              <div className="space-y-1 mb-2">
                {recvItemids.length === 0 && <p className="text-[10px] text-[var(--text-muted)] px-1">未添加监控项</p>}
                {recvItemids.map(iid => {
                  const it = itemsFor(recvSide).find(x => x.itemid === iid)
                  return (
                    <div key={iid} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)]">
                      <ArrowDown size={10} className="text-[var(--accent-secondary)] shrink-0" />
                      <span className="flex-1 text-xs text-[var(--text-secondary)] truncate">{it ? it.name : `监控项 ${iid}`}</span>
                      <button type="button" onClick={() => setRecvItemids(recvItemids.filter(x => x !== iid))} className="text-[var(--text-muted)] hover:text-red-400 shrink-0">×</button>
                    </div>
                  )
                })}
              </div>
              <select value={pendingRecv} onChange={(e) => { const v = e.target.value; if (v && !recvItemids.includes(v)) setRecvItemids([...recvItemids, v]); setPendingRecv('') }} disabled={!hostOkFor(recvSide)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)] disabled:opacity-50">
                <option value="">+ 添加监控项…</option>
                {filterTraffic(itemsFor(recvSide)).filter(i => !recvItemids.includes(i.itemid)).length > 0 && (
                  <optgroup label="=== 流量相关 ===">
                    {filterTraffic(itemsFor(recvSide)).filter(i => !recvItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="=== 全部监控项 ===">
                  {itemsFor(recvSide).slice(0, 100).filter(i => !recvItemids.includes(i.itemid)).map(i => <option key={i.itemid} value={i.itemid}>{i.name}</option>)}
                </optgroup>
              </select>
              {/* Recv display: direction + color + thresholds */}
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="text-[10px] text-[var(--text-muted)]">方向</span>
                <button type="button" onClick={() => setRecvDir('down')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${recvDir === 'down' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>↓</button>
                <button type="button" onClick={() => setRecvDir('left')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${recvDir === 'left' ? 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}`}>←</button>
                <span className="text-[10px] text-[var(--text-muted)] ml-1">颜色</span>
                <input type="color" value={recvColor} onChange={(e) => setRecvColor(e.target.value)} className="w-5 h-5 rounded cursor-pointer bg-transparent border border-[var(--border-color)]" />
                <span className="text-[10px] text-[var(--text-muted)] ml-1">阈值变色 (Mbps)</span>
                <button type="button" onClick={() => setRecvThresholds([...recvThresholds, { value: 0, color: '#facc15' }])} className="text-[10px] text-[var(--accent-secondary)] hover:text-[var(--accent-color)]">+ 添加</button>
              </div>
              {recvThresholds.map((t, i) => (
                <div key={i} className="flex items-center gap-1.5 mt-1 px-2 py-1 rounded bg-[var(--bg-input)] border border-[var(--border-color)]">
                  <span className="text-[10px] text-[var(--text-muted)]">≥</span>
                  <input type="number" value={t.value} onChange={(e) => setRecvThresholds(recvThresholds.map((th, idx) => idx === i ? { ...th, value: parseFloat(e.target.value) || 0 } : th))} className="w-20 bg-[var(--bg-card)] border border-[var(--border-color)] rounded px-2 py-0.5 text-[10px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)]" placeholder="Mbps" />
                  <input type="color" value={t.color} onChange={(e) => setRecvThresholds(recvThresholds.map((th, idx) => idx === i ? { ...th, color: e.target.value } : th))} className="w-5 h-5 rounded cursor-pointer bg-transparent border border-[var(--border-color)]" />
                  <button type="button" onClick={() => setRecvThresholds(recvThresholds.filter((_, idx) => idx !== i))} className="text-[var(--text-muted)] hover:text-red-400 ml-auto text-xs">×</button>
                </div>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 px-5 py-4 border-t border-[var(--border-color)] shrink-0">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">取消</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-secondary)] to-[var(--accent-color)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50">{saving ? '保存中...' : '保存'}</button>
        </div>
      </div>
    </div>
  )
}
