import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { useUIStore } from '@/stores/uiStore'
import { useThemeStore, themeLabels, type Theme } from '@/stores/themeStore'
import Sidebar from '@/components/Sidebar'
import ChatPanel from '@/components/ChatPanel'
import TopologyCanvas from '@/components/TopologyCanvas'
import TopologyList from '@/components/TopologyList'
import AIModelList from '@/components/AIModelList'
import DatasourceList from '@/components/DatasourceList'
import HostPage from '@/components/HostPage'
import ThresholdSettings from '@/components/ThresholdSettings'
import AIInspection from '@/components/AIInspection'
import HostManagement from '@/components/HostManagement'
import TemplateManagement from '@/components/TemplateManagement'
import NetworkDeviceManagement from '@/components/NetworkDeviceManagement'
import MetricConfigManagement from '@/components/MetricConfigManagement'
import ResourceList from '@/components/ResourceList'
import TemplatePanelConfig from '@/components/TemplatePanelConfig'
import HostPanelPreview from '@/components/HostPanelPreview'
import LatestDataPage from '@/components/LatestDataPage'

import { User, ChevronDown, KeyRound, LogOut, Palette, Check } from 'lucide-react'

export default function Dashboard() {
  const navigate = useNavigate()
  const logout = useAuthStore(s => s.logout)
  const { theme, setTheme } = useThemeStore()
  const { sidebarOpen, currentPage, currentTopologyId } = useUIStore()
  const [username, setUsername] = useState('')
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [themeSubmenuOpen, setThemeSubmenuOpen] = useState(false)
  const [pwModalOpen, setPwModalOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/api/auth/user').then(r => r.json()).then(d => {
      if (d.success) setUsername(d.username)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // Top bar description based on current page
  const getPageDescription = () => {
    switch (currentPage) {
      case 'chat': return 'AI 智能对话 · 查询 Zabbix 监控数据'
      case 'topology': return currentTopologyId ? '网络拓扑图 · 可视化设备与链路状态' : '拓扑图管理 · 创建、编辑、导出和导入'
      case 'hosts': return '主机监控 · 实时查看主机状态与资源指标'
      case 'ai-models': return 'AI 模型管理 · 配置智能运维助手使用的AI模型'
      case 'datasources': return '数据源管理 · 配置Zabbix监控数据源连接'
      case 'thresholds': return '主机阈值配置 · 自定义 CPU、内存、磁盘使用率阈值'
      case 'ai-inspection': return '巡检 · 自动巡检主机、网络、服务状态'
      case 'host-management': return '主机管理 · 查看主机、监控项、触发器与模板'
      case 'templates': return '模板管理 · 查看 Zabbix 模板及关联资源'
      case 'network-devices': return '网络设备 · 查看交换机、路由器等网络设备状态与端口'
      case 'metric-config': return '指标管理 · 统一配置 CPU、内存、端口、带宽等监控项匹配规则'
      case 'resources': return '资源列表 · 统一查看主机与网络设备状态、可用性与问题'
      case 'template-panel-config': return '模板面板配置 · 自定义仪表盘与水波图卡片'
      case 'host-panel-preview': return '面板预览 · 查看主机实际指标值'
      case 'latest-data': return '最新数据 · 查看监控项最新值、历史趋势与配置'
      default: return ''
    }
  }

  // Render current page content
  const renderPageContent = () => {
    switch (currentPage) {
      case 'chat': return <ChatPanel />
      case 'topology': return currentTopologyId ? <TopologyCanvas /> : <TopologyList />
      case 'hosts': return <HostPage />
      case 'ai-models': return <AIModelList />
      case 'datasources': return <DatasourceList />
      case 'thresholds': return <ThresholdSettings />
      case 'ai-inspection': return <AIInspection />
      case 'host-management': return <HostManagement />
      case 'templates': return <TemplateManagement />
      case 'network-devices': return <NetworkDeviceManagement />
      case 'metric-config': return <MetricConfigManagement />
      case 'resources': return <ResourceList />
      case 'template-panel-config': return <TemplatePanelConfig />
      case 'host-panel-preview': return <HostPanelPreview />
      case 'latest-data': return <LatestDataPage />
      default: return <ChatPanel />
    }
  }

  return (
    <div className="h-screen flex bg-[var(--bg-primary,#060b14)] overflow-hidden">
      <Sidebar />

      {/* Main Content */}
      <div className={`flex-1 min-w-0 flex flex-col h-screen min-h-0 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-0'}`}>
        {/* Top bar */}
        <div className="px-6 py-3 border-b border-[var(--border-color,#1e2d4a)] flex items-center justify-between shrink-0">
          <div className="text-xs text-[var(--text-muted,#4a6a8a)]">{getPageDescription()}</div>
          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => setUserMenuOpen(v => !v)}
              className="flex items-center gap-1.5 text-xs text-[var(--text-secondary,#8899aa)] hover:text-[var(--accent-color,#00d4ff)] transition-colors px-2 py-1 rounded-lg hover:bg-[var(--bg-card,#0d1421)]"
            >
              <User size={14} />
              <span>{username || '用户'}</span>
              <ChevronDown size={12} className={`transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl py-1 z-50">
                <button
                  onClick={() => { setUserMenuOpen(false); setPwModalOpen(true) }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <KeyRound size={14} />
                  修改密码
                </button>
                <div className="relative">
                  <button
                    onClick={() => setThemeSubmenuOpen(v => !v)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Palette size={14} />
                    <span className="flex-1 text-left">切换主题</span>
                    <ChevronDown size={12} className={`transition-transform ${themeSubmenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {themeSubmenuOpen && (
                    <div className="mx-2 mb-1 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg overflow-hidden">
                      {(Object.keys(themeLabels) as Theme[]).map(t => (
                        <button
                          key={t}
                          onClick={() => { setTheme(t); setThemeSubmenuOpen(false); setUserMenuOpen(false) }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          {theme === t ? <Check size={12} className="text-[var(--accent-secondary)]" /> : <span className="w-3" />}
                          {themeLabels[t]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <LogOut size={14} />
                  退出登录
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Page content */}
        <div className="flex-1 min-h-0 flex flex-col">
          {renderPageContent()}
        </div>
      </div>

      {pwModalOpen && <ChangePasswordModal username={username} onClose={() => setPwModalOpen(false)} />}
    </div>
  )
}

function ChangePasswordModal({ username, onClose }: { username: string; onClose: () => void }) {
  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!oldPw || !newPw || !confirmPw) { setError('请填写所有字段'); return }
    if (newPw.length < 6) { setError('新密码至少6位'); return }
    if (newPw !== confirmPw) { setError('两次输入的新密码不一致'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, oldPassword: oldPw, newPassword: newPw }),
      })
      const d = await res.json()
      if (d.success) {
        alert('密码修改成功，请重新登录')
        onClose()
        window.location.href = '/login'
      } else {
        setError(d.message || '修改失败')
      }
    } catch {
      setError('网络错误')
    }
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#0d1421] border border-[#1e2d4a] rounded-xl p-6 w-96 shadow-2xl" onClick={e => e.stopPropagation()}>
        <h3 className="text-base font-bold text-[#00d4ff] mb-4">修改密码</h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input type="password" value={oldPw} onChange={e => setOldPw(e.target.value)} placeholder="原密码"
            className="w-full bg-[#0a0f1a] border border-[#1e2d4a] rounded-lg px-3 py-2 text-sm text-[#e0e8f0] placeholder-[#4a6a8a] focus:border-[#00d4ff]" />
          <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="新密码（至少6位）"
            className="w-full bg-[#0a0f1a] border border-[#1e2d4a] rounded-lg px-3 py-2 text-sm text-[#e0e8f0] placeholder-[#4a6a8a] focus:border-[#00d4ff]" />
          <input type="password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} placeholder="确认新密码"
            className="w-full bg-[#0a0f1a] border border-[#1e2d4a] rounded-lg px-3 py-2 text-sm text-[#e0e8f0] placeholder-[#4a6a8a] focus:border-[#00d4ff]" />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-[#1e2d4a] text-sm text-[#8899aa] hover:text-[#e0e8f0]">取消</button>
            <button type="submit" disabled={saving} className="flex-1 py-2 rounded-lg bg-gradient-to-r from-[#00d4ff] to-[#00ff88] text-[#0a0f1a] font-semibold text-sm disabled:opacity-50">{saving ? '保存中...' : '确认'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}