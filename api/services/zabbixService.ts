import * as datasourceService from './datasourceService.js'
import { getKeyPatterns, getMetricNamePatterns, getMatchKeys, getExcludeKeys } from './hostConfigService.js'
import type { TemplatePanelConfig, PanelCardConfig } from './templatePanelService.js'

type ZabbixParams = Record<string, unknown>

interface ZabbixApiError {
  data?: string
  message?: string
}

interface ZabbixApiResponse {
  jsonrpc?: string
  result?: unknown
  error?: ZabbixApiError
  id?: number
}

interface ApiResult<T = unknown> {
  success: boolean
  data?: T
  error?: string
  raw?: unknown
}

function callZabbix(apiUrl: string, token: string, method: string, params: ZabbixParams = {}): Promise<ZabbixApiResponse> {
  const body = {
    jsonrpc: '2.0',
    method,
    params,
    id: 1,
  }
  return fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json-rpc',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  }).then(res => res.json() as Promise<ZabbixApiResponse>)
}

export interface HostInfo {
  hostid: string
  name: string
  host: string
  status: string
  interfaces: { ip: string; dns: string; port: string }[]
}

interface ZabbixItem {
  itemid: string
  hostid: string
  name: string
  key_: string
  lastvalue: string
  units?: string
  status?: string
  value_type?: string
  [key: string]: unknown
}

interface ZabbixHost {
  hostid: string
  name: string
  host: string
  status: string
  interfaces?: { ip?: string; dns?: string; port?: string; available?: string }[]
  groups?: { groupid: string; name: string }[]
  parentTemplates?: { templateid: string; name: string }[]
  [key: string]: unknown
}

interface ZabbixTrigger {
  triggerid: string
  description?: string
  name?: string
  expression?: string
  priority?: string
  status?: string
  value?: string
  hosts?: { hostid: string; [key: string]: unknown }[]
  [key: string]: unknown
}

