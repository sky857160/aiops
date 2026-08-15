import crypto from 'crypto'
import db from '../db.js'

export interface Topology {
  id: string
  name: string
  backgroundType: string
  createdAt: string
}

export interface TopologyDevice {
  id: string
  topologyId: string
  name: string
  hostid: string | null
  ip: string | null
  iconId: string | null
  iconData?: string | null
  x: number
  y: number
  size: number
  createdAt: string
}

export interface TopologyLink {
  id: string
  topologyId: string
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
  edgeCombo: string  // 'hr' | 'hl' | 'vd' | 'vu' - locked edge combination
  sendDir: string    // 'up' | 'right'
  recvDir: string    // 'down' | 'left'
  sendColor: string
  recvColor: string
  sendThresholds: Array<{ value: number; color: string }>
  recvThresholds: Array<{ value: number; color: string }>
  createdAt: string
}

export interface TopologyIcon {
  id: string
  name: string
  data: string
  createdAt: string
}

function parseThresholds(raw: string | null | undefined): Array<{ value: number; color: string }> {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((t: unknown) => {
      const item = t as Record<string, unknown>
      return typeof item.value === 'number' && typeof item.color === 'string'
    }) as Array<{ value: number; color: string }>
  } catch {
    return []
  }
}

// ===== Topologies =====
export function getAllTopologies(): Topology[] {
  const rows = db.prepare('SELECT * FROM topologies ORDER BY created_at DESC').all() as Record<string, unknown>[]
  return rows.map(r => ({
    id: r.id as string,
    name: r.name as string,
    backgroundType: (r.background_type as string) || 'gradient',
    createdAt: r.created_at as string,
  }))
}

