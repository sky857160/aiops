import { useState, useEffect } from 'react'
import { X, Server, Upload, Search, ChevronRight, Folder, Layers } from 'lucide-react'

interface ZabbixHost {
  hostid: string
  name: string
  host: string
  interfaces: { ip: string; dns: string; port: string }[]
}

interface ZabbixHostGroup {
  groupid: string
  name: string
}

interface TopologyIcon {
  id: string
  name: string
  data: string
}

interface TopologyDevice {
  id: string
  name: string
  hostid: string | null
  ip: string | null
  iconId: string | null
  size: number
}

interface SaveDeviceBody {
  name: string
  hostid: string | null
  ip: string | null
  iconId: string | null
  size: number
  topologyId?: string | null
  x?: number
  y?: number
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
  editItem?: TopologyDevice | null
  icons: TopologyIcon[]
  onIconUploaded: () => void
  topologyId: string | null
}

const DEFAULT_ICONS = [
  { id: '__server', name: '服务器', svg: '<rect x="6" y="14" width="36" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="6" y="26" width="36" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/><circle cx="12" cy="31" r="1.5" fill="currentColor"/>' },
  { id: '__switch', name: '交换机', svg: '<rect x="4" y="20" width="40" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="10" y1="30" x2="10" y2="38" stroke="currentColor" stroke-width="2"/><line x1="20" y1="30" x2="20" y2="38" stroke="currentColor" stroke-width="2"/><line x1="30" y1="30" x2="30" y2="38" stroke="currentColor" stroke-width="2"/><line x1="40" y1="30" x2="40" y2="38" stroke="currentColor" stroke-width="2"/>' },
  { id: '__router', name: '路由器', svg: '<circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="2"/><line x1="24" y1="10" x2="24" y2="14" stroke="currentColor" stroke-width="2"/><line x1="24" y1="34" x2="24" y2="38" stroke="currentColor" stroke-width="2"/><line x1="10" y1="24" x2="14" y2="24" stroke="currentColor" stroke-width="2"/><line x1="34" y1="24" x2="38" y2="24" stroke="currentColor" stroke-width="2"/><polygon points="24,14 22,18 26,18" fill="currentColor"/>' },
  { id: '__firewall', name: '防火墙', svg: '<rect x="8" y="14" width="32" height="22" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="8" y1="25" x2="40" y2="25" stroke="currentColor" stroke-width="2"/><line x1="24" y1="14" x2="24" y2="36" stroke="currentColor" stroke-width="2"/><line x1="16" y1="14" x2="16" y2="25" stroke="currentColor" stroke-width="1.5"/><line x1="32" y1="25" x2="32" y2="36" stroke="currentColor" stroke-width="1.5"/>' },
  { id: '__cloud', name: '云', svg: '<path d="M14 32 Q6 32 6 24 Q6 18 14 18 Q14 12 22 12 Q30 12 32 18 Q40 18 40 26 Q40 32 32 32 Z" fill="none" stroke="currentColor" stroke-width="2"/>' },
  { id: '__pc', name: 'PC', svg: '<rect x="8" y="10" width="32" height="22" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><line x1="20" y1="36" x2="28" y2="36" stroke="currentColor" stroke-width="2"/><line x1="14" y1="40" x2="34" y2="40" stroke="currentColor" stroke-width="2"/>' },
]

type PickerStep = 'closed' | 'groups' | 'hosts'

