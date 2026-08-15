import { useState, useRef, useEffect } from 'react'
import { useChatStore } from '@/stores/chatStore'
import { Send, Loader2, Bot, User, ChevronDown, Trash2, HelpCircle, Square, Check, X, AlertTriangle, Activity, GitBranch, TrendingUp } from 'lucide-react'
import MarkdownRenderer from '@/components/MarkdownRenderer'

interface AIModel {
  id: string
  name: string
  provider: string
  modelName?: string
}

const PROVIDER_LABELS: Record<string, string> = {
  aliyun_bailian: '阿里云百炼',
  tencent_hunyuan: '腾讯混元',
  openai_compatible: 'OpenAI兼容',
}

const EXAMPLE_CATEGORIES = [
  {
    title: '告警智能分析',
    icon: AlertTriangle,
    color: '#ef4444',
    questions: [
      '当前有哪些未处理告警？按严重程度排序',
      '分析最近告警的根本原因',
    ],
  },
  {
    title: '故障自动诊断',
    icon: Activity,
    color: '#00d4ff',
    questions: [
      '哪些主机的内存使用率超过80%？',
      'Top10 CPU使用率最高的主机',
    ],
  },
  {
    title: '根因分析',
    icon: GitBranch,
    color: '#a855f7',
    questions: [
      '分析拓扑中哪些链路存在告警',
      '核心交换机下游哪些设备受影响？',
    ],
  },
  {
    title: '预测性维护',
    icon: TrendingUp,
    color: '#00ff88',
    questions: [
      '预测哪些主机磁盘空间即将耗尽',
      '分析CPU趋势，预测是否会超阈值',
    ],
  },
]

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID() } catch { /* fall through */ }
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(16)
    crypto.getRandomValues(arr)
    arr[6] = (arr[6] & 0x0f) | 0x40
    arr[8] = (arr[8] & 0x3f) | 0x80
    const parts: string[] = []
    for (let i = 0; i < 16; i++) {
      parts.push(arr[i].toString(16).padStart(2, '0'))
    }
    return `${parts.slice(0, 4).join('')}-${parts.slice(4, 6).join('')}-${parts.slice(6, 8).join('')}-${parts.slice(8, 10).join('')}-${parts.slice(10, 16).join('')}`
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function parseSSE(raw: string): { type: string; data: Record<string, unknown> } {
  let type = 'message'
  let dataStr = ''
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) type = line.slice(6).trim()
    else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
  }
  try { return { type, data: JSON.parse(dataStr) as Record<string, unknown> } }
  catch { return { type, data: { raw: dataStr } } }
}

