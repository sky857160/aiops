import { useUIStore } from '@/stores/uiStore'
import { Database, Bot, ChevronDown, ChevronRight, PanelLeftClose, PanelLeft, MessageSquare, Network, Activity, Settings, Cpu, Server, Sliders, Search, Monitor, MonitorPlay, Layers, FileText, Wifi, Gauge, LineChart } from 'lucide-react'

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar, datasourceExpanded, toggleDatasource, agentExpanded, toggleAgent, monitorExpanded, toggleMonitor, systemSettingsExpanded, toggleSystemSettings, dataCollectionExpanded, toggleDataCollection, currentPage, setCurrentPage, currentTopologyId, setCurrentTopologyId, setCurrentHostConfigId, setLatestDataHost } = useUIStore()

  return (
    <>
      {!sidebarOpen && (
        <button
          onClick={toggleSidebar}
          className="fixed left-3 top-3 z-50 p-2 rounded-lg bg-[var(--bg-card,#121a2b)] border border-[var(--border-color,#1e2d4a)] text-[var(--accent-color,#00d4ff)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <PanelLeft size={20} />
        </button>
      )}
      <aside
        className={`${sidebarOpen ? 'w-64' : 'w-0 -translate-x-full'} transition-all duration-300 h-screen bg-[var(--bg-secondary,#0a0f1a)] border-r border-[var(--border-color,#1e2d4a)] flex flex-col overflow-hidden fixed left-0 top-0 z-40`}
      >
        <div className="flex items-center justify-between p-4 border-b border-[var(--border-color,#1e2d4a)]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-gradient-to-br from-[var(--accent-color,#00d4ff)] to-[var(--accent-secondary,#00ff88)] flex items-center justify-center">
              <span className="text-[var(--bg-secondary,#0a0f1a)] font-bold text-sm">AI</span>
            </div>
            <span className="text-[var(--accent-color,#00d4ff)] font-bold text-sm tracking-wider">AIOps</span>
          </div>
          <button onClick={toggleSidebar} className="text-[var(--text-muted,#4a6a8a)] hover:text-[var(--accent-color,#00d4ff)] transition-colors">
            <PanelLeftClose size={18} />
          </button>
        </div>

        {/* Navigation */}
        <div className="px-2 py-2 border-b border-[var(--border-color,#1e2d4a)] space-y-1">
          {/* 监测菜单 */}
          <div className="mb-1">
            <button
              onClick={toggleMonitor}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${currentPage === 'topology' || currentPage === 'hosts' || currentPage === 'network-devices' || currentPage === 'resources' || currentPage === 'latest-data' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
            >
              <Activity size={16} className="text-[#ff9f43]" />
              <span className="font-medium flex-1 text-left">监测</span>
              {monitorExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {monitorExpanded && (
              <div className="px-3 py-1 space-y-1">
                <button
                  onClick={() => { setCurrentTopologyId(null); setCurrentPage('topology') }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'topology' && !currentTopologyId ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Network size={14} />
                  <span>拓扑图</span>
                </button>
                <button
                  onClick={() => { setCurrentHostConfigId(null); setCurrentPage('hosts') }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'hosts' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Server size={14} />
                  <span>主机</span>
                </button>
                <button
                  onClick={() => setCurrentPage('network-devices')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'network-devices' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Wifi size={14} />
                  <span>网络设备</span>
                </button>
                <button
                  onClick={() => setCurrentPage('resources')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'resources' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Server size={14} />
                  <span>资源列表</span>
                </button>
                <button
                  onClick={() => { setLatestDataHost(null); setCurrentPage('latest-data') }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'latest-data' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <LineChart size={14} />
                  <span>最新数据</span>
                </button>
                <button
                  onClick={() => window.open('/zabbix-screen', '_blank', 'noopener,noreferrer')}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent hover:text-[#a55eea]"
                  title="在新标签页中打开 Zabbix 可视化大屏"
                >
                  <MonitorPlay size={14} className="text-[#a55eea]" />
                  <span>Zabbix可视化大屏</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Settings sections */}
        <div className="flex-1 overflow-y-auto py-2">
          {/* 智能体 */}
          <div className="mb-1">
            <button
              onClick={toggleAgent}
              className="w-full flex items-center gap-2 px-4 py-2.5 text-[#8899aa] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Bot size={16} className="text-[#00ff88]" />
              <span className="text-sm font-medium flex-1 text-left">智能体</span>
              {agentExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {agentExpanded && (
              <div className="px-4 py-1 space-y-1">
                <button
                  onClick={() => setCurrentPage('chat')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'chat' ? 'bg-[#00ff88]/10 text-[#00ff88] border border-[#00ff88]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <MessageSquare size={14} />
                  <span>AI对话</span>
                </button>
                <button
                  onClick={() => setCurrentPage('ai-inspection')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'ai-inspection' ? 'bg-[#00ff88]/10 text-[#00ff88] border border-[#00ff88]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Search size={14} />
                  <span>巡检</span>
                </button>
              </div>
            )}
          </div>

          {/* 数据源 */}
          <div className="mb-1">
            <button
              onClick={toggleDatasource}
              className="w-full flex items-center gap-2 px-4 py-2.5 text-[#8899aa] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Database size={16} className="text-[#00d4ff]" />
              <span className="text-sm font-medium flex-1 text-left">数据源</span>
              {datasourceExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {datasourceExpanded && (
              <div className="px-4 py-1 space-y-1">
                <button
                  onClick={() => setCurrentPage('datasources')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'datasources' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Settings size={14} />
                  <span>数据源管理</span>
                </button>
              </div>
            )}
          </div>

          {/* 数据采集 */}
          <div className="mb-1">
            <button
              onClick={toggleDataCollection}
              className={`w-full flex items-center gap-2 px-4 py-2.5 transition-colors ${currentPage === 'host-management' || currentPage === 'templates' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
            >
              <Layers size={16} className="text-[#ff9f43]" />
              <span className="text-sm font-medium flex-1 text-left">数据采集</span>
              {dataCollectionExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dataCollectionExpanded && (
              <div className="px-4 py-1 space-y-1">
                <button
                  onClick={() => setCurrentPage('host-management')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'host-management' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Monitor size={14} />
                  <span>主机管理</span>
                </button>
                <button
                  onClick={() => setCurrentPage('templates')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'templates' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <FileText size={14} />
                  <span>模板</span>
                </button>
              </div>
            )}
          </div>

          {/* 系统设置 */}
          <div className="mb-1">
            <button
              onClick={toggleSystemSettings}
              className="w-full flex items-center gap-2 px-4 py-2.5 text-[#8899aa] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Sliders size={16} className="text-[#ff9f43]" />
              <span className="text-sm font-medium flex-1 text-left">系统设置</span>
              {systemSettingsExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {systemSettingsExpanded && (
              <div className="px-4 py-1 space-y-1">
                <button
                  onClick={() => setCurrentPage('ai-models')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'ai-models' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Cpu size={14} />
                  <span>AI模型管理</span>
                </button>
                <button
                  onClick={() => setCurrentPage('thresholds')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'thresholds' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Activity size={14} />
                  <span>主机个性化配置</span>
                </button>
                <button
                  onClick={() => setCurrentPage('metric-config')}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors ${currentPage === 'metric-config' ? 'bg-[#ff9f43]/10 text-[#ff9f43] border border-[#ff9f43]/30' : 'text-[#8899aa] hover:bg-[var(--bg-hover)] border border-transparent'}`}
                >
                  <Gauge size={14} />
                  <span>指标管理</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}