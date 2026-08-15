import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'

interface ZabbixItemRecord {
  itemid: string
  key_: string
  [key: string]: unknown
}

interface ZabbixHostRecord {
  hostid: string
  [key: string]: unknown
}

interface ZabbixTriggerRecord {
  triggerid: string
  description: string
  priority: string
  lastchange: string
  hosts?: ZabbixHostRecord[]
  items?: ZabbixItemRecord[]
  [key: string]: unknown
}

interface HostInterfaceRecord {
  hostid: string
  ip: string
  port: string
  [key: string]: unknown
}

const router = Router()

const MACRO_REGEX = /\{\$[A-Z0-9_.]+\}/g

function formatValue(value: number): string {
  if (value >= 0 && value <= 100) return value.toFixed(2)
  if (value % 1 === 0) return String(value)
  return value.toFixed(2)
}

async function replaceMacros(description: string, hosts: ZabbixHostRecord[], items: ZabbixItemRecord[]): Promise<string> {
  let result = description
  const macros = description.match(MACRO_REGEX) || []
  if (macros.length === 0) return result

  for (const macro of macros) {
    for (const item of items || []) {
      const macroName = macro.replace(/\{\$|\}/g, '').split('.')[0]
      if (item.key_ && item.key_.toLowerCase().includes(macroName.toLowerCase())) {
        try {
          const historyResult = await zabbixService.zabbixCall('history.get', {
            output: ['itemid', 'value', 'clock'],
            itemids: [item.itemid],
            limit: 1,
            history: 0,
            sortfield: 'clock',
            sortorder: 'DESC'
          })
          if (historyResult.success && historyResult.data && (historyResult.data as Array<{ value: string }>).length > 0) {
            const value = parseFloat((historyResult.data as Array<{ value: string }>)[0].value)
            result = result.replace(macro, formatValue(value) + '%')
            break
          }
        } catch {
          // ignore
        }
      }
    }

    if (result.includes(macro)) {
      const defaultValues: Record<string, string> = {
        '{$MEMORY.UTIL.WARN}': '80',
        '{$CPU.UTIL.WARN}': '90',
        '{$DISK.UTIL.WARN}': '80',
        '{$SWAP.UTIL.WARN}': '80',
      }
      if (defaultValues[macro]) {
        result = result.replace(macro, defaultValues[macro] + '%')
      }
    }
  }

  return result
}

function asStr(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v)
}
function asStr0(v: unknown): string {
  if (v === null || v === undefined) return '0'
  const s = String(v)
  return s === '' ? '0' : s
}

// Primary: problem.get（带状态/恢复时间）
async function fetchByProblemGet(): Promise<{ success: boolean; data?: unknown[]; error?: string }> {
  try {
    const problemResult = await zabbixService.zabbixCall('problem.get', {
      output: 'extend',
      recent: true,
      suppressed: false,
      symptom: false,
      skipDependent: true,
      sortfield: ['eventid'],
      sortorder: 'DESC',
    })

    if (!problemResult.success) {
      return { success: false, error: 'problem.get: ' + (problemResult.error || 'unknown') }
    }

    const problems = (problemResult.data || []) as Array<Record<string, unknown>>
    if (problems.length === 0) return { success: true, data: [] }

    const triggerIds = Array.from(new Set(
      problems.map(p => asStr(p.objectid)).filter(id => id !== '')
    ))
    if (triggerIds.length === 0) return { success: true, data: [] }

    const triggerRes = await zabbixService.zabbixCall('trigger.get', {
      triggerids: triggerIds,
      output: ['triggerid', 'description', 'priority'],
      selectHosts: ['hostid', 'name', 'host'],
      monitored: true,
      expandDescription: true,
    })

    if (!triggerRes.success) {
      return { success: false, error: 'trigger.get: ' + (triggerRes.error || 'unknown') }
    }

    const triggers = (triggerRes.data || []) as ZabbixTriggerRecord[]
    const monitoredIds = new Set(triggers.map(t => asStr(t.triggerid)))
    const triggerMap = new Map<string, ZabbixTriggerRecord>()
    for (const t of triggers) triggerMap.set(asStr(t.triggerid), t)

    const hostIds = new Set<string>()
    for (const t of triggers) {
      t.hosts?.forEach(h => { if (asStr(h.hostid)) hostIds.add(asStr(h.hostid)) })
    }
    const interfaceMap = new Map<string, HostInterfaceRecord>()
    if (hostIds.size > 0) {
      const interfaceResult = await zabbixService.zabbixCall('hostinterface.get', {
        hostids: Array.from(hostIds),
        output: ['hostid', 'ip', 'port', 'type', 'main'],
        filter: { main: 1 },
      })
      if (interfaceResult.success && interfaceResult.data) {
        for (const inf of interfaceResult.data as HostInterfaceRecord[]) {
          interfaceMap.set(asStr(inf.hostid), inf)
        }
      }
    }

    const result = problems
      .filter(p => {
        const oid = asStr(p.objectid)
        return oid !== '' && monitoredIds.has(oid)
      })
      .map(p => {
        const triggerid = asStr(p.objectid)
        const t = triggerMap.get(triggerid)
        const rawName = asStr(p.name)
        const expandedName = asStr(t?.description) || rawName
        const name = expandedName.replace(/%%/g, '%').replace(/\s+%/g, '%')

        const hosts = (t?.hosts || []).map(h => {
          const hid = asStr(h.hostid)
          const inf = interfaceMap.get(hid)
          return {
            hostid: hid,
            name: asStr(h.name),
            host: asStr((h as Record<string, unknown>).host),
            interface: inf ? `${asStr(inf.ip)}:${asStr(inf.port)}` : '',
          }
        })

        const severity = asStr0(p.severity)
        const rClock = asStr0(p.r_clock)
        const status = asStr0(p.status)
        const resolved = status === '1' || (rClock !== '0')

        return {
          eventid: asStr(p.eventid) || triggerid,
          objectid: triggerid,
          clock: asStr(p.clock),
          r_clock: rClock,
          status: resolved ? '1' : '0',
          name,
          severity,
          severityName: getSeverityName(severity),
          acknowledged: asStr0(p.acknowledged),
          hosts,
          items: [],
        }
      })

    return { success: true, data: result }
  } catch (err) {
    const msg = err instanceof Error ? (err.stack || err.message) : String(err)
    return { success: false, error: msg }
  }
}

