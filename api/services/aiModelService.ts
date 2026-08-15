import crypto from 'crypto'
import db from '../db.js'

export interface AIModel {
  id: string
  name: string
  provider: 'aliyun_bailian' | 'tencent_hunyuan' | 'openai_compatible'
  apiKey: string
  apiUrl?: string
  modelName?: string
  createdAt: string
}

interface AIModelRow {
  id: string
  name: string
  provider: 'aliyun_bailian' | 'tencent_hunyuan' | 'openai_compatible'
  api_key: string
  api_url: string | null
  model_name: string | null
  created_at: string
}

export function getAll(): AIModel[] {
  const rows = db.prepare('SELECT * FROM ai_models ORDER BY created_at DESC').all() as AIModelRow[]
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    provider: r.provider,
    apiKey: r.api_key,
    apiUrl: r.api_url,
    modelName: r.model_name,
    createdAt: r.created_at,
  }))
}

export function create(data: {
  name: string
  provider: string
  apiKey: string
  apiUrl?: string
  modelName?: string
}): AIModel {
  const id = crypto.randomUUID()
  db.prepare(
    'INSERT INTO ai_models (id, name, provider, api_key, api_url, model_name) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, data.name, data.provider, data.apiKey, data.apiUrl || null, data.modelName || null)
  const row = db.prepare('SELECT * FROM ai_models WHERE id = ?').get(id) as AIModelRow
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    apiKey: row.api_key,
    apiUrl: row.api_url ?? undefined,
    modelName: row.model_name ?? undefined,
    createdAt: row.created_at,
  }
}

export function remove(id: string): boolean {
  const result = db.prepare('DELETE FROM ai_models WHERE id = ?').run(id)
  return result.changes > 0
}

export function update(id: string, data: {
  name: string
  provider: string
  apiKey: string
  apiUrl?: string
  modelName?: string
}): AIModel | null {
  db.prepare(
    'UPDATE ai_models SET name = ?, provider = ?, api_key = ?, api_url = ?, model_name = ? WHERE id = ?'
  ).run(data.name, data.provider, data.apiKey, data.apiUrl || null, data.modelName || null, id)
  const row = db.prepare('SELECT * FROM ai_models WHERE id = ?').get(id) as AIModelRow | undefined
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    apiKey: row.api_key,
    apiUrl: row.api_url ?? undefined,
    modelName: row.model_name ?? undefined,
    createdAt: row.created_at,
  }
}

export interface AIProviderConfig {
  apiKey: string
  apiUrl: string
  modelName: string
  name: string
}

export function getProviderConfig(modelId?: string | null): AIProviderConfig | null {
  const models = getAll()
  if (models.length === 0) return null

  let model = modelId ? models.find(m => m.id === modelId) : undefined
  if (!model) model = models[0]

  let apiUrl: string
  let modelName: string
  switch (model.provider) {
    case 'aliyun_bailian':
      apiUrl = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
      modelName = model.modelName || 'qwen-plus'
      break
    case 'tencent_hunyuan':
      apiUrl = 'https://api.hunyuan.cloud.tencent.com/v1/chat/completions'
      modelName = model.modelName || 'hunyuan-lite'
      break
    case 'openai_compatible':
      apiUrl = model.apiUrl || 'https://api.openai.com/v1/chat/completions'
      modelName = model.modelName || 'gpt-3.5-turbo'
      break
    default:
      return null
  }

  return { apiKey: model.apiKey, apiUrl, modelName, name: model.name }
}

export async function callAIModel(messages: { role: string; content: string }[], modelId?: string | null): Promise<string> {
  const config = getProviderConfig(modelId)
  if (!config) {
    throw new Error('未配置AI模型')
  }

  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.modelName,
      messages,
      temperature: 0.7,
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    console.error('AI API error:', response.status, errText)
    throw new Error(`AI模型调用失败(${response.status})`)
  }

  const data = await response.json()
  return data.choices?.[0]?.message?.content || ''
}