export default function ChatPanel() {
  const {
    messages, isLoading, streaming, selectedModelId,
    addMessage, updateMessage, appendToMessage, addToolCall, updateToolCall,
    setLoading, setStreaming, setSelectedModel, clearMessages,
  } = useChatStore()
  const [input, setInput] = useState('')
  const [models, setModels] = useState<AIModel[]>([])
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const fetchModels = () => {
    fetch('/api/ai-models').then(r => r.json()).then(d => {
      if (d.success) {
        const list = d.data || []
        setModels(list)
        if (list.length > 0 && !selectedModelId) {
          setSelectedModel(list[0].id)
        }
        if (selectedModelId && !list.find((m: AIModel) => m.id === selectedModelId)) {
          setSelectedModel(list[0]?.id || null)
        }
      }
    }).catch(() => {})
  }

  useEffect(() => {
    fetchModels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isLoading])

  const selectedModel = models.find(m => m.id === selectedModelId)

  const handleSSEEvent = (type: string, data: Record<string, unknown>, msgId: string) => {
    switch (type) {
      case 'thinking': break
      case 'tool_call':
        addToolCall(msgId, {
          id: String(data.toolCallId), method: String(data.method), params: data.params as Record<string, unknown>,
          status: 'running', timestamp: Date.now(),
        })
        break
      case 'tool_result':
        updateToolCall(msgId, String(data.toolCallId), {
          status: data.success === true ? 'success' : 'error',
          summary: data.summary as string | undefined, error: data.error as string | undefined,
        })
        break
      case 'token':
        appendToMessage(msgId, String(data.content || ''))
        break
      case 'done':
        updateMessage(msgId, { streaming: false, suggestions: Array.isArray(data.suggestions) ? data.suggestions as string[] : [] })
        break
      case 'error':
        updateMessage(msgId, { content: String(data.message || '处理请求时出错'), streaming: false })
        break
    }
  }

  const handleSend = async (text?: string) => {
    const content = (text ?? input).trim()
    if (!content || isLoading) return

    setInput('')
    addMessage({ id: generateUUID(), role: 'user', content, timestamp: Date.now() })
    setLoading(true)
    setStreaming(true)

    const aiMsgId = generateUUID()
    addMessage({
      id: aiMsgId, role: 'assistant', content: '',
      timestamp: Date.now(), streaming: true, toolCalls: [],
    })

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const history = messages.map(m => ({ role: m.role, content: m.content }))
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        body: JSON.stringify({ message: content, history, modelId: selectedModelId }),
        signal: controller.signal,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let sepIdx: number
        while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
          const rawEvent = buffer.slice(0, sepIdx)
          buffer = buffer.slice(sepIdx + 2)
          const { type, data } = parseSSE(rawEvent)
          handleSSEEvent(type, data, aiMsgId)
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        updateMessage(aiMsgId, { streaming: false })
      } else {
        updateMessage(aiMsgId, {
          content: '网络请求失败，请检查后端服务是否运行。',
          streaming: false,
        })
      }
    } finally {
      abortRef.current = null
      setLoading(false)
      setStreaming(false)
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const renderContent = (msg: typeof messages[number]) => {
    if (msg.streaming) {
      return (
        <div className="whitespace-pre-wrap text-sm leading-relaxed">
          {msg.content}
          <span className="inline-block w-2 h-4 ml-0.5 bg-[var(--accent-secondary)] animate-pulse align-middle" />
        </div>
      )
    }
    return <MarkdownRenderer content={msg.content} />
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-6 py-3 border-b border-[var(--border-color)] flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--accent-color)] to-[var(--accent-secondary)] flex items-center justify-center">
          <Bot size={18} className="text-[var(--bg-primary)]" />
        </div>
        <div className="flex-1">
          <div className="text-sm font-semibold text-[var(--text-primary)]">AI 智能助手</div>
          <div className="text-xs text-[var(--text-muted)]">AIOps · 对话式运维</div>
        </div>

        {/* Model Selector */}
        <div className="relative">
          <button
            onClick={() => setModelDropdownOpen(o => !o)}
            disabled={models.length === 0}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-secondary)]/40 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-secondary)]" />
            <span className="max-w-[140px] truncate">
              {selectedModel ? selectedModel.name : (models.length === 0 ? '未配置模型' : '选择模型')}
            </span>
            <ChevronDown size={12} className={`text-[var(--text-muted)] transition-transform ${modelDropdownOpen ? 'rotate-180' : ''}`} />
          </button>
          {modelDropdownOpen && models.length > 0 && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setModelDropdownOpen(false)} />
              <div className="absolute right-0 top-full mt-1 w-56 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg shadow-xl shadow-black/40 z-20 py-1">
                {models.map(m => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedModel(m.id)
                      setModelDropdownOpen(false)
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[var(--bg-hover)] transition-colors ${m.id === selectedModelId ? 'bg-[var(--bg-hover)]' : ''}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${m.id === selectedModelId ? 'bg-[var(--accent-secondary)]' : 'bg-[var(--text-muted)]'}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-[var(--text-primary)] truncate">{m.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {PROVIDER_LABELS[m.provider] || m.provider}{m.modelName ? ` · ${m.modelName}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <button
          onClick={() => setShowHelp(s => !s)}
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:bg-[var(--bg-hover)] transition-colors"
          title="使用帮助"
        >
          <HelpCircle size={16} />
        </button>

        {messages.length > 0 && (
          <button
            onClick={clearMessages}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-[var(--bg-hover)] transition-colors"
            title="清空对话"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-4 space-y-4 min-h-0">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
            <Bot size={48} className="mb-4 opacity-30" />
            <p className="text-sm">配置好数据源和AI模型后，即可开始智能运维对话</p>
            <p className="text-xs mt-2 opacity-60">支持智能告警、故障诊断、根因分析、预测性维护、修复建议</p>
            <div className="mt-6 grid grid-cols-2 gap-3 w-full max-w-2xl">
              {EXAMPLE_CATEGORIES.map(cat => {
                const Icon = cat.icon
                return (
                  <div key={cat.title} className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-color)] p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <Icon size={13} style={{ color: cat.color }} />
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">{cat.title}</span>
                    </div>
                    <div className="space-y-1">
                      {cat.questions.map(q => (
                        <button
                          key={q}
                          onClick={() => handleSend(q)}
                          className="block w-full text-left text-[11px] px-2 py-1.5 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {messages.map(msg => (
          <div
            key={msg.id}
            className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
          >
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              msg.role === 'user'
                ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]'
                : 'bg-[var(--accent-secondary)]/20 text-[var(--accent-secondary)]'
            }`}>
              {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
            </div>
            <div className={`max-w-[75%] px-4 py-3 rounded-xl text-sm leading-relaxed ${
              msg.role === 'user'
                ? 'bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/20 text-[var(--text-primary)] rounded-tr-sm'
                : 'bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-secondary)] rounded-tl-sm'
            }`}>
              {/* Tool call badges */}
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {msg.toolCalls.map(tc => (
                    <div key={tc.id} className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border font-mono ${
                      tc.status === 'running' ? 'border-[var(--accent-color)]/40 bg-[var(--accent-color)]/10 text-[var(--accent-color)]' :
                      tc.status === 'success' ? 'border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/10 text-[var(--accent-secondary)]' :
                      'border-red-500/40 bg-red-500/10 text-red-400'
                    }`}>
                      {tc.status === 'running' && <Loader2 size={10} className="animate-spin" />}
                      {tc.status === 'success' && <Check size={10} />}
                      {tc.status === 'error' && <X size={10} />}
                      <span>{tc.method}</span>
                      {tc.summary && <span className="opacity-70 font-sans">· {tc.summary}</span>}
                    </div>
                  ))}
                </div>
              )}
              {/* Content */}
              {renderContent(msg)}
              {/* Suggestion chips */}
              {msg.suggestions && msg.suggestions.length > 0 && !msg.streaming && (
                <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-[var(--border-color)]/50">
                  {msg.suggestions.map((s, i) => (
                    <button key={i} onClick={() => handleSend(s)}
                      className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--accent-color)]/40 hover:text-[var(--text-secondary)] transition-colors">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {isLoading && messages.length > 0 && !messages[messages.length - 1]?.streaming && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-secondary)]/20 flex items-center justify-center shrink-0">
              <Bot size={16} className="text-[var(--accent-secondary)]" />
            </div>
            <div className="px-4 py-3 rounded-xl bg-[var(--bg-hover)] border border-[var(--border-color)] rounded-tl-sm">
              <Loader2 size={18} className="animate-spin text-[var(--accent-secondary)]" />
            </div>
          </div>
        )}
      </div>

      {/* Help Panel */}
      {showHelp && (
        <div className="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-input)] text-xs text-[var(--text-secondary)] shrink-0">
          <div className="font-semibold text-[var(--text-secondary)] mb-1.5">AIOps 五大能力</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1">
            <div>• <span className="text-[#ef4444]">智能告警</span>：查询告警，按严重程度分类</div>
            <div>• <span className="text-[var(--accent-color)]">故障诊断</span>：关联主机/指标/历史数据定位异常</div>
            <div>• <span className="text-[#a855f7]">根因分析</span>：结合拓扑链路分析告警传播</div>
            <div>• <span className="text-[var(--accent-secondary)]">预测性维护</span>：分析趋势预测资源耗尽风险</div>
            <div>• <span className="text-[#facc15]">修复建议</span>：根据诊断结果给出可执行方案</div>
            <div>• <span className="text-[var(--text-secondary)]">拓扑感知</span>：AI 知道你监控了哪些设备</div>
          </div>
          <div className="mt-2 text-[var(--text-muted)]">提示：AI 会自动多次调用 Zabbix API 组合查询，进度会实时显示在回复上方。</div>
        </div>
      )}

      {/* Input */}
      <div className="p-4 border-t border-[var(--border-color)] shrink-0">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入您的问题，例如：当前有哪些未处理告警？"
            className="flex-1 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-lg px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            disabled={isLoading}
          />
          {streaming ? (
            <button
              onClick={handleStop}
              className="px-4 py-2.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-400 text-sm hover:bg-red-500/30 transition-colors flex items-center gap-1.5"
            >
              <Square size={14} /> 停止
            </button>
          ) : (
            <button
              onClick={() => handleSend()}
              disabled={isLoading || !input.trim()}
              className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-[var(--accent-color)] to-[var(--accent-secondary)] text-[var(--bg-primary)] font-semibold text-sm hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed transition-opacity flex items-center gap-1.5"
            >
              <Send size={16} />
              发送
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
