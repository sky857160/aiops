import { create } from 'zustand'

interface ToolCall {
  id: string
  method: string
  params: Record<string, unknown>
  status: 'running' | 'success' | 'error'
  summary?: string
  error?: string
  timestamp: number
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  toolCalls?: ToolCall[]
  streaming?: boolean
  suggestions?: string[]
}

interface ChatState {
  messages: ChatMessage[]
  isLoading: boolean
  streaming: boolean
  selectedModelId: string | null
  addMessage: (msg: ChatMessage) => void
  updateMessage: (id: string, updates: Partial<ChatMessage>) => void
  appendToMessage: (id: string, delta: string) => void
  addToolCall: (messageId: string, toolCall: ToolCall) => void
  updateToolCall: (messageId: string, toolCallId: string, updates: Partial<ToolCall>) => void
  setLoading: (loading: boolean) => void
  setStreaming: (streaming: boolean) => void
  setSelectedModel: (id: string | null) => void
  clearMessages: () => void
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  isLoading: false,
  streaming: false,
  selectedModelId: null,
  addMessage: (msg) => set((state) => ({ messages: [...state.messages, msg] })),
  updateMessage: (id, updates) => set((state) => ({
    messages: state.messages.map(m => m.id === id ? { ...m, ...updates } : m),
  })),
  appendToMessage: (id, delta) => set((state) => ({
    messages: state.messages.map(m =>
      m.id === id ? { ...m, content: m.content + delta } : m
    ),
  })),
  addToolCall: (messageId, toolCall) => set((state) => ({
    messages: state.messages.map(m =>
      m.id === messageId
        ? { ...m, toolCalls: [...(m.toolCalls || []), toolCall] }
        : m
    ),
  })),
  updateToolCall: (messageId, toolCallId, updates) => set((state) => ({
    messages: state.messages.map(m =>
      m.id === messageId
        ? { ...m, toolCalls: (m.toolCalls || []).map(tc =>
            tc.id === toolCallId ? { ...tc, ...updates } : tc
          ) }
        : m
    ),
  })),
  setLoading: (loading) => set({ isLoading: loading }),
  setStreaming: (streaming) => set({ streaming }),
  setSelectedModel: (id) => set({ selectedModelId: id }),
  clearMessages: () => set({ messages: [] }),
}))
