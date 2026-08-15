import db from '../db.js'
import crypto from 'crypto'
import * as reportService from './reportService.js'
import type { ReportData } from './reportService.js'

export interface InspectionTask {
  id: string
  name: string
  groupIds: string[]
  statusFilter: 'any' | 'enabled' | 'disabled'
  timeRange: 'current' | '1d' | '7d' | '30d'
  aiEnabled: boolean
  aiModelId?: string
  scheduleType: 'manual' | 'daily' | 'weekly' | 'monthly'
  scheduleTime?: string
  scheduleDay?: number
  enabled: boolean
  status: 'pending' | 'running' | 'completed'
  lastRunAt?: string
  reportData?: ReportData
  createdAt: string
}

interface DbTask {
  id: string
  name: string
  group_ids: string
  status_filter: string
  time_range: string
  ai_enabled: number
  ai_model_id: string | null
  schedule_type: string
  schedule_time: string | null
  schedule_day: number | null
  enabled: number
  status: string
  last_run_at: string | null
  report_data: string | null
  created_at: string
}

function mapDbToTask(row: DbTask): InspectionTask {
  return {
    id: row.id,
    name: row.name,
    groupIds: JSON.parse(row.group_ids || '[]'),
    statusFilter: row.status_filter as InspectionTask['statusFilter'],
    timeRange: row.time_range as InspectionTask['timeRange'],
    aiEnabled: row.ai_enabled === 1,
    aiModelId: row.ai_model_id || undefined,
    scheduleType: row.schedule_type as InspectionTask['scheduleType'],
    scheduleTime: row.schedule_time || undefined,
    scheduleDay: row.schedule_day || undefined,
    enabled: row.enabled === 1,
    status: row.status as InspectionTask['status'],
    lastRunAt: row.last_run_at || undefined,
    reportData: row.report_data ? JSON.parse(row.report_data) : undefined,
    createdAt: row.created_at
  }
}

function mapTaskToDb(task: Partial<InspectionTask>): Partial<DbTask> {
  const result: Partial<DbTask> = {}
  if (task.name !== undefined) result.name = task.name
  if (task.groupIds !== undefined) result.group_ids = JSON.stringify(task.groupIds)
  if (task.statusFilter !== undefined) result.status_filter = task.statusFilter
  if (task.timeRange !== undefined) result.time_range = task.timeRange
  if (task.aiEnabled !== undefined) result.ai_enabled = task.aiEnabled ? 1 : 0
  if (task.aiModelId !== undefined) result.ai_model_id = task.aiModelId || null
  if (task.scheduleType !== undefined) result.schedule_type = task.scheduleType
  if (task.scheduleTime !== undefined) result.schedule_time = task.scheduleTime || null
  if (task.scheduleDay !== undefined) result.schedule_day = task.scheduleDay || null
  if (task.enabled !== undefined) result.enabled = task.enabled ? 1 : 0
  if (task.status !== undefined) result.status = task.status
  if (task.lastRunAt !== undefined) result.last_run_at = task.lastRunAt || null
  if (task.reportData !== undefined) result.report_data = task.reportData ? JSON.stringify(task.reportData) : null
  return result
}

// 获取所有巡检任务
export function getAllTasks(): InspectionTask[] {
  const rows = db.prepare('SELECT * FROM inspection_tasks ORDER BY created_at DESC').all() as DbTask[]
  return rows.map(mapDbToTask)
}

// 获取单个任务
export function getTaskById(id: string): InspectionTask | null {
  const row = db.prepare('SELECT * FROM inspection_tasks WHERE id = ?').get(id) as DbTask | undefined
  return row ? mapDbToTask(row) : null
}

// 格式化时间为本地格式
function formatLocalTime(date: Date = new Date()): string {
  return date.toLocaleString('zh-CN', { hour12: false })
}

// 创建任务
export function createTask(data: Omit<InspectionTask, 'id' | 'createdAt' | 'status' | 'lastRunAt'>): InspectionTask {
  const id = crypto.randomUUID()
  const now = formatLocalTime()

  db.prepare(`
    INSERT INTO inspection_tasks (id, name, group_ids, status_filter, time_range, ai_enabled, ai_model_id, schedule_type, schedule_time, schedule_day, enabled, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    id,
    data.name,
    JSON.stringify(data.groupIds),
    data.statusFilter,
    data.timeRange,
    data.aiEnabled ? 1 : 0,
    data.aiModelId || null,
    data.scheduleType,
    data.scheduleTime || null,
    data.scheduleDay || null,
    data.enabled ? 1 : 0,
    now
  )

  return getTaskById(id)!
}

// 更新任务
export function updateTask(id: string, data: Partial<InspectionTask>): InspectionTask | null {
  const existing = getTaskById(id)
  if (!existing) return null

  const updates = mapTaskToDb(data)
  const fields = Object.keys(updates)
  if (fields.length === 0) return existing

  const sql = `UPDATE inspection_tasks SET ${fields.map(f => `${f} = ?`).join(', ')} WHERE id = ?`
  db.prepare(sql).run(...fields.map(f => updates[f as keyof DbTask]), id)

  return getTaskById(id)
}

// 删除任务
export function deleteTask(id: string): boolean {
  const result = db.prepare('DELETE FROM inspection_tasks WHERE id = ?').run(id)
  return result.changes > 0
}

// 切换启用状态
export function toggleEnabled(id: string): InspectionTask | null {
  const task = getTaskById(id)
  if (!task) return null

  return updateTask(id, { enabled: !task.enabled })
}

// 执行任务（标记为运行中）
export function startRun(id: string): InspectionTask | null {
  return updateTask(id, { status: 'running' })
}

// 完成执行
export function finishRun(id: string): InspectionTask | null {
  return updateTask(id, { status: 'completed', lastRunAt: formatLocalTime() })
}

// 同步执行巡检任务并返回报告数据（用于 AI 对话中直接调用）
export async function executeTask(id: string): Promise<ReportData> {
  const task = getTaskById(id)
  if (!task) throw new Error('巡检任务不存在')

  startRun(id)
  try {
    const reportData = await reportService.generateReport(task)
    updateTask(id, { reportData })
    finishRun(id)
    return reportData
  } catch (error: unknown) {
    finishRun(id)
    throw error
  }
}

// 获取需要定时执行的任务（enabled=1 且 schedule_type != 'manual'）
export function getScheduledTasks(): InspectionTask[] {
  const rows = db.prepare(`
    SELECT * FROM inspection_tasks
    WHERE enabled = 1 AND schedule_type != 'manual'
  `).all() as DbTask[]
  return rows.map(mapDbToTask)
}