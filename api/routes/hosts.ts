import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'
import * as templatePanelService from '../services/templatePanelService.js'

interface ZabbixHostRecord {
  hostid: string
  name: string
  [key: string]: unknown
}

interface ZabbixItemRecord {
  itemid: string
  hostid: string
  name: string
  lastvalue: string
  units?: string
  [key: string]: unknown
}

interface TopHostColumn {
  id: string
  dataSourceType: string
  itemName?: string
  text?: string
  [key: string]: unknown
}

const router = Router()

// GET /api/hosts/groups - get all host groups
router.get('/groups', async (_req: Request, res: Response) => {
  try {
    const result = await zabbixService.getHostGroups()
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts - get hosts with metrics and filters
router.get('/', async (req: Request, res: Response) => {
  try {
    const name = (req.query.name as string) || undefined
    const groupIds = req.query.groupIds
      ? (Array.isArray(req.query.groupIds) ? req.query.groupIds as string[] : [req.query.groupIds as string])
      : undefined
    const status = (req.query.status as 'any' | 'enabled' | 'disabled') || 'any'

    const result = await zabbixService.getHostsWithMetrics({ name, groupIds, status })
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/:hostid/templates - 获取主机关联的模板
router.get('/:hostid/templates', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const result = await zabbixService.zabbixCall('host.get', {
      hostids: [hostid],
      output: ['hostid'],
      selectParentTemplates: ['templateid', 'name'],
    })
    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error })
    }
    const host = (result.data || [])[0]
    const templates = host?.parentTemplates || []
    res.json({ success: true, data: templates })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/management - 主机管理列表（带监控项/触发器聚合）
router.get('/management', async (req: Request, res: Response) => {
  try {
    const name = (req.query.name as string) || undefined
    const ip = (req.query.ip as string) || undefined
    const groupIds = req.query.groupIds
      ? (Array.isArray(req.query.groupIds) ? req.query.groupIds as string[] : [req.query.groupIds as string])
      : undefined
    const status = (req.query.status as 'any' | 'enabled' | 'disabled') || 'any'

    const result = await zabbixService.getHostsForManagement({ name, ip, groupIds, status })
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/:hostid/items - 主机启用的监控项列表
router.get('/:hostid/items', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const tag = (req.query.tag as string) || undefined
    const result = await zabbixService.getHostItems(hostid, tag)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/:hostid/latest-data - 主机最新数据（按监控项）
router.get('/:hostid/latest-data', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const search = (req.query.search as string) || undefined
    const tag = (req.query.tag as string) || undefined
    const result = await zabbixService.getHostLatestData(hostid, search, tag)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// POST /api/hosts/latest-data-multi - 多主机最新数据（支持按主机组/主机过滤）
router.post('/latest-data-multi', async (req: Request, res: Response) => {
  try {
    const { groupIds, hostIds, search, tag } = req.body || {}
    const result = await zabbixService.getMultiHostLatestData({
      groupIds: Array.isArray(groupIds) ? groupIds : undefined,
      hostIds: Array.isArray(hostIds) ? hostIds : undefined,
      search: typeof search === 'string' ? search : undefined,
      tag: typeof tag === 'string' ? tag : undefined,
    })
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/items/:itemid/graph-history - 监控项图形历史数据（用于折线图弹窗）
router.get('/items/:itemid/graph-history', async (req: Request, res: Response) => {
  try {
    const { itemid } = req.params
    const from = req.query.from ? parseInt(req.query.from as string, 10) : undefined
    const to = req.query.to ? parseInt(req.query.to as string, 10) : undefined
    const result = await zabbixService.getItemGraphHistory(itemid, from, to)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/items/:itemid/latest-values - 监控项最近500个值
router.get('/items/:itemid/latest-values', async (req: Request, res: Response) => {
  try {
    const { itemid } = req.params
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 500
    const result = await zabbixService.getItemLatestValues(itemid, limit)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/items/:itemid/detail - 监控项详情（含主机信息和关联触发器）
router.get('/items/:itemid/detail', async (req: Request, res: Response) => {
  try {
    const { itemid } = req.params
    const result = await zabbixService.getItemDetail(itemid)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/:hostid/effective-templates - 获取主机所有生效模板（含模板链接的模板）
router.get('/:hostid/effective-templates', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const [tplResult, tagsResult] = await Promise.all([
      zabbixService.getHostEffectiveTemplates(hostid),
      zabbixService.getHostTags(hostid),
    ])
    if (tplResult.success) {
      res.json({
        success: true,
        data: tplResult.data,
        hostTags: tagsResult.success ? tagsResult.data : [],
      })
    } else {
      res.status(500).json({ success: false, error: tplResult.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// POST /api/hosts/:hostid/panel-preview - 根据合并后的面板配置预览主机实际指标值
router.post('/:hostid/panel-preview', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const { config, timeFrom, timeTill } = req.body || {}
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: '缺少面板配置' })
    }
    const options: { timeFrom?: number; timeTill?: number } = {}
    if (typeof timeFrom === 'number') options.timeFrom = timeFrom
    if (typeof timeTill === 'number') options.timeTill = timeTill
    const result = await zabbixService.getHostPanelPreview(hostid, config as templatePanelService.TemplatePanelConfig, options)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/hosts/:hostid/triggers - 主机触发器列表
router.get('/:hostid/triggers', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const result = await zabbixService.getHostTriggers(hostid)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// POST /api/hosts/top-hosts - 前排主机构件渲染数据
// body: { hostGroupIds, hostIds, columns:[{id,dataSourceType,data,itemName,text}], orderBy, orderDir, hostLimit }
router.post('/top-hosts', async (req: Request, res: Response) => {
  try {
    const {
      hostGroupIds = [],
      hostIds = [],
      columns = [],
      orderBy = '',
      orderDir = 'top',
      hostLimit = 100,
    } = req.body || {}

    // 1. 解析目标主机（优先具体主机，其次主机群组）—— 仅取已启用主机（status=0）
    const hostParams: Record<string, unknown> = { output: ['hostid', 'name'], filter: { status: '0' } }
    if (Array.isArray(hostIds) && hostIds.length > 0) {
      hostParams.hostids = hostIds
    } else if (Array.isArray(hostGroupIds) && hostGroupIds.length > 0) {
      hostParams.groupids = hostGroupIds
    } else {
      return res.json({ success: true, data: [] })
    }
    const hostRes = await zabbixService.zabbixCall('host.get', hostParams)
    if (!hostRes.success) return res.status(500).json({ success: false, error: hostRes.error })
    const hosts = (hostRes.data || []) as ZabbixHostRecord[]
    if (hosts.length === 0) return res.json({ success: true, data: [] })
    const hostids = hosts.map(h => h.hostid)

    // 2. 监控项列：按「监控项名称」跨主机匹配（对齐 Zabbix 前排主机）
    //    LLD 发现类监控项（如 SSD硬盘[1]容量）各主机 key_ 不同，但名称一致，故按 name 匹配
    const itemCols = (columns as TopHostColumn[]).filter(c => c.dataSourceType === 'itemValue' && c.itemName)
    const names = Array.from(new Set(itemCols.map(c => c.itemName as string)))

    // hostid -> name -> { value, units }
    const valueMap = new Map<string, Map<string, { value: string; units: string }>>()
    if (names.length > 0) {
      const itemRes = await zabbixService.zabbixCall('item.get', {
        hostids,
        output: ['itemid', 'name', 'lastvalue', 'units', 'hostid'],
        filter: { name: names },
        monitored: true,
        limit: 100000,
      })
      if (itemRes.success && itemRes.data) {
        for (const it of itemRes.data as ZabbixItemRecord[]) {
          if (!valueMap.has(it.hostid)) valueMap.set(it.hostid, new Map())
          const m = valueMap.get(it.hostid)!
          if (!m.has(it.name)) m.set(it.name, { value: it.lastvalue, units: it.units || '' })
        }
      }
    }

    // 3. 组装每台主机各列的原始值
    const rows = hosts.map(h => {
      const m = valueMap.get(h.hostid)
      const values: Record<string, { value: string | null; num: number | null; units: string }> = {}
      for (const c of itemCols) {
        const v = m?.get(c.itemName)
        const raw = v?.value ?? null
        const num = raw !== null && raw !== '' && !isNaN(parseFloat(raw)) ? parseFloat(raw) : null
        values[c.id] = { value: raw, num, units: v?.units || '' }
      }
      return { hostid: h.hostid, name: h.name, values }
    })

    // 4. 排序
    const orderCol = (columns as TopHostColumn[]).find(c => c.id === orderBy)
    if (orderCol) {
      if (orderCol.dataSourceType === 'hostName' || orderCol.dataSourceType === 'text') {
        rows.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
        if (orderDir === 'bottom') rows.reverse()
      } else if (orderCol.dataSourceType === 'itemValue') {
        rows.sort((a, b) => {
          const av = a.values[orderCol.id]?.num
          const bv = b.values[orderCol.id]?.num
          const an = (av === null || av === undefined) ? -Infinity : av
          const bn = (bv === null || bv === undefined) ? -Infinity : bv
          return bn - an  // 默认降序：Top = 值最高
        })
        if (orderDir === 'bottom') rows.reverse()
      }
    }

    // 5. 数量限制
    const limit = Math.max(1, Math.min(Number(hostLimit) || 100, 1000))
    res.json({ success: true, data: rows.slice(0, limit) })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

export default router

// Note: /api/items/:itemid/history is added in a separate items route file
