import express, { type Request, type Response } from 'express'
import crypto from 'crypto'
import db from '../db.js'
import { invalidateMetricConfigCache } from '../services/hostConfigService.js'

const router = express.Router()

export interface MetricConfig {
  id: string
  name: string
  metric_type: string
  match_keys: string[]
  exclude_keys: string[]
  description: string
  sort_order: number
  created_at?: string
  updated_at?: string
}

interface MetricConfigRow {
  id: string
  name: string
  metric_type: string
  match_keys: string
  exclude_keys: string
  description: string
  sort_order: number
  created_at: string
  updated_at: string
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string')
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string')
    } catch {
      return value ? [value] : []
    }
  }
  return []
}

function rowToConfig(row: MetricConfigRow): MetricConfig {
  return {
    id: row.id,
    name: row.name,
    metric_type: row.metric_type,
    match_keys: parseJsonArray(row.match_keys),
    exclude_keys: parseJsonArray(row.exclude_keys),
    description: row.description || '',
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function validateMetricConfig(body: Record<string, unknown>): { data: Omit<MetricConfig, 'id' | 'created_at' | 'updated_at'>; error?: undefined } | { data?: undefined; error: string } {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) return { error: '指标名称不能为空' }

  const metricType = typeof body.metric_type === 'string' ? body.metric_type.trim() : ''
  if (!metricType) return { error: '指标类型不能为空' }

  const matchKeys = parseJsonArray(body.match_keys)
  if (matchKeys.length === 0) return { error: '至少需要一个匹配键值' }

  return {
    data: {
      name,
      metric_type: metricType,
      match_keys: matchKeys,
      exclude_keys: parseJsonArray(body.exclude_keys),
      description: typeof body.description === 'string' ? body.description.trim() : '',
      sort_order: typeof body.sort_order === 'number' ? body.sort_order : 0,
    },
  }
}

// GET /api/metric-config - 分页查询指标配置
router.get('/', (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1)
    const pageSize = Math.max(1, parseInt(req.query.pageSize as string, 10) || 50)
    const metricType = typeof req.query.metric_type === 'string' ? req.query.metric_type.trim() : ''
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : ''

    const conditions: string[] = []
    const params: (string | number)[] = []

    if (metricType) {
      conditions.push('metric_type = ?')
      params.push(metricType)
    }
    if (search) {
      conditions.push('(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(metric_type) LIKE ?)')
      params.push(`%${search}%`, `%${search}%`, `%${search}%`)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

    const countRow = db.prepare(`SELECT COUNT(*) as total FROM metric_config ${whereClause}`).get(...params) as { total: number }
    const total = countRow.total

    const offset = (page - 1) * pageSize
    const rows = db.prepare(`
      SELECT id, name, metric_type, match_keys, exclude_keys, description, sort_order, created_at, updated_at
      FROM metric_config
      ${whereClause}
      ORDER BY sort_order ASC, created_at ASC
      LIMIT ? OFFSET ?
    `).all(...params, pageSize, offset) as MetricConfigRow[]

    res.json({
      success: true,
      data: (rows || []).map(rowToConfig),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// GET /api/metric-config/types - 获取所有指标类型
router.get('/types', (_req: Request, res: Response) => {
  try {
    const rows = db.prepare(`SELECT DISTINCT metric_type FROM metric_config ORDER BY metric_type`).all() as Array<{ metric_type: string }>
    res.json({ success: true, data: rows.map(r => r.metric_type) })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// GET /api/metric-config/:id - 获取单个指标配置
router.get('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const row = db.prepare(`
      SELECT id, name, metric_type, match_keys, exclude_keys, description, sort_order, created_at, updated_at
      FROM metric_config
      WHERE id = ?
    `).get(id) as MetricConfigRow | undefined

    if (!row) {
      return res.status(404).json({ success: false, error: '指标配置不存在' })
    }

    res.json({ success: true, data: rowToConfig(row) })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// POST /api/metric-config - 创建指标配置
router.post('/', (req: Request, res: Response) => {
  try {
    const validation = validateMetricConfig(req.body as Record<string, unknown>)
    if (validation.error) {
      return res.status(400).json({ success: false, error: validation.error })
    }

    const id = crypto.randomUUID()
    const data = validation.data
    db.prepare(`
      INSERT INTO metric_config (id, name, metric_type, match_keys, exclude_keys, description, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(
      id,
      data.name,
      data.metric_type,
      JSON.stringify(data.match_keys),
      JSON.stringify(data.exclude_keys),
      data.description,
      data.sort_order,
    )
    invalidateMetricConfigCache()

    const row = db.prepare(`
      SELECT id, name, metric_type, match_keys, exclude_keys, description, sort_order, created_at, updated_at
      FROM metric_config
      WHERE id = ?
    `).get(id) as MetricConfigRow

    res.json({ success: true, data: rowToConfig(row) })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// PUT /api/metric-config/:id - 更新指标配置
router.put('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const existing = db.prepare('SELECT id FROM metric_config WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!existing) {
      return res.status(404).json({ success: false, error: '指标配置不存在' })
    }

    const validation = validateMetricConfig(req.body as Record<string, unknown>)
    if (validation.error) {
      return res.status(400).json({ success: false, error: validation.error })
    }

    const data = validation.data
    db.prepare(`
      UPDATE metric_config
      SET name = ?, metric_type = ?, match_keys = ?, exclude_keys = ?, description = ?, sort_order = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      data.name,
      data.metric_type,
      JSON.stringify(data.match_keys),
      JSON.stringify(data.exclude_keys),
      data.description,
      data.sort_order,
      id,
    )
    invalidateMetricConfigCache()

    const row = db.prepare(`
      SELECT id, name, metric_type, match_keys, exclude_keys, description, sort_order, created_at, updated_at
      FROM metric_config
      WHERE id = ?
    `).get(id) as MetricConfigRow

    res.json({ success: true, data: rowToConfig(row) })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

// DELETE /api/metric-config/:id - 删除指标配置
router.delete('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const existing = db.prepare('SELECT id FROM metric_config WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!existing) {
      return res.status(404).json({ success: false, error: '指标配置不存在' })
    }

    db.prepare('DELETE FROM metric_config WHERE id = ?').run(id)
    invalidateMetricConfigCache()
    res.json({ success: true })
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: getErrorMessage(error) })
  }
})

export default router
