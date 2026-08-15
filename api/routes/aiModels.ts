import { Router, type Request, type Response } from 'express'
import * as aiModelService from '../services/aiModelService.js'

const router = Router()

router.get('/', async (req: Request, res: Response): Promise<void> => {
  const models = aiModelService.getAll()
  res.json({ success: true, data: models })
})

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const { name, provider, apiKey, apiUrl, modelName } = req.body
  if (!name || !provider || !apiKey) {
    res.status(400).json({ success: false, message: '请填写完整信息' })
    return
  }
  const validProviders = ['aliyun_bailian', 'tencent_hunyuan', 'openai_compatible']
  if (!validProviders.includes(provider)) {
    res.status(400).json({ success: false, message: '不支持的模型类型' })
    return
  }
  const model = aiModelService.create({ name, provider, apiKey, apiUrl, modelName })
  res.json({ success: true, data: model })
})

router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params
  const result = aiModelService.remove(id)
  if (result) {
    res.json({ success: true })
  } else {
    res.status(404).json({ success: false, message: 'AI模型不存在' })
  }
})

router.put('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params
  const { name, provider, apiKey, apiUrl, modelName } = req.body
  if (!name || !provider || !apiKey) {
    res.status(400).json({ success: false, message: '请填写完整信息' })
    return
  }
  const validProviders = ['aliyun_bailian', 'tencent_hunyuan', 'openai_compatible']
  if (!validProviders.includes(provider)) {
    res.status(400).json({ success: false, message: '不支持的模型类型' })
    return
  }
  const model = aiModelService.update(id, { name, provider, apiKey, apiUrl, modelName })
  if (model) {
    res.json({ success: true, data: model })
  } else {
    res.status(404).json({ success: false, message: 'AI模型不存在' })
  }
})

export default router