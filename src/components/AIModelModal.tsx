import { useState } from 'react'
import { X, Cpu, Key, Globe } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

const PROVIDERS = [
  { value: 'aliyun_bailian', label: '阿里云百炼', defaultModel: 'qwen-plus' },
  { value: 'tencent_hunyuan', label: '腾讯混元', defaultModel: 'hunyuan-lite' },
  { value: 'openai_compatible', label: 'OpenAI兼容', defaultModel: 'gpt-3.5-turbo' },
]

export default function AIModelModal({ open, onClose, onSaved }: Props) {
  const [name, setName] = useState('')
  const [provider, setProvider] = useState('aliyun_bailian')
  const [apiKey, setApiKey] = useState('')
  const [apiUrl, setApiUrl] = useState('')
  const [modelName, setModelName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!open) return null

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
    const res = await fetch('/api/ai-models', {
      method: 'POST',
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
      setName('')
      setApiKey('')
      setApiUrl('')
      setModelName('')
      onSaved()
      onClose()
    } else {
      setError(data.message || '保存失败')
    }
  }

  const handleProviderChange = (val: string) => {
    setProvider(val)
    const p = PROVIDERS.find(p => p.value === val)
    if (p) setModelName(p.defaultModel)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl w-[440px] shadow-2xl shadow-[var(--accent-secondary)]/5">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2">
            <Cpu size={18} className="text-[var(--accent-secondary)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">添加 AI 模型</h3>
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
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
              <Key size={12} />
              API Key
            </label>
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
              <label className="block text-xs text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                <Globe size={12} />
                API 地址
              </label>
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
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-secondary)] to-[var(--accent-color)] text-[var(--bg-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}