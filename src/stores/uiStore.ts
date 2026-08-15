import { create } from 'zustand'

interface UIState {
  sidebarOpen: boolean
  datasourceExpanded: boolean
  agentExpanded: boolean
  monitorExpanded: boolean
  systemSettingsExpanded: boolean
  dataCollectionExpanded: boolean
  currentPage: 'chat' | 'topology' | 'ai-models' | 'datasources' | 'hosts' | 'thresholds' | 'ai-inspection' | 'host-management' | 'templates' | 'network-devices' | 'metric-config' | 'resources' | 'template-panel-config' | 'host-panel-preview' | 'latest-data'
  currentTopologyId: string | null
  currentHostConfigId: string | null  // 'all' = 所有主机, null = 未选择, 其他 = 配置ID
  topologyEditMode: boolean
  panelConfigTemplateId: string | null
  panelConfigTemplateName: string | null
  panelPreviewHostId: string | null
  panelPreviewHostName: string | null
  panelPreviewTemplateId: string | null
  // 最新数据页面：预选主机（从其他页面跳转时传入）
  latestDataHostId: string | null
  latestDataHostName: string | null
  toggleSidebar: () => void
  toggleDatasource: () => void
  toggleAgent: () => void
  toggleMonitor: () => void
  toggleSystemSettings: () => void
  toggleDataCollection: () => void
  setSidebarOpen: (open: boolean) => void
  setCurrentPage: (page: 'chat' | 'topology' | 'ai-models' | 'datasources' | 'hosts' | 'thresholds' | 'ai-inspection' | 'host-management' | 'templates' | 'network-devices' | 'metric-config' | 'resources' | 'template-panel-config' | 'host-panel-preview' | 'latest-data') => void
  setCurrentTopologyId: (id: string | null) => void
  setCurrentHostConfigId: (id: string | null) => void
  setTopologyEditMode: (edit: boolean) => void
  setPanelConfigTemplate: (templateid: string | null, name?: string | null) => void
  setPanelPreviewHost: (hostid: string | null, hostName?: string | null, templateid?: string | null) => void
  setLatestDataHost: (hostid: string | null, hostName?: string | null) => void
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: true,
  datasourceExpanded: true,
  agentExpanded: true,
  monitorExpanded: false,
  systemSettingsExpanded: false,
  dataCollectionExpanded: false,
  currentPage: 'chat',
  currentTopologyId: null,
  currentHostConfigId: null,
  topologyEditMode: false,
  panelConfigTemplateId: null,
  panelConfigTemplateName: null,
  panelPreviewHostId: null,
  panelPreviewHostName: null,
  panelPreviewTemplateId: null,
  latestDataHostId: null,
  latestDataHostName: null,
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  toggleDatasource: () => set((state) => ({ datasourceExpanded: !state.datasourceExpanded })),
  toggleAgent: () => set((state) => ({ agentExpanded: !state.agentExpanded })),
  toggleMonitor: () => set((state) => ({ monitorExpanded: !state.monitorExpanded })),
  toggleSystemSettings: () => set((state) => ({ systemSettingsExpanded: !state.systemSettingsExpanded })),
  toggleDataCollection: () => set((state) => ({ dataCollectionExpanded: !state.dataCollectionExpanded })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setCurrentPage: (page) => set({ currentPage: page }),
  setCurrentTopologyId: (id) => set({ currentTopologyId: id, topologyEditMode: false }),
  setCurrentHostConfigId: (id) => set({ currentHostConfigId: id }),
  setTopologyEditMode: (edit) => set({ topologyEditMode: edit }),
  setPanelConfigTemplate: (templateid, name) => set({ panelConfigTemplateId: templateid, panelConfigTemplateName: name ?? null }),
  setPanelPreviewHost: (hostid, hostName, templateid) => set({ panelPreviewHostId: hostid, panelPreviewHostName: hostName ?? null, panelPreviewTemplateId: templateid ?? null }),
  setLatestDataHost: (hostid, hostName) => set({ latestDataHostId: hostid, latestDataHostName: hostName ?? null }),
}))
