import { Router, type Request, type Response } from 'express'
import * as datasourceService from '../services/datasourceService.js'
import * as zabbixService from '../services/zabbixService.js'

const router = Router()

router.get('/', async (req: Request, res: Response): Promise<void> => {
  const sources = datasourceService.getAll()
  res.json({ success: true, data: sources })
})

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const { name, apiUrl, token } = req.body
  if (!name || !apiUrl || !token) {
    res.status(400).json({ success: false, message: '请填写完整信息' })
    return
  }
  const ds = datasourceService.create(name, apiUrl, token)
  res.json({ success: true, data: ds })
})

router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params
  const result = datasourceService.remove(id)
  if (result) {
    res.json({ success: true })
  } else {
    res.status(404).json({ success: false, message: '数据源不存在' })
  }
})

router.put('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params
  const { name, apiUrl, token } = req.body
  if (!name || !apiUrl || !token) {
    res.status(400).json({ success: false, message: '请填写完整信息' })
    return
  }
  const ds = datasourceService.update(id, name, apiUrl, token)
  if (ds) {
    res.json({ success: true, data: ds })
  } else {
    res.status(404).json({ success: false, message: '数据源不存在' })
  }
})

router.post('/_test', async (req: Request, res: Response): Promise<void> => {
  const { apiUrl, token } = req.body
  if (!apiUrl || !token) {
    res.status(400).json({ success: false, message: '请填写API URL和Token' })
    return
  }
  const result = await datasourceService.testConnection(apiUrl, token)
  res.json(result)
})

router.post('/:id/test', async (req: Request, res: Response): Promise<void> => {
  const sources = datasourceService.getAll()
  const ds = sources.find(s => s.id === req.params.id)
  if (!ds) {
    res.status(404).json({ success: false, message: '数据源不存在' })
    return
  }
  const result = await datasourceService.testConnection(ds.apiUrl, ds.token)
  res.json(result)
})

// Debug: directly call Zabbix API and return raw response
router.post('/_debug', async (req: Request, res: Response): Promise<void> => {
  const { method, params } = req.body
  const result = await zabbixService.zabbixCall(method || 'host.get', params || {})
  res.json(result)
})

export default router