// Fallback: trigger.get only_true（当前问题）+ 最近恢复的补充
async function fetchByTriggerGet(): Promise<{ success: boolean; data?: unknown[]; error?: string }> {
  try {
    const curRes = await zabbixService.zabbixCall('trigger.get', {
      output: ['triggerid', 'description', 'priority', 'lastchange', 'state', 'status', 'value', 'expression'],
      selectHosts: ['hostid', 'name', 'host'],
      selectItems: ['itemid', 'name', 'key_'],
      expandDescription: true,
      monitored: true,
      active: true,
      only_true: true,
      skipDependent: true,
      sortfield: 'lastchange',
      sortorder: 'DESC',
      limit: 200,
    })
    if (!curRes.success) {
      return { success: false, error: 'fallback only_true: ' + (curRes.error || 'unknown') }
    }
    const cur = (curRes.data || []) as ZabbixTriggerRecord[]

    const tenMinAgo = Math.floor(Date.now() / 1000) - 10 * 60
    const recentRes = await zabbixService.zabbixCall('trigger.get', {
      output: ['triggerid', 'description', 'priority', 'lastchange', 'state', 'status', 'value', 'expression'],
      selectHosts: ['hostid', 'name', 'host'],
      expandDescription: true,
      monitored: true,
      active: true,
      skipDependent: true,
      sortfield: 'lastchange',
      sortorder: 'DESC',
      limit: 100,
      lastChangeSince: tenMinAgo,
    })
    let recent: ZabbixTriggerRecord[] = []
    if (recentRes.success && recentRes.data) {
      recent = (recentRes.data || []) as ZabbixTriggerRecord[]
      const curIds = new Set(cur.map(t => asStr(t.triggerid)))
      recent = recent.filter(t => asStr0(t.value) === '0' && !curIds.has(asStr(t.triggerid)))
    }

    const mergeMap = new Map<string, ZabbixTriggerRecord>()
    for (const t of cur) mergeMap.set(asStr(t.triggerid), t)
    for (const t of recent) if (!mergeMap.has(asStr(t.triggerid))) mergeMap.set(asStr(t.triggerid), t)
    const triggers = Array.from(mergeMap.values())

    const hostIds = Array.from(new Set(triggers.flatMap(t => (t.hosts || []).map(h => asStr(h.hostid)).filter(Boolean))))
    if (hostIds.length > 0) {
      const interfaceResult = await zabbixService.zabbixCall('hostinterface.get', {
        hostids: hostIds,
        output: ['hostid', 'ip', 'port', 'type', 'main'],
        filter: { main: 1 },
      })
      if (interfaceResult.success && interfaceResult.data) {
        const interfaceMap = new Map<string, HostInterfaceRecord>()
        for (const inf of interfaceResult.data as HostInterfaceRecord[]) {
          interfaceMap.set(asStr(inf.hostid), inf)
        }
        for (const t of triggers) {
          if (t.hosts) {
            for (const h of t.hosts) {
              const inf = interfaceMap.get(asStr(h.hostid))
              if (inf) {
                ;(h as Record<string, unknown>).interface = `${asStr(inf.ip)}:${asStr(inf.port)}`
              }
            }
          }
        }
      }
    }

    const now = Math.floor(Date.now() / 1000)
    const recentOkTriggerIds: string[] = []
    for (const t of triggers) {
      if (asStr0(t.value) !== '0') continue
      const lc = parseInt(asStr0(t.lastchange), 10) || 0
      if (lc > 0 && now - lc <= 60 * 60) recentOkTriggerIds.push(asStr(t.triggerid))
    }

    const problemClockMap = new Map<string, number>()
    const okClockMap = new Map<string, number>()
    if (recentOkTriggerIds.length > 0) {
      const evRes = await zabbixService.zabbixCall('event.get', {
        output: ['eventid', 'objectid', 'clock', 'value'],
        objectids: recentOkTriggerIds,
        object: 0,
        time_from: now - 60 * 60,
        time_till: now + 60,
        sortfield: ['clock', 'eventid'],
        sortorder: 'DESC',
      })
      if (evRes.success && evRes.data) {
        const events = evRes.data as Array<{ objectid: string; clock: string; value: string }>
        const byTrig = new Map<string, { type: 'p' | 'o'; clock: number }[]>()
        for (const ev of events) {
          const oid = asStr(ev.objectid)
          const c = parseInt(asStr(ev.clock), 10) || 0
          const v = asStr(ev.value)
          if (!c) continue
          let list = byTrig.get(oid)
          if (!list) { list = []; byTrig.set(oid, list) }
          if (v === '1') list.push({ type: 'p', clock: c })
          else if (v === '0') list.push({ type: 'o', clock: c })
        }
        for (const [oid, list] of byTrig) {
          const sorted = list.sort((a, b) => a.clock - b.clock)
          const lastOk = sorted.filter(x => x.type === 'o').pop()
          if (lastOk) okClockMap.set(oid, lastOk.clock)
          if (lastOk) {
            const priorProblem = sorted
              .filter(x => x.type === 'p' && x.clock <= lastOk.clock)
              .pop()
            if (priorProblem) problemClockMap.set(oid, priorProblem.clock)
          }
          if (!problemClockMap.has(oid)) {
            const lastProblem = sorted.filter(x => x.type === 'p').pop()
            if (lastProblem) problemClockMap.set(oid, lastProblem.clock)
          }
        }
      }
    }

    const problems = await Promise.all(triggers.map(async (t: ZabbixTriggerRecord) => {
      let name = asStr(t.description)
      if (name.includes('{$')) {
        name = await replaceMacros(name, t.hosts || [], t.items || [])
      }
      const severity = asStr0(t.priority)
      const value = asStr0(t.value)
      const lastchange = asStr0(t.lastchange)
      const lastchangeN = parseInt(lastchange, 10) || 0
      const isProblem = value === '1'

      let clockStr = lastchange
      let rClockStr = '0'
      if (isProblem) {
        clockStr = lastchange
        rClockStr = '0'
      } else {
        const oid = asStr(t.triggerid)
        const pc = problemClockMap.get(oid)
        const oc = okClockMap.get(oid)
        if (pc !== undefined) {
          clockStr = String(pc)
        } else {
          clockStr = lastchangeN > 1 ? String(lastchangeN - 1) : lastchange
        }
        if (oc !== undefined) {
          rClockStr = String(oc)
        } else {
          rClockStr = lastchangeN > 0 ? String(lastchangeN) : '0'
        }
      }

      return {
        eventid: asStr(t.triggerid),
        objectid: asStr(t.triggerid),
        clock: clockStr,
        r_clock: rClockStr,
        status: isProblem ? '0' : '1',
        name,
        severity,
        severityName: getSeverityName(severity),
        acknowledged: '0',
        hosts: (t.hosts || []).map(h => ({
          hostid: asStr(h.hostid),
          name: asStr(h.name),
          host: asStr((h as Record<string, unknown>).host),
          interface: asStr((h as Record<string, unknown>).interface),
        })),
        items: [],
      }
    }))

    return { success: true, data: problems }
  } catch (err) {
    const msg = err instanceof Error ? (err.stack || err.message) : String(err)
    return { success: false, error: msg }
  }
}

// GET /api/problems
router.get('/', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.setHeader('Surrogate-Control', 'no-store')

  const primary = await fetchByProblemGet()
  if (primary.success) {
    return res.status(200).json({ success: true, data: primary.data || [] })
  }

  const fb = await fetchByTriggerGet()
  if (fb.success) {
    return res.status(200).json({ success: true, data: fb.data || [] })
  }

  return res.status(500).json({
    success: false,
    error: 'primary: ' + (primary.error || '') + ' | fallback: ' + (fb.error || ''),
  })
})

function getSeverityName(severity: string): string {
  const map: Record<string, string> = {
    '0': '未定义',
    '1': '信息',
    '2': '警告',
    '3': '一般严重',
    '4': '严重',
    '5': '灾难',
  }
  return map[severity] || '未知'
}

export default router
