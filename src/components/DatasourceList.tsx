import { useState, useEffect } from 'react'
import { Plus, Trash2, Pencil, Database, RefreshCw, CheckCircle, XCircle } from 'lucide-react'

interface DataSource {
  id: string
  name: string
  apiUrl: string
  token: string
  createdAt: string
}

export default function DatasourceList() {
  const [datasources, setDatasources] = useState<DataSource[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editItem, setEditItem] = useState<DataSource | null>(null)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; message: string }>>({})

  const fetchDatasources = () => {
    fetch('/api/datasources').then(r => r.json()).then(d => {
      if (d.success) setDatasources(d.data)
    }).catch(() => {})
  }

  useEffect(() => {
    fetchDatasources()
  }, [])

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`确定删除数据源"${name}"？`)) return
    await fetch(`/api/datasources/${id}`, { method: 'DELETE' })
    fetchDatasources()
  }

  const handleEdit = (ds: DataSource) => {
    setEditItem(ds)
    setModalOpen(true)
  }

  const handleAdd = () => {
    setEditItem(null)
    setModalOpen(true)
  }

  const handleSaved = () => {
    fetchDatasources()
    setModalOpen(false)
    setEditItem(null)
  }

  const handleTest = async (id: string) => {
    setTestingId(id)
    setTestResults(prev => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    try {
      const res = await fetch(`/api/datasources/${id}/test`, { method: 'POST' })
      const d = await res.json()
      setTestResults(prev => ({ ...prev, [id]: { success: d.success, message: d.message || (d.success ? '连接成功' : '连接失败') } }))
    } catch {
      setTestResults(prev => ({ ...prev, [id]: { success: false, message: '网络错误' } }))
    }
    setTestingId(null)
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 p-6">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-lg font-bold text-[var(--accent-color)] mb-2">数据源管理</h2>
        <p className="text-xs text-[var(--text-muted)]">配置和管理Zabbix监控数据源连接</p>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-end mb-4">
        <button
          onClick={handleAdd}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-color)]/10 border border-[var(--accent-border)] text-sm text-[var(--accent-color)] hover:bg-[var(--accent-color)]/20 transition-colors"
        >
          <Plus size={16} />
          添加数据源
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {datasources.length === 0 ? (
          <div className="text-center py-12 text-[var(--text-muted)]">
            <Database size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-sm">暂无数据源</p>
            <p className="text-xs mt-1">点击上方"添加数据源"按钮新建</p>
          </div>
        ) : (
          <div className="space-y-2">
            {datasources.map(ds => (
              <div
                key={ds.id}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 hover:border-[var(--accent-color)]/30 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-color)]/10 flex items-center justify-center">
                      <Database size={20} className="text-[var(--accent-color)]" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-[var(--text-primary)]">{ds.name}</div>
                      <div className="text-xs text-[var(--text-muted)] truncate max-w-[300px]">{ds.apiUrl}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Test result indicator */}
                    {testResults[ds.id] && (
                      <div className={`flex items-center gap-1 text-xs ${testResults[ds.id].success ? 'text-[var(--accent-secondary)]' : 'text-red-400'}`}>
                        {testResults[ds.id].success ? <CheckCircle size={12} /> : <XCircle size={12} />}
                        {testResults[ds.id].message}
                      </div>
                    )}
                    {/* Test button */}
                    <button
                      onClick={() => handleTest(ds.id)}
                      disabled={testingId === ds.id}
                      className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-50"
                      title="测试连接"
                    >
                      <RefreshCw size={14} className={testingId === ds.id ? 'animate-spin' : ''} />
                    </button>
                    {/* Edit/Delete buttons */}
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleEdit(ds)}
                        className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
                        title="编辑"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(ds.id, ds.name)}
                        className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal */}
      {modalOpen && (
        <DatasourceEditModal
          editItem={editItem}
          onClose={() => { setModalOpen(false); setEditItem(null) }}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}

function DatasourceEditModal({ editItem, onClose, onSaved }: { editItem: DataSource | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(editItem?.name || '')
  const [apiUrl, setApiUrl] = useState(editItem?.apiUrl || '')
  const [token, setToken] = useState(editItem?.token || '')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)

  const handleTest = async () => {
    if (!apiUrl || !token) {
      setError('请填写API URL和Token后再测试')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch('/api/datasources/_test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiUrl, token }),
      })
      const d = await res.json()
      setTestResult({ success: d.success, message: d.message || (d.success ? '连接成功' : '连接失败') })
    } catch {
      setTestResult({ success: false, message: '网络错误' })
    }
    setTesting(false)
  }

  const handleSave = async () => {
    setError('')
    if (!name || !apiUrl || !token) {
      setError('请填写完整信息')
      return
    }
    setSaving(true)
    const url = editItem ? `/api/datasources/${editItem.id}` : '/api/datasources'
    const method = editItem ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, apiUrl, token }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.success) {
      onSaved()
    } else {
      setError(data.message || '保存失败')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[440px] shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{editItem ? '编辑数据源' : '添加数据源'}</h3>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">✕</button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：生产环境Zabbix"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">API URL</label>
            <input
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="http://192.168.1.100/zabbix/api_jsonrpc.php"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Token</label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Zabbix API Token"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            />
          </div>
          {/* Test button and result */}
          <div className="flex items-center gap-3">
            <button
              onClick={handleTest}
              disabled={testing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:border-[var(--accent-color)] transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={testing ? 'animate-spin' : ''} />
              测试连接
            </button>
            {testResult && (
              <span className={`text-xs ${testResult.success ? 'text-[var(--accent-secondary)]' : 'text-red-400'}`}>
                {testResult.message}
              </span>
            )}
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-[var(--border-color)]">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">取消</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity">{saving ? '保存中...' : '保存'}</button>
        </div>
      </div>
    </div>
  )
}