export function getTopology(id: string): Topology | undefined {
  const row = db.prepare('SELECT * FROM topologies WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!row) return undefined
  return {
    id: row.id as string,
    name: row.name as string,
    backgroundType: (row.background_type as string) || 'gradient',
    createdAt: row.created_at as string,
  }
}

export function createTopology(data: { name: string }): Topology {
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO topologies (id, name, background_type) VALUES (?, ?, ?)').run(id, data.name, 'gradient')
  return getTopology(id)!
}

export function updateTopology(id: string, data: { name?: string; backgroundType?: string }): boolean {
  const sets: string[] = []
  const vals: (string | undefined)[] = []
  if (data.name !== undefined) { sets.push('name = ?'); vals.push(data.name) }
  if (data.backgroundType !== undefined) { sets.push('background_type = ?'); vals.push(data.backgroundType) }
  if (sets.length === 0) return false
  vals.push(id)
  const r = db.prepare(`UPDATE topologies SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
  return r.changes > 0
}

export function deleteTopology(id: string): boolean {
  const r = db.prepare('DELETE FROM topologies WHERE id = ?').run(id)
  return r.changes > 0
}

export function exportTopology(id: string): { topology: Topology; devices: TopologyDevice[]; links: TopologyLink[] } | null {
  const topology = getTopology(id)
  if (!topology) return null
  const devices = getAllDevices(id)
  const links = getAllLinks(id)
  return { topology, devices, links }
}

export function importTopology(data: { name: string; devices?: Record<string, unknown>[]; links?: Record<string, unknown>[] }): Topology {
  const topology = createTopology({ name: data.name })
  const topologyId = topology.id

  // Import devices
  const deviceMap: Record<string, string> = {} // old id -> new id
  for (const d of (data.devices || [])) {
    const newDevice = createDevice({
      topologyId,
      name: d.name as string,
      hostid: d.hostid as string | null | undefined,
      ip: d.ip as string | null | undefined,
      iconId: d.iconId as string | null | undefined,
      x: d.x as number | undefined,
      y: d.y as number | undefined,
      size: d.size as number | undefined,
    })
    deviceMap[d.id as string] = newDevice.id
  }

  // Import links (must remap source/target ids)
  for (const l of (data.links || [])) {
    const sourceId = deviceMap[l.sourceId as string] || (l.sourceId as string)
    const targetId = deviceMap[l.targetId as string] || (l.targetId as string)
    createLink({
      topologyId,
      sourceId,
      targetId,
      label: l.label as string | null | undefined,
      triggers: l.triggers as string[] | undefined,
      triggerSide: l.triggerSide as string | undefined,
      bandwidthItemids: l.bandwidthItemids as string[] | undefined,
      bandwidthSide: l.bandwidthSide as string | undefined,
      sendItemids: l.sendItemids as string[] | undefined,
      sendSide: l.sendSide as string | undefined,
      recvItemids: l.recvItemids as string[] | undefined,
      recvSide: l.recvSide as string | undefined,
      flowStyle: l.flowStyle as string | undefined,
      edgeCombo: l.edgeCombo as string | undefined,
    })
  }

  return topology
}

// ===== Devices =====
export function getAllDevices(topologyId?: string): TopologyDevice[] {
  let rows: Record<string, unknown>[]
  if (topologyId) {
    rows = db.prepare(`
      SELECT d.*, i.data as icon_data
      FROM topology_devices d
      LEFT JOIN topology_icons i ON d.icon_id = i.id
      WHERE d.topology_id = ?
      ORDER BY d.created_at ASC
    `).all(topologyId) as Record<string, unknown>[]
  } else {
    rows = db.prepare(`
      SELECT d.*, i.data as icon_data
      FROM topology_devices d
      LEFT JOIN topology_icons i ON d.icon_id = i.id
      ORDER BY d.created_at ASC
    `).all() as Record<string, unknown>[]
  }
  return rows.map(r => ({
    id: r.id as string,
    topologyId: r.topology_id as string,
    name: r.name as string,
    hostid: r.hostid as string | null,
    ip: (r.ip as string | null) ?? null,
    iconId: r.icon_id as string | null,
    iconData: r.icon_data as string | null | undefined,
    x: r.x as number,
    y: r.y as number,
    size: (r.size ?? 40) as number,
    createdAt: r.created_at as string,
  }))
}

export function createDevice(data: { topologyId: string; name: string; hostid?: string | null; ip?: string | null; iconId?: string | null; x?: number; y?: number; size?: number }): TopologyDevice {
  const id = crypto.randomUUID()
  db.prepare(
    'INSERT INTO topology_devices (id, topology_id, name, hostid, ip, icon_id, x, y, size) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, data.topologyId, data.name, data.hostid || null, data.ip || null, data.iconId || null, data.x ?? 100, data.y ?? 100, data.size ?? 40)
  return getDevice(id)!
}

export function getDevice(id: string): TopologyDevice | undefined {
  const rows = db.prepare(`
    SELECT d.*, i.data as icon_data
    FROM topology_devices d
    LEFT JOIN topology_icons i ON d.icon_id = i.id
    WHERE d.id = ?
  `).all(id) as Record<string, unknown>[]
  const r = rows[0]
  if (!r) return undefined
  return {
    id: r.id as string,
    topologyId: r.topology_id as string,
    name: r.name as string,
    hostid: r.hostid as string | null,
    ip: (r.ip as string | null) ?? null,
    iconId: r.icon_id as string | null,
    iconData: r.icon_data as string | null | undefined,
    x: r.x as number,
    y: r.y as number,
    size: (r.size ?? 40) as number,
    createdAt: r.created_at as string,
  }
}

export function updateDevice(id: string, data: { name?: string; hostid?: string | null; ip?: string | null; iconId?: string | null; x?: number; y?: number; size?: number }): boolean {
  const sets: string[] = []
  const vals: (string | number | null | undefined)[] = []
  if (data.name !== undefined) { sets.push('name = ?'); vals.push(data.name) }
  if (data.hostid !== undefined) { sets.push('hostid = ?'); vals.push(data.hostid) }
  if (data.ip !== undefined) { sets.push('ip = ?'); vals.push(data.ip) }
  if (data.iconId !== undefined) { sets.push('icon_id = ?'); vals.push(data.iconId) }
  if (data.x !== undefined) { sets.push('x = ?'); vals.push(data.x) }
  if (data.y !== undefined) { sets.push('y = ?'); vals.push(data.y) }
  if (data.size !== undefined) { sets.push('size = ?'); vals.push(data.size) }
  if (sets.length === 0) return false
  vals.push(id)
  const r = db.prepare(`UPDATE topology_devices SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
  return r.changes > 0
}

export function deleteDevice(id: string): boolean {
  const r = db.prepare('DELETE FROM topology_devices WHERE id = ?').run(id)
  return r.changes > 0
}

// ===== Links =====
export function getAllLinks(topologyId?: string): TopologyLink[] {
  let rows: Record<string, unknown>[]
  if (topologyId) {
    rows = db.prepare('SELECT * FROM topology_links WHERE topology_id = ? ORDER BY created_at ASC').all(topologyId) as Record<string, unknown>[]
  } else {
    rows = db.prepare('SELECT * FROM topology_links ORDER BY created_at ASC').all() as Record<string, unknown>[]
  }
  const trigRows = db.prepare('SELECT link_id, trigger_id FROM topology_link_triggers ORDER BY link_id, sort_order, trigger_id').all() as Record<string, unknown>[]
  const trigMap: Record<string, string[]> = {}
  for (const t of trigRows) {
    const linkId = t.link_id as string
    if (!trigMap[linkId]) trigMap[linkId] = []
    trigMap[linkId].push(t.trigger_id as string)
  }
  const itemRows = db.prepare('SELECT link_id, itemid, kind FROM topology_link_items ORDER BY link_id, kind, sort_order, itemid').all() as Record<string, unknown>[]
  const itemMap: Record<string, { bandwidth: string[]; send: string[]; recv: string[] }> = {}
  for (const it of itemRows) {
    const linkId = it.link_id as string
    const kind = it.kind as 'bandwidth' | 'send' | 'recv'
    if (!itemMap[linkId]) itemMap[linkId] = { bandwidth: [], send: [], recv: [] }
    if (kind === 'bandwidth' || kind === 'send' || kind === 'recv') itemMap[linkId][kind].push(it.itemid as string)
  }
  return rows.map(r => {
    const id = r.id as string
    const m = itemMap[id] || { bandwidth: [], send: [], recv: [] }
    return {
      id,
      topologyId: r.topology_id as string,
      sourceId: r.source_id as string,
      targetId: r.target_id as string,
      label: r.label as string | null,
      triggers: trigMap[id] || [],
      triggerSide: (r.trigger_side as string) || 'source',
      bandwidthItemids: m.bandwidth,
      bandwidthSide: (r.bandwidth_side as string) || 'source',
      sendItemids: m.send,
      sendSide: (r.send_side as string) || 'source',
      recvItemids: m.recv,
      recvSide: (r.recv_side as string) || 'source',
      flowStyle: (r.flow_style as string) || 'dash',
      edgeCombo: r.edge_combo as string,
      sendDir: (r.send_dir as string) || 'up',
      recvDir: (r.recv_dir as string) || 'down',
      sendColor: (r.send_color as string) || '#00d4ff',
      recvColor: (r.recv_color as string) || '#00ff88',
      sendThresholds: parseThresholds(r.send_thresholds as string | null | undefined),
      recvThresholds: parseThresholds(r.recv_thresholds as string | null | undefined),
      createdAt: r.created_at as string,
    }
  })
}

export function createLink(data: {
  topologyId: string
  sourceId: string
  targetId: string
  label?: string | null
  triggers?: string[]
  triggerSide?: string
  bandwidthItemids?: string[]
  bandwidthSide?: string
  sendItemids?: string[]
  sendSide?: string
  recvItemids?: string[]
  recvSide?: string
  flowStyle?: string
  edgeCombo?: string
  sendDir?: string
  recvDir?: string
  sendColor?: string
  recvColor?: string
  sendThresholds?: Array<{ value: number; color: string }>
  recvThresholds?: Array<{ value: number; color: string }>
}): TopologyLink {
  const id = crypto.randomUUID()
  const triggers = Array.from(new Set((data.triggers || []).filter(Boolean)))
  const bandwidthItemids = Array.from(new Set((data.bandwidthItemids || []).filter(Boolean)))
  const sendItemids = Array.from(new Set((data.sendItemids || []).filter(Boolean)))
  const recvItemids = Array.from(new Set((data.recvItemids || []).filter(Boolean)))
  const edgeCombo = data.edgeCombo || 'hr'
  const sendDir = data.sendDir || 'up'
  const recvDir = data.recvDir || 'down'
  const sendColor = data.sendColor || '#00d4ff'
  const recvColor = data.recvColor || '#00ff88'
  const sendThresholds = data.sendThresholds || []
  const recvThresholds = data.recvThresholds || []
  const insertLink = db.prepare(
    'INSERT INTO topology_links (id, topology_id, source_id, target_id, label, trigger_id, trigger_side, bandwidth_itemid, bandwidth_side, send_itemid, send_side, recv_itemid, recv_side, flow_style, edge_combo, send_dir, recv_dir, send_color, recv_color, send_thresholds, recv_thresholds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
  const insertTrig = db.prepare('INSERT OR IGNORE INTO topology_link_triggers (link_id, trigger_id, sort_order) VALUES (?, ?, ?)')
  const insertItem = db.prepare('INSERT OR IGNORE INTO topology_link_items (link_id, itemid, kind, sort_order) VALUES (?, ?, ?, ?)')
  const tx = db.transaction(() => {
    insertLink.run(
      id, data.topologyId, data.sourceId, data.targetId, data.label || null,
      triggers[0] || null, data.triggerSide || 'source',
      bandwidthItemids[0] || null, data.bandwidthSide || 'source',
      sendItemids[0] || null, data.sendSide || 'source',
      recvItemids[0] || null, data.recvSide || 'source',
      data.flowStyle || 'dash', edgeCombo,
      sendDir, recvDir, sendColor, recvColor,
      JSON.stringify(sendThresholds), JSON.stringify(recvThresholds)
    )
    triggers.forEach((tid, i) => insertTrig.run(id, tid, i))
    bandwidthItemids.forEach((iid, i) => insertItem.run(id, iid, 'bandwidth', i))
    sendItemids.forEach((iid, i) => insertItem.run(id, iid, 'send', i))
    recvItemids.forEach((iid, i) => insertItem.run(id, iid, 'recv', i))
  })
  tx()
  return {
    id,
    topologyId: data.topologyId,
    sourceId: data.sourceId,
    targetId: data.targetId,
    label: data.label || null,
    triggers,
    triggerSide: data.triggerSide || 'source',
    bandwidthItemids,
    bandwidthSide: data.bandwidthSide || 'source',
    sendItemids,
    sendSide: data.sendSide || 'source',
    recvItemids,
    recvSide: data.recvSide || 'source',
    flowStyle: data.flowStyle || 'dash',
    edgeCombo,
    sendDir,
    recvDir,
    sendColor,
    recvColor,
    sendThresholds,
    recvThresholds,
    createdAt: new Date().toISOString(),
  }
}

export function updateLink(id: string, data: {
  label?: string | null
  triggers?: string[]
  triggerSide?: string
  bandwidthItemids?: string[]
  bandwidthSide?: string
  sendItemids?: string[]
  sendSide?: string
  recvItemids?: string[]
  recvSide?: string
  flowStyle?: string
  sendDir?: string
  recvDir?: string
  sendColor?: string
  recvColor?: string
  sendThresholds?: Array<{ value: number; color: string }>
  recvThresholds?: Array<{ value: number; color: string }>
}): boolean {
  const sets: string[] = []
  const vals: (string | null | undefined)[] = []
  if (data.label !== undefined) { sets.push('label = ?'); vals.push(data.label) }
  if (data.triggerSide !== undefined) { sets.push('trigger_side = ?'); vals.push(data.triggerSide) }
  if (data.bandwidthSide !== undefined) { sets.push('bandwidth_side = ?'); vals.push(data.bandwidthSide) }
  if (data.sendSide !== undefined) { sets.push('send_side = ?'); vals.push(data.sendSide) }
  if (data.recvSide !== undefined) { sets.push('recv_side = ?'); vals.push(data.recvSide) }
  if (data.flowStyle !== undefined) { sets.push('flow_style = ?'); vals.push(data.flowStyle) }
  if (data.sendDir !== undefined) { sets.push('send_dir = ?'); vals.push(data.sendDir) }
  if (data.recvDir !== undefined) { sets.push('recv_dir = ?'); vals.push(data.recvDir) }
  if (data.sendColor !== undefined) { sets.push('send_color = ?'); vals.push(data.sendColor) }
  if (data.recvColor !== undefined) { sets.push('recv_color = ?'); vals.push(data.recvColor) }
  if (data.sendThresholds !== undefined) { sets.push('send_thresholds = ?'); vals.push(JSON.stringify(data.sendThresholds)) }
  if (data.recvThresholds !== undefined) { sets.push('recv_thresholds = ?'); vals.push(JSON.stringify(data.recvThresholds)) }

  const triggers = data.triggers
  const bandwidthItemids = data.bandwidthItemids
  const sendItemids = data.sendItemids
  const recvItemids = data.recvItemids
  const hasTriggers = triggers !== undefined
  const hasBandwidth = bandwidthItemids !== undefined
  const hasSend = sendItemids !== undefined
  const hasRecv = recvItemids !== undefined
  if (sets.length === 0 && !hasTriggers && !hasBandwidth && !hasSend && !hasRecv) return false

  const updateStmt = sets.length > 0 ? db.prepare(`UPDATE topology_links SET ${sets.join(', ')} WHERE id = ?`) : null
  const delTrig = db.prepare('DELETE FROM topology_link_triggers WHERE link_id = ?')
  const insTrig = db.prepare('INSERT OR IGNORE INTO topology_link_triggers (link_id, trigger_id, sort_order) VALUES (?, ?, ?)')
  const delItemKind = db.prepare('DELETE FROM topology_link_items WHERE link_id = ? AND kind = ?')
  const insItem = db.prepare('INSERT OR IGNORE INTO topology_link_items (link_id, itemid, kind, sort_order) VALUES (?, ?, ?, ?)')

  const tx = db.transaction(() => {
    if (updateStmt) updateStmt.run(...vals, id)
    if (hasTriggers) {
      const list = Array.from(new Set((triggers as string[]).filter(Boolean)))
      delTrig.run(id)
      list.forEach((tid, i) => insTrig.run(id, tid, i))
      db.prepare('UPDATE topology_links SET trigger_id = ? WHERE id = ?').run(list[0] || null, id)
    }
    if (hasBandwidth) {
      const list = Array.from(new Set((bandwidthItemids as string[]).filter(Boolean)))
      delItemKind.run(id, 'bandwidth')
      list.forEach((iid, i) => insItem.run(id, iid, 'bandwidth', i))
      db.prepare('UPDATE topology_links SET bandwidth_itemid = ? WHERE id = ?').run(list[0] || null, id)
    }
    if (hasSend) {
      const list = Array.from(new Set((sendItemids as string[]).filter(Boolean)))
      delItemKind.run(id, 'send')
      list.forEach((iid, i) => insItem.run(id, iid, 'send', i))
      db.prepare('UPDATE topology_links SET send_itemid = ? WHERE id = ?').run(list[0] || null, id)
    }
    if (hasRecv) {
      const list = Array.from(new Set((recvItemids as string[]).filter(Boolean)))
      delItemKind.run(id, 'recv')
      list.forEach((iid, i) => insItem.run(id, iid, 'recv', i))
      db.prepare('UPDATE topology_links SET recv_itemid = ? WHERE id = ?').run(list[0] || null, id)
    }
  })
  tx()
  return true
}

export function deleteLink(id: string): boolean {
  const r = db.prepare('DELETE FROM topology_links WHERE id = ?').run(id)
  return r.changes > 0
}

// ===== Icons =====
export function getAllIcons(): TopologyIcon[] {
  const rows = db.prepare('SELECT * FROM topology_icons ORDER BY created_at DESC').all() as Record<string, unknown>[]
  return rows.map(r => ({
    id: r.id as string,
    name: r.name as string,
    data: r.data as string,
    createdAt: r.created_at as string,
  }))
}

export function createIcon(data: { name: string; data: string }): TopologyIcon {
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO topology_icons (id, name, data) VALUES (?, ?, ?)').run(id, data.name, data.data)
  const rows = db.prepare('SELECT * FROM topology_icons WHERE id = ?').all(id) as Record<string, unknown>[]
  const r = rows[0]
  return { id: r.id as string, name: r.name as string, data: r.data as string, createdAt: r.created_at as string }
}

export function deleteIcon(id: string): boolean {
  // Clear icon reference on devices
  db.prepare('UPDATE topology_devices SET icon_id = NULL WHERE icon_id = ?').run(id)
  const r = db.prepare('DELETE FROM topology_icons WHERE id = ?').run(id)
  return r.changes > 0
}

// ===== Auto Generate =====
type DeviceType = 'firewall' | 'router' | 'switch' | 'endpoint'

interface AutoDeviceInfo {
  id: string
  name: string
  x: number
  y: number
  type: DeviceType
}

export function autoGenerateTopology(data: {
  name: string
  hosts: Array<{ hostid: string; name: string; ip?: string; host?: string }>
  lldpLinks?: Array<{ sourceHostid: string; targetHostid: string }>
}): { topology: Topology; deviceCount: number; linkCount: number; linkSource: 'lldp' | 'heuristic' } {
  const topology = createTopology({ name: data.name })
  const topologyId = topology.id

  const n = data.hosts.length
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.5)))
  const spacing = 140
  const startX = 120
  const startY = 120

  // 1. Create devices with grid layout, classify by type
  const deviceInfos: AutoDeviceInfo[] = []
  const hostidToDeviceId = new Map<string, string>()
  for (let i = 0; i < n; i++) {
    const host = data.hosts[i]
    const row = Math.floor(i / cols)
    const col = i % cols
    const x = startX + col * spacing
    const y = startY + row * spacing
    const iconId = guessIcon(host.name)
    const device = createDevice({
      topologyId,
      name: host.name,
      hostid: host.hostid,
      ip: host.ip || null,
      iconId,
      x,
      y,
    })
    deviceInfos.push({ id: device.id, name: host.name, x, y, type: iconToType(iconId) })
    hostidToDeviceId.set(host.hostid, device.id)
  }

  // 2. Auto-create links: LLDP first, fall back to heuristic
  let linkCount: number
  let linkSource: 'lldp' | 'heuristic'

  if (data.lldpLinks && data.lldpLinks.length > 0) {
    linkSource = 'lldp'
    linkCount = createLldpLinks(topologyId, data.lldpLinks, hostidToDeviceId, deviceInfos)
    // If LLDP produced 0 usable links, fall back to heuristic
    if (linkCount === 0) {
      linkSource = 'heuristic'
      linkCount = autoCreateLinks(topologyId, deviceInfos)
    }
  } else {
    linkSource = 'heuristic'
    linkCount = autoCreateLinks(topologyId, deviceInfos)
  }

  return { topology, deviceCount: n, linkCount, linkSource }
}

