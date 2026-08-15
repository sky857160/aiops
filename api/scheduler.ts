import * as inspectionService from './services/inspectionService.js'
import * as reportService from './services/reportService.js'

let schedulerInterval: NodeJS.Timeout | null = null

/**
 * 检查任务是否应该在当前时间执行
 */
function shouldRunNow(task: inspectionService.InspectionTask): boolean {
  const now = new Date()
  const currentHour = now.getHours()
  const currentMinute = now.getMinutes()
  const currentDayOfWeek = now.getDay() // 0-6, 0是周日
  const currentDayOfMonth = now.getDate() // 1-31

  // 解析任务设定的执行时间
  const [taskHour, taskMinute] = (task.scheduleTime || '00:00').split(':').map(Number)

  // 检查分钟是否匹配（允许1分钟误差）
  const timeMatches = currentHour === taskHour && Math.abs(currentMinute - taskMinute) <= 1

  if (!timeMatches) return false

  switch (task.scheduleType) {
    case 'daily':
      // 每天执行，只要时间匹配即可
      return true
    case 'weekly':
      // 每周特定日期执行
      return currentDayOfWeek === (task.scheduleDay || 0)
    case 'monthly':
      // 每月特定日期执行
      return currentDayOfMonth === (task.scheduleDay || 1)
    default:
      return false
  }
}

/**
 * 执行单个巡检任务
 */
async function executeTask(task: inspectionService.InspectionTask) {
  console.log(`[Scheduler] 开始执行巡检任务: ${task.name} (${task.id})`)

  // 标记为运行中
  inspectionService.startRun(task.id)

  try {
    // 生成巡检报告
    console.log(`[Scheduler] 开始生成巡检报告: ${task.name}`)
    const reportData = await reportService.generateReport(task)
    console.log(`[Scheduler] 巡检报告生成完成: ${task.name}, 模板数: ${reportData.templateReports.length}, 主机数: ${reportData.hostStats.total}`)

    // 保存报告数据，供后续导出直接使用
    inspectionService.updateTask(task.id, { reportData })

    // 标记完成
    inspectionService.finishRun(task.id)
    console.log(`[Scheduler] 任务执行完成: ${task.name}`)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[Scheduler] 任务执行失败: ${task.name}`, message)
    // 失败时也标记为完成，但记录错误
    inspectionService.finishRun(task.id)
  }
}

/**
 * 调度器主循环
 */
function runScheduler() {
  const tasks = inspectionService.getScheduledTasks()

  if (tasks.length === 0) return

  for (const task of tasks) {
    // 只执行状态为 pending 或 completed 的任务（避免重复执行正在运行的任务）
    if (task.status === 'running') continue

    if (shouldRunNow(task)) {
      // 异步执行，不阻塞调度器
      executeTask(task).catch(err => {
        console.error('[Scheduler] 执行任务异常:', err)
      })
    }
  }
}

/**
 * 启动调度器
 */
export function startScheduler() {
  if (schedulerInterval) {
    console.log('[Scheduler] 调度器已运行')
    return
  }

  // 每分钟检查一次
  schedulerInterval = setInterval(runScheduler, 60000)

  // 立即执行一次检查
  runScheduler()

  console.log('[Scheduler] 调度器已启动，每分钟检查定时任务')
}

/**
 * 停止调度器
 */
export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval)
    schedulerInterval = null
    console.log('[Scheduler] 调度器已停止')
  }
}

// 导出调度器状态查询
export function isSchedulerRunning(): boolean {
  return schedulerInterval !== null
}