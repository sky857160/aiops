import { Router, type Request, type Response } from 'express'
import * as topo from '../services/topologyService.js'
import * as zabbixService from '../services/zabbixService.js'

interface ZabbixHostWithInterfaces {
  hostid: string
  name: string
  host: string
  interfaces?: Array<{ ip?: string; dns?: string; port?: string }>
  [key: string]: unknown
}

interface ZabbixItemRecord {
  itemid: string
  hostid: string
  key_: string
  lastvalue?: string
  [key: string]: unknown
}

interface LinkStatusEntry {
  triggers: Array<{ triggerid: string; value: number | null }>
  bandwidthValue: string | null
  sendValue: string | null
  recvValue: string | null
  bandwidthError?: string
  sendError?: string
  recvError?: string
}

const router = Router()

// ===== Topologies =====
router.get('/topologies', (req: Request, res: Response): void => {
  res.json({ success: true, data: topo.getAllTopologies() })
})

router.post('/topologies', (req: Request, res: Response): void => {
  const { name } = req.body
  if (!name) {
    res.status(400).json({ success: false, message: '名称不能为空' })
    return
  }
  const topology = topo.createTopology({ name })
  res.json({ success: true, data: topology })
})

router.put('/topologies/:id', (req: Request, res: Response): void => {
  const { id } = req.params
  const ok = topo.updateTopology(id, req.body)
  res.json({ success: ok, data: ok ? topo.getTopology(id) : null })
})

router.delete('/topologies/:id', (req: Request, res: Response): void => {
  const ok = topo.deleteTopology(req.params.id)
  res.json({ success: ok })
})

router.get('/topologies/:id', (req: Request, res: Response): void => {
  const topology = topo.getTopology(req.params.id)
  if (!topology) {
    res.status(404).json({ success: false, message: '拓扑图不存在' })
    return
  }
  res.json({ success: true, data: topology })
})

router.get('/topologies/:id/export', (req: Request, res: Response): void => {
  const data = topo.exportTopology(req.params.id)
  if (!data) {
    res.status(404).json({ success: false, message: '拓扑图不存在' })
    return
  }
  res.json({ success: true, data })
})

router.post('/topologies/import', (req: Request, res: Response): void => {
  const { name, devices, links } = req.body
  if (!name) {
    res.status(400).json({ success: false, message: '名称不能为空' })
    return
  }
  const topology = topo.importTopology({ name, devices, links })
  res.json({ success: true, data: topology })
})

// Auto-generate topology from Zabbix hosts
router.post('/topologies/auto-generate', async (req: Request, res: Response): Promise<void> => {
  const { name } = req.body
  if (!name) {
    res.status(400).json({ success: false, message: '名称不能为空' })
    return
  }

  // Fetch all hosts from Zabbix
  const hostsResult = await zabbixService.zabbixCall('host.get', {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port'],
  })

  if (!hostsResult.success) {
    res.json({ success: false, message: hostsResult.error || '获取Zabbix主机失败，请检查数据源配置' })
    return
  }

  const hosts = ((hostsResult.data || []) as ZabbixHostWithInterfaces[]).map(h => ({
    hostid: h.hostid,
    name: h.name,
    host: h.host,
    ip: h.interfaces?.[0]?.ip || '',
  }))

  if (hosts.length === 0) {
    res.json({ success: false, message: 'Zabbix 中没有主机，无法生成拓扑图' })
    return
  }

  // Try to discover LLDP/CDP neighbor links from Zabbix items
  let lldpLinks: Array<{ sourceHostid: string; targetHostid: string }> = []
  try {
    lldpLinks = await discoverNeighborLinks(hosts)
  } catch {
    // LLDP discovery failed, fall back to heuristic
    // no-op
  }

  try {
    const result = topo.autoGenerateTopology({ name, hosts, lldpLinks })
    res.json({
      success: true,
      data: result.topology,
      deviceCount: result.deviceCount,
      linkCount: result.linkCount,
      linkSource: result.linkSource,
    })
  } catch (err) {
    res.json({ success: false, message: (err instanceof Error ? err.message : String(err)) || '生成失败' })
  }
})