function createLldpLinks(
  topologyId: string,
  lldpLinks: Array<{ sourceHostid: string; targetHostid: string }>,
  hostidToDeviceId: Map<string, string>,
  deviceInfos: AutoDeviceInfo[],
): number {
  let count = 0
  const seen = new Set<string>()
  const devMap = new Map(deviceInfos.map(d => [d.id, d]))

  for (const link of lldpLinks) {
    const srcId = hostidToDeviceId.get(link.sourceHostid)
    const tgtId = hostidToDeviceId.get(link.targetHostid)
    if (!srcId || !tgtId) continue

    // Avoid duplicate links (A→B and B→A are the same)
    const key = [srcId, tgtId].sort().join('--')
    if (seen.has(key)) continue
    seen.add(key)

    const srcDev = devMap.get(srcId)!
    const tgtDev = devMap.get(tgtId)!
    createLink({
      topologyId, sourceId: srcId, targetId: tgtId,
      label: null, flowStyle: 'dash',
      edgeCombo: calcEdgeCombo(srcDev.x, srcDev.y, tgtDev.x, tgtDev.y),
    })
    count++
  }
  return count
}

function iconToType(iconId: string): DeviceType {
  if (iconId === '__firewall') return 'firewall'
  if (iconId === '__router') return 'router'
  if (iconId === '__switch') return 'switch'
  return 'endpoint'
}

