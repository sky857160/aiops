import { create } from 'zustand'

// 模板指标配置 - 选中的关键指标
export interface TemplateMetricConfig {
  templateId: string
  templateName: string
  selectedItems: SelectedItem[]  // 选中的监控项
}

export interface SelectedItem {
  itemid: string
  name: string
  key: string
  units: string
  isPrototype: boolean  // 是否是自动发现的监控项原型
}

interface TemplateMetricState {
  configs: TemplateMetricConfig[]
  loaded: boolean
  
  // 操作方法
  setConfig: (templateId: string, templateName: string, items: SelectedItem[]) => void
  removeConfig: (templateId: string) => void
  clearAll: () => void
  
  // 获取方法
  getConfigByTemplate: (templateId: string) => TemplateMetricConfig | undefined
  getAllSelectedKeys: () => Record<string, string[]>  // 按模板返回键值模式列表
  
  // 加载保存
  loadFromServer: () => Promise<void>
}

// 保存到localStorage和服务器
const saveToStorage = async (configs: TemplateMetricConfig[]) => {
  localStorage.setItem('template_metric_config', JSON.stringify(configs))
  try {
    await fetch('/api/host-config/template-metrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configs)
    })
  } catch (e) {
    console.error('保存模板指标配置失败:', e)
  }
}

export const useTemplateMetricStore = create<TemplateMetricState>((set, get) => ({
  configs: [],
  loaded: false,

  loadFromServer: async () => {
    try {
      const res = await fetch('/api/host-config/template-metrics')
      const d = await res.json()
      if (d.success && d.data) {
        localStorage.setItem('template_metric_config', JSON.stringify(d.data))
        set({ configs: d.data, loaded: true })
      } else {
        // 从localStorage加载
        const saved = localStorage.getItem('template_metric_config')
        if (saved) {
          set({ configs: JSON.parse(saved), loaded: true })
        } else {
          set({ configs: [], loaded: true })
        }
      }
    } catch {
      // 从localStorage加载
      const saved = localStorage.getItem('template_metric_config')
      if (saved) {
        set({ configs: JSON.parse(saved), loaded: true })
      } else {
        set({ configs: [], loaded: true })
      }
    }
  },

  setConfig: (templateId, templateName, items) => {
    set(state => {
      const existing = state.configs.find(c => c.templateId === templateId)
      let newConfigs: TemplateMetricConfig[]
      
      if (existing) {
        // 更新现有配置
        newConfigs = state.configs.map(c => 
          c.templateId === templateId 
            ? { ...c, selectedItems: items }
            : c
        )
      } else {
        // 添加新配置
        newConfigs = [...state.configs, {
          templateId,
          templateName,
          selectedItems: items
        }]
      }
      
      saveToStorage(newConfigs)
      return { configs: newConfigs }
    })
  },

  removeConfig: (templateId) => {
    set(state => {
      const newConfigs = state.configs.filter(c => c.templateId !== templateId)
      saveToStorage(newConfigs)
      return { configs: newConfigs }
    })
  },

  clearAll: () => {
    saveToStorage([])
    set({ configs: [] })
  },

  getConfigByTemplate: (templateId) => {
    return get().configs.find(c => c.templateId === templateId)
  },

  getAllSelectedKeys: () => {
    const result: Record<string, string[]> = {}
    for (const config of get().configs) {
      result[config.templateId] = config.selectedItems.map(item => {
        // 将监控项key转换为通配符模式
        return item.key.replace(/\{#[A-Z]+\}/g, '*')
      })
    }
    return result
  },
}))