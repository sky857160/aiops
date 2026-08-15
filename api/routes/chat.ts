import { Router, type Request, type Response } from 'express'
import * as chatService from '../services/chatService.js'
import path from 'path'
import fs from 'fs'

const router = Router()

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const { message, history, modelId } = req.body
  if (!message) {
    res.status(400).json({ success: false, message: '消息不能为空' })
    return
  }
  const result = await chatService.chat(message, history || [], modelId)
  res.json({ success: true, reply: result.reply, suggestions: result.suggestions || [] })
})

router.post('/stream', async (req: Request, res: Response): Promise<void> => {
  const { message, history, modelId } = req.body
  if (!message) {
    res.status(400).json({ success: false, message: '消息不能为空' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  let aborted = false
  res.on('close', () => {
    if (!res.writableEnded) aborted = true
  })

  const send = (event: chatService.ChatStreamEvent) => {
    if (aborted) return
    res.write(`event: ${event.type}\n`)
    res.write(`data: ${JSON.stringify(event)}\n\n`)
  }

  try {
    await chatService.chatStream(
      message,
      history || [],
      modelId || null,
      send,
      () => aborted
    )
  } catch (err: unknown) {
    send({ type: 'error', message: err instanceof Error ? err.message : '处理请求时出错' })
  } finally {
    res.end()
  }
})

// 下载 AI 对话生成的临时报告
router.get('/reports/:filename', (req: Request, res: Response): void => {
  const { filename } = req.params
  // 只允许 docx/pdf 扩展名，防止目录遍历
  if (!filename.match(/^[a-f0-9-]+\.(docx|pdf)$/i)) {
    res.status(400).json({ success: false, message: '非法文件名' })
    return
  }
  const filePath = path.join(process.cwd(), 'data', 'chat-reports', filename)
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ success: false, message: '报告文件不存在' })
    return
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  fs.createReadStream(filePath).pipe(res)
})

export default router