function calcEdgeCombo(sx: number, sy: number, tx: number, ty: number): string {
  const dx = tx - sx
  const dy = ty - sy
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'hr' : 'hl'
  return dy >= 0 ? 'vd' : 'vu'
}

function autoCreateLinks(topologyId: string, devices: AutoDeviceInfo[]): number {
  const infra = devices.filter(d => d.type !== 'endpoint')
  const endpoints = devices.filter(d => d.type === 'endpoint')
  let count = 0

  if (devices.length < 2) return 0

  if (infra.length > 0) {
    // Sort infra by priority: firewall → router → switch
    const prio: Record<DeviceType, number> = { firewall: 0, router: 1, switch: 2, endpoint: 3 }
    infra.sort((a, b) => prio[a.type] - prio[b.type])

    // Chain infrastructure devices: fw → router → sw1 → sw2 → ...
    for (let i = 0; i < infra.length - 1; i++) {
      const s = infra[i], t = infra[i + 1]
      createLink({
        topologyId, sourceId: s.id, targetId: t.id,
        label: null, flowStyle: 'dash',
        edgeCombo: calcEdgeCombo(s.x, s.y, t.x, t.y),
      })
      count++
    }

    // Distribute endpoints among switches (or last infra if no switches)
    const switches = infra.filter(d => d.type === 'switch')
    const hubs = switches.length > 0 ? switches : [infra[infra.length - 1]]
    for (let i = 0; i < endpoints.length; i++) {
      const ep = endpoints[i]
      const hub = hubs[i % hubs.length]
      createLink({
        topologyId, sourceId: hub.id, targetId: ep.id,
        label: null, flowStyle: 'dash',
        edgeCombo: calcEdgeCombo(hub.x, hub.y, ep.x, ep.y),
      })
      count++
    }
  } else {
    // No infra: chain all hosts sequentially
    for (let i = 0; i < devices.length - 1; i++) {
      const s = devices[i], t = devices[i + 1]
      createLink({
        topologyId, sourceId: s.id, targetId: t.id,
        label: null, flowStyle: 'dash',
        edgeCombo: calcEdgeCombo(s.x, s.y, t.x, t.y),
      })
      count++
    }
  }

  return count
}

function guessIcon(name: string): string {
  const lower = (name || '').toLowerCase()
  if (/switch|交换机/.test(lower)) return '__switch'
  if (/router|路由/.test(lower)) return '__router'
  if (/firewall|防火墙|\bfw\b/.test(lower)) return '__firewall'
  if (/cloud|云/.test(lower)) return '__cloud'
  if (/pc|client|终端| workstation/.test(lower)) return '__pc'
  return '__server'
}