// Discover LLDP/CDP neighbor relationships from Zabbix monitoring items
async function discoverNeighborLinks(
  hosts: Array<{ hostid: string; name: string; host: string }>,
): Promise<Array<{ sourceHostid: string; targetHostid: string }>> {
  const hostids = hosts.map(h => h.hostid)

  // Query LLDP and CDP items in parallel
  const [lldpRes, cdpRes] = await Promise.all([
    zabbixService.zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'key_', 'lastvalue', 'hostid'],
      search: { key_: 'lldp' },
      monitored: true,
      limit: 10000,
    }),
    zabbixService.zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'key_', 'lastvalue', 'hostid'],
      search: { key_: 'cdp' },
      monitored: true,
      limit: 10000,
    }),
  ])

  const allItems = [
    ...(lldpRes.success ? ((lldpRes.data || []) as ZabbixItemRecord[]) : []),
    ...(cdpRes.success ? ((cdpRes.data || []) as ZabbixItemRecord[]) : []),
  ]

  // Filter items that contain neighbor name info (not just any lldp/cdp item)
  const nameKeys = ['chassisname', 'devicename', 'sysname', 'remname', 'remhostname', 'remdevname']
  const nameItems = allItems.filter(item => {
    const key = (item.key_ || '').toLowerCase()
    return nameKeys.some(nk => key.includes(nk))
  })

  if (nameItems.length === 0) return []

  // Build hostname → hostid map (case-insensitive, with/without domain suffix)
  const nameToHostid = new Map<string, string>()
  for (const h of hosts) {
    const nameLower = h.name.toLowerCase()
    const hostLower = h.host.toLowerCase()
    nameToHostid.set(nameLower, h.hostid)
    nameToHostid.set(hostLower, h.hostid)
    // Also register without domain suffix
    nameToHostid.set(nameLower.split('.')[0], h.hostid)
    nameToHostid.set(hostLower.split('.')[0], h.hostid)
  }

  // Match remote names to hosts and build unique links
  const links: Array<{ sourceHostid: string; targetHostid: string }> = []
  const seen = new Set<string>()

  for (const item of nameItems) {
    const remoteName = (item.lastvalue || '').trim()
    if (!remoteName) continue

    const targetHostid = fuzzyMatchHost(remoteName, nameToHostid)
    if (!targetHostid || targetHostid === item.hostid) continue

    // Deduplicate: A→B and B→A are the same link
    const key = [item.hostid, targetHostid].sort().join('--')
    if (seen.has(key)) continue
    seen.add(key)

    links.push({ sourceHostid: item.hostid, targetHostid })
  }

  return links
}

function fuzzyMatchHost(remoteName: string, nameToHostid: Map<string, string>): string | null {
  const lower = remoteName.toLowerCase().trim()
  // Exact match
  if (nameToHostid.has(lower)) return nameToHostid.get(lower)!
  // Try without domain suffix
  const short = lower.split('.')[0]
  if (short !== lower && nameToHostid.has(short)) return nameToHostid.get(short)!
  // Try partial match (host name contained in remote name or vice versa)
  for (const [key, val] of nameToHostid) {
    if (key.length > 3 && (lower.includes(key) || key.includes(lower))) return val
  }
  return null
}

// ===== Devices =====
router.get('/devices', (req: Request, res: Response): void => {
  const topologyId = req.query.topologyId as string | undefined
  res.json({ success: true, data: topo.getAllDevices(topologyId) })
})

router.post('/devices', (req: Request, res: Response): void => {
  const { topologyId, name, hostid, ip, iconId, x, y } = req.body
  if (!topologyId) {
    res.status(400).json({ success: false, message: '拓扑图ID不能为空' })
    return
  }
  if (!name) {
    res.status(400).json({ success: false, message: '名称不能为空' })
    return
  }
  const device = topo.createDevice({ topologyId, name, hostid: hostid || null, ip: ip || null, iconId: iconId || null, x, y })
  res.json({ success: true, data: device })
})

router.put('/devices/:id', (req: Request, res: Response): void => {
  const { id } = req.params
  const ok = topo.updateDevice(id, req.body)
  res.json({ success: ok, data: ok ? topo.getDevice(id) : null })
})

