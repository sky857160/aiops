import { useState, useEffect } from 'react'
import { Plus, Trash2, Pencil, Bot } from 'lucide-react'

interface AIModel {
  id: string
  name: string
  provider: string
  apiKey: string
  apiUrl?: string
  modelName?: string
  createdAt: string
}

const PROVIDERS = [
  { value: 'aliyun_bailian', label: '阿里云百炼', defaultModel: 'qwen-plus' },
  { value: 'tencent_hunyuan', label: '腾讯混元', defaultModel: 'hunyuan-lite' },
  { value: 'openai_compatible', label: 'OpenAI兼容', defaultModel: 'gpt-3.5-turbo' },
]

export default function AIModelList() {
  const [models, setModels] = useState<AIModel[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editItem, setEditItem] = useState<AIModel | null>(null)

  const fetchModels = () => {
    fetch('/api/ai-models').then(r => r.json()).then(d => {
      if (d.success) setModels(d.data)
    }).catch(() => {})
  }

  useEffect(() => {
    fetchModels()
  }, [])

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`确定删除AI模型"${name}"？`)) return
    await fetch(`/api/ai-models/${id}`, { method: 'DELETE' })
    fetchModels()
  }

  const handleEdit = (m: AIModel) => {
    setEditItem(m)
    setModalOpen(true)
  }

  const handleAdd = () => {
    setEditItem(null)
    setModalOpen(true)
  }

  const handleSaved = () => {
    fetchModels()
    setModalOpen(false)
    setEditItem(null)
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 p-6">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-lg font-bold text-[var(--accent-secondary)] mb-2">AI 模型管理</h2>
        <p className="text-xs text-[var(--text-muted)]">配置和管理智能运维助手使用的AI模型</p>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-end mb-4">
        <button
          onClick={handleAdd}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-secondary)]/10 border border-[var(--accent-border)] text-sm text-[var(--accent-secondary)] hover:bg-[var(--accent-secondary)]/20 transition-colors"
        >
          <Plus size={16} />
          添加AI模型
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {models.length === 0 ? (
          <div className="text-center py-12 text-[var(--text-muted)]">
            <Bot size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-sm">暂无AI模型</p>
            <p className="text-xs mt-1">点击上方"添加AI模型"按钮新建</p>
          </div>
        ) : (
          <div className="space-y-2">
            {models.map(m => (
              <div
                key={m.id}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 hover:border-[var(--accent-secondary)]/30 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-secondary)]/10 flex items-center justify-center">
                      <Bot size={20} className="text-[var(--accent-secondary)]" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-[var(--text-primary)]">{m.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {PROVIDERS.find(p => p.value === m.provider)?.label || m.provider}
                        {m.modelName && ` · ${m.modelName}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleEdit(m)}
                      className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
                      title="编辑"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(m.id, m.name)}
                      className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors"
                      title="删除"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal */}
      {modalOpen && (
        <AIModelEditModal
          editItem={editItem}
          onClose={() => { setModalOpen(false); setEditItem(null) }}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}

function AIModelEditModal({ editItem, onClose, onSaved }: { editItem: AIModel | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(editItem?.name || '')
  const [provider, setProvider] = useState(editItem?.provider || 'aliyun_bailian')
  const [apiKey, setApiKey] = useState(editItem?.apiKey || '')
  const [apiUrl, setApiUrl] = useState(editItem?.apiUrl || '')
  const [modelName, setModelName] = useState(editItem?.modelName || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSave = async () => {
    setError('')
    if (!name || !apiKey) {
      setError('请填写名称和API Key')
      return
    }
    if (provider === 'openai_compatible' && !apiUrl) {
      setError('OpenAI兼容模式需要填写API地址')
      return
    }
    setSaving(true)
    const url = editItem ? `/api/ai-models/${editItem.id}` : '/api/ai-models'
    const method = editItem ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        provider,
        apiKey,
        apiUrl: provider === 'openai_compatible' ? apiUrl : undefined,
        modelName: modelName || undefined,
      }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.success) {
      onSaved()
    } else {
      setError(data.message || '保存失败')
    }
  }

  const handleProviderChange = (val: string) => {
    setProvider(val)
    const p = PROVIDERS.find(p => p.value === val)
    if (p && !modelName) setModelName(p.defaultModel)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[440px] shadow-2xl shadow-[var(--accent-secondary)]/5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{editItem ? '编辑 AI 模型' : '添加 AI 模型'}</h3>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">✕</button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：我的百炼模型"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">模型类型</label>
            <select
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value)}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
            >
              {PROVIDERS.map(p => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="输入API Key"
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">模型名称（可选）</label>
            <input
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder={PROVIDERS.find(p => p.value === provider)?.defaultModel || ''}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
            />
          </div>
          {provider === 'openai_compatible' && (
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1.5">API 地址</label>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://api.openai.com/v1/chat/completions"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
              />
            </div>
          )}
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-[var(--border-color)]">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">取消</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-secondary)] to-[var(--accent-color)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity">{saving ? '保存中...' : '保存'}</button>
        </div>
      </div>
    </div>
  )
}