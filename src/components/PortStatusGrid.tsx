import { useMemo } from 'react'
import { Bell } from 'lucide-react'
import { formatBitrate, convertToBaseUnit, getUnitType } from '../utils/formatValue'

export type NetworkPortType = 'FE' | 'GE' | 'TE' | 'OTHER'

export interface NetworkPort {
  itemid: string
  index: number
  name: string
  status: number
  member?: number
  type: NetworkPortType
  portNumber: number
  speedMbps: number
  alias?: string
  hasAlert?: boolean
  alertDescs?: string[]
  sendUtil?: number
  recvUtil?: number
  sendValue?: number
  recvValue?: number
  sendUnit?: string
  recvUnit?: string
  sendDrops?: number
  sendErrors?: number
  recvDrops?: number
  recvErrors?: number
  // 预解析的流量/丢包错误监控项 itemid，供 port-traffic 直接 history.get 使用
  sendItemid?: string
  recvItemid?: string
  sendDropsItemid?: string
  sendErrorsItemid?: string
  recvDropsItemid?: string
  recvErrorsItemid?: string
}

interface PortStatusGridProps {
  ports: NetworkPort[]
  selectedPorts?: NetworkPort[]
  onToggle?: (port: NetworkPort, multi: boolean) => void
}

function groupPortsByMember(ports: NetworkPort[]) {
  const memberMap = new Map<number, NetworkPort[]>()
  for (const p of ports) {
    const member = p.member || 0
    if (!memberMap.has(member)) memberMap.set(member, [])
    memberMap.get(member)!.push(p)
  }
  for (const list of memberMap.values()) {
    list.sort((a, b) => a.portNumber - b.portNumber)
  }
  return memberMap
}

function chunkPorts<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size))
  }
  return chunks
}

export function formatUtil(value: number | undefined): string {
  if (value === undefined || isNaN(value)) return '-'
  return value.toFixed(2) + '%'
}

function toBps(value: number, unit: string | undefined): number {
  const u = (unit || '').toLowerCase().trim()
  if (!u) return value * 8 // Zabbix 默认无单位流量监控项为 bytes/s
  const type = getUnitType(u)
  if (type === 'B') return convertToBaseUnit(value, u) * 8
  if (type === 'bps') return convertToBaseUnit(value, u)
  return value * 8
}

function formatTraffic(value: number | undefined, unit: string | undefined): string {
  if (value === undefined || isNaN(value)) return '-'
  const bps = toBps(value, unit)
  return formatBitrate(bps)
}

function formatBandwidth(mbps: number): string {
  if (!mbps || mbps <= 0) return '-'
  return formatBitrate(mbps * 1000000)
}

// 丢包数/错误包数：可能为整数，也可能为浮点数；默认显示原始值，过大时使用千分位
function formatCount(value: number | undefined): string {
  if (value === undefined || isNaN(value)) return '-'
  if (Math.abs(value) >= 1000) {
    return Math.round(value).toLocaleString('en-US')
  }
  return String(value)
}

export function buildPortTooltip(port: NetworkPort): string {
  const nameLine = port.alias ? `${port.name} (${port.alias})` : port.name
  const statusText = port.status === 1
    ? (port.hasAlert ? '错误' : '正常')
    : port.status === 2
      ? '离线'
      : '未知'
  return [
    nameLine,
    `状态：${statusText}`,
    `带宽：${formatBandwidth(port.speedMbps)}`,
    `发送：${formatTraffic(port.sendValue, port.sendUnit)} / ${formatUtil(port.sendUtil)}`,
    `接收：${formatTraffic(port.recvValue, port.recvUnit)} / ${formatUtil(port.recvUtil)}`,
    `发送丢包数：${formatCount(port.sendDrops)}`,
    `发送错误包数：${formatCount(port.sendErrors)}`,
    `接收丢包数：${formatCount(port.recvDrops)}`,
    `接收错误包数：${formatCount(port.recvErrors)}`,
  ].join('\n')
}

export function getPortColor(port: NetworkPort): string {
  if (port.status !== 1) {
    return port.status === 2 ? '#1a1a1a' : '#4a6a8a'
  }
  if (port.hasAlert) return '#f44336'
  if (port.speedMbps > 0 && port.speedMbps < 1000) return '#ff9800'
  return '#4CAF50'
}

