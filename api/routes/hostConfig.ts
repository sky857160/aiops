import express, { type Request, type Response } from 'express'
import db from '../db.js'
import crypto from 'crypto'

import * as datasourceService from '../services/datasourceService.js'
import { migrateThresholdConfig, type ThresholdConfig } from '../services/reportService.js'

const router = express.Router()

interface ZabbixApiResponse {
  result?: unknown
  error?: {
    message?: string
    data?: string
  }
}

interface ZabbixTemplate {
  templateid: string
  name?: string
  hosts?: Array<{ hostid?: string }>
}

interface ZabbixItem {
  itemid: string
  name?: string
  key_?: string
  units?: string
  type?: string | number
  value_type?: string | number
}

interface HostConfigRow {
  config_value: string
}

interface HostWidgetConfigRow {
  id: string
  name: string
  config: string
  created_at: string
  updated_at: string
}

interface TemplateMetricPayload {
  templateId: string
  templateName?: string
  selectedItems?: unknown[]
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// Zabbix API调用
function callZabbix(apiUrl: string, token: string, method: string, params: Record<string, unknown> = {}): Promise<ZabbixApiResponse> {
  const body: Record<string, unknown> = {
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

// 获取有主机关联的模板列表
router.get('/templates', async (req: Request, res: Response) => {
  try {
    const sources = datasourceService.getAll()
    if (sources.length === 0) {
      return res.json({ success: false, error: '未配置Zabbix数据源' })
    }
    const ds = sources[0]

    // 获取有主机关联的模板
    const result = await callZabbix(ds.apiUrl, ds.token, 'template.get', {
      output: ['templateid', 'name'],
      selectHosts: ['hostid'],
      // 只获取有主机关联的模板
      filter: {},
    })

    if (result.error) {
      return res.json({ success: false, error: result.error.data || result.error.message })
    }

    // 过滤出有主机的模板
    const templatesWithHosts = ((result.result as ZabbixTemplate[] | undefined) || []).filter((t: ZabbixTemplate) => t.hosts && t.hosts.length > 0)

    res.json({ success: true, data: templatesWithHosts })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 获取模板的监控项（包含从父模板继承的所有项）
router.get('/templates/:templateId/items', async (req: Request, res: Response) => {
  try {
    const { templateId } = req.params
    const sources = datasourceService.getAll()
    if (sources.length === 0) {
      return res.json({ success: false, error: '未配置Zabbix数据源' })
    }
    const ds = sources[0]

    // 先获取关联该模板的一台主机，通过主机获取所有监控项（包含继承的）
    const hostsRes = await callZabbix(ds.apiUrl, ds.token, 'host.get', {
      templateids: templateId,
      output: ['hostid'],
      limit: 1,
    })

    const hosts = (hostsRes.result as Array<Record<string, unknown>> | undefined) || []
    if (hosts.length === 0) {
      return res.json({ success: true, data: { items: [], prototypes: [] } })
    }

    const sampleHostid = hosts[0].hostid as string

    // 通过主机获取所有监控项（包含从父模板继承的）
    const [itemsResult, prototypesResult] = await Promise.all([
      // 普通监控项（包含继承自链接模板的）
      callZabbix(ds.apiUrl, ds.token, 'item.get', {
        hostids: [sampleHostid],
        output: ['itemid', 'name', 'key_', 'units', 'type', 'value_type'],
        monitored: true,
        // 只取属于该模板及其父模板的项
        inherited: true,
      }),
      // 监控项原型（来自自动发现规则）
      callZabbix(ds.apiUrl, ds.token, 'itemprototype.get', {
        templateids: templateId,
        output: ['itemid', 'name', 'key_', 'units', 'type', 'value_type'],
      }),
    ])

    // 去重：同一个 key_ 可能有多条记录（不同主机实例），按 key_ 去重只保留一条
    const allItems = (itemsResult.result as ZabbixItem[] | undefined) || []
    const seenKeys = new Set<string>()
    const uniqueItems: ZabbixItem[] = []
    for (const item of allItems) {
      if (item.key_ && !seenKeys.has(item.key_)) {
        seenKeys.add(item.key_)
        uniqueItems.push(item)
      }
    }

    const prototypes = (prototypesResult.result as ZabbixItem[] | undefined) || []

    console.log(`[HostConfig] 模板 ${templateId} 获取到 ${uniqueItems.length} 个普通监控项, ${prototypes.length} 个原型`)

    res.json({
      success: true,
      data: {
        items: uniqueItems,
        prototypes,
      }
    })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 默认阈值配置
const defaultThresholds: ThresholdConfig = migrateThresholdConfig({
  cpu: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
  mem: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
  disk: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
  temp: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
})

// 获取阈值配置
router.get('/thresholds', (req: Request, res: Response) => {
  try {
    const row = db.prepare(`
      SELECT config_value
      FROM host_config
      WHERE config_type = 'thresholds'
      ORDER BY updated_at DESC
      LIMIT 1
    `).get() as HostConfigRow | undefined

    if (row && row.config_value) {
      const data = JSON.parse(row.config_value)
      res.json({ success: true, data: migrateThresholdConfig(data) })
    } else {
      res.json({ success: true, data: defaultThresholds })
    }
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 保存阈值配置
router.post('/thresholds', (req: Request, res: Response) => {
  try {
    const config = req.body as Record<string, unknown>
    const globalConfig = config.global as Record<string, unknown> | undefined
    if (!config || !globalConfig || !Array.isArray(globalConfig.cpu) || !Array.isArray(globalConfig.mem) || !Array.isArray(globalConfig.disk) || !Array.isArray(globalConfig.temp)) {
      return res.status(400).json({ success: false, error: '阈值配置格式不正确' })
    }

    db.prepare(`DELETE FROM host_config WHERE config_type = 'thresholds'`).run()
    db.prepare(`
      INSERT INTO host_config (id, config_type, config_key, config_value, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `).run(crypto.randomUUID(), 'thresholds', 'default', JSON.stringify(config))

    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 获取主机构件配置列表
router.get('/widgets', (req: Request, res: Response) => {
  try {
    const rows = db.prepare(`
      SELECT id, name, config, created_at, updated_at
      FROM host_widget_configs
      ORDER BY created_at DESC
    `).all() as HostWidgetConfigRow[]

    const configs = rows.map(row => ({
      id: row.id,
      name: row.name,
      ...JSON.parse(row.config),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }))

    res.json({ success: true, data: configs })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 获取单个主机构件配置
router.get('/widgets/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const row = db.prepare(`
      SELECT id, name, config, created_at, updated_at
      FROM host_widget_configs
      WHERE id = ?
    `).get(id) as HostWidgetConfigRow | undefined

    if (!row) {
      return res.status(404).json({ success: false, error: '配置不存在' })
    }

    const config = {
      id: row.id,
      name: row.name,
      ...JSON.parse(row.config),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }

    res.json({ success: true, data: config })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 创建主机构件配置
router.post('/widgets', (req: Request, res: Response) => {
  try {
    const { name, ...configData } = req.body as Record<string, unknown>
    
    if (!name) {
      return res.status(400).json({ success: false, error: '配置名称不能为空' })
    }

    const id = crypto.randomUUID()
    const config = JSON.stringify(configData)

    db.prepare(`
      INSERT INTO host_widget_configs (id, name, config, created_at, updated_at)
      VALUES (?, ?, ?, datetime('now'), datetime('now'))
    `).run(id, name as string, config)

    res.json({ success: true, data: { id, name, ...configData } })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 更新主机构件配置
router.put('/widgets/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const { name, ...configData } = req.body as Record<string, unknown>

    const existing = db.prepare('SELECT id FROM host_widget_configs WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!existing) {
      return res.status(404).json({ success: false, error: '配置不存在' })
    }

    const config = JSON.stringify(configData)

    db.prepare(`
      UPDATE host_widget_configs
      SET name = ?, config = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(name as string, config, id)

    res.json({ success: true, data: { id, name, ...configData } })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 删除主机构件配置
router.delete('/widgets/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params

    const existing = db.prepare('SELECT id FROM host_widget_configs WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!existing) {
      return res.status(404).json({ success: false, error: '配置不存在' })
    }

    db.prepare('DELETE FROM host_widget_configs WHERE id = ?').run(id)

    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 获取 Zabbix 可视化大屏配置
router.get('/zabbix-screen', (req: Request, res: Response) => {
  try {
    const row = db.prepare(`
      SELECT config_value
      FROM host_config
      WHERE config_type = 'zabbix_screen'
      ORDER BY updated_at DESC
      LIMIT 1
    `).get() as HostConfigRow | undefined

    if (row && row.config_value) {
      res.json({ success: true, data: JSON.parse(row.config_value) })
    } else {
      res.json({ success: true, data: null })
    }
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 保存 Zabbix 可视化大屏配置
router.post('/zabbix-screen', (req: Request, res: Response) => {
  try {
    const config = req.body as Record<string, unknown>
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: '配置格式不正确' })
    }

    db.prepare(`DELETE FROM host_config WHERE config_type = 'zabbix_screen'`).run()
    db.prepare(`
      INSERT INTO host_config (id, config_type, config_key, config_value, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `).run(crypto.randomUUID(), 'zabbix_screen', 'default', JSON.stringify(config))

    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 获取所有主机配置
router.get('/all-hosts', (req: Request, res: Response) => {
  try {
    const row = db.prepare(`
      SELECT config_value
      FROM host_config
      WHERE config_type = 'all_hosts'
      ORDER BY updated_at DESC
      LIMIT 1
    `).get() as HostConfigRow | undefined

    if (row && row.config_value) {
      res.json({ success: true, data: JSON.parse(row.config_value) })
    } else {
      res.json({ success: true, data: null })
    }
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 保存所有主机配置
router.post('/all-hosts', (req: Request, res: Response) => {
  try {
    const config = req.body as Record<string, unknown>
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: '配置格式不正确' })
    }

    db.prepare(`DELETE FROM host_config WHERE config_type = 'all_hosts'`).run()
    db.prepare(`
      INSERT INTO host_config (id, config_type, config_key, config_value, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `).run(crypto.randomUUID(), 'all_hosts', 'default', JSON.stringify(config))

    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

export default router

// 获取模板指标配置
router.get('/template-metrics', (req: Request, res: Response) => {
  try {
    const rows = db.prepare(`
      SELECT id, config_type, config_key, config_value
      FROM host_config
      WHERE config_type = 'template_metrics'
      ORDER BY id
    `).all() as HostConfigRow[]

    const configs: Record<string, unknown>[] = []
    for (const row of rows) {
      try {
        const data = JSON.parse(row.config_value) as Record<string, unknown>
        configs.push({
          templateId: data.templateId,
          templateName: data.templateName,
          selectedItems: Array.isArray(data.selectedItems) ? data.selectedItems : []
        })
      } catch {
        // no-op
      }
    }

    res.json({ success: true, data: configs })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// 保存模板指标配置
router.post('/template-metrics', (req: Request, res: Response) => {
  try {
    const configs = req.body as TemplateMetricPayload[]

    // 清除旧配置
    db.prepare(`DELETE FROM host_config WHERE config_type = 'template_metrics'`).run()

    // 插入新配置
    const insert = db.prepare(`
      INSERT INTO host_config (id, config_type, config_key, config_value, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
    `)

    for (const config of configs || []) {
      insert.run(
        crypto.randomUUID(),
        'template_metrics',
        config.templateId,
        JSON.stringify({
          templateId: config.templateId,
          templateName: config.templateName,
          selectedItems: Array.isArray(config.selectedItems) ? config.selectedItems : []
        })
      )
    }

    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})
