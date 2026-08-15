import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'

const router = Router()

function parseStringArray(q: unknown): string[] {
  if (!q) return []
  if (Array.isArray(q)) return q.filter((v): v is string => typeof v === 'string')
  if (typeof q === 'string') return q.split(',').map(s => s.trim()).filter(Boolean)
  return []
}

// GET /api/resources/groups - 所有主机组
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

// GET /api/resources - 资源列表（带分页）
router.get('/', async (req: Request, res: Response) => {
  try {
    const search = (req.query.search as string) || ''
    const interfaceText = (req.query.interface as string) || ''
    const groupIds = parseStringArray(req.query.groupIds)
    const severities = parseStringArray(req.query.severities)
    const status = (req.query.status as 'any' | 'enabled' | 'disabled') || 'any'
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1)
    const pageSize = Math.max(1, parseInt(req.query.pageSize as string, 10) || 50)

    const result = await zabbixService.getResources({
      search: search.trim(),
      interface: interfaceText.trim(),
      groupIds,
      severities,
      status,
      page,
      pageSize,
    })

    if (result.success) {
      res.json({ success: true, data: result.data.data, pagination: result.data.pagination })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

export default router