export function buildAlertTooltip(ports: NetworkPort[]): string {
  const alertPorts = ports.filter(p => p.hasAlert)
  if (alertPorts.length === 0) return ''
  const lines: string[] = []
  let total = 0
  for (const p of alertPorts) {
    const descs = p.alertDescs || ['有告警']
    total += descs.length
    const label = p.alias ? `${p.name} (${p.alias})` : p.name
    for (const desc of descs) {
      lines.push(`⚠ ${label} - ${desc}`)
    }
  }
  return [`活动告警（${total}）`, ...lines].join('\n')
}

export function AlertBadge({ ports }: { ports: NetworkPort[] }) {
  const count = ports.reduce((sum, p) => sum + (p.alertDescs?.length || 0), 0)
  if (count === 0) return null
  return (
    <div
      className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium text-white bg-[#f44336]/90 cursor-help animate-[port-blink_1.4s_ease-in-out_infinite]"
      title={buildAlertTooltip(ports)}
    >
      <Bell size={12} />
      <span>{count}</span>
    </div>
  )
}

function getUtilization(port: NetworkPort): number {
  const send = port.sendUtil ?? 0
  const recv = port.recvUtil ?? 0
  return Math.max(send, recv)
}

function PortBlock({ port, selected, onToggle }: { port: NetworkPort | undefined; selected?: boolean; onToggle?: (port: NetworkPort, multi: boolean) => void }) {
  if (!port) return <div className="w-8 h-8 rounded-sm bg-transparent" />
  const color = getPortColor(port)
  const isUp = port.status === 1
  const interactive = !!onToggle
  const baseClass = `w-8 h-8 rounded-sm flex items-center justify-center text-[9px] font-medium text-white ${isUp ? 'animate-[port-blink_1s_ease-in-out_infinite]' : ''}`
  const selectClass = selected
    ? 'ring-2 ring-[var(--accent-color)] ring-offset-1 ring-offset-[var(--bg-secondary)]'
    : interactive ? 'hover:ring-2 hover:ring-[var(--accent-color)]/50' : ''
  const block = (
    <div className="flex flex-col items-center gap-0.5">
      <div
        className={`${baseClass} ${selectClass} ${interactive ? 'cursor-pointer' : ''}`}
        style={{ backgroundColor: color }}
        title={buildPortTooltip(port)}
      >
        {String(port.portNumber)}
      </div>
      <UtilBar util={getUtilization(port)} />
    </div>
  )
  if (!interactive) return block
  return (
    <button
      type="button"
      onClick={e => onToggle(port, e.metaKey || e.ctrlKey)}
      className="bg-transparent border-0 p-0"
    >
      {block}
    </button>
  )
}

function UtilBar({ util }: { util: number }) {
  const width = Math.min(Math.max(util, 0), 100)
  return (
    <div className="w-8 h-[5px] bg-[var(--bg-active)] rounded-full overflow-hidden" title={`利用率：${formatUtil(util)}`}>
      <div
        className="h-full bg-[var(--accent-color)] rounded-full"
        style={{ width: `${width}%` }}
      />
    </div>
  )
}

export default function PortStatusGrid({ ports, selectedPorts, onToggle }: PortStatusGridProps) {
  const grouped = useMemo(() => groupPortsByMember(ports), [ports])
  const selectedIdSet = useMemo(() => new Set((selectedPorts || []).map(p => p.itemid)), [selectedPorts])

  if (ports.length === 0) {
    return <div className="text-xs text-[#4a6a8a]">暂无端口数据</div>
  }

  return (
    <div className="flex flex-col gap-5">
      {Array.from(grouped.entries()).map(([member, list]) => {
        const chunks = chunkPorts(list, 12)
        return (
          <div key={member} className="flex flex-col gap-3">
            {member > 0 && <div className="text-xs font-medium text-[var(--text-secondary)]">成员 {member}</div>}
            <div className="flex flex-wrap gap-4">
              {chunks.map((chunk, ci) => {
                const cols = Math.ceil(chunk.length / 2)
                return (
                  <div key={ci} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {Array.from({ length: cols }).map((_, colIdx) => {
                      const top = chunk[colIdx * 2]
                      const bottom = chunk[colIdx * 2 + 1]
                      return (
                        <div key={colIdx} className="flex flex-col gap-1 items-center">
                          <PortBlock port={top} selected={top ? selectedIdSet.has(top.itemid) : false} onToggle={onToggle} />
                          <PortBlock port={bottom} selected={bottom ? selectedIdSet.has(bottom.itemid) : false} onToggle={onToggle} />
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
