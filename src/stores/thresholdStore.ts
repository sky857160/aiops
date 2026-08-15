import { create } from 'zustand'

export interface ThresholdLevel {
  id: string
  name: string          // e.g. "正常", "警告", "严重", "紧急"
  maxValue: number      // 上限百分比，如 60, 80, 90
  color: string         // 颜色值，如 "#00ff88"
}

// 自定义规则：按监控项名称或 key_ 通配匹配
export interface ThresholdRule {
  id: string
  name: string
  matchName?: string
  matchKey?: string
  levels: ThresholdLevel[]
}

export interface ScopeThresholdConfig {
  cpu?: ThresholdLevel[]
  mem?: ThresholdLevel[]
  disk?: ThresholdLevel[]
  temp?: ThresholdLevel[]
  custom?: ThresholdRule[]
}

export interface ThresholdConfig {
  global: ScopeThresholdConfig
  templates: Record<string, ScopeThresholdConfig>
  hosts: Record<string, ScopeThresholdConfig>
}

// 默认阈值配置
const defaultThresholds: ThresholdConfig = {
  global: {
    cpu: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    mem: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    disk: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    temp: [
      { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
      { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
      { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
      { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
    ],
    custom: [],
  },
  templates: {},
  hosts: {},
}

function migrateThresholdConfig(raw: unknown): ThresholdConfig {
  if (!raw || typeof raw !== 'object') return defaultThresholds
  const r = raw as Record<string, unknown>
  const globalRaw = r.global
  if (globalRaw && typeof globalRaw === 'object') {
    const g = globalRaw as Record<string, unknown>
    if (Array.isArray(g.cpu) || Array.isArray(g.mem) || Array.isArray(g.disk)) {
      return {
        global: {
          cpu: (g.cpu as ThresholdLevel[]) || defaultThresholds.global.cpu,
          mem: (g.mem as ThresholdLevel[]) || defaultThresholds.global.mem,
          disk: (g.disk as ThresholdLevel[]) || defaultThresholds.global.disk,
          temp: (g.temp as ThresholdLevel[]) || defaultThresholds.global.temp,
          custom: (g.custom as ThresholdRule[]) || [],
        },
        templates: (r.templates as Record<string, ScopeThresholdConfig>) || {},
        hosts: (r.hosts as Record<string, ScopeThresholdConfig>) || {},
      }
    }
  }
  return {
    global: {
      cpu: (r.cpu as ThresholdLevel[]) || defaultThresholds.global.cpu,
      mem: (r.mem as ThresholdLevel[]) || defaultThresholds.global.mem,
      disk: (r.disk as ThresholdLevel[]) || defaultThresholds.global.disk,
      temp: (r.temp as ThresholdLevel[]) || defaultThresholds.global.temp,
      custom: [],
    },
    templates: {},
    hosts: {},
  }
}

function isCpuMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isCpu = n.includes('cpu') || k.includes('cpu')
  const isUsage = ['usage', 'utilization', '使用率', '使用', '利用率', 'pused'].some(p => n.includes(p) || k.includes(p))
  return isCpu && isUsage
}

function isMemoryMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isMem = n.includes('memory') || n.includes('mem') || n.includes('内存') ||
                k.includes('memory') || k.includes('mem') || k.includes('vm.memory')
  const isUsage = ['usage', 'utilization', '使用率', '使用', '利用率', 'pused'].some(p => n.includes(p) || k.includes(p))
  return isMem && isUsage
}

function isDiskMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  const isDisk = n.includes('disk') || n.includes('磁盘') || n.includes('space') || n.includes('空间') ||
                 k.includes('disk') || k.includes('vfs.fs') || k.includes('space')
  const isUsage = ['usage', 'utilization', '使用率', '使用', '利用率', 'pused'].some(p => n.includes(p) || k.includes(p))
  return isDisk && isUsage
}

function isTempMetric(name: string, key: string): boolean {
  const n = name.toLowerCase()
  const k = key.toLowerCase()
  return n.includes('temp') || n.includes('温度') || n.includes('thermal') ||
         k.includes('temp') || k.includes('thermal')
}

function globMatch(text: string, pattern: string | undefined): boolean {
  if (!pattern) return true
  if (!text) return false
  const regex = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i')
  return regex.test(text)
}

interface ThresholdState {
  thresholds: ThresholdConfig
  loaded: boolean

  // 全局 CPU/内存/磁盘便捷操作
  addLevel: (type: 'cpu' | 'mem' | 'disk' | 'temp', level: ThresholdLevel, scope?: 'global' | 'template' | 'host', scopeId?: string) => void
  updateLevel: (type: 'cpu' | 'mem' | 'disk' | 'temp', id: string, updates: Partial<ThresholdLevel>, scope?: 'global' | 'template' | 'host', scopeId?: string) => void
  removeLevel: (type: 'cpu' | 'mem' | 'disk' | 'temp', id: string, scope?: 'global' | 'template' | 'host', scopeId?: string) => void
  reorderLevels: (type: 'cpu' | 'mem' | 'disk' | 'temp', levels: ThresholdLevel[], scope?: 'global' | 'template' | 'host', scopeId?: string) => void

  // 作用域配置
  setScopeConfig: (scope: 'template' | 'host', scopeId: string, config: ScopeThresholdConfig) => void
  removeScopeConfig: (scope: 'template' | 'host', scopeId: string) => void

  // 自定义规则
  addCustomRule: (rule: ThresholdRule, scope?: 'global' | 'template' | 'host', scopeId?: string) => void
  updateCustomRule: (id: string, updates: Partial<ThresholdRule>, scope?: 'global' | 'template' | 'host', scopeId?: string) => void
  removeCustomRule: (id: string, scope?: 'global' | 'template' | 'host', scopeId?: string) => void

  getThresholdColor: (name: string, key: string, value: number | null, templateId?: string, hostid?: string) => string
  loadFromServer: () => Promise<void>
}

// 从 localStorage 加载配置（降级缓存）
const loadFromStorage = (): ThresholdConfig | null => {
  try {
    const stored = localStorage.getItem('threshold_config')
    if (stored) {
      return migrateThresholdConfig(JSON.parse(stored))
    }
  } catch { /* ignore */ }
  return null
}

// 保存到 localStorage
const saveToStorage = (config: ThresholdConfig) => {
  try {
    localStorage.setItem('threshold_config', JSON.stringify(config))
  } catch { /* ignore */ }
}

// 保存到后端
const saveToServer = async (config: ThresholdConfig) => {
  try {
    await fetch('/api/host-config/thresholds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    })
  } catch { /* ignore */ }
}

const isValidConfig = (config: unknown): config is ThresholdConfig => {
  if (!config || typeof config !== 'object') return false
  const c = config as Record<string, unknown>
  if (!c.global || typeof c.global !== 'object') return false
  const g = c.global as Record<string, unknown>
  return Array.isArray(g.cpu) && Array.isArray(g.mem) && Array.isArray(g.disk) && Array.isArray(g.temp)
}

function getScope(config: ThresholdConfig, scope: 'global' | 'template' | 'host', scopeId?: string): ScopeThresholdConfig {
  if (scope === 'global') return config.global
  if (scope === 'template' && scopeId) return config.templates[scopeId] || {}
  if (scope === 'host' && scopeId) return config.hosts[scopeId] || {}
  return config.global
}

function setScope(config: ThresholdConfig, scope: 'global' | 'template' | 'host', scopeId: string | undefined, value: ScopeThresholdConfig): ThresholdConfig {
  if (scope === 'global') {
    return { ...config, global: value }
  }
  if (scope === 'template' && scopeId) {
    const templates = { ...config.templates, [scopeId]: value }
    return { ...config, templates }
  }
  if (scope === 'host' && scopeId) {
    const hosts = { ...config.hosts, [scopeId]: value }
    return { ...config, hosts }
  }
  return config
}

function getLevels(scope: ScopeThresholdConfig, type: 'cpu' | 'mem' | 'disk' | 'temp'): ThresholdLevel[] {
  return scope[type] || []
}

function setLevels(scope: ScopeThresholdConfig, type: 'cpu' | 'mem' | 'disk' | 'temp', levels: ThresholdLevel[]): ScopeThresholdConfig {
  return { ...scope, [type]: levels }
}

function getColorByLevels(value: number | null, levels: ThresholdLevel[]): string {
  if (value === null || levels.length === 0) return '#2a3a5a'
  const sorted = [...levels].sort((a, b) => b.maxValue - a.maxValue)
  for (const level of sorted) {
    if (value >= level.maxValue) {
      return level.color
    }
  }
  const minLevel = levels.reduce((min, l) => l.maxValue < min.maxValue ? l : min, levels[0])
  return minLevel?.color || '#00ff88'
}

function findApplicableThreshold(
  name: string,
  key: string,
  thresholds: ThresholdConfig,
  templateId?: string,
  hostid?: string
): { levels: ThresholdLevel[]; name: string } | null {
  const scopes: ScopeThresholdConfig[] = []
  if (hostid && thresholds.hosts[hostid]) scopes.push(thresholds.hosts[hostid])
  if (templateId && thresholds.templates[templateId]) scopes.push(thresholds.templates[templateId])
  scopes.push(thresholds.global)

  for (const scope of scopes) {
    if (isCpuMetric(name, key) && scope.cpu && scope.cpu.length > 0) {
      return { levels: scope.cpu, name: 'CPU' }
    }
    if (isMemoryMetric(name, key) && scope.mem && scope.mem.length > 0) {
      return { levels: scope.mem, name: '内存' }
    }
    if (isDiskMetric(name, key) && scope.disk && scope.disk.length > 0) {
      return { levels: scope.disk, name: '磁盘' }
    }
    if (isTempMetric(name, key) && scope.temp && scope.temp.length > 0) {
      return { levels: scope.temp, name: '温度' }
    }
    if (scope.custom) {
      for (const rule of scope.custom) {
        if (!rule.levels || rule.levels.length === 0) continue
        const hasName = !!rule.matchName
        const hasKey = !!rule.matchKey
        let matched = false
        if (hasName && hasKey) matched = globMatch(name, rule.matchName) && globMatch(key, rule.matchKey)
        else if (hasName) matched = globMatch(name, rule.matchName)
        else if (hasKey) matched = globMatch(key, rule.matchKey)
        if (matched) {
          return { levels: rule.levels, name: rule.name }
        }
      }
    }
  }
  return null
}

export const useThresholdStore = create<ThresholdState>((set, get) => ({
  thresholds: loadFromStorage() || defaultThresholds,
  loaded: false,

  loadFromServer: async () => {
    try {
      const res = await fetch('/api/host-config/thresholds')
      const d = await res.json()
      if (d.success && isValidConfig(d.data)) {
        const config = migrateThresholdConfig(d.data)
        saveToStorage(config)
        set({ thresholds: config, loaded: true })
        return
      }
    } catch { /* ignore */ }
    set({ loaded: true })
  },

  addLevel: (type, level, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const newLevels = [...getLevels(currentScope, type), level].sort((a, b) => a.maxValue - b.maxValue)
      const newScope = setLevels(currentScope, type, newLevels)
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  updateLevel: (type, id, updates, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const newLevels = getLevels(currentScope, type).map(l => l.id === id ? { ...l, ...updates } : l).sort((a, b) => a.maxValue - b.maxValue)
      const newScope = setLevels(currentScope, type, newLevels)
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  removeLevel: (type, id, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const newLevels = getLevels(currentScope, type).filter(l => l.id !== id)
      const newScope = setLevels(currentScope, type, newLevels)
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  reorderLevels: (type, levels, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const newLevels = [...levels].sort((a, b) => a.maxValue - b.maxValue)
      const newScope = setLevels(currentScope, type, newLevels)
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  setScopeConfig: (scope, scopeId, config) => {
    set((state) => {
      const newThresholds = setScope(state.thresholds, scope, scopeId, config)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  removeScopeConfig: (scope, scopeId) => {
    set((state) => {
      const newThresholds = { ...state.thresholds }
      if (scope === 'template') {
        const templates = { ...newThresholds.templates }
        delete templates[scopeId]
        newThresholds.templates = templates
      } else if (scope === 'host') {
        const hosts = { ...newThresholds.hosts }
        delete hosts[scopeId]
        newThresholds.hosts = hosts
      }
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  addCustomRule: (rule, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const custom = [...(currentScope.custom || []), rule]
      const newScope = { ...currentScope, custom }
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  updateCustomRule: (id, updates, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const custom = (currentScope.custom || []).map(r => r.id === id ? { ...r, ...updates } : r)
      const newScope = { ...currentScope, custom }
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  removeCustomRule: (id, scope = 'global', scopeId) => {
    set((state) => {
      const currentScope = getScope(state.thresholds, scope, scopeId)
      const custom = (currentScope.custom || []).filter(r => r.id !== id)
      const newScope = { ...currentScope, custom }
      const newThresholds = setScope(state.thresholds, scope, scopeId, newScope)
      saveToStorage(newThresholds)
      saveToServer(newThresholds)
      return { thresholds: newThresholds }
    })
  },

  getThresholdColor: (name, key, value, templateId, hostid) => {
    const hit = findApplicableThreshold(name, key, get().thresholds, templateId, hostid)
    if (!hit) return '#2a3a5a'
    return getColorByLevels(value, hit.levels)
  },
}))
