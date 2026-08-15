import crypto from 'crypto'
import db from '../db.js'

export type PanelCardType = 'gauge' | 'wave' | 'temp' | 'power' | 'fanStatus' | 'fanSpeed' | 'uptime' | 'portStatus' | 'line' | 'stackedLine' | 'stackedLine2' | 'diskCapacity' | 'table' | 'ring'

export interface PanelCardConfig {
  id: string
  type: PanelCardType
  title: string
  metricSource: 'preset' | 'template'
  metricValue: string
  metricValues?: string[]
  metricValueUsed?: string
  metricValueFree?: string
  metricValueTotal?: string
  metricName?: string
  showTitle?: boolean
  gaugeTheme?: string
  normalValues?: string
}

export interface PanelLayout {
  i: string
  x: number
  y: number
  w: number
  h: number
}

export interface PanelPage {
  id: string
  name: string
  cards: PanelCardConfig[]
  layouts: PanelLayout[]
}

export interface TemplatePanelConfig {
  pages: PanelPage[]
  // 兼容旧版单页配置
  cards?: PanelCardConfig[]
  layouts?: PanelLayout[]
}

const DEFAULT_CONFIG: TemplatePanelConfig = { pages: [] }

function generateId(): string {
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

function migrateLegacyConfig(parsed: Partial<TemplatePanelConfig>): TemplatePanelConfig {
  if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
    return {
      pages: parsed.pages.map(p => ({
        id: p.id || generateId(),
        name: p.name || '默认页面',
        cards: Array.isArray(p.cards) ? p.cards : [],
        layouts: Array.isArray(p.layouts) ? p.layouts : [],
      })),
    }
  }
  if (Array.isArray(parsed.cards) && parsed.cards.length > 0) {
    return {
      pages: [{
        id: generateId(),
        name: '默认页面',
        cards: parsed.cards,
        layouts: Array.isArray(parsed.layouts) ? parsed.layouts : [],
      }],
    }
  }
  return { pages: [] }
}

export function getConfig(templateid: string): TemplatePanelConfig {
  try {
    const row = db.prepare('SELECT config FROM template_panel_configs WHERE templateid = ?').get(templateid) as { config: string } | undefined
    if (!row) return DEFAULT_CONFIG
    const parsed = JSON.parse(row.config) as Partial<TemplatePanelConfig>
    return migrateLegacyConfig(parsed)
  } catch (e: unknown) {
    console.error('[TemplatePanel] getConfig error:', e instanceof Error ? e.message : String(e))
    return DEFAULT_CONFIG
  }
}

export function saveConfig(templateid: string, config: TemplatePanelConfig): void {
  const normalized: TemplatePanelConfig = {
    pages: (config.pages || []).map(p => ({
      id: p.id,
      name: p.name,
      cards: p.cards || [],
      layouts: p.layouts || [],
    })),
  }
  const json = JSON.stringify(normalized)
  db.prepare(`
    INSERT INTO template_panel_configs (templateid, config, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(templateid) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at
  `).run(templateid, json)
}

export function deleteConfig(templateid: string): void {
  db.prepare('DELETE FROM template_panel_configs WHERE templateid = ?').run(templateid)
}
