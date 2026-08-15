import { useState, useEffect, useRef } from 'react'
import { useUIStore } from '@/stores/uiStore'
import { Plus, Trash2, Download, Upload, Network, Edit, Zap, X } from 'lucide-react'

interface Topology {
  id: string
  name: string
  createdAt: string
}

export default function TopologyList() {
  const currentTopologyId = useUIStore((state) => state.currentTopologyId)
  const setCurrentTopologyId = useUIStore((state) => state.setCurrentTopologyId)
  const setTopologyEditMode = useUIStore((state) => state.setTopologyEditMode)
  const [topologies, setTopologies] = useState<Topology[]>([])
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [autoGenOpen, setAutoGenOpen] = useState(false)
  const [autoGenName, setAutoGenName] = useState('')
  const [autoGenLoading, setAutoGenLoading] = useState(false)
  const [autoGenError, setAutoGenError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchTopologies = async () => {
    const res = await fetch('/api/topology/topologies')
    const d = await res.json()
    if (d.success) setTopologies(d.data)
  }

  useEffect(() => {
    fetchTopologies()
  }, [])

  const handleCreate = async () => {
    if (!newName.trim()) return
    setCreating(true)
    try {
      const res = await fetch('/api/topology/topologies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() })
      })
      const d = await res.json()
      if (d.success) {
        fetchTopologies()
        setNewName('')
      } else {
        alert('创建失败：' + (d.message || '未知错误'))
      }
    } catch (err) {
      alert('创建失败：' + (err as Error).message)
    }
    setCreating(false)
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`确定删除拓扑图"${name}"？所有设备和连线都会被删除。`)) return
    await fetch(`/api/topology/topologies/${id}`, { method: 'DELETE' })
    // 如果删除的是当前正在编辑的拓扑图，清空 currentTopologyId
    if (currentTopologyId === id) setCurrentTopologyId(null)
    fetchTopologies()
  }

  const handleExport = async (id: string, name: string) => {
    try {
      const res = await fetch(`/api/topology/topologies/${id}/export`)
      const data = await res.json()
      if (data.success) {
        const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${name}.json`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      } else {
        alert('导出失败：' + (data.message || '未知错误'))
      }
    } catch (err) {
      alert('导出失败：' + (err as Error).message)
    }
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      // 导出格式: { success: true, data: { topology: { id, name, createdAt }, devices, links } }
      // 或直接: { topology: { id, name, createdAt }, devices, links }
      // 导入 API 期望: { name, devices, links }
      let importData: { name: string; devices?: unknown[]; links?: unknown[] }
      if (parsed.data) {
        importData = {
          name: parsed.data.topology?.name || '导入的拓扑图',
          devices: parsed.data.devices || [],
          links: parsed.data.links || [],
        }
      } else if (parsed.topology) {
        importData = {
          name: parsed.topology.name || '导入的拓扑图',
          devices: parsed.devices || [],
          links: parsed.links || [],
        }
      } else {
        importData = {
          name: parsed.name || '导入的拓扑图',
          devices: parsed.devices || [],
          links: parsed.links || [],
        }
      }
      const res = await fetch('/api/topology/topologies/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(importData),
      })
      const result = await res.json()
      if (result.success) {
        alert('导入成功')
        fetchTopologies()
      } else {
        alert('导入失败：' + (result.message || '未知错误'))
      }
    } catch (err) {
      alert('导入失败：' + (err as Error).message)
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleOpenAutoGen = () => {
    setAutoGenName('')
    setAutoGenError('')
    setAutoGenOpen(true)
  }

  const handleAutoGenerate = async () => {
    const name = autoGenName.trim() || `自动拓扑图 ${new Date().toLocaleString('zh-CN')}`
    setAutoGenError('')
    setAutoGenLoading(true)
    try {
      const res = await fetch('/api/topology/topologies/auto-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const d = await res.json()
      if (d.success) {
        setAutoGenLoading(false)
        setAutoGenOpen(false)
        alert(`成功生成拓扑图：${d.deviceCount} 台设备，${d.linkCount} 条连线${d.linkSource === 'lldp' ? '（基于 LLDP/CDP 邻居发现）' : '（基于设备类型推断）'}`)
        setCurrentTopologyId(d.data.id)
        setTopologyEditMode(true)
      } else {
        setAutoGenError(d.message || '生成失败')
      }
    } catch (err) {
      setAutoGenError((err as Error).message || '网络错误')
    }
    setAutoGenLoading(false)
  }

  const handleOpenTopology = (id: string) => {
    setCurrentTopologyId(id)
    setTopologyEditMode(false) // 默认进入预览模式
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 p-6">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-lg font-bold text-[var(--accent-color)] mb-2">拓扑图管理</h2>
        <p className="text-xs text-[var(--text-muted)]">创建、编辑、导出和导入网络拓扑图</p>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-6">
        {/* Create input */}
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="输入拓扑图名称..."
          className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-color)] text-sm text-[var(--text-secondary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-color)] focus:text-[var(--accent-color)] focus:outline-none transition-colors"
        />
        <button
          onClick={handleCreate}
          disabled={creating || !newName.trim()}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-border)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus size={16} />
          {creating ? '创建中...' : '创建'}
        </button>
        <button
          onClick={handleOpenAutoGen}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-secondary)]/10 border border-[var(--accent-border)] text-sm text-[var(--accent-secondary)] hover:bg-[var(--accent-secondary)]/20 transition-colors"
        >
          <Zap size={16} />
          自动生成
        </button>
        {/* Import button */}
        <label className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer">
          <Upload size={16} />
          导入
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
        </label>
      </div>

      {/* Topology list */}
      <div className="flex-1 overflow-y-auto">
        {topologies.length === 0 ? (
          <div className="text-center py-12 text-[var(--text-muted)]">
            <Network size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-sm">暂无拓扑图</p>
            <p className="text-xs mt-1">点击上方"创建"按钮新建拓扑图</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {topologies.map((t) => (
              <div
                key={t.id}
                className="group relative bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 hover:border-[var(--accent-color)]/50 transition-all cursor-pointer"
                onClick={() => handleOpenTopology(t.id)}
              >
                {/* Icon */}
                <div className="w-12 h-12 rounded-lg bg-[var(--accent-color)]/10 flex items-center justify-center mb-3">
                  <Network size={24} className="text-[var(--accent-color)]" />
                </div>
                {/* Name */}
                <h3 className="text-sm font-medium text-[var(--text-secondary)] group-hover:text-[var(--accent-color)] transition-colors truncate mb-1">
                  {t.name}
                </h3>
                {/* Created time */}
                <p className="text-xs text-[var(--text-muted)]">
                  {new Date(t.createdAt).toLocaleDateString('zh-CN')}
                </p>
                {/* Actions */}
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleOpenTopology(t.id) }}
                    className="w-8 h-8 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:border-[var(--accent-border)] transition-colors"
                    title="编辑"
                  >
                    <Edit size={14} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleExport(t.id, t.name) }}
                    className="w-8 h-8 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:border-[var(--accent-border)] transition-colors"
                    title="导出"
                  >
                    <Download size={14} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(t.id, t.name) }}
                    className="w-8 h-8 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-danger)] hover:border-[var(--text-danger)] transition-colors"
                    title="删除"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {autoGenOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => !autoGenLoading && setAutoGenOpen(false)}>
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[460px] shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2">
                <Zap size={18} className="text-[var(--accent-secondary)]" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">自动生成拓扑图</h3>
              </div>
              <button onClick={() => !autoGenLoading && setAutoGenOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-[var(--accent-secondary)]/5 border border-[var(--accent-secondary)]/15 text-xs text-[var(--text-secondary)] space-y-1.5">
                <p className="text-[var(--accent-secondary)] font-medium">将自动执行以下操作：</p>
                <p>1. 从 Zabbix 获取所有已监控主机</p>
                <p>2. 根据主机名智能匹配设备图标（交换机/路由器/防火墙等）</p>
                <p>3. 按网格布局自动排列设备位置</p>
                <p>4. 优先通过 LLDP/CDP 邻居发现自动连线，无数据时按设备类型推断</p>
                <p>5. 生成后可进入编辑模式手动调整、添加连线</p>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1.5">拓扑图名称（可留空使用默认名称）</label>
                <input
                  type="text"
                  value={autoGenName}
                  onChange={(e) => setAutoGenName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !autoGenLoading) handleAutoGenerate() }}
                  placeholder={`自动拓扑图 ${new Date().toLocaleString('zh-CN')}`}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)]"
                />
              </div>
              {autoGenError && <p className="text-xs text-[var(--text-danger)]">{autoGenError}</p>}
            </div>
            <div className="flex justify-end gap-3 px-5 py-4 border-t border-[var(--border-color)]">
              <button
                onClick={() => setAutoGenOpen(false)}
                disabled={autoGenLoading}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-50"
              >取消</button>
              <button
                onClick={handleAutoGenerate}
                disabled={autoGenLoading}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-secondary)] to-[var(--accent-color)] text-[var(--bg-secondary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center gap-2"
              >
                {autoGenLoading ? (
                  <>
                    <span className="w-3 h-3 border-2 border-[var(--bg-secondary)] border-t-transparent rounded-full animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <Zap size={14} />
                    开始生成
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}