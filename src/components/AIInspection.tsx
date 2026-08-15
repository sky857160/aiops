import { useState, useEffect, useRef } from 'react'
import { Search, Plus, Edit2, Trash2, FileDown, Play, RefreshCw, X, ChevronDown, Check } from 'lucide-react'

function getErrorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

interface InspectionTask {
  id: string
  name: string
  groupIds: string[]
  statusFilter: 'any' | 'enabled' | 'disabled'
  timeRange: 'current' | '1d' | '7d' | '30d'
  scheduleType: 'manual' | 'daily' | 'weekly' | 'monthly'
  scheduleTime?: string
  scheduleDay?: number
  createdAt: string
  status: 'pending' | 'running' | 'completed'
  enabled: boolean
  lastRunAt?: string  // 上次执行时间
}

interface HostGroup {
  groupid: string
  name: string
}

export default function AIInspection() {
  const [tasks, setTasks] = useState<InspectionTask[]>([])
  const [groups, setGroups] = useState<HostGroup[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editTask, setEditTask] = useState<InspectionTask | null>(null)
  const [loading, setLoading] = useState(false)

  // Form state
  const [formName, setFormName] = useState('')
  const [formGroupIds, setFormGroupIds] = useState<string[]>([])
  const [formStatusFilter, setFormStatusFilter] = useState<'any' | 'enabled' | 'disabled'>('any')
  const [formTimeRange, setFormTimeRange] = useState<'current' | '1d' | '7d' | '30d'>('current')
  const [formScheduleType, setFormScheduleType] = useState<'manual' | 'daily' | 'weekly' | 'monthly'>('manual')
  const [formScheduleTime, setFormScheduleTime] = useState('09:00')
  const [formScheduleDay, setFormScheduleDay] = useState(1)
  const [groupDropdownOpen, setGroupDropdownOpen] = useState(false)
  const [groupSearch, setGroupSearch] = useState('')
  const groupDropdownRef = useRef<HTMLDivElement>(null)

  // Fetch groups
  useEffect(() => {
    fetch('/api/hosts/groups').then(r => r.json()).then(d => {
      if (d.success) setGroups(d.data || [])
    }).catch(() => {})
    fetchTasks()
  }, [])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const fetchTasks = () => {
    setLoading(true)
    fetch('/api/inspections')
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setTasks(d.data || [])
        } else {
          console.error('获取任务失败:', d.error)
        }
      })
      .catch(e => console.error('获取任务失败:', e))
      .finally(() => setLoading(false))
  }

  const resetForm = () => {
    setFormName('')
    setFormGroupIds([])
    setFormStatusFilter('any')
    setFormTimeRange('current')
    setFormScheduleType('manual')
    setFormScheduleTime('09:00')
    setFormScheduleDay(1)
    setGroupDropdownOpen(false)
    setGroupSearch('')
    setEditTask(null)
  }

  // Toggle group selection
  const toggleGroup = (groupid: string) => {
    setFormGroupIds(prev =>
      prev.includes(groupid)
        ? prev.filter(id => id !== groupid)
        : [...prev, groupid]
    )
  }

  // Filter groups by search
  const filteredGroups = groups.filter(g =>
    g.name.toLowerCase().includes(groupSearch.toLowerCase())
  )

  const handleOpenModal = (task?: InspectionTask) => {
    if (task) {
      setEditTask(task)
      setFormName(task.name)
      setFormGroupIds(task.groupIds)
      setFormStatusFilter(task.statusFilter)
      setFormTimeRange(task.timeRange)
      setFormScheduleType(task.scheduleType)
      setFormScheduleTime(task.scheduleTime || '09:00')
      setFormScheduleDay(task.scheduleDay || 1)
    } else {
      resetForm()
    }
    setModalOpen(true)
  }

  const handleSubmit = async () => {
    if (!formName.trim()) {
      alert('请输入任务名称')
      return
    }
    const taskData = {
      name: formName,
      groupIds: formGroupIds,
      statusFilter: formStatusFilter,
      timeRange: formTimeRange,
      scheduleType: formScheduleType,
      scheduleTime: formScheduleTime,
      scheduleDay: formScheduleDay,
      enabled: editTask?.enabled ?? true
    }

    try {
      const url = editTask ? `/api/inspections/${editTask.id}` : '/api/inspections'
      const method = editTask ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(taskData)
      })
      const d = await res.json()
      if (d.success) {
        fetchTasks()
        setModalOpen(false)
        resetForm()
      } else {
        alert('保存失败: ' + d.error)
      }
    } catch (e: unknown) {
      alert('保存失败: ' + getErrorMessage(e))
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('确定删除此巡检任务？')) return
    try {
      const res = await fetch(`/api/inspections/${id}`, { method: 'DELETE' })
      const d = await res.json()
      if (d.success) {
        fetchTasks()
      } else {
        alert('删除失败: ' + d.error)
      }
    } catch (e: unknown) {
      alert('删除失败: ' + getErrorMessage(e))
    }
  }

  const handleToggleEnabled = async (id: string) => {
    try {
      const res = await fetch(`/api/inspections/${id}/toggle`, { method: 'POST' })
      const d = await res.json()
      if (d.success) {
        fetchTasks()
      } else {
        alert('切换状态失败: ' + d.error)
      }
    } catch (e: unknown) {
      alert('切换状态失败: ' + getErrorMessage(e))
    }
  }

  const handleRun = async (id: string) => {
    try {
      const res = await fetch(`/api/inspections/${id}/run`, { method: 'POST' })
      const d = await res.json()
      if (d.success) {
        fetchTasks()
        // 轮询任务状态，直到执行完成（最多 120 秒）
        const interval = setInterval(async () => {
          try {
            const taskRes = await fetch(`/api/inspections/${id}`)
            const taskData = await taskRes.json()
            if (taskData.success && taskData.data?.status !== 'running') {
              clearInterval(interval)
              fetchTasks()
            }
          } catch { /* ignore polling errors */ }
        }, 2000)
        setTimeout(() => clearInterval(interval), 120000)
      } else {
        alert('执行失败: ' + d.error)
      }
    } catch (e: unknown) {
      alert('执行失败: ' + getErrorMessage(e))
    }
  }

  const handleExport = (task: InspectionTask, format: 'html' | 'docx') => {
    const url = `/api/inspections/${task.id}/export?download=true&format=${format}`
    const link = document.createElement('a')
    link.href = url
    link.download = `${task.name} 巡检报告.${format}`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const getTimeRangeLabel = (r: string) => {
    switch (r) {
      case 'current': return '当前时间'
      case '1d': return '1天'
      case '7d': return '7天'
      case '30d': return '30天'
      default: return r
    }
  }

  const getScheduleLabel = (task: InspectionTask) => {
    switch (task.scheduleType) {
      case 'manual': return '手动执行'
      case 'daily': return `每天 ${task.scheduleTime}`
      case 'weekly': return `每周${['日', '一', '二', '三', '四', '五', '六'][task.scheduleDay || 0]} ${task.scheduleTime}`
      case 'monthly': return `每月${task.scheduleDay}号 ${task.scheduleTime}`
      default: return task.scheduleType
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'running': return <span className="px-2 py-0.5 rounded text-[10px] bg-[var(--accent-color)]/20 text-[var(--accent-color)]">执行中</span>
      case 'completed': return <span className="px-2 py-0.5 rounded text-[10px] bg-[#00ff88]/20 text-[#00ff88]">已完成</span>
      default: return <span className="px-2 py-0.5 rounded text-[10px] bg-[var(--text-muted)]/20 text-[var(--text-muted)]">待执行</span>
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Search size={20} className="text-[#00ff88]" />
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">巡检</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-gradient-to-r from-[#00ff88] to-[var(--accent-color)] text-[var(--text-primary)] hover:opacity-90"
            >
              <Plus size={12} />
              新建巡检任务
            </button>
            <button
              onClick={fetchTasks}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)]/30"
            >
              <RefreshCw size={12} />
              刷新
            </button>
          </div>
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-1 ml-8">创建巡检任务，自动分析Zabbix监控数据</p>
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {loading ? (
          <div className="text-center py-12 text-xs text-[var(--text-muted)]">加载中...</div>
        ) : tasks.length === 0 ? (
          <div className="text-center py-12 text-xs text-[var(--text-muted)]">暂无巡检任务，点击上方按钮新建</div>
        ) : (
          <table className="w-full">
            <thead className="sticky top-0 bg-[var(--bg-card)]">
              <tr className="border-b border-[var(--table-border)]">
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">任务名称</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">时间范围</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">执行时间</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">创建时间</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">状态</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">上次执行</th>
                <th className="text-left px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">操作</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map(task => (
                <tr key={task.id} className="border-b border-[var(--table-border)] hover:bg-[var(--bg-card)]">
                  <td className="px-3 py-2.5 text-sm text-[var(--text-primary)]">{task.name}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-secondary)]">{getTimeRangeLabel(task.timeRange)}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-secondary)]">{getScheduleLabel(task)}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-secondary)]">{task.createdAt}</td>
                  <td className="px-3 py-2.5">{getStatusBadge(task.status)}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-secondary)]">{task.lastRunAt || '-'}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleRun(task.id)}
                        disabled={task.status === 'running'}
                        className="p-1 rounded text-[#00ff88] hover:bg-[#00ff88]/10 disabled:text-[var(--text-muted)]"
                        title="执行"
                      >
                        <Play size={12} />
                      </button>
                      <button
                        onClick={() => handleOpenModal(task)}
                        className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10"
                        title="编辑"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        onClick={() => handleToggleEnabled(task.id)}
                        className={`w-8 h-4 rounded-full transition-colors ${task.enabled ? 'bg-[#00ff88]' : 'bg-[var(--bg-active)]'}`}
                        title={task.enabled ? '已启用' : '已停用'}
                      >
                        <div className={`w-3 h-3 rounded-full bg-white transition-transform ${task.enabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
                      </button>
                      <button
                        onClick={() => handleDelete(task.id)}
                        className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-danger)] hover:bg-[var(--text-danger)]/10"
                        title="删除"
                      >
                        <Trash2 size={12} />
                      </button>
                      <div className="relative group">
                        <button className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10" title="导出报告">
                          <FileDown size={12} />
                        </button>
                        <div className="absolute right-0 top-full mt-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
                          <button onClick={() => handleExport(task, 'html')} className="block w-full px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)]">导出 HTML</button>
                          <button onClick={() => handleExport(task, 'docx')} className="block w-full px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)]">导出 Word</button>
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-[var(--bg-secondary)] rounded-lg border border-[var(--border-color)] w-[500px] max-h-[90vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
              <span className="text-sm font-semibold text-[var(--text-primary)]">{editTask ? '编辑巡检任务' : '新建巡检任务'}</span>
              <button onClick={() => setModalOpen(false)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                <X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-auto" style={{ maxHeight: 'calc(90vh - 120px)' }}>
              {/* Name */}
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">任务名称 *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                  placeholder="输入任务名称"
                />
              </div>

              {/* Host Groups */}
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">主机组（不选则默认全部）</label>
                <div className="relative" ref={groupDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setGroupDropdownOpen(!groupDropdownOpen)}
                    className="w-full flex items-center justify-between bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                  >
                    <span className="truncate">
                      {formGroupIds.length === 0
                        ? '全部主机组'
                        : formGroupIds.length === 1
                          ? groups.find(g => g.groupid === formGroupIds[0])?.name
                          : `已选择 ${formGroupIds.length} 个主机组`}
                    </span>
                    <ChevronDown size={14} className={`transition-transform ${groupDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {groupDropdownOpen && (
                    <div className="absolute z-20 w-full mt-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded shadow-lg max-h-48 overflow-auto">
                      <div className="sticky top-0 bg-[var(--bg-card)] p-2 border-b border-[var(--border-color)]">
                        <input
                          type="text"
                          value={groupSearch}
                          onChange={e => setGroupSearch(e.target.value)}
                          placeholder="搜索主机组..."
                          className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)]"
                        />
                      </div>
                      {filteredGroups.length === 0 ? (
                        <div className="p-2 text-xs text-[var(--text-muted)]">无匹配结果</div>
                      ) : (
                        filteredGroups.map(g => (
                          <div
                            key={g.groupid}
                            onClick={() => toggleGroup(g.groupid)}
                            className={`flex items-center gap-2 px-3 py-1.5 cursor-pointer hover:bg-[var(--bg-hover)] ${formGroupIds.includes(g.groupid) ? 'bg-[#00ff88]/10' : ''}`}
                          >
                            <div className={`w-4 h-4 rounded border flex items-center justify-center ${formGroupIds.includes(g.groupid) ? 'border-[#00ff88] bg-[#00ff88]' : 'border-[var(--border-color)]'}`}>
                              {formGroupIds.includes(g.groupid) && <Check size={10} className="text-[var(--text-primary)]" />}
                            </div>
                            <span className="text-xs text-[var(--text-primary)]">{g.name}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Status Filter */}
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">主机状态</label>
                <select
                  value={formStatusFilter}
                  onChange={e => setFormStatusFilter(e.target.value as 'any' | 'enabled' | 'disabled')}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="any">任何</option>
                  <option value="enabled">已启用</option>
                  <option value="disabled">已停用</option>
                </select>
              </div>

              {/* Time Range */}
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">时间范围</label>
                <select
                  value={formTimeRange}
                  onChange={e => setFormTimeRange(e.target.value as 'current' | '1d' | '7d' | '30d')}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="current">当前时间</option>
                  <option value="1d">1天</option>
                  <option value="7d">7天</option>
                  <option value="30d">30天</option>
                </select>
              </div>

              {/* Schedule */}
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">执行时间</label>
                <select
                  value={formScheduleType}
                  onChange={e => setFormScheduleType(e.target.value as 'manual' | 'daily' | 'weekly' | 'monthly')}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="manual">手动执行</option>
                  <option value="daily">每天定时</option>
                  <option value="weekly">每周定时</option>
                  <option value="monthly">每月定时</option>
                </select>
              </div>

              {/* Schedule Details */}
              {formScheduleType !== 'manual' && (
                <div className="flex items-center gap-2">
                  {formScheduleType === 'weekly' && (
                    <select
                      value={formScheduleDay}
                      onChange={e => setFormScheduleDay(Number(e.target.value))}
                      className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    >
                      <option value={0}>周日</option>
                      <option value={1}>周一</option>
                      <option value={2}>周二</option>
                      <option value={3}>周三</option>
                      <option value={4}>周四</option>
                      <option value={5}>周五</option>
                      <option value={6}>周六</option>
                    </select>
                  )}
                  {formScheduleType === 'monthly' && (
                    <select
                      value={formScheduleDay}
                      onChange={e => setFormScheduleDay(Number(e.target.value))}
                      className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    >
                      {Array.from({ length: 28 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>{i + 1}号</option>
                      ))}
                    </select>
                  )}
                  <input
                    type="time"
                    value={formScheduleTime}
                    onChange={e => setFormScheduleTime(e.target.value)}
                    className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-3 py-1.5 text-sm text-[var(--text-primary)]"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border-color)]">
              <button
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                取消
              </button>
              <button
                onClick={handleSubmit}
                className="px-3 py-1.5 rounded bg-gradient-to-r from-[#00ff88] to-[var(--accent-color)] text-xs font-semibold text-[var(--text-primary)]"
              >
                {editTask ? '保存' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}