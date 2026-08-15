import { useEffect } from 'react'
import { Network } from 'lucide-react'
import TopologyCanvasComponent from '../TopologyCanvas'
import { useUIStore } from '@/stores/uiStore'

interface TopologyConfig {
  title?: string
  topologyId?: string
  topologyName?: string
  settings?: {
    topologyId?: string
    topologyName?: string
  }
}

interface TopologyWidgetProps {
  id: string
  config?: TopologyConfig
  onConfigChange?: (config: TopologyConfig) => void
  width?: number
  height?: number
}

export default function TopologyWidget({ config }: TopologyWidgetProps) {
  const currentTopologyId = useUIStore((state) => state.currentTopologyId)
  const setCurrentTopologyId = useUIStore((state) => state.setCurrentTopologyId)

  // 从config.settings获取拓扑图ID和名称
  const settings = config?.settings || {}
  const selectedTopologyId = settings.topologyId || ''
  const selectedTopologyName = settings.topologyName || ''

  // 当widget的拓扑图ID变化时，同步到全局状态
  useEffect(() => {
    if (selectedTopologyId && selectedTopologyId !== currentTopologyId) {
      setCurrentTopologyId(selectedTopologyId)
    }
  }, [selectedTopologyId, currentTopologyId, setCurrentTopologyId])

  console.log('[TopologyWidget] Render:', {
    selectedTopologyId,
    selectedTopologyName,
    currentTopologyId,
    settings
  })

  return (
    <div className="h-full flex flex-col bg-[#0d1421] border border-[#1e2d4a] rounded-lg overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-[#1e2d4a] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Network size={14} className="text-[#ff9f43]" />
          <span className="text-sm font-semibold text-[#e0e8f0]">
            {selectedTopologyName || config?.title || '拓扑图'}
          </span>
        </div>
      </div>

      {/* Content - 直接复用完整的拓扑图组件 */}
      <div className="flex-1 min-h-0 overflow-hidden relative bg-[#0a0f1a]">
        {!selectedTopologyId ? (
          <div className="flex items-center justify-center h-full text-xs text-[#4a6a8a]">
            请在右侧配置面板选择拓扑图
          </div>
        ) : (
          <TopologyCanvasComponent />
        )}
      </div>
    </div>
  )
}