export async function getHosts(): Promise<ApiResult<HostInfo[]>> {
  const sources = datasourceService.getAll()
  if (sources.length === 0) {
    return { success: false, error: '未配置Zabbix数据源' }
  }

  const ds = sources[0]
  try {
    const result = await callZabbix(ds.apiUrl, ds.token, 'host.get', {
      output: ['hostid', 'name', 'host', 'status'],
      selectInterfaces: ['ip', 'dns', 'port'],
    })
    if (result.error) {
      return { success: false, error: result.error.data || result.error.message || 'Zabbix API调用失败', raw: result.error }
    }
    return { success: true, data: result.result as HostInfo[] }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function getProblems(): Promise<ApiResult<Record<string, unknown>[]>> {
  const sources = datasourceService.getAll()
  if (sources.length === 0) {
    return { success: false, error: '未配置Zabbix数据源' }
  }

  const ds = sources[0]
  try {
    const result = await callZabbix(ds.apiUrl, ds.token, 'problem.get', {
      output: 'extend',
      selectAcknowledges: 'extend',
      recent: true,
      suppressed: false,
      symptom: false,
      skipDependent: true,
      sortfield: ['eventid'],
      sortorder: 'DESC',
    })
    if (result.error) {
      return { success: false, error: result.error.data || result.error.message || 'Zabbix API调用失败', raw: result.error }
    }

    const problems = (result.result || []) as Record<string, unknown>[]

    // 通过 trigger.get expandDescription 展开 {ITEM.LASTVALUE} 等模板宏
    const triggerIds = Array.from(new Set(problems.map(p => p.objectid).filter((id): id is string => typeof id === 'string')))
    const expandedNameMap = new Map<string, string>()
    if (triggerIds.length > 0) {
      const triggerRes = await callZabbix(ds.apiUrl, ds.token, 'trigger.get', {
        triggerids: triggerIds,
        output: ['triggerid', 'description', 'name'],
        expandDescription: true,
      })
      if (!triggerRes.error && Array.isArray(triggerRes.result)) {
        for (const t of triggerRes.result as Record<string, unknown>[]) {
          const tid = typeof t.triggerid === 'string' ? t.triggerid : ''
          const desc = typeof t.description === 'string' ? t.description : ''
          const tname = typeof t.name === 'string' ? t.name : ''
          const expandedName = desc || tname
          if (tid && expandedName) {
            expandedNameMap.set(tid, expandedName)
          }
        }
      }
    }

    // 清理 Zabbix 宏展开后可能出现的双百分号，例如 "86.16%%" -> "86.16%"
    const cleaned = problems.map((p) => {
      const rawName = typeof p.name === 'string' ? p.name : ''
      const expandedName = typeof p.objectid === 'string' ? expandedNameMap.get(p.objectid) : undefined
      const name = (expandedName || rawName).replace(/%%/g, '%').replace(/\s+%/g, '%')
      return { ...p, name }
    })
    return { success: true, data: cleaned }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// Generic Zabbix API call - AI can call any method
export async function zabbixCall(method: string, params: ZabbixParams = {}): Promise<ApiResult<unknown>> {
  const sources = datasourceService.getAll()
  if (sources.length === 0) {
    return { success: false, error: '未配置Zabbix数据源' }
  }
  const ds = sources[0]
  try {
    const result = await callZabbix(ds.apiUrl, ds.token, method, params)
    if (result.error) {
      return { success: false, error: result.error.data || result.error.message || 'Zabbix API调用失败', raw: result.error }
    }
    return { success: true, data: result.result }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// Get triggers for a host (for link trigger selection)
export async function getTriggersByHost(hostid: string) {
  return zabbixCall('trigger.get', {
    hostids: hostid,
    output: ['triggerid', 'description', 'priority', 'status', 'value'],
    selectHosts: ['host', 'name'],
    monitored: true,
  })
}

// Get latest value of an item (for bandwidth display)
export async function getItemLastValue(itemid: string): Promise<{ value: string | null; error?: string }> {
  const res = await zabbixCall('item.get', {
    itemids: itemid,
    output: ['lastvalue', 'lastclock', 'name', 'units', 'itemid'],
  })
  if (!res.success) {
    return { value: null, error: res.error }
  }
  const item = (res.data || [])[0]
  if (!item) return { value: null }
  return { value: item.lastvalue }
}

// Get trigger current value (0=OK, 1=PROBLEM)
export async function getTriggerValue(triggerid: string): Promise<{ value: number | null; error?: string }> {
  const res = await zabbixCall('trigger.get', {
    triggerids: triggerid,
    output: ['triggerid', 'value', 'description', 'priority'],
  })
  if (!res.success) {
    return { value: null, error: res.error }
  }
  const t = (res.data || [])[0]
  if (!t) return { value: null }
  return { value: parseInt(t.value, 10) }
}

// Tokenize an item key into alternating text/macro segments.
function tokenizeItemKey(key: string): Array<{ type: 'text' | 'macro'; value: string }> {
  const tokens: Array<{ type: 'text' | 'macro'; value: string }> = []
  let i = 0
  while (i < key.length) {
    if (key[i] === '{') {
      const end = key.indexOf('}', i)
      if (end > i) {
        const segment = key.slice(i, end + 1)
        if (segment.startsWith('{#') || segment.startsWith('{$')) {
          tokens.push({ type: 'macro', value: segment })
          i = end + 1
          continue
        }
      }
    }
    if (tokens.length === 0 || tokens[tokens.length - 1].type !== 'text') {
      tokens.push({ type: 'text', value: key[i] })
    } else {
      tokens[tokens.length - 1].value += key[i]
    }
    i++
  }
  return tokens
}

// Compare a prototype item key (with LLD macros) to a discovered item key
// and return a map of macro -> actual value.
function extractLldMacroValues(protoKey: string, actualKey: string): Record<string, string> {
  const protoTokens = tokenizeItemKey(protoKey)
  const actualTokens = tokenizeItemKey(actualKey)
  const result: Record<string, string> = {}
  for (let i = 0; i < protoTokens.length && i < actualTokens.length; i++) {
    const p = protoTokens[i]
    const a = actualTokens[i]
    if (p.type === 'macro' && p.value.startsWith('{#') && a.type === 'text') {
      result[p.value] = a.value
    }
  }
  return result
}

// Batch get all PROBLEM triggers (value=1) for the given hosts.
// Each trigger carries its host list so callers can group by hostid.
// LLD macros ({#MACRO}) and contextual user macros ({$MACRO:""}) are expanded
// manually using discovered item prototypes and host macros.
export async function getProblemTriggersByHosts(hostids: string[]): Promise<ApiResult<Record<string, unknown>[]>> {
  if (hostids.length === 0) return { success: true, data: [] }

  const triggerRes = await zabbixCall('trigger.get', {
    hostids,
    output: ['triggerid', 'description', 'priority', 'value'],
    filter: { value: 1 },
    selectHosts: ['hostid'],
    selectItems: ['itemid', 'name', 'key_'],
    monitored: true,
    expandDescription: true,
  }) as ApiResult<Record<string, unknown>[]>

  if (!triggerRes.success || !triggerRes.data) return triggerRes

  const triggers = triggerRes.data as Array<{
    triggerid: string
    description: string
    priority: string
    hosts?: Array<{ hostid: string }>
    items?: Array<{ itemid: string; name?: string; key_?: string }>
  }>

  // Collect itemids and hostids for batch macro expansion.
  const allItemids = new Set<string>()
  const allHostids = new Set<string>()
  for (const t of triggers) {
    t.items?.forEach(i => { if (i.itemid) allItemids.add(i.itemid) })
    t.hosts?.forEach(h => { if (h.hostid) allHostids.add(h.hostid) })
  }

  // Fetch item prototypes to resolve LLD macros.
  const lldMacroValues: Record<string, Record<string, string>> = {}
  if (allItemids.size > 0) {
    const itemRes = await zabbixCall('item.get', {
      output: ['itemid', 'key_'],
      selectDiscoveryRule: ['itemid', 'key_'],
      itemids: Array.from(allItemids),
    }) as ApiResult<Array<{ itemid: string; key_?: string; discoveryRule?: Array<{ key_?: string }> }>>

    if (itemRes.success && itemRes.data) {
      for (const item of itemRes.data) {
        const protoKey = item.discoveryRule?.[0]?.key_
        if (!protoKey || !item.key_) continue
        lldMacroValues[item.itemid] = extractLldMacroValues(protoKey, item.key_)
      }
    }
  }

  // Fetch user macros for hosts.
  const userMacroValues: Record<string, Record<string, string>> = {}
  if (allHostids.size > 0) {
    const macroRes = await zabbixCall('usermacro.get', {
      hostids: Array.from(allHostids),
      output: ['hostid', 'macro', 'value'],
    }) as ApiResult<Array<{ hostid: string; macro: string; value: string }>>

    if (macroRes.success && macroRes.data) {
      for (const m of macroRes.data) {
        if (!userMacroValues[m.hostid]) userMacroValues[m.hostid] = {}
        userMacroValues[m.hostid][m.macro] = m.value
      }
    }
  }

  // Apply macro expansion.
  for (const t of triggers) {
    let description = t.description
    const hostid = t.hosts?.[0]?.hostid

    // LLD macros
    const lldMacros = description.match(/\{#[A-Za-z0-9_]+\}/g) || []
    if (lldMacros.length > 0) {
      const valueMap: Record<string, Set<string>> = {}
      for (const item of t.items || []) {
        const itemMacroValues = lldMacroValues[item.itemid] || {}
        for (const [macro, value] of Object.entries(itemMacroValues)) {
          if (!valueMap[macro]) valueMap[macro] = new Set()
          valueMap[macro].add(value)
        }
      }
      for (const macro of lldMacros) {
        const values = valueMap[macro]
        if (values && values.size === 1) {
          description = description.split(macro).join(Array.from(values)[0])
        }
      }
    }

    // User macros (including contextual like {$TEMP_WARN:""})
    const userMacros = description.match(/\{\$[A-Za-z0-9_.]+(?::[^}]*)?\}/g) || []
    if (userMacros.length > 0 && hostid && userMacroValues[hostid]) {
      const hostMacros = userMacroValues[hostid]
      for (const macro of userMacros) {
        let value = hostMacros[macro]
        if (value === undefined) {
          const baseMacro = macro.replace(/:.*$/, '') + '}'
          value = hostMacros[baseMacro]
        }
        if (value !== undefined) {
          description = description.split(macro).join(value)
        }
      }
    }

    t.description = description
  }

  return { success: true, data: triggers }
}

// Get all hosts in compact form (for device host selection)
export async function getAllHosts() {
  return zabbixCall('host.get', {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port'],
  })
}

interface ZabbixTemplateRef {
  templateid: string
  name: string
}

// 获取主机所有生效的模板（直接链接 + 模板链接的模板，递归展开）
export async function getHostEffectiveTemplates(hostid: string): Promise<ApiResult<ZabbixTemplateRef[]>> {
  // 1. 直接链接到主机的模板
  const directRes = await zabbixCall('template.get', {
    hostids: [hostid],
    output: ['templateid', 'name'],
  })
  if (!directRes.success) return { success: false, error: directRes.error }
  const direct = (directRes.data || []) as ZabbixTemplateRef[]

  const all = new Map<string, string>()
  for (const t of direct) all.set(t.templateid, t.name)

  // 2. 递归收集每个模板链接的父模板
  const collectParents = async (templateids: string[]) => {
    if (templateids.length === 0) return
    const parentRes = await zabbixCall('template.get', {
      templateids,
      output: ['templateid', 'name'],
      selectParentTemplates: ['templateid', 'name'],
    })
    if (!parentRes.success) return
    const list = (parentRes.data || []) as Array<ZabbixTemplateRef & { parentTemplates?: ZabbixTemplateRef[] }>
    const nextIds: string[] = []
    for (const t of list) {
      if (!all.has(t.templateid)) all.set(t.templateid, t.name)
      for (const p of t.parentTemplates || []) {
        if (!all.has(p.templateid)) {
          all.set(p.templateid, p.name)
          nextIds.push(p.templateid)
        }
      }
    }
    if (nextIds.length > 0) await collectParents(nextIds)
  }

  await collectParents(Array.from(all.keys()))
  return { success: true, data: Array.from(all.entries()).map(([templateid, name]) => ({ templateid, name })) }
}

// 获取主机标签（含模板继承的标签）
export async function getHostTags(hostid: string): Promise<ApiResult<{ tag: string; value?: string }[]>> {
  // 1. 获取主机自身标签 + 父模板 ID
  const hostRes = await zabbixCall('host.get', {
    hostids: [hostid],
    output: ['hostid'],
    selectTags: ['tag', 'value'],
    selectParentTemplates: ['templateid', 'name'],
  })
  if (!hostRes.success) return { success: false, error: hostRes.error }
  const hosts = (hostRes.data || []) as ZabbixHost[]
  const host = hosts[0]
  if (!host) return { success: true, data: [] }
  const hostTags = (host.tags || []) as { tag: string; value?: string }[]

  // 2. 收集直接关联的模板 ID
  const directTemplateIds = (host.parentTemplates || []).map(t => t.templateid)

  // 3. 获取模板标签（含递归父模板）
  const templateTagMap = new Map<string, { tag: string; value?: string }[]>()
  if (directTemplateIds.length > 0) {
    // 第一轮：获取直接模板标签 + 父模板 ID
    const tplRes = await zabbixCall('template.get', {
      templateids: directTemplateIds,
      output: ['templateid'],
      selectTags: ['tag', 'value'],
      selectParentTemplates: ['templateid'],
    })
    const allTemplateIds = new Set<string>(directTemplateIds)
    if (tplRes.success) {
      const tpls1 = (tplRes.data || []) as Array<{ templateid: string; tags?: { tag: string; value?: string }[]; parentTemplates?: Array<{ templateid: string }> }>
      for (const tpl of tpls1) {
        templateTagMap.set(tpl.templateid, tpl.tags || [])
        for (const p of (tpl.parentTemplates || [])) allTemplateIds.add(p.templateid)
      }
    }
    // 第二轮：获取父模板的标签
    const remainingIds = Array.from(allTemplateIds).filter(id => !templateTagMap.has(id))
    if (remainingIds.length > 0) {
      const parentRes = await zabbixCall('template.get', {
        templateids: remainingIds,
        output: ['templateid'],
        selectTags: ['tag', 'value'],
      })
      if (parentRes.success) {
        const tpls2 = (parentRes.data || []) as Array<{ templateid: string; tags?: { tag: string; value?: string }[] }>
        for (const tpl of tpls2) {
          templateTagMap.set(tpl.templateid, tpl.tags || [])
        }
      }
    }
  }

  // 4. 合并去重（主机自身标签 + 模板继承标签）
  const templateTags = directTemplateIds.flatMap(id => templateTagMap.get(id) || [])
  const seen = new Set<string>()
  const allTags: { tag: string; value?: string }[] = []
  for (const t of [...hostTags, ...templateTags]) {
    const key = t.value ? `${t.tag}:${t.value}` : t.tag
    if (!seen.has(key)) {
      seen.add(key)
      allTags.push(t)
    }
  }

  return { success: true, data: allTags }
}

// ─── Host monitoring page ──────────────────────────────────────────────

export interface HostGroupInfo {
  groupid: string
  name: string
}

export async function getHostGroups(): Promise<{ success: boolean; data?: HostGroupInfo[]; error?: string }> {
  const res = await zabbixCall('hostgroup.get', {
    output: ['groupid', 'name'],
    sortfield: 'name',
    sortorder: 'ASC',
  })
  if (!res.success) return { success: false, error: res.error }
  return { success: true, data: res.data as HostGroupInfo[] }
}

export interface DiskInfo {
  name: string       // 文件系统路径, e.g. "C:" or "/"
  pused: number      // 使用率 %
}

export interface NetInterfaceInfo {
  name: string       // 网卡名, e.g. "eth0"
  netIn: number | null   // bps
  netOut: number | null  // bps
}

export interface HostMonitorItem {
  hostid: string
  name: string
  host: string
  status: string                 // '0'=enabled '1'=disabled
  interfaces: { ip: string; dns: string; port: string; available: string }[]
  groups: { groupid: string; name: string }[]
  cpuUtil?: number | null        // %
  memUtil?: number | null        // %
  cpuItemid?: string | null      // CPU监控项ID，用于历史趋势
  memItemid?: string | null      // 内存监控项ID，用于历史趋势
  disks?: DiskInfo[]             // 每个磁盘分区
  netInterfaces?: NetInterfaceInfo[]  // 每个网卡
}

export async function getHostsWithMetrics(params: {
  name?: string
  groupIds?: string[]
  status?: 'any' | 'enabled' | 'disabled'
}): Promise<{ success: boolean; data?: HostMonitorItem[]; error?: string }> {
  // 1. Build host.get params
  const hostParams: ZabbixParams = {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port', 'available'],
    selectGroups: ['groupid', 'name'],
  }
  if (params.name && params.name.trim()) {
    // Fuzzy search: wrap keyword with wildcards for Zabbix LIKE matching
    const kw = '*' + params.name.trim() + '*'
    hostParams.search = { name: kw, host: kw }
    hostParams.searchByAny = true
    hostParams.searchWildcardsEnabled = true
  }
  if (params.groupIds && params.groupIds.length > 0) {
    hostParams.groupids = params.groupIds
  }
  if (params.status && params.status !== 'any') {
    hostParams.filter = { status: params.status === 'enabled' ? '0' : '1' }
  }

  const hostRes = await zabbixCall('host.get', hostParams)
  if (!hostRes.success || !hostRes.data) {
    return { success: false, error: hostRes.error || 'Failed to get hosts' }
  }

  const hosts = hostRes.data as ZabbixHost[]
  if (hosts.length === 0) {
    return { success: true, data: [] }
  }

  const hostids = hosts.map(h => h.hostid)

  // 获取配置的键值模式
  const cpuPatterns = getKeyPatterns('cpu')
  const memPatterns = getKeyPatterns('mem')
  const diskPatterns = getKeyPatterns('disk')
  const uptimeNamePatterns = getMetricNamePatterns('uptime')

  // 排除规则
  const cpuExcludePatterns = getExcludeKeys('cpu')
  const memExcludePatterns = getExcludeKeys('mem')
  const diskExcludePatterns = getExcludeKeys('disk')
  const netExcludePatterns = getExcludeKeys('net')
  const uptimeExcludePatterns = getExcludeKeys('uptime')

  function itemExcludedByPatterns(item: ZabbixItem, patterns: string[]): boolean {
    if (patterns.length === 0) return false
    const key = item.key_ || ''
    return patterns.some(p => metricPatternMatches(key, p))
  }

  // 2. Batch fetch metrics in parallel — 使用配置的键值模式
  // 对于每个模式调用一次API，然后合并结果
  const cpuPromises = cpuPatterns.map(pattern =>
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid'],
      search: { key_: pattern },
      searchWildcardsEnabled: true,
      monitored: true,
      limit: 10000,
    })
  )

  const memPromises = memPatterns.map(pattern =>
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid'],
      search: { key_: pattern },
      searchWildcardsEnabled: true,
      monitored: true,
      limit: 10000,
    })
  )

  const diskPromises = diskPatterns.map(pattern =>
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid', 'status'],
      search: { key_: pattern },
      searchWildcardsEnabled: true,
      // 移除 monitored 限制，获取所有监控项（包括未启用的）
      limit: 50000,
    })
  )
  console.log('[getHosts] Disk patterns:', diskPatterns, 'hostids count:', hostids.length)

  // 网络和uptime保持原有逻辑
  const [netIfRes, netHcRes, uptimeRes] = await Promise.all([
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid'],
      search: { key_: '*net.if*' },
      searchWildcardsEnabled: true,
      monitored: true,
      limit: 50000,
    }),
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid'],
      search: { key_: '*ifHC*' },
      searchWildcardsEnabled: true,
      monitored: true,
      limit: 50000,
    }),
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'hostid'],
      search: { key_: '*uptime*' },
      searchWildcardsEnabled: true,
      monitored: true,
      limit: 5000,
    }),
  ])

  // 合并多个模式的结果，并应用排除规则
  const [cpuResults, memResults, diskResults] = await Promise.all([
    Promise.all(cpuPromises).then(results => ({
      success: results.some(r => r.success),
      data: results.flatMap(r => (r.data || []) as ZabbixItem[]).filter(i => !itemExcludedByPatterns(i, cpuExcludePatterns))
    })),
    Promise.all(memPromises).then(results => ({
      success: results.some(r => r.success),
      data: results.flatMap(r => (r.data || []) as ZabbixItem[]).filter(i => !itemExcludedByPatterns(i, memExcludePatterns))
    })),
    Promise.all(diskPromises).then(results => ({
      success: results.some(r => r.success),
      data: results.flatMap(r => (r.data || []) as ZabbixItem[]).filter(i => !itemExcludedByPatterns(i, diskExcludePatterns))
    })),
  ])

  const cpuRes = cpuResults
  const memRes = memResults
  const diskRes = diskResults

  // Merge network results from both sources
  const netRes = {
    success: netIfRes.success || netHcRes.success,
    data: [...((netIfRes.data || []) as ZabbixItem[]), ...((netHcRes.data || []) as ZabbixItem[])].filter(i => !itemExcludedByPatterns(i, netExcludePatterns)),
  }

  // 3. Build hostid → metric maps
  const cpuMap = new Map<string, { value: number; itemid: string }>()
  const memMap = new Map<string, { value: number; itemid: string }>()
  const uptimeMap = new Map<string, number>()
  // Disk: per-host → per-filesystem map (fsName → pused%)
  const diskMap = new Map<string, Map<string, number>>()
  // Network: per-host → per-interface map (ifName → { in, out })
  const netMap = new Map<string, Map<string, { in: number | null; out: number | null }>>()

  // CPU: prefer keys containing 'util', skip 'load' (load average ≠ %)
  if (cpuRes.success && cpuRes.data) {
    for (const item of cpuRes.data as ZabbixItem[]) {
      const key = item.key_ || ''
      if (!key.includes('util')) continue   // skip system.cpu.load[*]
      const v = parseFloat(item.lastvalue)
      if (!isNaN(v) && !cpuMap.has(item.hostid)) {
        cpuMap.set(item.hostid, { value: v, itemid: item.itemid })  // percentage
      }
    }
  }

  // Memory: prefer 'util' keys; fallback to 'pused'; convert 'pfree' (100 - pfree)
  if (memRes.success && memRes.data) {
    for (const item of memRes.data as ZabbixItem[]) {
      const key = item.key_ || ''
      const v = parseFloat(item.lastvalue)
      if (isNaN(v)) continue
      let pct: number | null = null
      if (key.includes('util') || key.includes('pused')) {
        pct = v
      } else if (key.includes('pfree')) {
        pct = 100 - v
      }
      if (pct !== null && !memMap.has(item.hostid)) {
        memMap.set(item.hostid, { value: pct, itemid: item.itemid })
      }
    }
  }

  // Disk: per-filesystem usage. Extract fs name from key, e.g. vfs.fs.size[C:,pused]
  if (diskRes.success && diskRes.data) {
    const diskItems = diskRes.data as ZabbixItem[]
    console.log('[getHosts] Disk items count:', diskItems.length, 'Sample:', diskItems.slice(0, 3).map(i => ({ hostid: i.hostid, key: i.key_, name: i.name, value: i.lastvalue })))
    for (const item of diskItems) {
      const key = item.key_ || ''
      const v = parseFloat(item.lastvalue)
      if (isNaN(v)) continue
      let pct: number | null = null
      if (key.includes('pused')) {
        pct = v
      } else if (key.includes('pfree')) {
        pct = 100 - v
      }
      if (pct !== null) {
        // Extract filesystem name - handle both Linux and Windows formats
        // Linux: vfs.fs.size[/,pused] → "/"
        // Windows: vfs.fs.size[FS [C:\ Label...],pused] → need to extract "C:" from name
        let fsName = 'unknown'
        const keyStr = item.key_ || ''
        const nameStr = item.name || ''

        // Try to extract Windows drive letter from name like "FS [C:\ Label: Serial Number...]: 空间利用率"
        const winDriveMatch = nameStr.match(/\[([A-Z]:)\\?/i)
        if (winDriveMatch) {
          fsName = winDriveMatch[1] // e.g. "C:"
        } else {
          // Fallback: extract from key_ params
          const paramMatch = keyStr.match(/\[(.+?)(?:,|$)/)
          if (paramMatch) {
            const param = paramMatch[1]
            // If param contains "FS [", extract the drive letter
            const nestedMatch = param.match(/\[([A-Z]:)\\?/i)
            fsName = nestedMatch ? nestedMatch[1] : param
          }
        }

        if (!diskMap.has(item.hostid)) diskMap.set(item.hostid, new Map())
        const hostDisks = diskMap.get(item.hostid)!
        // Keep first value per filesystem (avoid duplicates from pused+pfree)
        if (!hostDisks.has(fsName)) {
          hostDisks.set(fsName, pct)
        }
      }
    }
  }

  // Network: per-interface in/out. Extract iface name from key or name
  // Linux Zabbix agent: key_ = net.if.in[ens192,bytes], name = "Interface ens192: Bits received" → "ens192"
  // Windows SNMP: key_ = ifHCInOctetsPersecond[...], name = "Sangfor FastIO Ethernet Adapter.:每秒发送速率" → adapter name
  if (netRes.success && netRes.data) {
    for (const item of netRes.data as ZabbixItem[]) {
      const key = item.key_ || ''
      const v = parseFloat(item.lastvalue)
      if (isNaN(v)) continue
      if (key.includes('errors') || key.includes('discards')) continue

      // Determine direction - support both Zabbix agent and SNMP formats
      let isIn = false
      let isOut = false
      if (key.includes('net.if.in') || key.toLowerCase().includes('inoctets')) {
        isIn = true
      } else if (key.includes('net.if.out') || key.toLowerCase().includes('outoctets')) {
        isOut = true
      }
      if (!isIn && !isOut) continue

      // Extract interface name - handle multiple formats
      let ifName = 'unknown'
      const nameStr = item.name || ''
      const keyStr = item.key_ || ''

      // 1. Try Windows format: "Adapter Name.:速率" → extract before ".:"
      const winMatch = nameStr.match(/^(.+?)\.[:：]/)
      if (winMatch) {
        ifName = winMatch[1].trim()
      } else {
        // 2. Try Linux format: "Interface ens192: Bits received" → extract between "Interface " and ":"
        const linuxMatch = nameStr.match(/Interface\s+(.+?):/)
        if (linuxMatch) {
          ifName = linuxMatch[1].trim()
        } else {
          // 3. Fallback: extract from key_ params, e.g. net.if.in[ens192,bytes] or ifHCInOctetsPersecond[1]
          const paramMatch = keyStr.match(/\[([^,\]]+)/)
          if (paramMatch) {
            ifName = paramMatch[1].trim()
          }
        }
      }

      if (!netMap.has(item.hostid)) netMap.set(item.hostid, new Map())
      const hostNets = netMap.get(item.hostid)!
      if (!hostNets.has(ifName)) hostNets.set(ifName, { in: null, out: null })
      const iface = hostNets.get(ifName)!

      if (isIn) {
        iface.in = v
      } else if (isOut) {
        iface.out = v
      }
    }
  }

  // Uptime: system uptime in seconds
  if (uptimeRes.success && uptimeRes.data) {
    const uptimeItems = (uptimeRes.data as ZabbixItem[]).filter(i => !itemExcludedByPatterns(i, uptimeExcludePatterns))
    for (const item of uptimeItems) {
      if (!isUptimeItem(item, uptimeNamePatterns)) continue
      const v = parseUptimeSeconds(item)
      if (!isNaN(v) && !uptimeMap.has(item.hostid)) {
        uptimeMap.set(item.hostid, v)  // seconds
      }
    }
  }

  // 4. Assemble results
  const result: HostMonitorItem[] = hosts.map((h) => {
    // Build per-disk array
    const hostDiskMap = diskMap.get(h.hostid)
    const disks: DiskInfo[] = hostDiskMap
      ? Array.from(hostDiskMap.entries()).map(([name, pused]) => ({ name, pused }))
      : []

    // Build per-network-interface array - filter out interfaces with only one direction data
    const hostNetMap = netMap.get(h.hostid)
    const netInterfaces: NetInterfaceInfo[] = hostNetMap
      ? Array.from(hostNetMap.entries())
          .filter(([, data]) => data.in !== null && data.out !== null) // only show fully enabled interfaces
          .map(([name, data]) => ({ name, netIn: data.in, netOut: data.out }))
      : []

    return {
      hostid: h.hostid,
      name: h.name,
      host: h.host,
      status: h.status,
      interfaces: (h.interfaces || []).map((iface) => ({
        ip: iface.ip || '',
        dns: iface.dns || '',
        port: iface.port || '',
        available: iface.available || '0',
      })),
      groups: h.groups || [],
      cpuUtil: cpuMap.get(h.hostid)?.value ?? null,
      memUtil: memMap.get(h.hostid)?.value ?? null,
      cpuItemid: cpuMap.get(h.hostid)?.itemid ?? null,
      memItemid: memMap.get(h.hostid)?.itemid ?? null,
      disks,
      netInterfaces,
      uptime: uptimeMap.get(h.hostid) ?? null,
    }
  })

  return { success: true, data: result }
}

// ─── Host management page ──────────────────────────────────────────────

export interface ManagementHostItem {
  hostid: string
  name: string
  host: string
  ip: string
  interface: string
  status: string
  statusLabel: string
  availability: string
  templates: string[]
  itemCount: number
  triggerCount: number
}

export async function getHostsForManagement(params: {
  name?: string
  ip?: string
  groupIds?: string[]
  status?: 'any' | 'enabled' | 'disabled'
}): Promise<ApiResult<ManagementHostItem[]>> {
  const hostParams: ZabbixParams = {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port', 'available'],
    selectParentTemplates: ['templateid', 'name'],
  }

  if (params.name && params.name.trim()) {
    const kw = '*' + params.name.trim() + '*'
    hostParams.search = { name: kw, host: kw }
    hostParams.searchByAny = true
    hostParams.searchWildcardsEnabled = true
  }
  if (params.groupIds && params.groupIds.length > 0) {
    hostParams.groupids = params.groupIds
  }
  if (params.status && params.status !== 'any') {
    hostParams.filter = { status: params.status === 'enabled' ? '0' : '1' }
  }

  const hostRes = await zabbixCall('host.get', hostParams)
  if (!hostRes.success || !hostRes.data) {
    return { success: false, error: hostRes.error || '获取主机失败' }
  }

  let hosts = hostRes.data as ZabbixHost[]

  // IP 模糊查询在本地过滤（Zabbix host.get 不直接支持按接口 IP 搜索）
  if (params.ip && params.ip.trim()) {
    const ipKw = params.ip.trim().toLowerCase()
    hosts = hosts.filter((h) =>
      (h.interfaces || []).some((iface) =>
        (iface.ip || '').toLowerCase().includes(ipKw) ||
        (iface.dns || '').toLowerCase().includes(ipKw)
      ) ||
      (h.host || '').toLowerCase().includes(ipKw)
    )
  }

  if (hosts.length === 0) {
    return { success: true, data: [] }
  }

  const hostids = hosts.map(h => h.hostid)

  const [itemRes, triggerRes] = await Promise.all([
    zabbixCall('item.get', {
      hostids,
      output: ['itemid', 'hostid'],
      filter: { status: '0' },
      limit: 50000,
    }),
    zabbixCall('trigger.get', {
      hostids,
      output: ['triggerid'],
      selectHosts: ['hostid'],
      limit: 50000,
    }),
  ])

  const itemMap = new Map<string, number>()
  if (itemRes.success && itemRes.data) {
    for (const item of itemRes.data as ZabbixItem[]) {
      itemMap.set(item.hostid, (itemMap.get(item.hostid) || 0) + 1)
    }
  }

  const triggerMap = new Map<string, number>()
  if (triggerRes.success && triggerRes.data) {
    for (const t of triggerRes.data as ZabbixTrigger[]) {
      const hostid = t.hosts?.[0]?.hostid || (t.hostid as string | undefined)
      if (hostid) {
        triggerMap.set(hostid, (triggerMap.get(hostid) || 0) + 1)
      }
    }
  }

  const result: ManagementHostItem[] = hosts.map((h) => {
    const ifaces = h.interfaces || []
    const primary = ifaces.find(i => i.ip) || ifaces[0]
    const primaryIp = primary?.ip || '-'
    const ifaceText = primary && primary.ip
      ? `${primary.ip}${primary.port && primary.port !== '10050' ? ':' + primary.port : ''}`
      : '-'
    const availValues = ifaces.map(i => i.available || '0')
    let availability = '未知'
    if (availValues.includes('2')) availability = '不可用'
    else if (availValues.includes('1')) availability = '可用'

    return {
      hostid: h.hostid,
      name: h.name,
      host: h.host,
      ip: primaryIp,
      interface: ifaceText,
      status: h.status,
      statusLabel: h.status === '0' ? '已启用' : '停用',
      availability,
      templates: (h.parentTemplates || []).map(t => t.name).filter(Boolean),
      itemCount: itemMap.get(h.hostid) || 0,
      triggerCount: triggerMap.get(h.hostid) || 0,
    }
  })

  return { success: true, data: result }
}

export interface HostItemDetail {
  itemid: string
  name: string
  key_: string
  units?: string
  status: string
  tags: { tag: string; value?: string }[]
}

export async function getHostItems(hostid: string, tag?: string): Promise<ApiResult<HostItemDetail[]>> {
  const res = await zabbixCall('item.get', {
    hostids: [hostid],
    output: ['itemid', 'name', 'key_', 'status', 'units'],
    selectTags: ['tag', 'value'],
    filter: { status: '0' },
  })
  if (!res.success) return { success: false, error: res.error }

  let items = (res.data || []) as ZabbixItem[]
  if (tag) {
    items = items.filter((item) =>
      ((item.tags || []) as Array<{ tag?: string; value?: string }>).some((t) => t.tag === tag || `${t.tag}:${t.value}` === tag)
    )
  }

  const data: HostItemDetail[] = items.map(item => ({
    itemid: item.itemid,
    name: item.name,
    key_: item.key_,
    status: item.status === '0' ? '已启用' : '停用',
    units: item.units || '',
    tags: (item.tags || []) as HostItemDetail['tags'],
  }))

  return { success: true, data }
}

export interface HostLatestDataItem {
  itemid: string
  hostid: string
  hostName?: string
  name: string
  key_: string
  lastvalue: string
  prevvalue: string
  units: string
  value_type: string
  lastclock: number
  change: string
  tags: { tag: string; value?: string }[]
}

export async function getHostLatestData(hostid: string, search?: string, tag?: string): Promise<ApiResult<HostLatestDataItem[]>> {
  const res = await zabbixCall('item.get', {
    hostids: [hostid],
    output: ['itemid', 'name', 'key_', 'lastvalue', 'prevvalue', 'lastclock', 'units', 'value_type', 'status'],
    selectTags: ['tag', 'value'],
    filter: { status: '0' },
  })
  if (!res.success) return { success: false, error: res.error }

  let items = (res.data || []) as ZabbixItem[]
  if (search && search.trim()) {
    const kw = search.trim().toLowerCase()
    items = items.filter(item => (item.name || '').toLowerCase().includes(kw) || (item.key_ || '').toLowerCase().includes(kw))
  }
  if (tag) {
    items = items.filter(item =>
      ((item.tags || []) as Array<{ tag?: string; value?: string }>).some(t => t.tag === tag || `${t.tag}:${t.value}` === tag)
    )
  }

  // 获取主机名
  const hostRes = await zabbixCall('host.get', {
    hostids: [hostid],
    output: ['hostid', 'name'],
  })
  const hostName = hostRes.success ? ((hostRes.data || [])[0] as { name?: string })?.name || '' : ''

  const data: HostLatestDataItem[] = items.map(item => {
    const last = parseFloat(item.lastvalue)
    const prevValue = String(item.prevvalue ?? '')
    const prev = parseFloat(prevValue)
    let change = '-'
    if (!isNaN(last) && !isNaN(prev)) {
      const diff = last - prev
      const sign = diff > 0 ? '+' : ''
      change = `${sign}${diff.toFixed(4)}`
    }
    return {
      itemid: item.itemid,
      hostid: item.hostid || hostid,
      hostName,
      name: item.name,
      key_: item.key_,
      lastvalue: item.lastvalue,
      prevvalue: prevValue,
      units: item.units || '',
      value_type: String(item.value_type || '0'),
      lastclock: parseInt(String(item.lastclock), 10) || 0,
      change,
      tags: (item.tags || []) as HostLatestDataItem['tags'],
    }
  })

  return { success: true, data }
}

// 多主机最新数据查询（支持按 hostids 或 groupids 过滤）
export async function getMultiHostLatestData(params: {
  groupIds?: string[]
  hostIds?: string[]
  search?: string
  tag?: string
}): Promise<ApiResult<HostLatestDataItem[]>> {
  // 1. 解析目标主机
  const hostParams: Record<string, unknown> = {
    output: ['hostid', 'name'],
    filter: { status: '0' },
  }
  if (params.hostIds && params.hostIds.length > 0) {
    hostParams.hostids = params.hostIds
  } else if (params.groupIds && params.groupIds.length > 0) {
    hostParams.groupids = params.groupIds
  } else {
    // 未指定主机/主机组时返回空，避免全量加载过多数据
    return { success: true, data: [] }
  }
  const hostRes = await zabbixCall('host.get', hostParams)
  if (!hostRes.success) return { success: false, error: hostRes.error }
  const hosts = (hostRes.data || []) as Array<{ hostid: string; name: string }>
  if (hosts.length === 0) return { success: true, data: [] }
  const hostNameMap = new Map(hosts.map(h => [h.hostid, h.name]))
  const hostids = hosts.map(h => h.hostid)

  // 2. 获取监控项
  const res = await zabbixCall('item.get', {
    hostids,
    output: ['itemid', 'name', 'key_', 'lastvalue', 'prevvalue', 'lastclock', 'units', 'value_type', 'status', 'hostid'],
    selectTags: ['tag', 'value'],
    filter: { status: '0' },
    limit: 50000,
  })
  if (!res.success) return { success: false, error: res.error }

  let items = (res.data || []) as ZabbixItem[]
  if (params.search && params.search.trim()) {
    const kw = params.search.trim().toLowerCase()
    items = items.filter(item => (item.name || '').toLowerCase().includes(kw) || (item.key_ || '').toLowerCase().includes(kw))
  }
  if (params.tag) {
    items = items.filter(item =>
      ((item.tags || []) as Array<{ tag?: string; value?: string }>).some(t => t.tag === params.tag || `${t.tag}:${t.value}` === params.tag)
    )
  }

  const data: HostLatestDataItem[] = items.map(item => {
    const last = parseFloat(item.lastvalue)
    const prevValue = String(item.prevvalue ?? '')
    const prev = parseFloat(prevValue)
    let change = '-'
    if (!isNaN(last) && !isNaN(prev)) {
      const diff = last - prev
      const sign = diff > 0 ? '+' : ''
      change = `${sign}${diff.toFixed(4)}`
    }
    return {
      itemid: item.itemid,
      hostid: item.hostid,
      hostName: hostNameMap.get(item.hostid) || '',
      name: item.name,
      key_: item.key_,
      lastvalue: item.lastvalue,
      prevvalue: prevValue,
      units: item.units || '',
      value_type: String(item.value_type || '0'),
      lastclock: parseInt(String(item.lastclock), 10) || 0,
      change,
      tags: (item.tags || []) as HostLatestDataItem['tags'],
    }
  })

  return { success: true, data }
}

// 监控项图形历史数据（用于折线图弹窗）
export async function getItemGraphHistory(itemid: string, from?: number, to?: number): Promise<ApiResult<{ clock: number; value: number | string }[]>> {
  // 先获取监控项的 value_type
  const itemRes = await zabbixCall('item.get', {
    itemids: [itemid],
    output: ['itemid', 'value_type', 'name', 'units'],
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }
  const item = ((itemRes.data || [])[0]) as ZabbixItem | undefined
  if (!item) return { success: false, error: '监控项不存在' }

  const valueTypeNum = parseInt(String(item.value_type || '0'), 10)
  const isNumeric = [0, 3].includes(valueTypeNum)
  const params: Record<string, unknown> = {
    itemids: [itemid],
    history: valueTypeNum,
    sortfield: 'clock',
    sortorder: 'ASC',
    output: 'extend',
    limit: from && to ? 10000 : 500,
  }
  if (from !== undefined) params.time_from = from
  if (to !== undefined) params.time_till = to
  const res = await zabbixCall('history.get', params)
  if (!res.success) return { success: false, error: res.error }
  const data = ((res.data || []) as Array<{ clock: string; value: string }>)
    .map(h => {
      const clock = parseInt(h.clock, 10)
      const value = isNumeric ? parseFloat(h.value) : h.value
      return { clock, value }
    })
    .filter(d => !isNaN(d.clock) && (isNumeric ? typeof d.value === 'number' && !isNaN(d.value) : d.value !== ''))
  return { success: true, data }
}

// 监控项最近500个值（用于名称弹窗的历史值）
export async function getItemLatestValues(itemid: string, limit = 500): Promise<ApiResult<{ clock: number; value: number | string }[]>> {
  const itemRes = await zabbixCall('item.get', {
    itemids: [itemid],
    output: ['itemid', 'value_type'],
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }
  const item = ((itemRes.data || [])[0]) as ZabbixItem | undefined
  if (!item) return { success: false, error: '监控项不存在' }

  const valueTypeNum = parseInt(String(item.value_type || '0'), 10)
  const isNumeric = [0, 3].includes(valueTypeNum)
  const res = await zabbixCall('history.get', {
    itemids: [itemid],
    history: valueTypeNum,
    sortfield: 'clock',
    sortorder: 'DESC',
    limit,
  })
  if (!res.success) return { success: false, error: res.error }
  const data = (res.data as Array<{ clock: string; value: string }>)
    .map(d => {
      const clock = parseInt(d.clock, 10)
      const value = isNumeric ? parseFloat(d.value) : d.value
      return { clock, value }
    })
    .filter(d => !isNaN(d.clock) && (isNumeric ? typeof d.value === 'number' && !isNaN(d.value) : d.value !== ''))
    .sort((a, b) => b.clock - a.clock)  // 最近500个值，按时间倒序
  return { success: true, data }
}

// 监控项详情（含主机信息和关联触发器，用于名称弹窗的只读配置）
export interface ItemDetailResponse {
  item: {
    itemid: string
    name: string
    key_: string
    value_type: string
    type: string
    delay: string
    history: string
    trends: string
    units: string
    status: string
    state: string
    error: string
    lastvalue: string
    lastclock: string
    prevvalue: string
    description: string
  }
  host: {
    hostid: string
    name: string
    host: string
    status: string
    available: string
    interface?: {
      ip: string
      port: string
      type: string
    }
  }
  triggers: Array<{
    triggerid: string
    description: string
    expression: string
    status: string
    value: string
    priority: string
    comments: string
  }>
}

export async function getItemDetail(itemid: string): Promise<ApiResult<ItemDetailResponse>> {
  // 1. 获取监控项详情（含关联主机和触发器）
  const itemRes = await zabbixCall('item.get', {
    itemids: [itemid],
    output: 'extend',
    selectHosts: ['hostid', 'name', 'host', 'status', 'available'],
    selectTriggers: ['triggerid', 'description', 'expression', 'status', 'value', 'priority', 'comments'],
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }
  const item = ((itemRes.data || [])[0]) as Record<string, unknown> | undefined
  if (!item) return { success: false, error: '监控项不存在' }

  const hosts = (item.hosts as Array<Record<string, string>>) || []
  const triggers = (item.triggers as Array<Record<string, string>>) || []
  const host = hosts[0] || {}

  // 2. 获取主机接口信息
  let interfaceInfo: { ip: string; port: string; type: string } | undefined
  if (host.hostid) {
    const ifaceRes = await zabbixCall('host.get', {
      hostids: [host.hostid],
      selectInterfaces: ['ip', 'port', 'type'],
    })
    if (ifaceRes.success) {
      const hostData = ((ifaceRes.data || [])[0]) as { interfaces?: Array<{ ip: string; port: string; type: string }> }
      interfaceInfo = hostData?.interfaces?.[0]
    }
  }

  return {
    success: true,
    data: {
      item: {
        itemid: String(item.itemid || ''),
        name: String(item.name || ''),
        key_: String(item.key_ || ''),
        value_type: String(item.value_type || '0'),
        type: String(item.type || '0'),
        delay: String(item.delay || ''),
        history: String(item.history || ''),
        trends: String(item.trends || ''),
        units: String(item.units || ''),
        status: String(item.status || '0'),
        state: String(item.state || '0'),
        error: String(item.error || ''),
        lastvalue: String(item.lastvalue || ''),
        lastclock: String(item.lastclock || ''),
        prevvalue: String(item.prevvalue || ''),
        description: String(item.description || ''),
      },
      host: {
        hostid: host.hostid || '',
        name: host.name || '',
        host: host.host || '',
        status: host.status || '0',
        available: host.available || '0',
        interface: interfaceInfo,
      },
      triggers: triggers.map(t => ({
        triggerid: t.triggerid || '',
        description: t.description || '',
        expression: t.expression || '',
        status: t.status || '0',
        value: t.value || '0',
        priority: t.priority || '0',
        comments: t.comments || '',
      })),
    },
  }
}

export type PanelCardType = 'gauge' | 'wave' | 'temp' | 'power' | 'fanStatus' | 'fanSpeed' | 'uptime' | 'portStatus' | 'line' | 'stackedLine' | 'stackedLine2' | 'diskCapacity' | 'table' | 'ring'

export interface DiskCapacity {
  label: string
  usedPercent: number
  freeBytes: number
  totalBytes: number
}

export interface PanelPreviewItem {
  cardId: string
  title: string
  type: PanelCardType
  value: string
  raw: number
  units: string
  itemName: string
  itemKey: string
  items?: Array<{ name: string; value: string; raw: number; units: string }>
  ports?: NetworkPort[]
  hostid?: string
  model?: string
  serial?: string
  history?: Array<{ clock: number; value: string }>
  series?: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }>
  seriesGroups?: Array<{ name: string; series: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }> }>
  disks?: DiskCapacity[]
  columns?: string[]
  rows?: Array<{ name: string; cells: Array<{ value: string; raw: number; units: string }> }>
}

interface PanelPreviewOptions {
  timeFrom?: number
  timeTill?: number
}

async function getItemLatestHistoryValue(itemid: string, valueType: string, options: PanelPreviewOptions): Promise<{ value: string; clock?: number } | null> {
  // 未指定时间范围时直接返回 null，使用 item.lastvalue
  if (!options.timeFrom || !options.timeTill) return null
  const res = await zabbixCall('history.get', {
    itemids: [itemid],
    history: valueType,
    time_from: options.timeFrom,
    time_till: options.timeTill,
    sortfield: 'clock',
    sortorder: 'DESC',
    limit: 1,
  })
  if (!res.success) return null
  const entries = (res.data || []) as Array<{ value: string; clock: string }>
  const entry = entries[0]
  if (!entry) return null
  return { value: entry.value, clock: parseInt(entry.clock, 10) }
}

export async function getHostPanelPreview(
  hostid: string,
  config: TemplatePanelConfig,
  options: PanelPreviewOptions = {}
): Promise<ApiResult<PanelPreviewItem[]>> {
  const allCards: PanelCardConfig[] = []
  if (Array.isArray(config.pages) && config.pages.length > 0) {
    for (const page of config.pages) {
      if (Array.isArray(page.cards)) allCards.push(...page.cards)
    }
  } else if (Array.isArray(config.cards)) {
    allCards.push(...config.cards)
  }

  const hasPortStatusCard = allCards.some(c => c.type === 'portStatus')

  // 预取所有 pattern（命中缓存后无开销）
  const portStatusPatterns = hasPortStatusCard ? getPortStatusNamePatterns() : []
  const bandwidthPatterns = hasPortStatusCard ? getMatchKeys('bandwidth') : []
  const aliasPatterns = hasPortStatusCard ? getMatchKeys('portAlias') : []
  const sendPatterns = hasPortStatusCard ? getMatchKeys('send') : []
  const recvPatterns = hasPortStatusCard ? getMatchKeys('recv') : []
  const sendDropsPatterns = hasPortStatusCard ? getMatchKeys('sendDrops') : []
  const sendErrorsPatterns = hasPortStatusCard ? getMatchKeys('sendErrors') : []
  const recvDropsPatterns = hasPortStatusCard ? getMatchKeys('recvDrops') : []
  const recvErrorsPatterns = hasPortStatusCard ? getMatchKeys('recvErrors') : []
  const modelPatterns = hasPortStatusCard ? getMatchKeys('model') : []
  const serialPatterns = hasPortStatusCard ? getMatchKeys('serial') : []
  const trafficPatterns = [
    ...sendPatterns, ...recvPatterns,
    ...sendDropsPatterns, ...sendErrorsPatterns,
    ...recvDropsPatterns, ...recvErrorsPatterns,
  ]

  const itemOutput = ['itemid', 'hostid', 'name', 'key_', 'value_type', 'units', 'lastvalue']
  const fetchFiltered = (patterns: string[], limit: number): Promise<ZabbixItem[]> => {
    if (patterns.length === 0) return Promise.resolve([])
    return zabbixCall('item.get', {
      hostids: [hostid],
      output: itemOutput,
      search: { key_: patterns },
      searchWildcardsEnabled: true,
      searchByAny: true,
      limit,
    }).then(res => res.success ? (res.data as ZabbixItem[]) : [])
  }

  // 并行：全量监控项 + 主机信息 + 端口相关筛选查询（原本 8 次串行 → 1 次并行）
  const [itemRes, hostRes, portItemsRaw, bandwidthItems, aliasItemsRaw, trafficItems, modelItemsRaw, serialItemsRaw] = await Promise.all([
    zabbixCall('item.get', {
      hostids: [hostid],
      output: ['itemid', 'name', 'key_', 'value_type', 'units', 'lastvalue'],
      filter: { status: '0' },
      limit: 50000,
    }),
    hasPortStatusCard
      ? zabbixCall('host.get', {
          hostids: [hostid],
          output: ['hostid', 'name', 'status'],
          selectInterfaces: ['ip', 'dns', 'port', 'available'],
        })
      : Promise.resolve({ success: false, data: [] }),
    hasPortStatusCard ? fetchFiltered(portStatusPatterns, 50000) : Promise.resolve([]),
    hasPortStatusCard ? fetchFiltered(bandwidthPatterns, 50000) : Promise.resolve([]),
    hasPortStatusCard ? fetchFiltered(aliasPatterns, 50000) : Promise.resolve([]),
    hasPortStatusCard ? fetchFiltered(trafficPatterns, 50000) : Promise.resolve([]),
    hasPortStatusCard ? fetchFiltered(modelPatterns, 5000) : Promise.resolve([]),
    hasPortStatusCard ? fetchFiltered(serialPatterns, 5000) : Promise.resolve([]),
  ])

  if (!itemRes.success) return { success: false, error: itemRes.error }
  const hostItems = (itemRes.data || []) as ZabbixItem[]

  let hostAvailable = false
  let ports: NetworkPort[] | undefined
  let hostModel: string | undefined
  let hostSerial: string | undefined

  if (hasPortStatusCard && hostRes.success && Array.isArray(hostRes.data) && hostRes.data.length > 0) {
    hostAvailable = isHostMonitoringAvailable(hostRes.data[0] as ZabbixHost)
    const aliasItems = aliasItemsRaw.filter(i => isMetricMatch(i, 'portAlias'))
    const portItems = portItemsRaw.filter(i => isPortStatusItem(i, portStatusPatterns))

    const modelItem = modelItemsRaw.find(i => isMetricMatch(i, 'model'))
    if (modelItem?.lastvalue) hostModel = String(modelItem.lastvalue).trim()

    const serialItem = serialItemsRaw.find(i => isMetricMatch(i, 'serial'))
    if (serialItem?.lastvalue) hostSerial = String(serialItem.lastvalue).trim()

    // 批量查询端口状态项的活跃告警（依赖上面的端口状态项 itemid）
    const portStatusItemIds = portItems.map(i => i.itemid)
    const alertMap = await fetchActiveTriggers(portStatusItemIds)

    ports = portItems.map(item => {
      const info = extractPortInfo(item)
      const port: NetworkPort = {
        itemid: item.itemid,
        index: info.index,
        name: info.name,
        status: hostAvailable ? parseInt(item.lastvalue, 10) || 0 : 0,
        member: info.member,
        type: info.type,
        portNumber: info.portNumber,
        speedMbps: info.speedMbps,
      }
      const bandwidthItem = findBandwidthItem(bandwidthItems, { index: info.index, name: info.name })
      if (bandwidthItem) port.speedMbps = parseSpeedMbps(bandwidthItem)

      const aliasItem = findPortAliasItem(aliasItems, port)
      if (aliasItem?.lastvalue) port.alias = String(aliasItem.lastvalue).trim()

      const { send: sendItem, recv: recvItem } = findPortTrafficItems(trafficItems, port)
      port.sendUtil = calculateUtilizationPercent(sendItem, port.speedMbps)
      port.recvUtil = calculateUtilizationPercent(recvItem, port.speedMbps)
      if (sendItem) {
        port.sendValue = parseFloat(sendItem.lastvalue) || 0
        port.sendUnit = sendItem.units || ''
        port.sendItemid = sendItem.itemid
      }
      if (recvItem) {
        port.recvValue = parseFloat(recvItem.lastvalue) || 0
        port.recvUnit = recvItem.units || ''
        port.recvItemid = recvItem.itemid
      }

      // 发送/接收 丢包数/错误包数
      const { sendDrops, sendErrors, recvDrops, recvErrors } = findPortDropErrorItems(trafficItems, port)
      const sd = parseItemNumber(sendDrops)
      if (sd !== undefined) port.sendDrops = sd
      if (sendDrops) port.sendDropsItemid = sendDrops.itemid
      const se = parseItemNumber(sendErrors)
      if (se !== undefined) port.sendErrors = se
      if (sendErrors) port.sendErrorsItemid = sendErrors.itemid
      const rd = parseItemNumber(recvDrops)
      if (rd !== undefined) port.recvDrops = rd
      if (recvDrops) port.recvDropsItemid = recvDrops.itemid
      const re = parseItemNumber(recvErrors)
      if (re !== undefined) port.recvErrors = re
      if (recvErrors) port.recvErrorsItemid = recvErrors.itemid

      const alerts = alertMap.get(item.itemid)
      port.hasAlert = !!alerts && alerts.length > 0
      if (alerts) port.alertDescs = alerts

      return port
    }).sort((a, b) => {
      const memberDiff = (a.member || 0) - (b.member || 0)
      if (memberDiff !== 0) return memberDiff
      return a.portNumber - b.portNumber
    })
  }

  const result: PanelPreviewItem[] = []

  // 预取所有卡片的 latest history 值（避免 card 循环中串行 history.get 调用）
  const historyValueMap = new Map<string, { value: string; clock?: number } | null>()
  if (options.timeFrom && options.timeTill) {
    const itemsNeedingHistory: Array<{ itemid: string; value_type: string }> = []
    const sensorTypes: PanelCardType[] = ['temp', 'power', 'fanStatus', 'fanSpeed']
    const skipTypes: PanelCardType[] = ['portStatus', 'table', 'ring', 'diskCapacity', 'stackedLine', 'stackedLine2']

    for (const card of allCards) {
      if (sensorTypes.includes(card.type)) {
        let sensorItems: ZabbixItem[] = []
        if (card.metricSource === 'preset') {
          sensorItems = findMetricItems(hostItems, card.metricValue)
        } else {
          const matched = hostItems.find(i => i.key_ === card.metricValue)
          if (matched) sensorItems = [matched]
        }
        for (const item of sensorItems) {
          if (!historyValueMap.has(item.itemid)) {
            itemsNeedingHistory.push({ itemid: item.itemid, value_type: item.value_type || '0' })
            historyValueMap.set(item.itemid, null)
          }
        }
      } else if (!skipTypes.includes(card.type)) {
        let matched: ZabbixItem | undefined
        if (card.metricSource === 'preset') {
          matched = findMetricItem(hostItems, card.metricValue as 'cpu' | 'mem' | 'temp' | 'uptime')
        } else {
          matched = findItemByKey(hostItems, card.metricValue)
        }
        if (matched && !historyValueMap.has(matched.itemid)) {
          itemsNeedingHistory.push({ itemid: matched.itemid, value_type: matched.value_type || '0' })
          historyValueMap.set(matched.itemid, null)
        }
      }
    }

    if (itemsNeedingHistory.length > 0) {
      const histories = await Promise.all(
        itemsNeedingHistory.map(item => getItemLatestHistoryValue(item.itemid, item.value_type, options))
      )
      itemsNeedingHistory.forEach((item, i) => {
        historyValueMap.set(item.itemid, histories[i])
      })
    }
  }

  for (const card of allCards) {
    // 多值传感器类型卡片（温度、电源状态、风扇状态、风扇转速）
    const sensorTypes: PanelCardType[] = ['temp', 'power', 'fanStatus', 'fanSpeed']
    if (sensorTypes.includes(card.type)) {
      let sensorItems: ZabbixItem[] = []
      if (card.metricSource === 'preset') {
        sensorItems = findMetricItems(hostItems, card.metricValue)
      } else {
        const matched = hostItems.find(i => i.key_ === card.metricValue)
        if (matched) sensorItems = [matched]
      }

      const items: Array<{ name: string; value: string; raw: number; units: string }> = []
      for (const item of sensorItems) {
        let valueStr = item.lastvalue || ''
        if (options.timeFrom && options.timeTill) {
          const history = historyValueMap.get(item.itemid) || null
          if (history) valueStr = history.value
        }
        items.push({ name: item.name, value: valueStr, raw: parseFloat(valueStr) || 0, units: item.units || '' })
      }

      const first = items[0]
      result.push({
        cardId: card.id,
        title: card.title,
        type: card.type,
        value: first?.value || '',
        raw: first?.raw || 0,
        units: first?.units || '',
        itemName: first?.name || card.metricName || card.metricValue,
        itemKey: '',
        items,
      })
      continue
    }

    if (card.type === 'portStatus') {
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'portStatus',
        value: '',
        raw: 0,
        units: '',
        itemName: card.metricName || '端口状态',
        itemKey: '',
        ports: ports || [],
        hostid,
        model: hostModel,
        serial: hostSerial,
      })
      continue
    }

    if (card.type === 'diskCapacity') {
      let disks: DiskCapacity[] = []
      if (card.metricValueUsed && card.metricValueFree && card.metricValueTotal) {
        const usedMatches = findDiscoveredItemsByPrototype(hostItems, card.metricValueUsed)
        const freeMatches = findDiscoveredItemsByPrototype(hostItems, card.metricValueFree)
        const totalMatches = findDiscoveredItemsByPrototype(hostItems, card.metricValueTotal)
        const groups = new Map<string, { used?: ZabbixItem; free?: ZabbixItem; total?: ZabbixItem }>()
        for (const m of usedMatches) {
          if (!groups.has(m.label)) groups.set(m.label, {})
          groups.get(m.label)!.used = m.item
        }
        for (const m of freeMatches) {
          if (!groups.has(m.label)) groups.set(m.label, {})
          groups.get(m.label)!.free = m.item
        }
        for (const m of totalMatches) {
          if (!groups.has(m.label)) groups.set(m.label, {})
          groups.get(m.label)!.total = m.item
        }
        for (const [, g] of groups.entries()) {
          if (!g.total) continue
          const totalBytes = parseBytes(g.total.lastvalue, g.total.units)
          if (totalBytes <= 0) continue
          let usedPercent = 0
          let freeBytes = 0
          if (g.used) {
            const u = (g.used.units || '').toLowerCase()
            if (u === '%' || u === 'percent' || u === 'percentage') {
              usedPercent = parseFloat(g.used.lastvalue) || 0
              freeBytes = totalBytes * ((100 - usedPercent) / 100)
            } else {
              const usedBytes = parseBytes(g.used.lastvalue, g.used.units)
              usedPercent = (usedBytes / totalBytes) * 100
              freeBytes = totalBytes - usedBytes
            }
          } else if (g.free) {
            freeBytes = parseBytes(g.free.lastvalue, g.free.units)
            usedPercent = ((totalBytes - freeBytes) / totalBytes) * 100
          } else {
            continue
          }
          disks.push({ label: extractFsLabel(g.total), usedPercent, freeBytes, totalBytes })
        }
      }
      if (disks.length === 0) {
        disks = extractHostDisks(hostItems)
      }
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'diskCapacity',
        value: disks.length > 0 ? `${Math.round(disks[0].usedPercent)}%` : '',
        raw: disks.length > 0 ? disks[0].usedPercent : 0,
        units: '%',
        itemName: card.metricName || '磁盘容量',
        itemKey: '',
        disks,
      })
      continue
    }

    if (card.type === 'stackedLine') {
      const metricKeys = Array.isArray(card.metricValues) && card.metricValues.length > 0
        ? card.metricValues
        : card.metricValue
          ? [card.metricValue]
          : []
      const from = options.timeFrom || Math.floor(Date.now() / 1000) - 3600
      const to = options.timeTill || Math.floor(Date.now() / 1000)
      const series: PanelPreviewItem['series'] = []
      const matchedItems = metricKeys.map(key => {
        let item: ZabbixItem | undefined
        if (card.metricSource === 'preset') {
          item = findMetricItem(hostItems, key as 'cpu' | 'mem' | 'temp' | 'uptime')
        } else {
          item = findItemByKey(hostItems, key)
        }
        return item
      }).filter((item): item is ZabbixItem => !!item)

      if (matchedItems.length > 0) {
        const histories = await Promise.all(
          matchedItems.map(item => getItemHistory(item.itemid, item.value_type || '0', from, to))
        )
        matchedItems.forEach((item, i) => {
          series.push({
            name: item.name,
            key: item.key_,
            units: item.units || '',
            data: histories[i],
          })
        })
      }
      const alignedSeries = alignSeriesData(series)
      const first = alignedSeries[0]
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'stackedLine',
        value: first?.data[first.data.length - 1]?.value || '',
        raw: parseFloat(first?.data[first.data.length - 1]?.value || '0') || 0,
        units: first?.units || '',
        itemName: card.metricName || '堆叠折线图',
        itemKey: '',
        series: alignedSeries,
      })
      continue
    }

    if (card.type === 'stackedLine2') {
      const metricKeys = Array.isArray(card.metricValues) && card.metricValues.length > 0
        ? card.metricValues
        : card.metricValue
          ? [card.metricValue]
          : []
      const from = options.timeFrom || Math.floor(Date.now() / 1000) - 3600
      const to = options.timeTill || Math.floor(Date.now() / 1000)

      // 为每个指标键找出匹配项（预设单值 / 模板自动发现多实例）
      const keyMatches: Array<{ key: string; matches: Array<{ label: string; item: ZabbixItem }> }> = []
      for (const key of metricKeys) {
        if (card.metricSource === 'preset') {
          const item = findMetricItem(hostItems, key as 'cpu' | 'mem' | 'temp' | 'uptime')
          keyMatches.push({ key, matches: item ? [{ label: '__preset__', item }] : [] })
        } else {
          keyMatches.push({ key, matches: findDiscoveredItemsByPrototype(hostItems, key) })
        }
      }

      // 按自动发现实例标签分组
      const groupMap = new Map<string, { label: string; items: Array<{ key: string; item: ZabbixItem }> }>()
      for (const km of keyMatches) {
        for (const m of km.matches) {
          if (!groupMap.has(m.label)) {
            groupMap.set(m.label, { label: m.label, items: [] })
          }
          groupMap.get(m.label)!.items.push({ key: km.key, item: m.item })
        }
      }

      // 并行获取所有分组所有指标的历史数据
      const groupEntries = Array.from(groupMap.values())
      const allGroupItems = groupEntries.flatMap(g => g.items)
      const allHistories = await Promise.all(
        allGroupItems.map(({ item }) => getItemHistory(item.itemid, item.value_type || '0', from, to))
      )

      const seriesGroups: PanelPreviewItem['seriesGroups'] = []
      let histIdx = 0
      for (const group of groupEntries) {
        const series: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }> = []
        for (const { item } of group.items) {
          series.push({
            name: group.label === '__preset__' ? item.name : deriveSeriesName(item.name, group.label),
            key: item.key_,
            units: item.units || '',
            data: allHistories[histIdx++],
          })
        }
        if (series.length === 0) continue
        const alignedSeries = alignSeriesData(series)

        // 组名：自动发现分组用实例标签，预设分组用指标名/卡片标题
        const groupName = group.label === '__preset__'
          ? (card.metricName || card.title || '堆叠折线图2')
          : group.label

        seriesGroups.push({ name: groupName, series: alignedSeries })
      }

      seriesGroups.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

      const firstGroup = seriesGroups[0]
      const firstSeries = firstGroup?.series[0]
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'stackedLine2',
        value: firstSeries?.data[firstSeries.data.length - 1]?.value || '',
        raw: parseFloat(firstSeries?.data[firstSeries.data.length - 1]?.value || '0') || 0,
        units: firstSeries?.units || '',
        itemName: card.metricName || '堆叠折线图2',
        itemKey: '',
        seriesGroups,
      })
      continue
    }

    if (card.type === 'table') {
      const metricKeys = Array.isArray(card.metricValues) && card.metricValues.length > 0
        ? card.metricValues
        : card.metricValue
          ? [card.metricValue]
          : []
      const columnItems: Array<{ matches: Array<{ label: string; item: ZabbixItem }> }> = []
      for (const key of metricKeys) {
        columnItems.push({ matches: findDiscoveredItemsByPrototype(hostItems, key) })
      }
      const labelSet = new Set<string>()
      for (const col of columnItems) {
        for (const m of col.matches) {
          if (m.label) labelSet.add(m.label)
        }
      }
      const labels = Array.from(labelSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

      // 利用已发现项名称推导行标签（取各列名称的最长公共前缀并清理分隔符）
      const rowLabelMap = new Map<string, string>()
      for (const label of labels) {
        const names: string[] = []
        for (const col of columnItems) {
          const match = col.matches.find(m => m.label === label)
          if (match?.item.name) names.push(match.item.name)
        }
        if (names.length > 0) {
          rowLabelMap.set(label, longestCommonPrefix(names).replace(/[\s:：]+$/, ''))
        } else {
          rowLabelMap.set(label, label)
        }
      }

      // 利用已发现项名称推导列头（用第一行名称去掉行标签部分）
      const columns: string[] = ['名称']
      for (const col of columnItems) {
        if (col.matches.length > 0) {
          const firstMatch = col.matches[0]
          const firstRowLabel = rowLabelMap.get(firstMatch.label) || firstMatch.label
          const header = firstMatch.item.name.replace(firstRowLabel, '').replace(/^[\s:：]+|[\s:：]+$/g, '')
          columns.push(header || deriveTableColumnHeader('', metricKeys[columnItems.indexOf(col)]))
        } else {
          columns.push('指标')
        }
      }

      const rows: PanelPreviewItem['rows'] = []
      for (const label of labels) {
        const cells: Array<{ value: string; raw: number; units: string }> = []
        for (const col of columnItems) {
          const match = col.matches.find(m => m.label === label)
          const item = match?.item
          // 表格卡片展示当前最新值，直接使用 item.lastvalue，避免每单元格查询历史
          const valueStr = item?.lastvalue || ''
          cells.push({ value: valueStr, raw: parseFloat(valueStr) || 0, units: item?.units || '' })
        }
        rows.push({ name: rowLabelMap.get(label) || label, cells })
      }
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'table',
        value: rows.length > 0 ? String(rows.length) : '',
        raw: rows.length,
        units: '',
        itemName: card.metricName || '表格',
        itemKey: '',
        columns,
        rows,
      })
      continue
    }

    if (card.type === 'ring') {
      const metricKeys = Array.isArray(card.metricValues) && card.metricValues.length > 0
        ? card.metricValues
        : card.metricValue
          ? [card.metricValue]
          : []
      const ringItems: Array<{ name: string; value: string; raw: number; units: string }> = []
      for (const key of metricKeys) {
        const item = hostItems.find(i => i.key_ === key)
        if (item) {
          ringItems.push({
            name: item.name,
            value: item.lastvalue || '',
            raw: parseFloat(item.lastvalue || '') || 0,
            units: item.units || '',
          })
        }
      }
      result.push({
        cardId: card.id,
        title: card.title,
        type: 'ring',
        value: ringItems.length > 0 ? ringItems[0].value : '',
        raw: ringItems.length > 0 ? ringItems[0].raw : 0,
        units: ringItems.length > 0 ? ringItems[0].units : '',
        itemName: card.metricName || '环形图',
        itemKey: '',
        items: ringItems,
      })
      continue
    }

    let matched: ZabbixItem | undefined
    if (card.metricSource === 'preset') {
      const type = card.metricValue as 'cpu' | 'mem' | 'temp' | 'uptime'
      matched = findMetricItem(hostItems, type)
    } else {
      matched = findItemByKey(hostItems, card.metricValue)
    }

    let valueStr = matched?.lastvalue || ''
    if (matched && options.timeFrom && options.timeTill) {
      const history = historyValueMap.get(matched.itemid) || null
      if (history) valueStr = history.value
    }

    const raw = parseFloat(valueStr) || 0
    let history: Array<{ clock: number; value: string }> | undefined
    if (card.type === 'line' && matched) {
      const from = options.timeFrom || Math.floor(Date.now() / 1000) - 3600
      const to = options.timeTill || Math.floor(Date.now() / 1000)
      history = await getItemHistory(matched.itemid, matched.value_type || '0', from, to)
    }
    result.push({
      cardId: card.id,
      title: card.title,
      type: card.type,
      value: valueStr,
      raw,
      units: matched?.units || '',
      itemName: matched?.name || card.metricName || card.metricValue,
      itemKey: matched?.key_ || card.metricValue,
      history,
    })
  }

  async function getItemHistory(itemid: string, valueType: string, from: number, to: number): Promise<Array<{ clock: number; value: string }>> {
    const valueTypeNum = parseInt(valueType, 10)
    if (![0, 3].includes(valueTypeNum)) return []
    const res = await zabbixCall('history.get', {
      itemids: [itemid],
      history: valueTypeNum,
      time_from: from,
      time_till: to,
      output: 'extend',
      sortfield: 'clock',
      sortorder: 'ASC',
      limit: 5000,
    })
    if (!res.success || !Array.isArray(res.data)) return []
    return (res.data as Array<{ clock: string; value: string }>).map(h => ({
      clock: parseInt(h.clock, 10),
      value: h.value,
    }))
  }

  function findItemByKey(hostItems: ZabbixItem[], key: string): ZabbixItem | undefined {
    const exact = hostItems.find(i => i.key_ === key)
    if (exact) return exact
    const matches = findDiscoveredItemsByPrototype(hostItems, key)
    return matches[0]?.item
  }

  function alignSeriesData(
    series: Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }>
  ): Array<{ name: string; key: string; units: string; data: Array<{ clock: number; value: string }> }> {
    const timeSet = new Set<number>()
    for (const s of series) {
      for (const d of s.data) timeSet.add(d.clock)
    }
    const times = Array.from(timeSet).sort((a, b) => a - b)
    return series.map(s => {
      const sorted = s.data.slice().sort((a, b) => a.clock - b.clock)
      let idx = 0
      const aligned = times.map(t => {
        while (idx < sorted.length && sorted[idx].clock < t) idx++
        if (idx < sorted.length && sorted[idx].clock === t) return sorted[idx]
        if (idx > 0) return { clock: t, value: sorted[idx - 1].value }
        return { clock: t, value: sorted[0]?.value || '' }
      })
      return { ...s, data: aligned }
    })
  }