router.delete('/devices/:id', (req: Request, res: Response): void => {
  const ok = topo.deleteDevice(req.params.id)
  res.json({ success: ok })
})

// ===== Links =====
router.get('/links', (req: Request, res: Response): void => {
  const topologyId = req.query.topologyId as string | undefined
  res.json({ success: true, data: topo.getAllLinks(topologyId) })
})

router.post('/links', (req: Request, res: Response): void => {
  const { topologyId, sourceId, targetId, label, triggers, triggerSide, bandwidthItemids, bandwidthSide, sendItemids, sendSide, recvItemids, recvSide, flowStyle, edgeCombo, sendDir, recvDir, sendColor, recvColor, sendThresholds, recvThresholds } = req.body
  if (!topologyId) {
    res.status(400).json({ success: false, message: '拓扑图ID不能为空' })
    return
  }
  if (!sourceId || !targetId) {
    res.status(400).json({ success: false, message: '需要源设备和目标设备' })
    return
  }
  const link = topo.createLink({ topologyId, sourceId, targetId, label, triggers, triggerSide, bandwidthItemids, bandwidthSide, sendItemids, sendSide, recvItemids, recvSide, flowStyle, edgeCombo, sendDir, recvDir, sendColor, recvColor, sendThresholds, recvThresholds })
  res.json({ success: true, data: link })
})

router.put('/links/:id', (req: Request, res: Response): void => {
  const ok = topo.updateLink(req.params.id, req.body)
  res.json({ success: ok })
})

router.delete('/links/:id', (req: Request, res: Response): void => {
  const ok = topo.deleteLink(req.params.id)
  res.json({ success: ok })
})

// ===== Icons =====
router.get('/icons', (req: Request, res: Response): void => {
  res.json({ success: true, data: topo.getAllIcons() })
})

router.post('/icons', (req: Request, res: Response): void => {
  const { name, data } = req.body
  if (!name || !data) {
    res.status(400).json({ success: false, message: '名称和数据不能为空' })
    return
  }
  // Limit size ~500KB after base64
  if (data.length > 700000) {
    res.status(400).json({ success: false, message: '图标文件过大（最大约500KB）' })
    return
  }
  const icon = topo.createIcon({ name, data })
  res.json({ success: true, data: icon })
})

router.delete('/icons/:id', (req: Request, res: Response): void => {
  const ok = topo.deleteIcon(req.params.id)
  res.json({ success: ok })
})

// ===== Zabbix helpers =====
// List all host groups for selection
router.get('/zabbix/hostgroups', async (req: Request, res: Response): Promise<void> => {
  const result = await zabbixService.zabbixCall('hostgroup.get', {
    output: ['groupid', 'name'],
    sortfield: 'name',
    limit: 500,
  })
  res.json({ success: result.success, data: result.data, error: result.error })
})

// List hosts (optionally filtered by groupid)
router.get('/zabbix/hosts', async (req: Request, res: Response): Promise<void> => {
  const groupid = req.query.groupid as string | undefined
  const params: Record<string, unknown> = {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port'],
  }
  if (groupid) params.groupids = groupid
  const result = await zabbixService.zabbixCall('host.get', params)
  res.json({ success: result.success, data: result.data, error: result.error })
})

// List triggers of a host for link trigger selection
router.get('/zabbix/triggers', async (req: Request, res: Response): Promise<void> => {
  const hostid = req.query.hostid as string
  if (!hostid) {
    res.status(400).json({ success: false, message: 'hostid 不能为空' })
    return
  }
  const result = await zabbixService.getTriggersByHost(hostid)
  res.json({ success: result.success, data: result.data, error: result.error })
})

// List items of a host for bandwidth item selection
router.get('/zabbix/items', async (req: Request, res: Response): Promise<void> => {
  const hostid = req.query.hostid as string
  const search = req.query.search as string
  if (!hostid) {
    res.status(400).json({ success: false, message: 'hostid 不能为空' })
    return
  }
  const params: Record<string, unknown> = {
    hostids: hostid,
    output: ['itemid', 'name', 'lastvalue', 'units', 'key_'],
    monitored: true,
    sortfield: 'name',
    limit: 200,
  }
  if (search) params.search = { name: search }
  const result = await zabbixService.zabbixCall('item.get', params)
  res.json({ success: result.success, data: result.data, error: result.error })
})