export default function DeviceModal({ open, onClose, onSaved, editItem, icons, onIconUploaded, topologyId }: Props) {
  const [name, setName] = useState('')
  const [hostid, setHostid] = useState('')
  const [ip, setIp] = useState('')
  const [iconId, setIconId] = useState('')
  const [iconSize, setIconSize] = useState(40)
  const [pickerStep, setPickerStep] = useState<PickerStep>('closed')
  const [groups, setGroups] = useState<ZabbixHostGroup[]>([])
  const [hosts, setHosts] = useState<ZabbixHost[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [hostSearch, setHostSearch] = useState('')
  const [loadingGroups, setLoadingGroups] = useState(false)
  const [loadingHosts, setLoadingHosts] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [uploadingName, setUploadingName] = useState('')

  const isEdit = !!editItem

  useEffect(() => {
    if (editItem) {
      setName(editItem.name || '')
      setHostid(editItem.hostid || '')
      setIp(editItem.ip || '')
      setIconId(editItem.iconId || '')
      setIconSize(editItem.size ?? 40)
    } else {
      setName('')
      setHostid('')
      setIp('')
      setIconId('')
      setIconSize(40)
    }
    setError('')
    setPickerStep('closed')
    setHostSearch('')
    setSelectedGroupId('')
  }, [editItem, open])

  const openPicker = async () => {
    setPickerStep('groups')
    setLoadingGroups(true)
    try {
      const res = await fetch('/api/topology/zabbix/hostgroups')
      const d = await res.json()
      if (d.success) setGroups(d.data || [])
    } catch { /* ignore */ }
    setLoadingGroups(false)
  }

  const selectGroup = async (gid: string) => {
    setSelectedGroupId(gid)
    setPickerStep('hosts')
    setLoadingHosts(true)
    try {
      const res = await fetch(`/api/topology/zabbix/hosts${gid ? `?groupid=${gid}` : ''}`)
      const d = await res.json()
      if (d.success) setHosts(d.data || [])
    } catch { /* ignore */ }
    setLoadingHosts(false)
  }

  const selectHost = (h: ZabbixHost) => {
    setHostid(h.hostid)
    setIp(h.interfaces?.[0]?.ip || '')
    if (!name) setName(h.name)
    setPickerStep('closed')
    setHostSearch('')
  }

  const filteredHosts = hosts.filter(h =>
    !hostSearch || h.name.toLowerCase().includes(hostSearch.toLowerCase()) || h.host.toLowerCase().includes(hostSearch.toLowerCase())
  )

  const selectedHost = hosts.find(h => h.hostid === hostid)

  const handleUploadIcon = async (file: File) => {
    if (file.size > 500 * 1024) {
      setError('图标文件过大（最大500KB）')
      return
    }
    const reader = new FileReader()
    reader.onload = async () => {
      const data = reader.result as string
      const niceName = uploadingName || file.name.replace(/\.[^.]+$/, '')
      const res = await fetch('/api/topology/icons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: niceName, data }),
      })
      const d = await res.json()
      if (d.success) {
        setIconId(d.data.id)
        setUploadingName('')
        onIconUploaded()
      } else {
        setError(d.message || '上传失败')
      }
    }
    reader.readAsDataURL(file)
  }

  const handleSave = async () => {
    setError('')
    const finalName = name || (selectedHost ? selectedHost.name : '')
    if (!finalName) {
      setError('请填写名称或选择 Zabbix 主机')
      return
    }
    if (!isEdit && !topologyId) {
      setError('拓扑图ID不能为空')
      return
    }
    setSaving(true)
    const url = isEdit ? `/api/topology/devices/${editItem.id}` : '/api/topology/devices'
    const method = isEdit ? 'PUT' : 'POST'
    const body: SaveDeviceBody = { name: finalName, hostid: hostid || null, ip: ip || null, iconId: iconId || null, size: iconSize }
    if (!isEdit) { body.topologyId = topologyId; body.x = 200; body.y = 200 }
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json()
    setSaving(false)
    if (d.success) {
      onSaved()
      onClose()
    } else {
      setError(d.message || '保存失败')
    }
  }

  if (!open) return null

  const renderIconPreview = (iconIdent: string) => {
    if (!iconIdent) return null
    if (iconIdent.startsWith('__')) {
      const def = DEFAULT_ICONS.find(i => i.id === iconIdent)
      if (def) return <svg viewBox="0 0 48 48" style={{ width: iconSize, height: iconSize }} className="text-[var(--accent-color)]" dangerouslySetInnerHTML={{ __html: def.svg }} />
    }
    const icon = icons.find(i => i.id === iconIdent)
    if (icon) return <img src={icon.data} alt={icon.name} style={{ width: iconSize, height: iconSize }} className="object-contain" />
    return null
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[540px] shadow-2xl shadow-[var(--accent-color)]/5 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2">
            <Server size={18} className="text-[var(--accent-color)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">{isEdit ? '编辑设备' : '添加设备'}</h3>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Icon */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">设备图标</label>
            <div className="flex items-center gap-3 mb-2">
              {renderIconPreview(iconId)}
              {iconId && (
                <>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] text-[var(--text-muted)] w-8">尺寸</span>
                      <input
                        type="range" min={24} max={96} step={4}
                        value={iconSize}
                        onChange={(e) => setIconSize(Number(e.target.value))}
                        className="flex-1 accent-[var(--accent-color)]"
                      />
                      <span className="text-xs text-[var(--text-secondary)] w-10 text-right">{iconSize}px</span>
                    </div>
                  </div>
                  <button onClick={() => setIconId('')} className="text-xs text-red-400 hover:text-red-300">清除</button>
                </>
              )}
            </div>
            <div className="grid grid-cols-6 gap-2 mb-2">
              {DEFAULT_ICONS.map(ic => (
                <button
                  key={ic.id}
                  onClick={() => setIconId(ic.id)}
                  className={`p-2 rounded-lg border flex items-center justify-center transition-colors ${iconId === ic.id ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/10' : 'border-[var(--border-color)] hover:border-[var(--accent-color)]/40'}`}
                  title={ic.name}
                >
                  <svg viewBox="0 0 48 48" className="w-6 h-6 text-[var(--text-secondary)]" dangerouslySetInnerHTML={{ __html: ic.svg }} />
                </button>
              ))}
            </div>
            {icons.length > 0 && (
              <div className="grid grid-cols-6 gap-2 mb-2">
                {icons.map(ic => (
                  <div key={ic.id} className={`relative group rounded-lg border ${iconId === ic.id ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/10' : 'border-[var(--border-color)]'}`}>
                    <button onClick={() => setIconId(ic.id)} className="w-full p-2 flex items-center justify-center">
                      <img src={ic.data} alt={ic.name} className="w-8 h-8 object-contain" />
                    </button>
                    <button
                      onClick={async (e) => {
                        e.stopPropagation()
                        if (confirm(`删除图标「${ic.name}」？`)) {
                          await fetch(`/api/topology/icons/${ic.id}`, { method: 'DELETE' })
                          if (iconId === ic.id) setIconId('')
                          onIconUploaded()
                        }
                      }}
                      className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] opacity-0 group-hover:opacity-100 flex items-center justify-center"
                    >×</button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={uploadingName}
                onChange={(e) => setUploadingName(e.target.value)}
                placeholder="图标名称（可选）"
                className="flex-1 bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)]"
              />
              <label className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-secondary)] hover:text-[var(--accent-secondary)] cursor-pointer transition-colors">
                <Upload size={12} />
                上传图标
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadIcon(f); e.target.value = '' }} />
              </label>
            </div>
          </div>

          {/* Zabbix host link */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">关联 Zabbix 主机（可选）</label>

            {hostid && selectedHost ? (
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--accent-color)]/5 border border-[var(--accent-color)]/20">
                <div className="text-xs text-[var(--text-secondary)]">
                  <div className="font-medium text-[var(--accent-color)]">{selectedHost.name}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{selectedHost.host} · IP: {selectedHost.interfaces?.[0]?.ip || '-'}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={openPicker} className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)]">更换</button>
                  <button onClick={() => { setHostid(''); setIp('') }} className="text-xs text-red-400 hover:text-red-300">取消关联</button>
                </div>
              </div>
            ) : hostid && editItem?.hostid && !selectedHost ? (
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--accent-color)]/5 border border-[var(--accent-color)]/20">
                <div className="text-xs text-[var(--text-muted)]">已关联 hostid: {hostid}</div>
                <div className="flex gap-2">
                  <button onClick={openPicker} className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)]">更换</button>
                  <button onClick={() => setHostid('')} className="text-xs text-red-400 hover:text-red-300">取消</button>
                </div>
              </div>
            ) : (
              <button
                onClick={openPicker}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] transition-colors"
              >
                <Layers size={14} />
                选择 Zabbix 主机
              </button>
            )}

            {/* Picker: groups -> hosts */}
            {pickerStep !== 'closed' && (
              <div className="mt-2 border border-[var(--border-color)] rounded-lg bg-[var(--bg-input)] overflow-hidden">
                {/* Breadcrumb */}
                <div className="flex items-center gap-1 px-3 py-1.5 border-b border-[var(--border-color)] text-xs">
                  <button
                    onClick={() => setPickerStep('groups')}
                    className={pickerStep === 'groups' ? 'text-[var(--accent-color)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}
                  >主机群组</button>
                  {pickerStep === 'hosts' && (
                    <>
                      <ChevronRight size={10} className="text-[var(--text-muted)]" />
                      <span className="text-[var(--text-secondary)] truncate">{groups.find(g => g.groupid === selectedGroupId)?.name || '主机列表'}</span>
                    </>
                  )}
                  <div className="flex-1" />
                  <button onClick={() => setPickerStep('closed')} className="text-[var(--text-muted)] hover:text-red-400"><X size={12} /></button>
                </div>

                {pickerStep === 'groups' && (
                  <div className="max-h-52 overflow-y-auto">
                    {loadingGroups && <div className="px-3 py-3 text-xs text-[var(--text-muted)]">加载中...</div>}
                    {!loadingGroups && groups.length === 0 && <div className="px-3 py-3 text-xs text-[var(--text-muted)]">无群组</div>}
                    {!loadingGroups && groups.map(g => (
                      <button
                        key={g.groupid}
                        onClick={() => selectGroup(g.groupid)}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <Folder size={12} className="text-[var(--text-muted)]" />
                        <span className="flex-1 truncate">{g.name}</span>
                        <ChevronRight size={10} className="text-[var(--text-muted)]" />
                      </button>
                    ))}
                  </div>
                )}

                {pickerStep === 'hosts' && (
                  <div className="max-h-52 overflow-y-auto">
                    <div className="sticky top-0 bg-[var(--bg-input)] p-2 border-b border-[var(--border-color)]">
                      <div className="relative">
                        <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={hostSearch}
                          onChange={(e) => setHostSearch(e.target.value)}
                          placeholder="搜索主机名或IP"
                          className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded pl-8 pr-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)]"
                        />
                      </div>
                    </div>
                    {loadingHosts && <div className="px-3 py-3 text-xs text-[var(--text-muted)]">加载中...</div>}
                    {!loadingHosts && filteredHosts.length === 0 && <div className="px-3 py-3 text-xs text-[var(--text-muted)]">无匹配主机</div>}
                    {!loadingHosts && filteredHosts.slice(0, 100).map(h => (
                      <button
                        key={h.hostid}
                        onClick={() => selectHost(h)}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)] transition-colors text-[var(--text-secondary)]"
                      >
                        <div className="truncate text-[var(--text-secondary)]">{h.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{h.host} · {h.interfaces?.[0]?.ip || '-'}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">设备名称（可留空使用主机名）</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={selectedHost ? selectedHost.name : '输入设备名称'}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)]"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 px-5 py-4 border-t border-[var(--border-color)] shrink-0">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">取消</button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
          >{saving ? '保存中...' : '保存'}</button>
        </div>
      </div>
    </div>
  )
}
