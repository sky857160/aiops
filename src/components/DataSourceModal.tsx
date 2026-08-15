import { useState, useEffect } from 'react'
import { X, Globe, Key, CheckCircle2, Loader2 } from 'lucide-react'

export interface DataSource {
  id: string
  name: string
  apiUrl: string
  token: string
  createdAt: string
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
  editItem?: DataSource | null
}

export default function DataSourceModal({ open, onClose, onSaved, editItem }: Props) {
  const [name, setName] = useState('')
  const [apiUrl, setApiUrl] = useState('')
  const [token, setToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null)

  const isEdit = !!editItem

  useEffect(() => {
    if (editItem) {
      setName(editItem.name)
      setApiUrl(editItem.apiUrl)
      setToken(editItem.token)
    } else {
      setName('')
      setApiUrl('')
      setToken('')
    }
    setError('')
    setTestResult(null)
  }, [editItem, open])

  if (!open) return null

  const handleTestConnection = async () => {
    if (!apiUrl || !token) {
      setError('请先填写API URL和Token')
      return
    }
    setError('')
    setTestResult(null)
    setTesting(true)
    try {
      const res = await fetch('/api/datasources/_test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiUrl, token }),
      })
      const data = await res.json()
      setTestResult(data)
    } catch {
      setTestResult({ success: false, message: '测试请求失败' })
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    setError('')
    if (!name || !apiUrl || !token) {
      setError('请填写所有字段')
      return
    }
    setSaving(true)
    const url = isEdit ? `/api/datasources/${editItem.id}` : '/api/datasources'
    const method = isEdit ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, apiUrl, token }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.success) {
      setName('')
      setApiUrl('')
      setToken('')
      onSaved()
      onClose()
    } else {
      setError(data.message || '保存失败')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[440px] shadow-2xl shadow-[var(--accent-color)]/5">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2">
            <Globe size={18} className="text-[var(--accent-color)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {isEdit ? '编辑 Zabbix 数据源' : '添加 Zabbix 数据源'}
            </h3>
          </div>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
            <X size={18} />
          </button>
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
              placeholder="http://zabbix.example.com/api_jsonrpc.php"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
              <Key size={12} />
              API Token
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="输入Zabbix API Token"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          {testResult && (
            <div className={`flex items-center gap-2 text-xs rounded-lg px-3 py-2 ${
              testResult.success
                ? 'bg-[var(--accent-secondary)]/5 border border-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]'
                : 'bg-red-400/5 border border-red-400/20 text-red-400'
            }`}>
              <CheckCircle2 size={14} />
              {testResult.message}
            </div>
          )}
        </div>
        <div className="flex justify-between px-5 py-4 border-t border-[var(--border-color)]">
          <button
            onClick={handleTestConnection}
            disabled={testing}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--accent-color)] disabled:opacity-50 transition-colors"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
            测试连接
          </button>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}