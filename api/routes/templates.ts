import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'
import * as templatePanelService from '../services/templatePanelService.js'

const router = Router()

// GET /api/templates/groups - 获取所有模板组
router.get('/groups', async (_req: Request, res: Response) => {
  try {
    const result = await zabbixService.getTemplateGroups()
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/templates - 获取模板列表（支持名称模糊查询与模板组多选）
router.get('/', async (req: Request, res: Response) => {
  try {
    const name = (req.query.name as string) || undefined
    const groupIds = req.query.groupIds
      ? (Array.isArray(req.query.groupIds) ? req.query.groupIds as string[] : [req.query.groupIds as string])
      : undefined

    const result = await zabbixService.getTemplates({ name, groupIds })
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/templates/:templateid - 获取模板详情
router.get('/:templateid', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const result = await zabbixService.getTemplateDetail(templateid)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// PUT /api/templates/:templateid - 更新模板名称与所属模板组
router.put('/:templateid', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const { name, groupIds } = req.body || {}
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: '模板名称不能为空' })
    }
    const result = await zabbixService.updateTemplate(templateid, name.trim(), Array.isArray(groupIds) ? groupIds : [])
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/templates/:templateid/items - 获取模板监控项（用于面板配置选择模板指标）
// 返回当前模板及相关模板（同一主机关联）的监控项，并包含自动发现项
router.get('/:templateid/items', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const result = await zabbixService.getTemplateItems(templateid)
    if (result.success) {
      res.json({ success: true, data: result.data.items, relatedTemplateNames: result.data.relatedTemplateNames })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/templates/:templateid/panel-config - 获取模板面板配置
router.get('/:templateid/panel-config', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const config = templatePanelService.getConfig(templateid)
    res.json({ success: true, data: config })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// POST /api/templates/:templateid/panel-config - 保存模板面板配置
router.post('/:templateid/panel-config', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const body = req.body || {}
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ success: false, error: '配置格式错误' })
    }
    // 支持新多页格式（pages）或旧单页格式（cards/layouts）
    const isValid = Array.isArray(body.pages) || (Array.isArray(body.cards) && Array.isArray(body.layouts))
    if (!isValid) {
      return res.status(400).json({ success: false, error: '配置格式错误' })
    }
    templatePanelService.saveConfig(templateid, body as templatePanelService.TemplatePanelConfig)
    res.json({ success: true, data: templatePanelService.getConfig(templateid) })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/templates/:templateid/panel-config/export - 导出配置
router.get('/:templateid/panel-config/export', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const config = templatePanelService.getConfig(templateid)
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', `attachment; filename="panel-config-${templateid}.json"`)
    res.send(JSON.stringify(config, null, 2))
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// POST /api/templates/:templateid/panel-config/import - 导入配置
router.post('/:templateid/panel-config/import', async (req: Request, res: Response) => {
  try {
    const { templateid } = req.params
    const body = req.body || {}
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ success: false, error: '导入文件格式错误' })
    }
    const isValid = Array.isArray(body.pages) || (Array.isArray(body.cards) && Array.isArray(body.layouts))
    if (!isValid) {
      return res.status(400).json({ success: false, error: '导入文件格式错误' })
    }
    templatePanelService.saveConfig(templateid, body as templatePanelService.TemplatePanelConfig)
    res.json({ success: true, data: templatePanelService.getConfig(templateid) })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

export default router