function extractFsLabel(item: ZabbixItem): string {
  const nameStr = item.name || ''
  const winDriveMatch = nameStr.match(/\[([A-Z]:)\\?/i)
  if (winDriveMatch) return winDriveMatch[1]
  const paramMatch = (item.key_ || '').match(/^vfs\.fs\.size\[(.+),([^\]]+)\]$/)
  if (!paramMatch) return item.key_
  const param = paramMatch[1]
  const nestedMatch = param.match(/\[([A-Z]:)\\?/i)
  return nestedMatch ? nestedMatch[1] : param
}

function parseBytes(value: string, units?: string): number {
  const num = parseFloat(value)
  if (!Number.isFinite(num)) return 0
  const u = (units || 'B').toLowerCase()
  if (u === 'b' || u === 'byte' || u === 'bytes') return num
  const factors: Record<string, number> = { kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776, pb: 1125899906842624 }
  return num * (factors[u] || 1)
}

function buildKeyPattern(protoKey: string): RegExp | null {
  try {
    const escaped = protoKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const withMacros = escaped
      .replace(/\\{#[A-Za-z0-9_]+\\}/g, '([^,]*)')
      .replace(/\\{\\$[A-Za-z0-9_.]+(?::[^}]*)?\\}/g, '([^,]*)')
    return new RegExp(`^${withMacros}$`)
  } catch {
    return null
  }
}

function findDiscoveredItemsByPrototype(hostItems: ZabbixItem[], protoKey: string): Array<{ label: string; item: ZabbixItem }> {
  const pattern = buildKeyPattern(protoKey)
  if (!pattern) return []
  const results: Array<{ label: string; item: ZabbixItem }> = []
  for (const item of hostItems) {
    const m = item.key_.match(pattern)
    if (m) {
      const label = m[1] || item.name || protoKey
      results.push({ label, item })
    }
  }
  return results
}

function longestCommonPrefix(strs: string[]): string {
  if (strs.length === 0) return ''
  let prefix = strs[0]
  for (let i = 1; i < strs.length; i++) {
    while (!strs[i].startsWith(prefix)) {
      prefix = prefix.slice(0, -1)
      if (prefix === '') return ''
    }
  }
  return prefix
}

function deriveTableColumnHeader(itemName: string, protoKey: string): string {
  const source = itemName || protoKey
  // 去掉所有 LLD 宏占位符；再去掉因删除宏留下的无意义括号块；最后清理首尾分隔符
  const cleaned = source
    .replace(/\{#[A-Za-z0-9_]+\}/g, '')
    .replace(/[[(][^[\](){}]*[)\]]/g, '')
    .replace(/[:\s\-/_.]+$/, '')
    .replace(/^[:\s\-/_.]+/, '')
  return cleaned || '指标'
}

// 从监控项名称中去掉实例标签，得到纯指标名（用于堆叠折线图2的系列名）
function deriveSeriesName(itemName: string, instanceLabel: string): string {
  let name = itemName.replace(instanceLabel, '')
  // 去掉 LLD 宏占位符、变量和无意义括号块
  name = name
    .replace(/\{#[A-Za-z0-9_]+\}/g, '')
    .replace(/\{\$[A-Za-z0-9_.]+(?::[^}]*)?\}/g, '')
    .replace(/[[(][^[\](){}]*[)\]]/g, '')
  // 清理首尾分隔符
  name = name.replace(/^[\s:：\-/_.,]+|[\s:：\-/_.,]+$/g, '')
  return name || itemName
}

function extractHostDisks(hostItems: ZabbixItem[]): DiskCapacity[] {
  const groups = new Map<string, { total?: ZabbixItem; free?: ZabbixItem; used?: ZabbixItem; pfree?: ZabbixItem; pused?: ZabbixItem }>()
  for (const item of hostItems) {
    const match = item.key_.match(/^vfs\.fs\.size\[(.+),([^\]]+)\]$/)
    if (!match) continue
    const label = extractFsLabel(item)
    const type = match[2]
    if (!groups.has(label)) groups.set(label, {})
    const g = groups.get(label)!
    if (type === 'total') g.total = item
    else if (type === 'free') g.free = item
    else if (type === 'used') g.used = item
    else if (type === 'pfree') g.pfree = item
    else if (type === 'pused') g.pused = item
  }
  const results: DiskCapacity[] = []
  for (const [label, g] of groups.entries()) {
    if (!g.total) continue
    const totalBytes = parseBytes(g.total.lastvalue, g.total.units)
    let freeBytes = 0
    let usedPercent = 0
    if (g.free) {
      freeBytes = parseBytes(g.free.lastvalue, g.free.units)
      usedPercent = totalBytes > 0 ? ((totalBytes - freeBytes) / totalBytes) * 100 : 0
    } else if (g.used) {
      const usedBytes = parseBytes(g.used.lastvalue, g.used.units)
      freeBytes = totalBytes - usedBytes
      usedPercent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0
    } else if (g.pfree) {
      const pfree = parseFloat(g.pfree.lastvalue) || 0
      freeBytes = totalBytes * (pfree / 100)
      usedPercent = 100 - pfree
    } else if (g.pused) {
      const pused = parseFloat(g.pused.lastvalue) || 0
      freeBytes = totalBytes * ((100 - pused) / 100)
      usedPercent = pused
    } else {
      continue
    }
    results.push({ label, usedPercent, freeBytes, totalBytes })
  }
  return results.sort((a, b) => a.label.localeCompare(b.label))
}

  return { success: true, data: result }
}

export interface HostTriggerDetail {
  triggerid: string
  description: string
  expression: string
  priority: string
  priorityLabel: string
  status: string
}

const priorityLabels = ['未分类', '信息', '警告', '一般严重', '严重', '灾难']

export async function getHostTriggers(hostid: string): Promise<ApiResult<HostTriggerDetail[]>> {
  const res = await zabbixCall('trigger.get', {
    hostids: [hostid],
    output: ['triggerid', 'description', 'expression', 'priority', 'status'],
  })
  if (!res.success) return { success: false, error: res.error }

  const data: HostTriggerDetail[] = ((res.data || []) as ZabbixTrigger[]).map((t) => ({
    triggerid: t.triggerid,
    description: t.description || '',
    expression: t.expression || '',
    priority: t.priority || '',
    priorityLabel: priorityLabels[parseInt(t.priority || '0', 10)] || '未知',
    status: t.status === '0' ? '已启用' : '停用',
  }))

  return { success: true, data }
}

// ─── Template management page ──────────────────────────────────────────

export interface TemplateGroupInfo {
  groupid: string
  name: string
}

export async function getTemplateGroups(): Promise<{ success: boolean; data?: TemplateGroupInfo[]; error?: string }> {
  const res = await zabbixCall('templategroup.get', {
    output: ['groupid', 'name'],
    sortfield: 'name',
    sortorder: 'ASC',
  })
  if (!res.success) return { success: false, error: res.error }
  return { success: true, data: res.data as TemplateGroupInfo[] }
}

export interface TemplateItem {
  templateid: string
  name: string
  hostCount: number
  itemCount: number
  triggerCount: number
  discoveryCount: number
  parentTemplates: { templateid: string; name: string }[]
  linkedTemplates: { templateid: string; name: string }[]
  tags: { tag: string; value?: string }[]
}

export async function getTemplates(params: {
  name?: string
  groupIds?: string[]
}): Promise<ApiResult<TemplateItem[]>> {
  const templateParams: ZabbixParams = {
    output: ['templateid', 'name'],
    selectParentTemplates: ['templateid', 'name'],
    selectTemplates: ['templateid', 'name'],
    selectHosts: 'count',
    selectItems: 'count',
    selectTriggers: 'count',
    selectDiscoveries: 'count',
    selectTags: ['tag', 'value'],
    sortfield: 'name',
    sortorder: 'ASC',
  }

  if (params.name && params.name.trim()) {
    const kw = '*' + params.name.trim() + '*'
    templateParams.search = { name: kw }
    templateParams.searchWildcardsEnabled = true
  }
  if (params.groupIds && params.groupIds.length > 0) {
    templateParams.groupids = params.groupIds
  }

  const res = await zabbixCall('template.get', templateParams)
  if (!res.success || !res.data) {
    return { success: false, error: res.error || '获取模板失败' }
  }

  const templates = res.data as Array<{
    templateid: string
    name: string
    parentTemplates?: { templateid: string; name: string }[]
    templates?: { templateid: string; name: string }[]
    hosts?: string | { length?: number }[]
    items?: string | { length?: number }[]
    triggers?: string | { length?: number }[]
    discoveries?: string | { length?: number }[]
    tags?: { tag: string; value?: string }[]
  }>

  const data: TemplateItem[] = templates.map((t) => ({
    templateid: t.templateid,
    name: t.name,
    hostCount: typeof t.hosts === 'string' ? Number(t.hosts) : (t.hosts?.length || 0),
    itemCount: typeof t.items === 'string' ? Number(t.items) : (t.items?.length || 0),
    triggerCount: typeof t.triggers === 'string' ? Number(t.triggers) : (t.triggers?.length || 0),
    discoveryCount: typeof t.discoveries === 'string' ? Number(t.discoveries) : (t.discoveries?.length || 0),
    parentTemplates: t.parentTemplates || [],
    linkedTemplates: t.templates || [],
    tags: t.tags || [],
  }))

  return { success: true, data }
}

export interface TemplateMacro {
  globalmacroid: string
  macro: string
  value: string
  description: string
  type: string
}

export interface TemplateValueMap {
  valuemapid: string
  name: string
  mappings: { value: string; newvalue: string }[]
}

export interface TemplateDetail {
  templateid: string
  name: string
  groups: { groupid: string; name: string }[]
  parentTemplates: { templateid: string; name: string }[]
  linkedTemplates: { templateid: string; name: string }[]
  macros: TemplateMacro[]
  inheritedMacros: TemplateMacro[]
  valueMaps: TemplateValueMap[]
}

export async function getTemplateDetail(templateid: string): Promise<ApiResult<TemplateDetail>> {
  const res = await zabbixCall('template.get', {
    templateids: [templateid],
    output: ['templateid', 'name'],
    selectGroups: ['groupid', 'name'],
    selectParentTemplates: ['templateid', 'name'],
    selectTemplates: ['templateid', 'name'],
    selectMacros: ['globalmacroid', 'macro', 'value', 'description', 'type'],
  })
  if (!res.success || !res.data) {
    return { success: false, error: res.error || '获取模板详情失败' }
  }

  const template = (res.data as Array<{
    templateid: string
    name: string
    groups?: { groupid: string; name: string }[]
    parentTemplates?: { templateid: string; name: string }[]
    templates?: { templateid: string; name: string }[]
    macros?: TemplateMacro[]
  }>)[0]

  if (!template) {
    return { success: false, error: '模板不存在' }
  }

  // 获取继承自父模板的宏
  const parentIds = (template.parentTemplates || []).map(t => t.templateid)
  const inheritedMacros: TemplateMacro[] = []
  if (parentIds.length > 0) {
    const parentRes = await zabbixCall('template.get', {
      templateids: parentIds,
      output: ['templateid', 'name'],
      selectMacros: ['globalmacroid', 'macro', 'value', 'description', 'type'],
    })
    if (parentRes.success && parentRes.data) {
      for (const pt of parentRes.data as Array<{ templateid: string; name: string; macros?: TemplateMacro[] }>) {
        for (const m of pt.macros || []) {
          inheritedMacros.push({ ...m })
        }
      }
    }
  }

  // 获取值映射
  const vmRes = await zabbixCall('valuemap.get', {
    templateids: [templateid],
    output: ['valuemapid', 'name'],
    selectMappings: ['value', 'newvalue'],
  })
  const valueMaps: TemplateValueMap[] = []
  if (vmRes.success && vmRes.data) {
    for (const vm of vmRes.data as Array<{ valuemapid: string; name: string; mappings?: { value: string; newvalue: string }[] }>) {
      valueMaps.push({
        valuemapid: vm.valuemapid,
        name: vm.name,
        mappings: vm.mappings || [],
      })
    }
  }

  return {
    success: true,
    data: {
      templateid: template.templateid,
      name: template.name,
      groups: template.groups || [],
      parentTemplates: template.parentTemplates || [],
      linkedTemplates: template.templates || [],
      macros: template.macros || [],
      inheritedMacros,
      valueMaps,
    },
  }
}

export async function updateTemplate(templateid: string, name: string, groupIds: string[]): Promise<ApiResult<unknown>> {
  const updateParams: ZabbixParams = {
    templateid,
    name,
  }
  if (groupIds.length > 0) {
    updateParams.groups = groupIds.map(id => ({ groupid: id }))
  }
  return zabbixCall('template.update', updateParams)
}

export interface TemplateItemInfo {
  itemid: string
  name: string
  key_: string
  value_type: string
  units?: string
}

export interface TemplateMetricItem extends TemplateItemInfo {
  sourceTemplateNames?: string[]
  isDiscovered?: boolean
  isPrototype?: boolean
}

export interface TemplateItemsResult {
  items: TemplateMetricItem[]
  relatedTemplateNames: string[]
}

export async function getTemplateItems(templateid: string): Promise<ApiResult<TemplateItemsResult>> {
  // 1. 获取关联到该模板的所有主机，以及这些主机链接的其它模板
  const hostRes = await zabbixCall('host.get', {
    templateids: [templateid],
    output: ['hostid', 'name'],
    selectParentTemplates: ['templateid', 'name'],
  })
  if (!hostRes.success) return { success: false, error: hostRes.error }

  const hosts = (hostRes.data || []) as Array<{
    hostid: string
    name: string
    parentTemplates?: { templateid: string; name: string }[]
  }>
  const hostIds = hosts.map(h => h.hostid)

  const templateNameMap = new Map<string, string>()
  const relatedTemplateIds = new Set<string>([templateid])
  for (const h of hosts) {
    for (const t of h.parentTemplates || []) {
      templateNameMap.set(t.templateid, t.name)
      relatedTemplateIds.add(t.templateid)
    }
  }

  // 2. 并行获取：所有相关模板的直接监控项 + 主机上的所有监控项（含自动发现项）
  const [directRes, prototypeRes, hostItemsRes] = await Promise.all([
    zabbixCall('item.get', {
      templateids: Array.from(relatedTemplateIds),
      output: ['itemid', 'hostid', 'name', 'key_', 'value_type', 'units', 'status', 'flags'],
      filter: { status: '0' },
      sortfield: 'name',
      sortorder: 'ASC',
      limit: 50000,
    }),
    zabbixCall('itemprototype.get', {
      templateids: Array.from(relatedTemplateIds),
      output: ['itemid', 'hostid', 'name', 'key_', 'value_type', 'units', 'status'],
      filter: { status: '0' },
      sortfield: 'name',
      sortorder: 'ASC',
      limit: 50000,
    }),
    hostIds.length > 0
      ? zabbixCall('item.get', {
          hostids: hostIds,
          output: ['itemid', 'hostid', 'name', 'key_', 'value_type', 'units', 'status', 'flags'],
          selectDiscoveryRule: ['itemid', 'key_'],
          filter: { status: '0' },
          sortfield: 'name',
          sortorder: 'ASC',
          limit: 50000,
        })
      : { success: true, data: [] },
  ])

  if (!directRes.success) return { success: false, error: directRes.error }

  const directItems = (directRes.data || []) as Array<{
    itemid: string
    hostid: string
    name: string
    key_: string
    value_type: string
    units?: string
    status?: string
  }>

  const prototypeItems = (prototypeRes.success ? prototypeRes.data : []) as Array<{
    itemid: string
    hostid: string
    name: string
    key_: string
    value_type: string
    units?: string
    status?: string
  }>

  const hostItems = (hostItemsRes.success ? hostItemsRes.data : []) as Array<{
    itemid: string
    hostid: string
    name: string
    key_: string
    value_type: string
    units?: string
    status?: string
    flags?: string
    discoveryRule?: { itemid: string; key_?: string } | Array<{ itemid: string; key_?: string }>
  }>

  // 3. 找出自动发现项（flags=1 或包含 discoveryRule），并查询其发现规则所属的模板
  const ruleIds = new Set<string>()
  const discoveredItems: typeof hostItems = []
  for (const item of hostItems) {
    const isDiscovered = String(item.flags) === '1' || !!item.discoveryRule
    if (!isDiscovered) continue
    const rule = Array.isArray(item.discoveryRule) ? item.discoveryRule[0] : item.discoveryRule
    if (rule?.itemid) {
      ruleIds.add(rule.itemid)
      discoveredItems.push(item)
    }
  }

  const ruleTemplateMap = new Map<string, string>()
  if (ruleIds.size > 0) {
    const ruleRes = await zabbixCall('item.get', {
      itemids: Array.from(ruleIds),
      output: ['itemid', 'hostid'],
    })
    if (ruleRes.success && Array.isArray(ruleRes.data)) {
      for (const rule of ruleRes.data as Array<{ itemid: string; hostid: string }>) {
        ruleTemplateMap.set(rule.itemid, rule.hostid)
      }
    }
  }

  // 4. 按 key_ 去重聚合，并记录监控项来源模板
  const keyMap = new Map<string, TemplateMetricItem>()

  function addSourceNames(existing: TemplateMetricItem, names: string[]) {
    const set = new Set(existing.sourceTemplateNames || [])
    for (const n of names) if (n) set.add(n)
    existing.sourceTemplateNames = Array.from(set)
  }

  for (const item of directItems) {
    const sourceName = templateNameMap.get(item.hostid) || ''
    const existing = keyMap.get(item.key_)
    if (existing) {
      addSourceNames(existing, [sourceName])
    } else {
      keyMap.set(item.key_, {
        itemid: item.itemid,
        name: item.name,
        key_: item.key_,
        value_type: item.value_type,
        units: item.units,
        sourceTemplateNames: sourceName ? [sourceName] : [],
      })
    }
  }

  for (const item of prototypeItems) {
    const sourceName = templateNameMap.get(item.hostid) || ''
    const existing = keyMap.get(item.key_)
    if (existing) {
      addSourceNames(existing, [sourceName])
    } else {
      keyMap.set(item.key_, {
        itemid: item.itemid,
        name: item.name,
        key_: item.key_,
        value_type: item.value_type,
        units: item.units,
        sourceTemplateNames: sourceName ? [sourceName] : [],
        isPrototype: true,
      })
    }
  }

  for (const item of discoveredItems) {
    const rule = Array.isArray(item.discoveryRule) ? item.discoveryRule[0] : item.discoveryRule
    if (!rule?.itemid) continue
    const sourceTemplateId = ruleTemplateMap.get(rule.itemid)
    if (!sourceTemplateId || !relatedTemplateIds.has(sourceTemplateId)) continue
    const sourceName = templateNameMap.get(sourceTemplateId) || ''
    const existing = keyMap.get(item.key_)
    if (existing) {
      addSourceNames(existing, [sourceName])
    } else {
      keyMap.set(item.key_, {
        itemid: item.itemid,
        name: item.name,
        key_: item.key_,
        value_type: item.value_type,
        units: item.units,
        sourceTemplateNames: sourceName ? [sourceName] : [],
        isDiscovered: true,
      })
    }
  }

  const items = Array.from(keyMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'zh')
  )

  const relatedTemplateNames = Array.from(relatedTemplateIds)
    .map(id => templateNameMap.get(id))
    .filter((name): name is string => Boolean(name))
    .sort((a, b) => a.localeCompare(b, 'zh'))

  return { success: true, data: { items, relatedTemplateNames } }
}

// ─── Network devices ───────────────────────────────────────────────────

const NETWORK_DEVICE_TAG_VALUE = '网络设备'

function matchKeyPattern(key: string, pattern: string): boolean {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
  const regex = new RegExp(escaped, 'i')
  return regex.test(key)
}

// 统一匹配规则：pattern 可包含通配符 *，也可为普通子串；同时支持键值和名称
function metricPatternMatches(text: string, pattern: string): boolean {
  if (!text || !pattern) return false
  const loweredText = text.toLowerCase()
  const loweredPattern = pattern.toLowerCase()
  if (loweredPattern.includes('*')) {
    return matchKeyPattern(text, pattern)
  }
  return loweredText.includes(loweredPattern)
}

// 判断监控项是否被某类指标排除
function isExcludedItem(item: ZabbixItem, type: string): boolean {
  const excludeKeys = getExcludeKeys(type)
  if (excludeKeys.length === 0) return false
  const key = item.key_ || ''
  return excludeKeys.some(p => metricPatternMatches(key, p))
}

// 判断监控项是否匹配某类指标（仅匹配键值）
function isMetricMatch(item: ZabbixItem, type: string): boolean {
  const matchKeys = getMatchKeys(type)
  if (matchKeys.length === 0) return false
  if (isExcludedItem(item, type)) return false
  const key = item.key_ || ''
  return matchKeys.some(p => metricPatternMatches(key, p))
}

// 根据用户配置的监控项键值模糊匹配（仅匹配键值）
function matchItemKeyPatterns(item: ZabbixItem, patterns: string[]): boolean {
  if (!patterns || patterns.length === 0) return false
  const key = item.key_ || ''
  return patterns.some(p => metricPatternMatches(key, p))
}

// 查找指定类型的监控项：统一从指标管理读取匹配/排除规则
function findMetricItem(items: ZabbixItem[], type: 'cpu' | 'mem' | 'uptime' | 'temp' | 'model' | 'serial'): ZabbixItem | undefined {
  return items.find(i => isMetricMatch(i, type))
}

// 查找指定类型的所有监控项（用于温度/电源/风扇等动态指标）
function findMetricItems(items: ZabbixItem[], type: string): ZabbixItem[] {
  return items.filter(i => isMetricMatch(i, type))
}

// 获取发送/接收方向的名称模式（用于端口流量匹配）
function getDirectionNamePatterns(type: 'send' | 'recv'): string[] {
  return getMatchKeys(type)
}

// 将带宽监控项值统一转换为 Mbps
function parseSpeedMbps(item: ZabbixItem): number {
  const value = parseFloat(item.lastvalue) || 0
  const unit = (item.units || '').toLowerCase()
  if (unit.includes('gbps')) return value * 1000
  if (unit.includes('mbps')) return value
  if (unit.includes('kbps')) return value / 1000
  if (unit.includes('bps')) return value / 1000000
  if (/ifHighSpeed/i.test(item.key_ || '')) return value
  if (/ifSpeed/i.test(item.key_ || '')) return value / 1000000
  return value
}

function findBandwidthItem(items: ZabbixItem[], port: { index: number; name: string }): ZabbixItem | undefined {
  const bandwidthPatterns = getMatchKeys('bandwidth')
  const excludeKeys = getExcludeKeys('bandwidth')
  const candidates = items.filter(i => {
    const key = i.key_ || ''
    if (excludeKeys.some(p => metricPatternMatches(key, p))) return false
    const isBandwidthMatch = bandwidthPatterns.some(p => metricPatternMatches(key, p))
    return isBandwidthMatch && keyMatchesPort(key, port as NetworkPort)
  })
  return candidates.find(i => /ifHighSpeed/i.test(i.key_ || '')) || candidates[0]
}

function findPortAliasItem(items: ZabbixItem[], port: NetworkPort): ZabbixItem | undefined {
  const aliasPatterns = getMatchKeys('portAlias')
  const excludeKeys = getExcludeKeys('portAlias')
  return items.find(i => {
    const key = i.key_ || ''
    if (excludeKeys.some(p => metricPatternMatches(key, p))) return false
    if (!aliasPatterns.some(p => metricPatternMatches(key, p))) return false
    return keyMatchesPort(key, port)
  })
}

function calculateTrafficUtilizationMbps(item: ZabbixItem): number {
  const value = parseFloat(item.lastvalue) || 0
  const unit = (item.units || '').toLowerCase()
  if (unit.includes('gbps')) return value * 1000
  if (unit.includes('mbps')) return value
  if (unit.includes('kbps')) return value / 1000
  if (unit.includes('bps')) return value / 1000000
  // 无单位时假设是 bytes/s（Zabbix 常见）
  return (value * 8) / 1000000
}

function findPortTrafficItems(items: ZabbixItem[], port: NetworkPort): { send?: ZabbixItem; recv?: ZabbixItem } {
  const sendPatterns = getDirectionNamePatterns('send')
  const recvPatterns = getDirectionNamePatterns('recv')
  const candidates = items.filter(i => isPortTrafficItem(i, port))
  const send = candidates.find(i => {
    if (sendPatterns.length > 0 && matchItemKeyPatterns(i, sendPatterns)) return true
    const key = i.key_ || ''
    return /(out|sent|egress)/i.test(key) && !/(in|received|ingress)/i.test(key)
  })
  const recv = candidates.find(i => {
    if (recvPatterns.length > 0 && matchItemKeyPatterns(i, recvPatterns)) return true
    const key = i.key_ || ''
    return /(in|received|ingress)/i.test(key) && !/(out|sent|egress)/i.test(key)
  })
  return { send, recv }
}

// 查找端口对应的丢包数/错误包数监控项（发送丢包、发送错误、接收丢包、接收错误）
function findPortDropErrorItems(items: ZabbixItem[], port: NetworkPort): {
  sendDrops?: ZabbixItem
  sendErrors?: ZabbixItem
  recvDrops?: ZabbixItem
  recvErrors?: ZabbixItem
} {
  const matchesType = (item: ZabbixItem, type: string): boolean => {
    if (isExcludedItem(item, type)) return false
    const patterns = getMatchKeys(type)
    if (patterns.length === 0) return false
    return matchItemKeyPatterns(item, patterns)
  }
  // 仅在 key 命中端口（按端口名或索引）的监控项中查找
  const candidates = items.filter(i => keyMatchesPort(i.key_ || '', port))
  return {
    sendDrops: candidates.find(i => matchesType(i, 'sendDrops')),
    sendErrors: candidates.find(i => matchesType(i, 'sendErrors')),
    recvDrops: candidates.find(i => matchesType(i, 'recvDrops')),
    recvErrors: candidates.find(i => matchesType(i, 'recvErrors')),
  }
}

// 将监控项的 lastvalue 转为数值，便于在端口统计中显示
function parseItemNumber(item: ZabbixItem | undefined): number | undefined {
  if (!item) return undefined
  const v = parseFloat(item.lastvalue)
  return isNaN(v) ? undefined : v
}

function calculateUtilizationPercent(item: ZabbixItem | undefined, bandwidthMbps: number): number | undefined {
  if (!item || bandwidthMbps <= 0) return undefined
  const trafficMbps = calculateTrafficUtilizationMbps(item)
  const percent = (trafficMbps / bandwidthMbps) * 100
  return Math.min(Math.max(percent, 0), 100)
}

async function fetchActiveTriggers(itemids: string[]): Promise<Map<string, string[]>> {
  if (itemids.length === 0) return new Map()
  const res = await zabbixCall('trigger.get', {
    itemids,
    output: ['triggerid', 'description', 'priority'],
    selectItems: ['itemid'],
    filter: { value: 1, status: 0 },
    sortfield: 'priority',
    sortorder: 'DESC',
    limit: 50000,
  })
  const map = new Map<string, string[]>()
  if (res.success && res.data) {
    for (const t of res.data as { triggerid: string; description?: string; items?: { itemid: string }[] }[]) {
      const desc = t.description || ''
      for (const item of t.items || []) {
        const list = map.get(item.itemid) || []
        if (desc && !list.includes(desc)) list.push(desc)
        map.set(item.itemid, list)
      }
    }
  }
  return map
}

// 获取网络端口状态监控项名称模式
function getPortStatusNamePatterns(): string[] {
  return getMatchKeys('portStatus')
}

function isUptimeItem(item: ZabbixItem, patterns: string[]): boolean {
  const key = item.key_ || ''
  if (patterns.length > 0 && patterns.some(p => metricPatternMatches(key, p))) return true
  if (/system\.uptime|host\.uptime|sysUpTime/i.test(key)) return true
  return false
}

function parseUptimeSeconds(item: ZabbixItem): number {
  const value = parseFloat(item.lastvalue) || 0
  const key = item.key_ || ''
  const unit = (item.units || '').toLowerCase()
  // Zabbix 的 'uptime' 单位表示后端已经把 SNMP timeTicks 换算成秒，直接返回。
  if (unit === 'uptime' || unit === 's' || unit === 'sec' || unit === 'seconds') return value
  // 原始 SNMP sysUpTime（timeTicks，百分之一秒）才需要除以 100
  if (/sysUpTime/i.test(key)) return value / 100
  return value
}

function isPortStatusItem(item: ZabbixItem, patterns: string[]): boolean {
  const key = item.key_ || ''
  if (isExcludedItem(item, 'portStatus')) return false
  // 仅使用指标管理配置的键值规则进行通配匹配
  if (patterns.length > 0) {
    return patterns.some(p => metricPatternMatches(key, p))
  }
  // 回退到原有键值规则，保证未配置时也能工作
  if (key.includes('net.if.status') && key.includes('ifOperStatus')) return true
  return false
}

interface NetworkDeviceTemplate {
  templateid: string
  tags?: { tag: string; value?: string }[]
}

// 模板很少变动，短时缓存避免每次请求都发起 template.get 调用
let templateCache: { data: NetworkDeviceTemplate[]; expiresAt: number } | null = null
const TEMPLATE_CACHE_TTL = 60_000

async function getNetworkDeviceTemplates(): Promise<ApiResult<NetworkDeviceTemplate[]>> {
  const now = Date.now()
  if (templateCache && templateCache.expiresAt > now) {
    return { success: true, data: templateCache.data }
  }
  const res = await zabbixCall('template.get', {
    output: ['templateid'],
    selectTags: ['tag', 'value'],
  })
  if (!res.success) return { success: false, error: res.error }
  const templates = (res.data || []) as NetworkDeviceTemplate[]
  const filtered = templates.filter(t =>
    (t.tags || []).some(tag => tag.value === NETWORK_DEVICE_TAG_VALUE)
  )
  templateCache = { data: filtered, expiresAt: now + TEMPLATE_CACHE_TTL }
  return { success: true, data: filtered }
}

export async function getNetworkDeviceTemplateIds(): Promise<ApiResult<string[]>> {
  const res = await getNetworkDeviceTemplates()
  if (!res.success) return { success: false, error: res.error }
  return { success: true, data: (res.data || []).map(t => t.templateid) }
}

export async function getNetworkDeviceHostGroups(): Promise<ApiResult<HostGroupInfo[]>> {
  const templateRes = await getNetworkDeviceTemplates()
  if (!templateRes.success) return { success: false, error: templateRes.error }
  const templates = templateRes.data || []
  const templateIds = templates.map(t => t.templateid)
  if (templateIds.length === 0) return { success: true, data: [] }

  const hostRes = await zabbixCall('host.get', {
    output: ['hostid'],
    selectGroups: ['groupid', 'name'],
    templateids: templateIds,
  })
  if (!hostRes.success) return { success: false, error: hostRes.error }

  const groupMap = new Map<string, HostGroupInfo>()
  for (const h of hostRes.data as Array<{ groups?: HostGroupInfo[] }>) {
    for (const g of h.groups || []) {
      groupMap.set(g.groupid, g)
    }
  }
  return {
    success: true,
    data: Array.from(groupMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh')),
  }
}

export interface NetworkDeviceHostItem {
  hostid: string
  name: string
  interface: string
  availability: string
  tags: { tag: string; value?: string }[]
  status: string
  statusLabel: string
  ports: NetworkPort[]
  model?: string
  serial?: string
  cpuValue?: number
  memValue?: number
  uptime?: number
  temps?: NetworkDeviceSensorItem[]
  fanStatus?: NetworkDeviceSensorItem[]
}

export interface ResourceItem {
  hostid: string
  name: string
  host: string
  interface: string
  status: string
  statusLabel: string
  availability: string
  tags: { tag: string; value?: string }[]
  problemCounts: Record<string, number>
}

export interface ResourcesResult {
  data: ResourceItem[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export async function getNetworkDevices(params: {
  name?: string
  groupIds?: string[]
  status?: 'any' | 'enabled' | 'disabled'
}): Promise<ApiResult<NetworkDeviceHostItem[]>> {
  const templateRes = await getNetworkDeviceTemplates()
  if (!templateRes.success) return { success: false, error: templateRes.error }
  const templates = templateRes.data || []
  const templateIds = templates.map(t => t.templateid)
  if (templateIds.length === 0) return { success: true, data: [] }

  const templateTagMap = new Map<string, { tag: string; value?: string }[]>()
  for (const t of templates) {
    templateTagMap.set(t.templateid, (t.tags || []).filter(tag => tag.value === NETWORK_DEVICE_TAG_VALUE))
  }

  const hostParams: ZabbixParams = {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port', 'available'],
    selectParentTemplates: ['templateid', 'name'],
    templateids: templateIds,
    sortfield: 'name',
    sortorder: 'ASC',
  }

  if (params.name && params.name.trim()) {
    hostParams.search = { name: '*' + params.name.trim() + '*' }
    hostParams.searchWildcardsEnabled = true
  }
  if (params.groupIds && params.groupIds.length > 0) {
    hostParams.groupids = params.groupIds
  }
  if (params.status && params.status !== 'any') {
    hostParams.filter = { status: params.status === 'enabled' ? '0' : '1' }
  }

  const hostRes = await zabbixCall('host.get', hostParams)
  if (!hostRes.success) return { success: false, error: hostRes.error }

  const hosts = hostRes.data as ZabbixHost[]

  // 批量获取网络设备列表所需的监控项：带宽 + 端口状态 + 型号 + 序列号
  const hostPortsMap = new Map<string, NetworkPort[]>()
  const hostModelMap = new Map<string, string>()
  const hostSerialMap = new Map<string, string>()
  const hostCpuMap = new Map<string, number>()
  const hostMemMap = new Map<string, number>()
  const hostUptimeMap = new Map<string, number>()
  const hostTempsMap = new Map<string, NetworkDeviceSensorItem[]>()
  const hostFanStatusMap = new Map<string, NetworkDeviceSensorItem[]>()
  if (hosts.length > 0) {
    const hostids = hosts.map(h => h.hostid)

    // 各类监控项查询互相独立，并行执行以减少总耗时（从 7 次串行往返压缩为 1 次并行往返）
    const bandwidthPatterns = getMatchKeys('bandwidth')
    const portStatusPatterns = getPortStatusNamePatterns()
    const modelPatterns = getMatchKeys('model')
    const serialPatterns = getMatchKeys('serial')
    const aliasPatterns = getMatchKeys('portAlias')
    const sendPatterns = getMatchKeys('send')
    const recvPatterns = getMatchKeys('recv')
    const sendDropsPatterns = getMatchKeys('sendDrops')
    const sendErrorsPatterns = getMatchKeys('sendErrors')
    const recvDropsPatterns = getMatchKeys('recvDrops')
    const recvErrorsPatterns = getMatchKeys('recvErrors')
    const trafficPatterns = [
      ...sendPatterns, ...recvPatterns,
      ...sendDropsPatterns, ...sendErrorsPatterns,
      ...recvDropsPatterns, ...recvErrorsPatterns,
    ]
    const sensorTypes = ['cpu', 'mem', 'temp', 'fanStatus', 'uptime'] as const
    const sensorPatterns = sensorTypes.flatMap(t => getMatchKeys(t))

    const itemOutput = ['itemid', 'hostid', 'name', 'key_', 'value_type', 'units', 'lastvalue']
    const fetchItems = (patterns: string[], limit: number, extra?: ZabbixParams): Promise<ZabbixItem[]> => {
      if (patterns.length === 0) return Promise.resolve([])
      return zabbixCall('item.get', {
        hostids,
        output: itemOutput,
        search: { key_: patterns },
        searchWildcardsEnabled: true,
        searchByAny: true,
        limit,
        ...(extra || {}),
      }).then(res => res.success ? (res.data as ZabbixItem[]) : [])
    }

    const [
      allBandwidthItems,
      allPortItems,
      allModelItems,
      allSerialItems,
      allAliasItems,
      allTrafficItems,
      allSensorItems,
    ] = await Promise.all([
      fetchItems(bandwidthPatterns, 50000),
      fetchItems(portStatusPatterns, 50000),
      fetchItems(modelPatterns, 5000).then(items => items.filter(i => isMetricMatch(i, 'model'))),
      fetchItems(serialPatterns, 5000).then(items => items.filter(i => isMetricMatch(i, 'serial'))),
      fetchItems(aliasPatterns, 50000).then(items => items.filter(i => isMetricMatch(i, 'portAlias'))),
      fetchItems(trafficPatterns, 50000),
      fetchItems(sensorPatterns, 50000, { monitored: true }),
    ])

    const portItems = allPortItems.filter(i => isPortStatusItem(i, portStatusPatterns))

    // 批量查询端口状态项的活跃告警（依赖上面的端口状态项 itemid）
    const portStatusItemIds = portItems.map(i => i.itemid)
    const alertMap = await fetchActiveTriggers(portStatusItemIds)

    for (const h of hosts) {
      const hostBandwidthItems = allBandwidthItems.filter(i => i.hostid === h.hostid)
      const hostPortItems = portItems.filter(i => i.hostid === h.hostid)
      const hostAliasItems = allAliasItems.filter(i => i.hostid === h.hostid)
      const hostTrafficItems = allTrafficItems.filter(i => i.hostid === h.hostid)
      const hostAvailable = isHostMonitoringAvailable(h)
      const ports: NetworkPort[] = hostPortItems.map(item => {
        const info = extractPortInfo(item)
        const port: NetworkPort = {
          itemid: item.itemid,
          index: info.index,
          name: info.name,
          status: hostAvailable ? parseInt(item.lastvalue, 10) || 0 : 0,
          member: info.member,
          type: info.type,
          portNumber: info.portNumber,
          speedMbps: info.speedMbps,
        }
        const bandwidthItem = findBandwidthItem(hostBandwidthItems, { index: info.index, name: info.name })
        if (bandwidthItem) port.speedMbps = parseSpeedMbps(bandwidthItem)

        const aliasItem = findPortAliasItem(hostAliasItems, port)
        if (aliasItem?.lastvalue) port.alias = String(aliasItem.lastvalue).trim()

        const { send: sendItem, recv: recvItem } = findPortTrafficItems(hostTrafficItems, port)
        port.sendUtil = calculateUtilizationPercent(sendItem, port.speedMbps)
        port.recvUtil = calculateUtilizationPercent(recvItem, port.speedMbps)
        if (sendItem) {
          port.sendValue = parseFloat(sendItem.lastvalue) || 0
          port.sendUnit = sendItem.units || ''
          port.sendItemid = sendItem.itemid
        }
        if (recvItem) {
          port.recvValue = parseFloat(recvItem.lastvalue) || 0
          port.recvUnit = recvItem.units || ''
          port.recvItemid = recvItem.itemid
        }

        // 发送/接收 丢包数/错误包数
        const { sendDrops, sendErrors, recvDrops, recvErrors } = findPortDropErrorItems(hostTrafficItems, port)
        const sd = parseItemNumber(sendDrops)
        if (sd !== undefined) port.sendDrops = sd
        if (sendDrops) port.sendDropsItemid = sendDrops.itemid
        const se = parseItemNumber(sendErrors)
        if (se !== undefined) port.sendErrors = se
        if (sendErrors) port.sendErrorsItemid = sendErrors.itemid
        const rd = parseItemNumber(recvDrops)
        if (rd !== undefined) port.recvDrops = rd
        if (recvDrops) port.recvDropsItemid = recvDrops.itemid
        const re = parseItemNumber(recvErrors)
        if (re !== undefined) port.recvErrors = re
        if (recvErrors) port.recvErrorsItemid = recvErrors.itemid

        const alerts = alertMap.get(item.itemid)
        port.hasAlert = !!alerts && alerts.length > 0
        if (alerts) port.alertDescs = alerts

        return port
      }).sort((a, b) => {
        const memberDiff = (a.member || 0) - (b.member || 0)
        if (memberDiff !== 0) return memberDiff
        return a.portNumber - b.portNumber
      })
      hostPortsMap.set(h.hostid, ports)

      const modelItem = allModelItems.find(i => i.hostid === h.hostid)
      if (modelItem?.lastvalue) hostModelMap.set(h.hostid, String(modelItem.lastvalue).trim())
      const serialItem = allSerialItems.find(i => i.hostid === h.hostid)
      if (serialItem?.lastvalue) hostSerialMap.set(h.hostid, String(serialItem.lastvalue).trim())

      const toSensor = (item: ZabbixItem): NetworkDeviceSensorItem => ({
        itemid: item.itemid,
        name: item.name || item.key_ || '',
        value: item.lastvalue || '',
        units: item.units,
        raw: parseFloat(item.lastvalue) || 0,
      })
      const hostSensorItems = allSensorItems.filter(i => i.hostid === h.hostid)
      const cpuItem = findMetricItem(hostSensorItems, 'cpu')
      const memItem = findMetricItem(hostSensorItems, 'mem')
      const uptimeItem = findMetricItem(hostSensorItems, 'uptime')
      const temps = findMetricItems(hostSensorItems, 'temp').map(toSensor)
      const fanStatus = findMetricItems(hostSensorItems, 'fanStatus').map(toSensor)
      if (cpuItem) hostCpuMap.set(h.hostid, parseFloat(cpuItem.lastvalue) || 0)
      if (memItem) hostMemMap.set(h.hostid, parseFloat(memItem.lastvalue) || 0)
      if (uptimeItem) hostUptimeMap.set(h.hostid, parseUptimeSeconds(uptimeItem))
      if (temps.length > 0) hostTempsMap.set(h.hostid, temps)
      if (fanStatus.length > 0) hostFanStatusMap.set(h.hostid, fanStatus)
    }
  }

  const data: NetworkDeviceHostItem[] = hosts.map(h => {
    const ifaces = h.interfaces || []
    const primary = ifaces.find(i => i.ip) || ifaces[0]
    const ifaceText = primary && primary.ip
      ? `${primary.ip}${primary.port && primary.port !== '10050' ? ':' + primary.port : ''}`
      : '-'
    const availValues = ifaces.map(i => i.available || '0')
    let availability = '未知'
    if (availValues.includes('2')) availability = '不可用'
    else if (availValues.includes('1')) availability = '可用'

    const linkedTemplateIds = (h.parentTemplates || []).map(t => t.templateid)
    const tags = linkedTemplateIds
      .flatMap(tid => templateTagMap.get(tid) || [])
      .filter((tag, idx, arr) => arr.findIndex(t => t.tag === tag.tag && t.value === tag.value) === idx)

    return {
      hostid: h.hostid,
      name: h.name,
      interface: ifaceText,
      availability,
      tags,
      status: h.status,
      statusLabel: h.status === '0' ? '已启用' : '停用',
      ports: hostPortsMap.get(h.hostid) || [],
      model: hostModelMap.get(h.hostid),
      serial: hostSerialMap.get(h.hostid),
      cpuValue: hostCpuMap.get(h.hostid),
      memValue: hostMemMap.get(h.hostid),
      uptime: hostUptimeMap.get(h.hostid),
      temps: hostTempsMap.get(h.hostid),
      fanStatus: hostFanStatusMap.get(h.hostid),
    }
  })

  return { success: true, data }
}

export async function getResources(params: {
  search?: string
  interface?: string
  groupIds?: string[]
  severities?: string[]
  status?: 'any' | 'enabled' | 'disabled'
  page: number
  pageSize: number
}): Promise<ApiResult<ResourcesResult>> {
  const hostParams: ZabbixParams = {
    output: ['hostid', 'name', 'host', 'status'],
    selectInterfaces: ['ip', 'dns', 'port', 'available'],
    selectTags: ['tag', 'value'],
    selectParentTemplates: ['templateid', 'name'],
    sortfield: 'name',
    sortorder: 'ASC',
  }

  if (params.search && params.search.trim()) {
    hostParams.search = { name: '*' + params.search.trim() + '*' }
    hostParams.searchWildcardsEnabled = true
  }
  if (params.groupIds && params.groupIds.length > 0) {
    hostParams.groupids = params.groupIds
  }
  if (params.status && params.status !== 'any') {
    hostParams.filter = { status: params.status === 'enabled' ? '0' : '1' }
  }

  const hostRes = await zabbixCall('host.get', hostParams)
  if (!hostRes.success) return { success: false, error: hostRes.error }

  let hosts = (hostRes.data || []) as ZabbixHost[]

  // 接口/IP 模糊过滤
  if (params.interface && params.interface.trim()) {
    const needle = params.interface.trim().toLowerCase()
    hosts = hosts.filter(h =>
      (h.interfaces || []).some(i =>
        (i.ip && i.ip.toLowerCase().includes(needle)) ||
        (i.dns && i.dns.toLowerCase().includes(needle)) ||
        (i.port && i.port.toLowerCase().includes(needle))
      )
    )
  }

  // 获取所有主机的活跃问题并按严重性统计
  const problemCountsMap = new Map<string, Record<string, number>>()
  if (hosts.length > 0) {
    const triggerRes = await zabbixCall('trigger.get', {
      hostids: hosts.map(h => h.hostid),
      output: ['triggerid', 'priority', 'value'],
      selectHosts: ['hostid'],
      filter: { value: '1' },
      monitored: true,
    })
    if (triggerRes.success && Array.isArray(triggerRes.data)) {
      for (const t of triggerRes.data as Record<string, unknown>[]) {
        const priority = String(t.priority || '0')
        const hostArr = Array.isArray(t.hosts) ? t.hosts : []
        const firstHost = hostArr[0] as { hostid?: string } | undefined
        const hid = firstHost?.hostid
        if (!hid) continue
        if (!problemCountsMap.has(hid)) {
          problemCountsMap.set(hid, { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0, '0': 0 })
        }
        const counts = problemCountsMap.get(hid)!
        counts[priority] = (counts[priority] || 0) + 1
      }
    }
  }

  // 严重性过滤
  if (params.severities && params.severities.length > 0) {
    hosts = hosts.filter(h => {
      const counts = problemCountsMap.get(h.hostid)
      if (!counts) return false
      return params.severities!.some(s => (counts[s] || 0) > 0)
    })
  }

  // 获取所有模板标签（含递归父模板），用于合并到主机标签
  const templateTagMap = new Map<string, { tag: string; value?: string }[]>()
  const directTemplateIds = new Set<string>()
  for (const h of hosts) {
    for (const t of (h.parentTemplates || [])) directTemplateIds.add(t.templateid)
  }
  if (directTemplateIds.size > 0) {
    // 第一轮：获取直接模板 + 父模板 ID
    const tplRes = await zabbixCall('template.get', {
      templateids: Array.from(directTemplateIds),
      output: ['templateid'],
      selectTags: ['tag', 'value'],
      selectParentTemplates: ['templateid'],
    })
    const allTemplateIds = new Set<string>(directTemplateIds)
    if (tplRes.success) {
      const tpls1 = (tplRes.data || []) as Array<{ templateid: string; tags?: { tag: string; value?: string }[]; parentTemplates?: Array<{ templateid: string }> }>
      for (const tpl of tpls1) {
        templateTagMap.set(tpl.templateid, tpl.tags || [])
        for (const p of (tpl.parentTemplates || [])) allTemplateIds.add(p.templateid)
      }
    }
    // 第二轮：获取父模板的标签（allTemplateIds 中尚未获取的）
    const remainingIds = Array.from(allTemplateIds).filter(id => !templateTagMap.has(id))
    if (remainingIds.length > 0) {
      const parentRes = await zabbixCall('template.get', {
        templateids: remainingIds,
        output: ['templateid'],
        selectTags: ['tag', 'value'],
      })
      if (parentRes.success) {
        const tpls2 = (parentRes.data || []) as Array<{ templateid: string; tags?: { tag: string; value?: string }[] }>
        for (const tpl of tpls2) {
          templateTagMap.set(tpl.templateid, tpl.tags || [])
        }
      }
    }
  }

  const total = hosts.length
  const totalPages = Math.max(1, Math.ceil(total / params.pageSize))
  const page = Math.min(params.page, totalPages)
  const start = (page - 1) * params.pageSize
  const paginatedHosts = hosts.slice(start, start + params.pageSize)

  const data: ResourceItem[] = paginatedHosts.map(h => {
    const ifaces = h.interfaces || []
    const primary = ifaces.find(i => i.ip) || ifaces[0]
    const ifaceText = primary && primary.ip
      ? `${primary.ip}${primary.port && primary.port !== '10050' ? ':' + primary.port : ''}`
      : '-'
    const availValues = ifaces.map(i => i.available || '0')
    let availability = '未知'
    if (availValues.includes('2')) availability = '不可用'
    else if (availValues.includes('1')) availability = '可用'

    // 合并主机自身标签 + 模板继承标签（去重）
    const hostOwnTags = (h.tags || []) as { tag: string; value?: string }[]
    const inheritedTags = (h.parentTemplates || [])
      .flatMap(t => templateTagMap.get(t.templateid) || [])
    const allTags = [...hostOwnTags, ...inheritedTags].filter((tag, idx, arr) =>
      arr.findIndex(t => t.tag === tag.tag && t.value === tag.value) === idx
    )

    return {
      hostid: h.hostid,
      name: h.name,
      host: h.host,
      interface: ifaceText,
      status: h.status,
      statusLabel: h.status === '0' ? '已启用' : '停用',
      availability,
      tags: allTags,
      problemCounts: problemCountsMap.get(h.hostid) || { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0, '0': 0 },
    }
  })

  return {
    success: true,
    data: {
      data,
      pagination: { page, pageSize: params.pageSize, total, totalPages },
    },
  }
}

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

export interface NetworkDeviceSensorItem {
  itemid: string
  name: string
  value: string
  units?: string
  raw?: number
}

export interface NetworkDeviceOverview {
  hostid: string
  name: string
  cpuValue: number
  memValue: number
  uptime: number
  temps: NetworkDeviceSensorItem[]
  power: NetworkDeviceSensorItem[]
  fanStatus: NetworkDeviceSensorItem[]
  fanSpeed: NetworkDeviceSensorItem[]
  ports: NetworkPort[]
  model?: string
  serial?: string
}

async function getItemHistory(itemid: string, valueType: string, from?: number, to?: number, limit = 60): Promise<{ clock: number; value: number }[]> {
  const params: ZabbixParams = {
    itemids: [itemid],
    history: valueType,
    sortfield: 'clock',
    sortorder: 'DESC',
  }
  if (from && to) {
    params.time_from = from
    params.time_till = to
  } else {
    params.limit = limit
  }
  const res = await zabbixCall('history.get', params)
  if (!res.success) return []
  return (res.data as Array<{ clock: string; value: string }>)
    .map(d => ({ clock: parseInt(d.clock, 10), value: parseFloat(d.value) }))
    .filter(d => !isNaN(d.clock) && !isNaN(d.value))
    .sort((a, b) => a.clock - b.clock)
}

async function getItemsHistory(
  entries: { itemid: string; valueType: string }[],
  from?: number,
  to?: number,
  limit = 60,
): Promise<Map<string, { clock: number; value: number }[]>> {
  const byValueType = new Map<string, string[]>()
  for (const { itemid, valueType } of entries) {
    const vt = valueType || '0'
    if (!byValueType.has(vt)) byValueType.set(vt, [])
    byValueType.get(vt)!.push(itemid)
  }

  const result = new Map<string, { clock: number; value: number }[]>()
  for (const [valueType, itemids] of byValueType) {
    const params: ZabbixParams = {
      itemids,
      history: valueType,
      sortfield: 'clock',
      sortorder: 'DESC',
    }
    if (from && to) {
      params.time_from = from
      params.time_till = to
    } else {
      params.limit = limit
    }
    const res = await zabbixCall('history.get', params)
    if (!res.success) continue
    const grouped = new Map<string, { clock: number; value: number }[]>()
    for (const d of res.data as Array<{ itemid: string; clock: string; value: string }>) {
      const itemid = d.itemid
      const clock = parseInt(d.clock, 10)
      const value = parseFloat(d.value)
      if (isNaN(clock) || isNaN(value)) continue
      if (!grouped.has(itemid)) grouped.set(itemid, [])
      grouped.get(itemid)!.push({ clock, value })
    }
    for (const [itemid, arr] of grouped) {
      result.set(itemid, arr.sort((a, b) => a.clock - b.clock))
    }
  }
  return result
}

function isHostMonitoringAvailable(host: ZabbixHost): boolean {
  if (host.status !== '0') return false
  const ifaces = host.interfaces || []
  if (ifaces.length === 0) return false
  return ifaces.some(i => i.available === '1')
}

export async function getNetworkDeviceOverview(hostid: string): Promise<ApiResult<NetworkDeviceOverview>> {
  const hostRes = await zabbixCall('host.get', {
    hostids: [hostid],
    output: ['hostid', 'name', 'status'],
    selectInterfaces: ['ip', 'dns', 'port', 'available'],
  })
  if (!hostRes.success) return { success: false, error: hostRes.error }
  const host = ((hostRes.data || []) as ZabbixHost[])[0]
  if (!host) return { success: false, error: '主机不存在' }
  const hostAvailable = isHostMonitoringAvailable(host)

  const itemRes = await zabbixCall('item.get', {
    hostids: [hostid],
    output: ['itemid', 'name', 'key_', 'value_type', 'units', 'lastvalue'],
    monitored: true,
    limit: 50000,
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }

  const items = itemRes.data as ZabbixItem[]

  const cpuItem = findMetricItem(items, 'cpu')
  const memItem = findMetricItem(items, 'mem')
  const uptimeItem = findMetricItem(items, 'uptime')
  const modelItem = findMetricItem(items, 'model')
  const serialItem = findMetricItem(items, 'serial')

  const toSensor = (item: ZabbixItem): NetworkDeviceSensorItem => ({
    itemid: item.itemid,
    name: item.name || item.key_ || '',
    value: item.lastvalue || '',
    units: item.units,
    raw: parseFloat(item.lastvalue) || 0,
  })

  const temps = findMetricItems(items, 'temp').map(toSensor)
  const power = findMetricItems(items, 'power').map(toSensor)
  const fanStatus = findMetricItems(items, 'fanStatus').map(toSensor)
  const fanSpeed = findMetricItems(items, 'fanSpeed').map(toSensor)

  // 端口状态单独查询，同时包含启用和未启用的监控项
  const portStatusPatterns = getPortStatusNamePatterns()
  let portItems: ZabbixItem[] = []
  if (portStatusPatterns.length > 0) {
    const portItemRes = await zabbixCall('item.get', {
      hostids: [hostid],
      output: ['itemid', 'name', 'key_', 'value_type', 'units', 'lastvalue'],
      search: { key_: portStatusPatterns },
      searchWildcardsEnabled: true,
      searchByAny: true,
      limit: 50000,
    })
    if (portItemRes.success) {
      portItems = (portItemRes.data as ZabbixItem[]).filter(i => isPortStatusItem(i, portStatusPatterns))
    }
  }

  const cpuValue = cpuItem ? parseFloat(cpuItem.lastvalue) || 0 : 0
  const memValue = memItem ? parseFloat(memItem.lastvalue) || 0 : 0
  const uptime = uptimeItem ? parseUptimeSeconds(uptimeItem) : 0

  // 批量查询端口状态项的活跃告警
  const portStatusItemIds = portItems.map(i => i.itemid)
  const alertMap = await fetchActiveTriggers(portStatusItemIds)

  const ports: NetworkPort[] = portItems.map(item => {
    const info = extractPortInfo(item)
    const port: NetworkPort = {
      itemid: item.itemid,
      index: info.index,
      name: info.name,
      status: hostAvailable ? parseInt(item.lastvalue, 10) || 0 : 0,
      member: info.member,
      type: info.type,
      portNumber: info.portNumber,
      speedMbps: info.speedMbps,
    }
    const bandwidthItem = findBandwidthItem(items, { index: info.index, name: info.name })
    if (bandwidthItem) port.speedMbps = parseSpeedMbps(bandwidthItem)

    const aliasItem = findPortAliasItem(items, port)
    if (aliasItem?.lastvalue) port.alias = String(aliasItem.lastvalue).trim()

    const { send: sendItem, recv: recvItem } = findPortTrafficItems(items, port)
    port.sendUtil = calculateUtilizationPercent(sendItem, port.speedMbps)
    port.recvUtil = calculateUtilizationPercent(recvItem, port.speedMbps)
    if (sendItem) {
      port.sendValue = parseFloat(sendItem.lastvalue) || 0
      port.sendUnit = sendItem.units || ''
      port.sendItemid = sendItem.itemid
    }
    if (recvItem) {
      port.recvValue = parseFloat(recvItem.lastvalue) || 0
      port.recvUnit = recvItem.units || ''
      port.recvItemid = recvItem.itemid
    }

    // 发送/接收 丢包数/错误包数
    const { sendDrops, sendErrors, recvDrops, recvErrors } = findPortDropErrorItems(items, port)
    const sd = parseItemNumber(sendDrops)
    if (sd !== undefined) port.sendDrops = sd
    if (sendDrops) port.sendDropsItemid = sendDrops.itemid
    const se = parseItemNumber(sendErrors)
    if (se !== undefined) port.sendErrors = se
    if (sendErrors) port.sendErrorsItemid = sendErrors.itemid
    const rd = parseItemNumber(recvDrops)
    if (rd !== undefined) port.recvDrops = rd
    if (recvDrops) port.recvDropsItemid = recvDrops.itemid
    const re = parseItemNumber(recvErrors)
    if (re !== undefined) port.recvErrors = re
    if (recvErrors) port.recvErrorsItemid = recvErrors.itemid

    const alerts = alertMap.get(item.itemid)
    port.hasAlert = !!alerts && alerts.length > 0
    if (alerts) port.alertDescs = alerts

    return port
  }).sort((a, b) => {
    const memberDiff = (a.member || 0) - (b.member || 0)
    if (memberDiff !== 0) return memberDiff
    return a.portNumber - b.portNumber
  })

  return {
    success: true,
    data: {
      hostid: host.hostid,
      name: host.name,
      cpuValue,
      memValue,
      uptime,
      temps,
      power,
      fanStatus,
      fanSpeed,
      ports,
      model: modelItem?.lastvalue ? String(modelItem.lastvalue).trim() : undefined,
      serial: serialItem?.lastvalue ? String(serialItem.lastvalue).trim() : undefined,
    },
  }
}

function extractPortInfo(item: ZabbixItem): {
  index: number
  name: string
  member?: number
  type: NetworkPortType
  portNumber: number
  speedMbps: number
} {
  const key = item.key_ || ''
  const name = item.name || ''

  // 从 key 中提取索引：ifOperStatus.N / ifOperStatus[N] / ifAdminStatus.N / ifAdminStatus[N] / [...N...]
  let index = 0
  const idxMatch = key.match(/if(?:Oper|Admin)Status\.(\d+)/) ||
                   key.match(/if(?:Oper|Admin)Status\[(\d+)\]/) ||
                   key.match(/\[(\d+)\]/)
  if (idxMatch) index = parseInt(idxMatch[1], 10)

  // 从 key 括号中提取接口名，如 net.if.status[ifOperStatus.2(GigabitEthernet1/0/2)]
  let portName = ''
  const parenMatch = key.match(/\(([^)]+)\)/)
  if (parenMatch) {
    portName = parenMatch[1]
  } else {
    // 从 item.name 中清理提取，如 "Interface GigabitEthernet1/0/2: Operational status"
    portName = name
      .replace(/^Interface\s+/i, '')
      .replace(/:\s*(operational status|status|adminstatus|状态|operstatus).*$/i, '')
      .replace(/[[\]{}]/g, '')
      .trim()
  }

  if (!portName) portName = name || key

  const identity = parsePortIdentity(portName)
  const { type, speedMbps } = parsePortTypeAndSpeed(portName)

  // 如果键值里没有数字索引，就从接口名推导索引，避免所有端口 index=0 导致选中和流量匹配异常
  if (index === 0 && identity.portNumber !== undefined) {
    index = identity.member ? identity.member * 1000 + identity.portNumber : identity.portNumber
  }

  const result = {
    index,
    name: portName,
    member: identity.member,
    type,
    portNumber: identity.portNumber !== undefined ? identity.portNumber : index,
    speedMbps,
  }
  return result
}

function parsePortIdentity(portName: string): { member?: number; portNumber?: number } {
  // 常见命名：ge1_0_1、Te1_0_25、GigabitEthernet1/0/2、TenGigabitEthernet1/0/25、Ten-GigabitEthernet1/0/25
  const match = portName.match(/^([a-z]+(?:-[a-z]+)*)(\d+)[_/](\d+)[_/](\d+)/i)
  if (match) {
    return { member: parseInt(match[2], 10), portNumber: parseInt(match[4], 10) }
  }
  // 兜底：提取末尾数字作为端口号；没匹配到时返回 undefined，让调用方决定是否回退到索引
  const tail = portName.match(/(\d+)$/)
  return { portNumber: tail ? parseInt(tail[1], 10) : undefined }
}

function parsePortTypeAndSpeed(portName: string): { type: NetworkPortType; speedMbps: number } {
  const lowered = portName.toLowerCase().replace(/-/g, '')
  // 注意顺序：先匹配 10G/40G/100G，再匹配 GE，避免 TenGigabitEthernet 被识别为 GE
  if (lowered.includes('tengigabitethernet') || lowered.includes('10g') || lowered.includes('te') || lowered.includes('xge') || lowered.includes('xgigabit')) {
    return { type: 'TE', speedMbps: 10000 }
  }
  if (lowered.includes('fastethernet') || lowered.includes('fe')) {
    return { type: 'FE', speedMbps: 100 }
  }
  if (lowered.includes('gigabitethernet') || lowered.includes('ge') || lowered.includes('eth') || lowered.includes('ethernet')) {
    return { type: 'GE', speedMbps: 1000 }
  }
  if (lowered.includes('fortygigabitethernet') || lowered.includes('40g')) {
    return { type: 'OTHER', speedMbps: 40000 }
  }
  if (lowered.includes('hundredgigabitethernet') || lowered.includes('100g')) {
    return { type: 'OTHER', speedMbps: 100000 }
  }
  return { type: 'OTHER', speedMbps: 0 }
}

export interface PortTrafficHistory {
  portIndex?: number
  portName?: string
  in: { clock: number; value: number }[]
  out: { clock: number; value: number }[]
  inUnit: string
  outUnit: string
  bandwidthMbps?: number
  // 丢包数/错误包数历史数据（按发送/接收方向）
  sendDrops?: { clock: number; value: number }[]
  sendErrors?: { clock: number; value: number }[]
  recvDrops?: { clock: number; value: number }[]
  recvErrors?: { clock: number; value: number }[]
}

function keyMatchesPort(key: string, port: NetworkPort): boolean {
  if (!key) return false
  // 优先按端口名（接口名）匹配，兼容 net.if.in[ifHCInOctetsPerSec.2(GigabitEthernet1/0/2)]
  if (port.name) {
    const escaped = port.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const regex = new RegExp(`${escaped}(?:[^0-9]|$)`)
    if (regex.test(key)) return true
  }
  if (port.index > 0) {
    const idx = String(port.index)
    // 明确的索引格式
    if (key.includes(`[${idx}]`) || key.includes(`(${idx})`)) return true
    if (key.includes(`.${idx}]`) || key.includes(`.${idx}.`) || key.includes(`.${idx}(`)) return true
    // SNMP 速率/字节监控项中 ifHC...N. 或 ifHC...N( 的格式
    if (new RegExp(`ifHC(In|Out)Octets(PerSec)?\\.${idx}[^0-9]`).test(key)) return true
  }
  return false
}

function isPortTrafficItem(item: ZabbixItem, port: NetworkPort): boolean {
  const key = item.key_ || ''
  if (!keyMatchesPort(key, port)) return false

  // 严格匹配字节/每秒字节流量，避免把 errors/discards/drops 等统计项识别为流量
  const hasOctets = /ifHC(In|Out)Octets(PerSec)?|if(In|Out)Octets/i.test(key)
  if (hasOctets && !/(errors|discards|drops|multicast|broadcast|packets|collisions|unknown)/i.test(key)) {
    if (!isExcludedItem(item, 'send') && !isExcludedItem(item, 'recv')) return true
  }

  // 用户配置的键值匹配（发送/接收速率），仅匹配键值
  const sendPatterns = getDirectionNamePatterns('send')
  const recvPatterns = getDirectionNamePatterns('recv')
  if (sendPatterns.length > 0 && matchItemKeyPatterns(item, sendPatterns) && !isExcludedItem(item, 'send')) return true
  if (recvPatterns.length > 0 && matchItemKeyPatterns(item, recvPatterns) && !isExcludedItem(item, 'recv')) return true

  return false
}

async function fetchSinglePortTraffic(items: ZabbixItem[], port: NetworkPort, from?: number, to?: number): Promise<PortTrafficHistory> {
  const candidates = items.filter(i => isPortTrafficItem(i, port))
  const sendPatterns = getDirectionNamePatterns('send')
  const recvPatterns = getDirectionNamePatterns('recv')

  const inItem = candidates.find(i => {
    // 优先使用用户配置的接收键值模式
    if (recvPatterns.length > 0 && matchItemKeyPatterns(i, recvPatterns)) return true
    const key = i.key_ || ''
    return /(in|received|ingress)/i.test(key) && !/(out|sent|egress)/i.test(key)
  })
  const outItem = candidates.find(i => {
    // 优先使用用户配置的发送键值模式
    if (sendPatterns.length > 0 && matchItemKeyPatterns(i, sendPatterns)) return true
    const key = i.key_ || ''
    return /(out|sent|egress)/i.test(key) && !/(in|received|ingress)/i.test(key)
  })

  const inHistory = inItem ? await getItemHistory(inItem.itemid, inItem.value_type || '0', from, to) : []
  const outHistory = outItem ? await getItemHistory(outItem.itemid, outItem.value_type || '0', from, to) : []

  const bandwidthItem = findBandwidthItem(items, port)
  const bandwidthMbps = bandwidthItem ? parseSpeedMbps(bandwidthItem) : undefined

  // 丢包数/错误包数历史数据
  const { sendDrops, sendErrors, recvDrops, recvErrors } = findPortDropErrorItems(items, port)
  const [sendDropsHistory, sendErrorsHistory, recvDropsHistory, recvErrorsHistory] = await Promise.all([
    sendDrops ? getItemHistory(sendDrops.itemid, sendDrops.value_type || '0', from, to) : Promise.resolve([]),
    sendErrors ? getItemHistory(sendErrors.itemid, sendErrors.value_type || '0', from, to) : Promise.resolve([]),
    recvDrops ? getItemHistory(recvDrops.itemid, recvDrops.value_type || '0', from, to) : Promise.resolve([]),
    recvErrors ? getItemHistory(recvErrors.itemid, recvErrors.value_type || '0', from, to) : Promise.resolve([]),
  ])

  return {
    portIndex: port.index,
    portName: port.name,
    in: inHistory,
    out: outHistory,
    inUnit: inItem?.units || '',
    outUnit: outItem?.units || '',
    bandwidthMbps,
    sendDrops: sendDropsHistory.length > 0 ? sendDropsHistory : undefined,
    sendErrors: sendErrorsHistory.length > 0 ? sendErrorsHistory : undefined,
    recvDrops: recvDropsHistory.length > 0 ? recvDropsHistory : undefined,
    recvErrors: recvErrorsHistory.length > 0 ? recvErrorsHistory : undefined,
  }
}

async function fetchSinglePortTrafficWithItemMap(
  port: NetworkPort,
  itemMap: Map<string, ZabbixItem>,
  from?: number,
  to?: number,
): Promise<PortTrafficHistory> {
  const entries: { key: string; itemid: string; valueType: string }[] = []
  if (port.recvItemid) {
    entries.push({ key: 'recv', itemid: port.recvItemid, valueType: itemMap.get(port.recvItemid)?.value_type || '0' })
  }
  if (port.sendItemid) {
    entries.push({ key: 'send', itemid: port.sendItemid, valueType: itemMap.get(port.sendItemid)?.value_type || '0' })
  }
  if (port.recvDropsItemid) {
    entries.push({ key: 'recvDrops', itemid: port.recvDropsItemid, valueType: itemMap.get(port.recvDropsItemid)?.value_type || '0' })
  }
  if (port.sendDropsItemid) {
    entries.push({ key: 'sendDrops', itemid: port.sendDropsItemid, valueType: itemMap.get(port.sendDropsItemid)?.value_type || '0' })
  }
  if (port.recvErrorsItemid) {
    entries.push({ key: 'recvErrors', itemid: port.recvErrorsItemid, valueType: itemMap.get(port.recvErrorsItemid)?.value_type || '0' })
  }
  if (port.sendErrorsItemid) {
    entries.push({ key: 'sendErrors', itemid: port.sendErrorsItemid, valueType: itemMap.get(port.sendErrorsItemid)?.value_type || '0' })
  }

  const histories = await Promise.all(
    entries.map(async ({ key, itemid, valueType }) => ({
      key,
      history: await getItemHistory(itemid, valueType, from, to),
    })),
  )
  const historyMap = new Map(histories.map(h => [h.key, h.history]))

  return buildPortTrafficHistory(port, itemMap, historyMap)
}

function buildPortTrafficHistory(
  port: NetworkPort,
  itemMap: Map<string, ZabbixItem>,
  historyMap: Map<string, { clock: number; value: number }[]>,
): PortTrafficHistory {
  return {
    portIndex: port.index,
    portName: port.name,
    in: historyMap.get(port.recvItemid || '') || [],
    out: historyMap.get(port.sendItemid || '') || [],
    inUnit: itemMap.get(port.recvItemid || '')?.units || '',
    outUnit: itemMap.get(port.sendItemid || '')?.units || '',
    bandwidthMbps: port.speedMbps,
    sendDrops: historyMap.get(port.sendDropsItemid || '')?.length ? historyMap.get(port.sendDropsItemid || '') : undefined,
    sendErrors: historyMap.get(port.sendErrorsItemid || '')?.length ? historyMap.get(port.sendErrorsItemid || '') : undefined,
    recvDrops: historyMap.get(port.recvDropsItemid || '')?.length ? historyMap.get(port.recvDropsItemid || '') : undefined,
    recvErrors: historyMap.get(port.recvErrorsItemid || '')?.length ? historyMap.get(port.recvErrorsItemid || '') : undefined,
  }
}

export async function getNetworkDevicePortTraffic(hostid: string, port: NetworkPort, from?: number, to?: number): Promise<ApiResult<PortTrafficHistory>> {
  if (port.sendItemid || port.recvItemid) {
    const itemids = [port.sendItemid, port.recvItemid, port.sendDropsItemid, port.sendErrorsItemid, port.recvDropsItemid, port.recvErrorsItemid].filter(Boolean) as string[]
    const itemRes = await zabbixCall('item.get', {
      itemids,
      output: ['itemid', 'value_type', 'units'],
    })
    if (!itemRes.success) return { success: false, error: itemRes.error }
    const itemMap = new Map((itemRes.data as ZabbixItem[]).map(i => [i.itemid, i]))
    const data = await fetchSinglePortTrafficWithItemMap(port, itemMap, from, to)
    return { success: true, data }
  }

  const itemRes = await zabbixCall('item.get', {
    hostids: [hostid],
    output: ['itemid', 'name', 'key_', 'value_type', 'units', 'lastvalue'],
    monitored: true,
    limit: 50000,
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }

  const items = itemRes.data as ZabbixItem[]
  const data = await fetchSinglePortTraffic(items, port, from, to)
  return { success: true, data }
}

export async function getNetworkDevicePortTrafficMulti(hostid: string, ports: NetworkPort[], from?: number, to?: number): Promise<ApiResult<PortTrafficHistory[]>> {
  if (!ports || ports.length === 0) return { success: true, data: [] }

  const canUseItemids = ports.every(p => p.sendItemid || p.recvItemid)
  if (canUseItemids) {
    const itemidSet = new Set<string>()
    for (const p of ports) {
      if (p.sendItemid) itemidSet.add(p.sendItemid)
      if (p.recvItemid) itemidSet.add(p.recvItemid)
      if (p.sendDropsItemid) itemidSet.add(p.sendDropsItemid)
      if (p.sendErrorsItemid) itemidSet.add(p.sendErrorsItemid)
      if (p.recvDropsItemid) itemidSet.add(p.recvDropsItemid)
      if (p.recvErrorsItemid) itemidSet.add(p.recvErrorsItemid)
    }
    const itemRes = await zabbixCall('item.get', {
      itemids: Array.from(itemidSet),
      output: ['itemid', 'value_type', 'units'],
    })
    if (!itemRes.success) return { success: false, error: itemRes.error }
    const itemMap = new Map((itemRes.data as ZabbixItem[]).map(i => [i.itemid, i]))
    const historyEntries: { itemid: string; valueType: string }[] = []
    for (const p of ports) {
      if (p.recvItemid) historyEntries.push({ itemid: p.recvItemid, valueType: itemMap.get(p.recvItemid)?.value_type || '0' })
      if (p.sendItemid) historyEntries.push({ itemid: p.sendItemid, valueType: itemMap.get(p.sendItemid)?.value_type || '0' })
      if (p.recvDropsItemid) historyEntries.push({ itemid: p.recvDropsItemid, valueType: itemMap.get(p.recvDropsItemid)?.value_type || '0' })
      if (p.sendDropsItemid) historyEntries.push({ itemid: p.sendDropsItemid, valueType: itemMap.get(p.sendDropsItemid)?.value_type || '0' })
      if (p.recvErrorsItemid) historyEntries.push({ itemid: p.recvErrorsItemid, valueType: itemMap.get(p.recvErrorsItemid)?.value_type || '0' })
      if (p.sendErrorsItemid) historyEntries.push({ itemid: p.sendErrorsItemid, valueType: itemMap.get(p.sendErrorsItemid)?.value_type || '0' })
    }
    const historyMap = await getItemsHistory(historyEntries, from, to)
    const data = ports.map(p => buildPortTrafficHistory(p, itemMap, historyMap))
    return { success: true, data }
  }

  const itemRes = await zabbixCall('item.get', {
    hostids: [hostid],
    output: ['itemid', 'name', 'key_', 'value_type', 'units', 'lastvalue'],
    monitored: true,
    limit: 50000,
  })
  if (!itemRes.success) return { success: false, error: itemRes.error }

  const items = itemRes.data as ZabbixItem[]
  const data = await Promise.all(ports.map(p => fetchSinglePortTraffic(items, p, from, to)))
  return { success: true, data }
}