// Batch get link status: trigger values + latest bandwidth/send/recv item values (summed)
router.post('/links/status', async (req: Request, res: Response): Promise<void> => {
  const links = req.body.links as Array<{
    id: string
    triggers?: string[]
    bandwidthItemids?: string[]
    sendItemids?: string[]
    recvItemids?: string[]
  }>
  if (!Array.isArray(links)) {
    res.status(400).json({ success: false, message: 'links 必须是数组' })
    return
  }

  const sumItems = async (itemids: string[]): Promise<{ value: string | null; error?: string }> => {
    const ids = Array.from(new Set((itemids || []).filter(Boolean)))
    if (ids.length === 0) return { value: null }
    const vals = await Promise.all(ids.map(id => zabbixService.getItemLastValue(id)))
    let sum: number | null = null
    let err: string | undefined
    for (const v of vals) {
      if (v.error) err = v.error
      if (v.value == null) continue
      const n = parseFloat(v.value)
      if (!isNaN(n)) sum = (sum ?? 0) + n
    }
    return { value: sum === null ? null : String(sum), error: err }
  }

  const results: Record<string, {
    triggers: Array<{ triggerid: string; value: number | null }>
    bandwidthValue: string | null
    sendValue: string | null
    recvValue: string | null
    bandwidthError?: string
    sendError?: string
    recvError?: string
  }> = {}

  await Promise.all(links.map(async (link) => {
    const entry: LinkStatusEntry = {
      triggers: [],
      bandwidthValue: null,
      sendValue: null,
      recvValue: null,
    }
    const trigIds = Array.from(new Set((link.triggers || []).filter(Boolean)))
    entry.triggers = await Promise.all(trigIds.map(async (triggerid) => {
      const t = await zabbixService.getTriggerValue(triggerid)
      return { triggerid, value: t.value }
    }))
    const bw = await sumItems(link.bandwidthItemids)
    entry.bandwidthValue = bw.value
    if (bw.error) entry.bandwidthError = bw.error
    const sd = await sumItems(link.sendItemids)
    entry.sendValue = sd.value
    if (sd.error) entry.sendError = sd.error
    const rv = await sumItems(link.recvItemids)
    entry.recvValue = rv.value
    if (rv.error) entry.recvError = rv.error
    results[link.id] = entry
  }))

  res.json({ success: true, data: results })
})

// Batch get device status: active PROBLEM triggers grouped by hostid.
// getProblemTriggersByHosts uses trigger.get (correct active count) and
// manually expands LLD macros / contextual user macros that expandDescription
// cannot handle.
router.post('/devices/status', async (req: Request, res: Response): Promise<void> => {
  const hostids = req.body.hostids as string[] | undefined
  if (!Array.isArray(hostids)) {
    res.status(400).json({ success: false, message: 'hostids 必须是数组' })
    return
  }

  const uniqueHostids = Array.from(new Set(hostids.filter(Boolean)))
  const result = await zabbixService.getProblemTriggersByHosts(uniqueHostids)
  if (!result.success) {
    res.json({ success: false, data: {}, error: result.error })
    return
  }

  const triggers = (result.data || []) as Array<{
    triggerid: string
    description: string
    priority: string
    hosts?: Array<{ hostid: string }>
  }>

  const grouped: Record<string, { count: number; triggers: Array<{ triggerid: string; description: string; priority: string }> }> = {}
  for (const hid of uniqueHostids) grouped[hid] = { count: 0, triggers: [] }

  for (const t of triggers) {
    const hid = t.hosts?.[0]?.hostid
    if (!hid || !grouped[hid]) continue
    grouped[hid].triggers.push({ triggerid: t.triggerid, description: t.description, priority: t.priority })
    grouped[hid].count += 1
  }

  res.json({ success: true, data: grouped })
})

export default router
