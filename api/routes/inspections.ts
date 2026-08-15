import express, { type Request, type Response } from 'express'
import * as inspectionService from '../services/inspectionService.js'
import * as reportService from '../services/reportService.js'
import * as reportExportService from '../services/reportExportService.js'

const router = express.Router()

// 获取所有巡检任务
router.get('/', (req: Request, res: Response) => {
  try {
    const tasks = inspectionService.getAllTasks()
    res.json({ success: true, data: tasks })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 获取单个任务
router.get('/:id', (req: Request, res: Response) => {
  try {
    const task = inspectionService.getTaskById(req.params.id)
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }
    res.json({ success: true, data: task })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 创建任务
router.post('/', (req: Request, res: Response) => {
  try {
    const { name, groupIds, statusFilter, timeRange, aiEnabled, aiModelId, scheduleType, scheduleTime, scheduleDay, enabled } = req.body

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: '任务名称不能为空' })
    }

    const task = inspectionService.createTask({
      name,
      groupIds: groupIds || [],
      statusFilter: statusFilter || 'any',
      timeRange: timeRange || 'current',
      aiEnabled: aiEnabled || false,
      aiModelId,
      scheduleType: scheduleType || 'manual',
      scheduleTime,
      scheduleDay,
      enabled: enabled ?? true
    })

    res.json({ success: true, data: task })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 更新任务
router.put('/:id', (req: Request, res: Response) => {
  try {
    const task = inspectionService.updateTask(req.params.id, req.body)
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }
    res.json({ success: true, data: task })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 删除任务
router.delete('/:id', (req: Request, res: Response) => {
  try {
    const deleted = inspectionService.deleteTask(req.params.id)
    if (!deleted) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 切换启用状态
router.post('/:id/toggle', (req: Request, res: Response) => {
  try {
    const task = inspectionService.toggleEnabled(req.params.id)
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }
    res.json({ success: true, data: task })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 执行任务
router.post('/:id/run', async (req: Request, res: Response) => {
  try {
    const task = inspectionService.startRun(req.params.id)
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }

    // 异步执行巡检报告生成
    ;(async () => {
      try {
        console.log(`[Inspection] 开始生成巡检报告: ${task.name}`)
        const reportData = await reportService.generateReport(task)
        console.log(`[Inspection] 巡检报告生成完成: ${task.name}, 模板数: ${reportData.templateReports.length}, 主机数: ${reportData.hostStats.total}`)

        // 保存报告数据，供后续导出直接使用
        inspectionService.updateTask(task.id, { reportData })
      } catch (err) {
        console.error(`[Inspection] 巡检报告生成失败: ${task.name}`, err instanceof Error ? err.message : String(err))
      } finally {
        inspectionService.finishRun(req.params.id)
      }
    })()

    res.json({ success: true, data: task, message: '任务开始执行' })
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

// 导出报告
router.get('/:id/export', async (req: Request, res: Response) => {
  try {
    const task = inspectionService.getTaskById(req.params.id)
    if (!task) {
      return res.status(404).json({ success: false, error: '任务不存在' })
    }

    // 导出时直接使用执行巡检时保存的报告数据，不再重新拉取 Zabbix 数据
    const reportData = task.reportData
    if (!reportData) {
      return res.status(400).json({ success: false, error: '该任务尚未生成报告，请先执行巡检任务' })
    }

    // 根据format参数返回不同格式
    const format = req.query.format as string || 'html'

    if (format === 'json') {
      // 返回JSON数据（供前端预览）
      res.json({ success: true, data: reportData })
    } else if (format === 'docx') {
      const docx = await reportExportService.generateWordReport(reportData)
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      if (req.query.download === 'true') {
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(reportData.title)}.docx"`)
      }
      res.send(docx)
    } else {
      // 生成HTML报告
      const html = reportService.generateHtmlReport(reportData, reportData.thresholds)
      // 返回HTML（直接下载或显示）
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      if (req.query.download === 'true') {
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(reportData.title)}.html"`)
      }
      res.send(html)
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : String(error) })
  }
})

export default router