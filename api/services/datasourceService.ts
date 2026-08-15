import crypto from 'crypto'
import db from '../db.js'

export interface DataSource {
  id: string
  name: string
  apiUrl: string
  token: string
  createdAt: string
}

interface DataSourceRow {
  id: string
  name: string
  api_url: string
  token: string
  created_at: string
}

export function getAll(): DataSource[] {
  const rows = db.prepare('SELECT * FROM datasources ORDER BY created_at DESC').all() as DataSourceRow[]
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    apiUrl: r.api_url,
    token: r.token,
    createdAt: r.created_at,
  }))
}

export function create(name: string, apiUrl: string, token: string): DataSource {
  const id = crypto.randomUUID()
  db.prepare('INSERT INTO datasources (id, name, api_url, token) VALUES (?, ?, ?, ?)').run(id, name, apiUrl, token)
  const row = db.prepare('SELECT * FROM datasources WHERE id = ?').get(id) as DataSourceRow
  return {
    id: row.id,
    name: row.name,
    apiUrl: row.api_url,
    token: row.token,
    createdAt: row.created_at,
  }
}

export function remove(id: string): boolean {
  const result = db.prepare('DELETE FROM datasources WHERE id = ?').run(id)
  return result.changes > 0
}

export function update(id: string, name: string, apiUrl: string, token: string): DataSource | null {
  const existing = db.prepare('SELECT * FROM datasources WHERE id = ?').get(id) as DataSourceRow | undefined
  if (!existing) return null
  db.prepare('UPDATE datasources SET name = ?, api_url = ?, token = ? WHERE id = ?').run(name, apiUrl, token, id)
  const row = db.prepare('SELECT * FROM datasources WHERE id = ?').get(id) as DataSourceRow
  return {
    id: row.id,
    name: row.name,
    apiUrl: row.api_url,
    token: row.token,
    createdAt: row.created_at,
  }
}

export function testConnection(apiUrl: string, token: string): Promise<{ success: boolean; message: string }> {
  // Step 1: test basic connectivity (no auth needed)
  const body = {
    jsonrpc: '2.0',
    method: 'apiinfo.version',
    params: [],
    id: 1,
  }
  return fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json-rpc' },
    body: JSON.stringify(body),
  })
    .then(res => res.json())
    .then(async (data) => {
      if (!data.result) {
        return { success: false, message: data.error?.data || '连接失败' }
      }
      // Step 2: test authenticated call with user.get (more reliable)
      const authBody = {
        jsonrpc: '2.0',
        method: 'user.get',
        params: { output: ['username', 'name', 'surname'] },
        id: 2,
      }
      try {
        const authRes = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json-rpc',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify(authBody),
        })
        const authData = await authRes.json()
        if (authData.error) {
          return { success: false, message: `Zabbix ${data.result} 连接成功，但Token认证失败: ${authData.error.data || authData.error.message}` }
        }
        const users = authData.result
        if (!users || users.length === 0) {
          return { success: false, message: `Zabbix ${data.result} 连接成功，但Token认证失败: 返回空用户列表（Token可能无效或无权限）` }
        }
        const user = users[0]
        return { success: true, message: `Zabbix ${data.result}，Token认证成功，当前用户: ${user.username} (${user.name} ${user.surname || ''})` }
      } catch {
        return { success: true, message: `Zabbix版本: ${data.result}（Token认证测试未完成）` }
      }
    })
    .catch(err => ({ success: false, message: err.message }))
}