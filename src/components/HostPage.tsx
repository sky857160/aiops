import { useState, useEffect } from 'react'
import { Plus, Server, Trash2, Pencil } from 'lucide-react'
import HostList from './HostList'
import HostConfigModal from './HostConfigModal'
import type { HostWidgetConfig } from './hostConfigTypes'
import TopHostsView from './TopHostsView'
import { useUIStore } from '@/stores/uiStore'

interface HostConfig extends HostWidgetConfig {
  id: string
}

export default function HostPage() {
  const currentHostConfigId = useUIStore(s => s.currentHostConfigId)
  const setCurrentHostConfigId = useUIStore(s => s.setCurrentHostConfigId)

  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [editingConfig, setEditingConfig] = useState<HostConfig | null>(null)
  const [editingAllHosts, setEditingAllHosts] = useState(false)
  const [editingHostId, setEditingHostId] = useState<string | undefined>(undefined)
  const [configs, setConfigs] = useState<HostConfig[]>([])
  const [allHostsConfig, setAllHostsConfig] = useState<HostWidgetConfig | null>(null)

  // Load configs from API
  useEffect(() => {
    fetch('/api/host-config/widgets')
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setConfigs(data.data || [])
        }
      })
      .catch(err => {
        console.error('Failed to load host configs:', err)
      })

    fetch('/api/host-config/all-hosts')
      .then(r => r.json())
      .then(data => {
        if (data.success && data.data) {
          setAllHostsConfig(data.data as HostWidgetConfig)
        }
      })
      .catch(err => {
        console.error('Failed to load all hosts config:', err)
      })
  }, [])

  const openCreateModal = () => {
    setEditingConfig(null)
    setEditingAllHosts(false)
    setEditingHostId(undefined)
    setConfigModalOpen(true)
  }

  const openEditModal = (config: HostConfig, hostId?: string) => {
    setEditingConfig(config)
    setEditingAllHosts(false)
    setEditingHostId(hostId)
    setConfigModalOpen(true)
  }

  const openAllHostsEditModal = () => {
    setEditingConfig(null)
    setEditingAllHosts(true)
    setEditingHostId(undefined)
    setConfigModalOpen(true)
  }

  const closeModal = () => {
    setConfigModalOpen(false)
    setEditingConfig(null)
    setEditingAllHosts(false)
    setEditingHostId(undefined)
  }

  const handleSaveConfig = async (config: HostWidgetConfig) => {
    try {
      if (editingAllHosts) {
        // Save all-hosts config
        const response = await fetch('/api/host-config/all-hosts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config)
        })
        const data = await response.json()
        if (data.success) {
          setAllHostsConfig(config)
        }
        closeModal()
        return
      }

      if (editingConfig) {
        // Update existing config
        const response = await fetch(`/api/host-config/widgets/${editingConfig.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config)
        })
        const data = await response.json()
        if (data.success) {
          setConfigs(prev => prev.map(c => c.id === editingConfig.id ? data.data : c))
        }
      } else {
        // Create new config
        const response = await fetch('/api/host-config/widgets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config)
        })
        const data = await response.json()
        if (data.success) {
          setConfigs(prev => [...prev, data.data])
          setCurrentHostConfigId(data.data.id)
        }
      }
      closeModal()
    } catch (err) {
      console.error('Failed to save host config:', err)
    }
  }

  const handleDeleteConfig = async (id: string) => {
    try {
      const response = await fetch(`/api/host-config/widgets/${id}`, {
        method: 'DELETE'
      })
      const data = await response.json()
      if (data.success) {
        setConfigs(prev => prev.filter(c => c.id !== id))
        if (currentHostConfigId === id) {
          setCurrentHostConfigId(null)
        }
      }
    } catch (err) {
      console.error('Failed to delete host config:', err)
    }
  }

  const configModal = configModalOpen && (
    <HostConfigModal
      key={editingAllHosts ? 'all-hosts' : editingConfig?.id ?? 'new'}
      onClose={closeModal}
      onSave={handleSaveConfig}
      initialConfig={editingAllHosts ? (allHostsConfig ?? undefined) : (editingConfig ?? undefined)}
      currentHostId={editingHostId}
      allHostsMode={editingAllHosts}
    />
  )

  // 所有主机
  if (currentHostConfigId === 'all') {
    return (
      <div className="h-full flex flex-col bg-[var(--bg-primary)]">
        {/* Header */}
        <div className="shrink-0 h-14 flex items-center justify-between px-4 border-b border-[var(--border-color)]">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">所有主机</h1>
          <button
            onClick={(e) => { e.stopPropagation(); openAllHostsEditModal() }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-border)] text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
          >
            <Pencil size={14} /> 编辑
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 flex flex-col">
          <HostList config={allHostsConfig ?? undefined} />
        </div>
        {configModal}
      </div>
    )
  }

  // 单个配置视图
  if (currentHostConfigId && currentHostConfigId !== 'all') {
    const config = configs.find(c => c.id === currentHostConfigId)
    if (!config) {
      return (
        <div className="h-full flex items-center justify-center text-[var(--text-muted)]">
          配置不存在
        </div>
      )
    }

    return (
      <div className="h-full flex flex-col bg-[var(--bg-primary)]">
        {/* Header */}
        <div className="shrink-0 h-14 flex items-center justify-between px-4 border-b border-[var(--border-color)]">
          {config.showTitle ? (
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">{config.name}</h1>
          ) : <span />}
          <button
            onClick={(e) => { e.stopPropagation(); openEditModal(config) }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-border)] text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
          >
            <Pencil size={14} /> 编辑构件
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 flex flex-col">
          {config.columns && config.columns.length > 0 ? (
            <TopHostsView config={config} onEditConfig={(hostId) => openEditModal(config, hostId)} embedded />
          ) : (
            <HostList initialGroupIds={config.hostGroupIds} />
          )}
        </div>
        {configModal}
      </div>
    )
  }

  // 配置列表页面
  return (
    <div className="h-full flex flex-col bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="shrink-0 h-14 flex items-center justify-between px-4 border-b border-[var(--border-color)]">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">主机配置</h1>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-border)] text-xs text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
        >
          <Plus size={14} /> 新建
        </button>
      </div>

      {/* Content - 配置列表 */}
      <div className="flex-1 p-4 overflow-y-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* 所有主机 - 特殊卡片，不可删除 */}
          <div
            onClick={() => setCurrentHostConfigId('all')}
            className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg p-4 cursor-pointer hover:border-[var(--accent-color)]/50 transition-colors group"
          >
            <div className="flex items-center gap-2 mb-2">
              <Server className="text-[var(--accent-color)]" size={16} />
              <span className="text-sm font-medium text-[var(--accent-color)]">所有主机</span>
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              查看全部主机列表和状态
            </div>
          </div>

          {/* 用户配置列表 */}
          {configs.map(config => (
            <div
              key={config.id}
              onClick={() => setCurrentHostConfigId(config.id)}
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg p-4 cursor-pointer hover:border-[var(--accent-color)]/50 transition-colors group relative"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-color)]">{config.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); openEditModal(config) }}
                    className="text-[var(--text-muted)] hover:text-[var(--accent-color)] transition-colors"
                    title="编辑"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDeleteConfig(config.id) }}
                    className="text-[var(--text-muted)] hover:text-[var(--text-danger)] transition-colors"
                    title="删除"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                  {config.columns.length} 列
                  <span className="mx-2">·</span>
                  刷新间隔: {config.refreshInterval === '0' ? '默认' : config.refreshInterval === '30' ? '30秒' : config.refreshInterval === '60' ? '1分钟' : config.refreshInterval === '120' ? '2分钟' : config.refreshInterval === '600' ? '10分钟' : '5分钟'}
                </div>
            </div>
          ))}
        </div>

        {/* 空状态提示 */}
        {configs.length === 0 && (
          <div className="text-center text-[var(--text-muted)] text-xs mt-4">
            点击"新建"创建自定义主机配置
          </div>
        )}
      </div>
      {configModal}
    </div>
  )
}

// 主机配置侧边栏组件（不再使用，保留导出以避免报错）
export function HostConfigSidebar() {
  return null
}