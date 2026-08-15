import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dbPath = path.join(__dirname, '..', 'data', 'aiops.db')

// Ensure data directory exists
const dataDir = path.dirname(dbPath)
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

const db = new Database(dbPath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS datasources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    api_url TEXT NOT NULL,
    token TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS ai_models (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider TEXT NOT NULL CHECK(provider IN ('aliyun_bailian','tencent_hunyuan','openai_compatible')),
    api_key TEXT NOT NULL,
    api_url TEXT,
    model_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS topology_icons (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS topologies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS topology_devices (
    id TEXT PRIMARY KEY,
    topology_id TEXT NOT NULL,
    name TEXT NOT NULL,
    hostid TEXT,
    icon_id TEXT,
    x REAL NOT NULL DEFAULT 100,
    y REAL NOT NULL DEFAULT 100,
    size REAL NOT NULL DEFAULT 40,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (topology_id) REFERENCES topologies(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS topology_links (
    id TEXT PRIMARY KEY,
    topology_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    label TEXT,
    trigger_id TEXT,
    trigger_side TEXT DEFAULT 'source',
    bandwidth_itemid TEXT,
    bandwidth_side TEXT DEFAULT 'source',
    send_itemid TEXT,
    send_side TEXT DEFAULT 'source',
    recv_itemid TEXT,
    recv_side TEXT DEFAULT 'source',
    flow_style TEXT DEFAULT 'dash',
    send_dir TEXT DEFAULT 'up',
    recv_dir TEXT DEFAULT 'down',
    send_color TEXT DEFAULT '#00d4ff',
    recv_color TEXT DEFAULT '#00ff88',
    send_thresholds TEXT,
    recv_thresholds TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (topology_id) REFERENCES topologies(id) ON DELETE CASCADE,
    FOREIGN KEY (source_id) REFERENCES topology_devices(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES topology_devices(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS topology_link_triggers (
    link_id TEXT NOT NULL,
    trigger_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (link_id, trigger_id),
    FOREIGN KEY (link_id) REFERENCES topology_links(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS topology_link_items (
    link_id TEXT NOT NULL,
    itemid TEXT NOT NULL,
    kind TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (link_id, itemid, kind),
    FOREIGN KEY (link_id) REFERENCES topology_links(id) ON DELETE CASCADE
  );
`)

// Insert default admin user if not exists
const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get('admin')
if (!existingUser) {
  const hash = crypto.createHash('sha256').update('admin123').digest('hex')
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run('admin', hash)
}

// Migrations: add columns if missing (for already-created tables)
// Migration: create topologies table if missing (for legacy databases)
const topologyTableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='topologies'").get() as { name: string } | undefined
if (!topologyTableExists) {
  db.exec(`
    CREATE TABLE topologies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `)
}

const deviceCols = db.prepare('PRAGMA table_info(topology_devices)').all() as Array<{ name: string }>
if (!deviceCols.find(c => c.name === 'topology_id')) {
  // Create default topology for existing data
  const defaultTopoId = crypto.randomUUID()
  db.prepare('INSERT INTO topologies (id, name) VALUES (?, ?)').run(defaultTopoId, '默认拓扑图')
  db.exec('ALTER TABLE topology_devices ADD COLUMN topology_id TEXT NOT NULL DEFAULT \'' + defaultTopoId + '\'')
}
if (!deviceCols.find(c => c.name === 'size')) {
  db.exec('ALTER TABLE topology_devices ADD COLUMN size REAL NOT NULL DEFAULT 40')
}
if (!deviceCols.find(c => c.name === 'ip')) {
  db.exec('ALTER TABLE topology_devices ADD COLUMN ip TEXT')
}
const linkCols = db.prepare('PRAGMA table_info(topology_links)').all() as Array<{ name: string }>
if (!linkCols.find(c => c.name === 'topology_id')) {
  // Get the default topology_id from devices table
  const defaultTopoRow = db.prepare('SELECT topology_id FROM topology_devices LIMIT 1').get() as { topology_id: string } | undefined
  const defaultTopoId = defaultTopoRow?.topology_id || crypto.randomUUID()
  if (!defaultTopoRow) {
    db.prepare('INSERT OR IGNORE INTO topologies (id, name) VALUES (?, ?)').run(defaultTopoId, '默认拓扑图')
  }
  db.exec('ALTER TABLE topology_links ADD COLUMN topology_id TEXT NOT NULL DEFAULT \'' + defaultTopoId + '\'')
}
if (!linkCols.find(c => c.name === 'flow_style')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN flow_style TEXT DEFAULT 'dash'")
}
if (!linkCols.find(c => c.name === 'trigger_side')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN trigger_side TEXT DEFAULT 'source'")
}
if (!linkCols.find(c => c.name === 'send_side')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN send_side TEXT DEFAULT 'source'")
}
if (!linkCols.find(c => c.name === 'recv_side')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN recv_side TEXT DEFAULT 'source'")
}
if (!linkCols.find(c => c.name === 'bandwidth_itemid')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN bandwidth_itemid TEXT")
}
if (!linkCols.find(c => c.name === 'bandwidth_side')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN bandwidth_side TEXT DEFAULT 'source'")
}
if (!linkCols.find(c => c.name === 'edge_combo')) {
  // Add column without default, legacy links will compute edgeCombo dynamically during render
  db.exec("ALTER TABLE topology_links ADD COLUMN edge_combo TEXT")
} else {
  // Reset legacy links that were incorrectly defaulted to 'hr' - they should be recomputed based on device positions
  db.exec("UPDATE topology_links SET edge_combo = NULL WHERE edge_combo = 'hr'")
}

// Migration: add send/recv direction, color, and threshold columns
const linkCols2 = db.prepare('PRAGMA table_info(topology_links)').all() as Array<{ name: string }>
if (!linkCols2.find(c => c.name === 'send_dir')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN send_dir TEXT DEFAULT 'up'")
}
if (!linkCols2.find(c => c.name === 'recv_dir')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN recv_dir TEXT DEFAULT 'down'")
}
if (!linkCols2.find(c => c.name === 'send_color')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN send_color TEXT DEFAULT '#00d4ff'")
}
if (!linkCols2.find(c => c.name === 'recv_color')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN recv_color TEXT DEFAULT '#00ff88'")
}
if (!linkCols2.find(c => c.name === 'send_thresholds')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN send_thresholds TEXT")
}
if (!linkCols2.find(c => c.name === 'recv_thresholds')) {
  db.exec("ALTER TABLE topology_links ADD COLUMN recv_thresholds TEXT")
}

// Migration: add background settings for topologies
const topologyCols = db.prepare('PRAGMA table_info(topologies)').all() as Array<{ name: string }>
if (!topologyCols.find(c => c.name === 'background_type')) {
  db.exec("ALTER TABLE topologies ADD COLUMN background_type TEXT DEFAULT 'gradient'")
}

// Migrate legacy single trigger_id into topology_link_triggers (idempotent)
db.exec(`
  INSERT OR IGNORE INTO topology_link_triggers (link_id, trigger_id, sort_order)
  SELECT id, trigger_id, 0 FROM topology_links WHERE trigger_id IS NOT NULL
`)

// Migrate legacy single bandwidth/send/recv itemids into topology_link_items (idempotent)
db.exec(`
  INSERT OR IGNORE INTO topology_link_items (link_id, itemid, kind, sort_order)
  SELECT id, bandwidth_itemid, 'bandwidth', 0 FROM topology_links WHERE bandwidth_itemid IS NOT NULL;
  INSERT OR IGNORE INTO topology_link_items (link_id, itemid, kind, sort_order)
  SELECT id, send_itemid, 'send', 0 FROM topology_links WHERE send_itemid IS NOT NULL;
  INSERT OR IGNORE INTO topology_link_items (link_id, itemid, kind, sort_order)
  SELECT id, recv_itemid, 'recv', 0 FROM topology_links WHERE recv_itemid IS NOT NULL;
`)

// AI巡检任务表
db.exec(`
  CREATE TABLE IF NOT EXISTS inspection_tasks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    group_ids TEXT NOT NULL DEFAULT '[]',
    status_filter TEXT NOT NULL DEFAULT 'any',
    time_range TEXT NOT NULL DEFAULT 'current',
    ai_enabled INTEGER NOT NULL DEFAULT 0,
    ai_model_id TEXT,
    schedule_type TEXT NOT NULL DEFAULT 'manual',
    schedule_time TEXT,
    schedule_day INTEGER,
    enabled INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pending',
    last_run_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_inspection_tasks_enabled ON inspection_tasks(enabled);
  CREATE INDEX IF NOT EXISTS idx_inspection_tasks_schedule ON inspection_tasks(schedule_type, schedule_time);
`)

// 迁移：为已存在的表增加报告数据字段
try {
  db.exec(`ALTER TABLE inspection_tasks ADD COLUMN report_data TEXT`)
} catch (e: unknown) {
  // 列已存在时忽略错误
  if (e instanceof Error && !e.message.includes('duplicate column')) {
    console.error('[DB] 添加 inspection_tasks.report_data 列失败:', e.message)
  }
}

// 指标管理配置表（统一维护 CPU/内存/磁盘/温度/网络/运行时间/发送/接收/带宽/端口状态等匹配规则）
db.exec(`
  CREATE TABLE IF NOT EXISTS metric_config (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    metric_type TEXT NOT NULL,
    match_keys TEXT NOT NULL DEFAULT '[]',
    exclude_keys TEXT NOT NULL DEFAULT '[]',
    description TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_metric_config_type ON metric_config(metric_type);
  CREATE INDEX IF NOT EXISTS idx_metric_config_sort ON metric_config(sort_order);
`)

// 主机个性化配置表（键值配置）——保留用于阈值、主机构件、可视化大屏等其他配置
db.exec(`
  CREATE TABLE IF NOT EXISTS host_config (
    id TEXT PRIMARY KEY,
    config_type TEXT NOT NULL,
    config_key TEXT NOT NULL,
    config_value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_host_config_type ON host_config(config_type);
`)

// 模板面板配置表（保存每个模板自定义的仪表盘/水波图卡片布局）
db.exec(`
  CREATE TABLE IF NOT EXISTS template_panel_configs (
    templateid TEXT PRIMARY KEY,
    config TEXT NOT NULL DEFAULT '{"cards":[],"layouts":[]}',
    updated_at TEXT DEFAULT (datetime('now'))
  );
`)

// 初始化默认指标配置（如果不存在）
const initMetricConfig = db.prepare(`
  SELECT COUNT(*) as count FROM metric_config
`)
const existingMetricConfig = initMetricConfig.get() as { count: number }
if (existingMetricConfig.count === 0) {
  const insertMetric = db.prepare(`
    INSERT INTO metric_config (id, name, metric_type, match_keys, exclude_keys, description, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const defaults = [
    {
      id: 'metric-cpu', name: 'CPU 使用率', type: 'cpu',
      match: ['*system.cpu.util*', '*cpu.util*'],
      exclude: [],
      desc: 'CPU 利用率指标', order: 1
    },
    {
      id: 'metric-mem', name: '内存使用率', type: 'mem',
      match: ['*vm.memory.util*', '*vm.memory.pused*', '*memory.pused*'],
      exclude: [],
      desc: '内存使用百分比', order: 2
    },
    {
      id: 'metric-disk', name: '磁盘使用率', type: 'disk',
      match: ['*vfs.fs.size[*pused*', '*vfs.fs.dependent.size*', '*wmi.os.disk*', '*vfs.fs.pused*', 'diskLoad', '*StorageUseRate*'],
      exclude: [],
      desc: '磁盘使用百分比', order: 3
    },
    {
      id: 'metric-temp', name: '设备温度', type: 'temp',
      match: ['*temp*', '*temperature*'],
      exclude: [],
      desc: '温度传感器指标', order: 4
    },
    {
      id: 'metric-net', name: '网络接口', type: 'net',
      match: ['*net.if*', '*ifHC*'],
      exclude: [],
      desc: '网络接口监控项', order: 5
    },
    {
      id: 'metric-uptime', name: '运行时间', type: 'uptime',
      match: ['*system.uptime*', '*host.uptime*', '*sysUpTime*'],
      exclude: [],
      desc: '系统/设备运行时间', order: 6
    },
    {
      id: 'metric-send', name: '发送速率', type: 'send',
      match: ['*net.if.out[*', '*ifOutOctets*', '*ifHCOutOctets*'],
      exclude: [],
      desc: '端口发送方向流量键值匹配', order: 7
    },
    {
      id: 'metric-recv', name: '接收速率', type: 'recv',
      match: ['*net.if.in[*', '*ifInOctets*', '*ifHCInOctets*'],
      exclude: [],
      desc: '端口接收方向流量键值匹配', order: 8
    },
    {
      id: 'metric-send-drops', name: '发送丢包数', type: 'sendDrops',
      match: ['*ifOutDiscards*', '*OutDiscards*', '*out*discards*'],
      exclude: [],
      desc: '端口发送方向丢包数键值匹配', order: 16
    },
    {
      id: 'metric-send-errors', name: '发送错误包数', type: 'sendErrors',
      match: ['*ifOutErrors*', '*OutErrors*', '*out*errors*'],
      exclude: [],
      desc: '端口发送方向错误包数键值匹配', order: 17
    },
    {
      id: 'metric-recv-drops', name: '接收丢包数', type: 'recvDrops',
      match: ['*ifInDiscards*', '*InDiscards*', '*in*discards*'],
      exclude: [],
      desc: '端口接收方向丢包数键值匹配', order: 18
    },
    {
      id: 'metric-recv-errors', name: '接收错误包数', type: 'recvErrors',
      match: ['*ifInErrors*', '*InErrors*', '*in*errors*'],
      exclude: [],
      desc: '端口接收方向错误包数键值匹配', order: 19
    },
    {
      id: 'metric-bandwidth', name: '接口带宽', type: 'bandwidth',
      match: ['*ifSpeed*', '*ifHighSpeed*', '*net.if.speed*'],
      exclude: [],
      desc: '接口带宽/速度键值匹配', order: 9
    },
    {
      id: 'metric-port-status', name: '端口状态', type: 'portStatus',
      match: ['*net.if.status*ifOperStatus*', '*ifOperStatus*'],
      exclude: ['*vlan*'],
      desc: '网络端口运行状态键值匹配', order: 10
    },
    {
      id: 'metric-port-alias', name: '端口别名', type: 'portAlias',
      match: ['*ifAlias*', '*Alias*', '*接口别名*', '*端口别名*', '*ifDescr*'],
      exclude: [],
      desc: '端口别名/描述键值匹配', order: 10
    },
    {
      id: 'metric-power', name: '电源状态', type: 'power',
      match: ['*power*', '*psu*', '*PowerSupply*', '*Sensor.PSU*'],
      exclude: [],
      desc: '设备电源/PSU 状态键值匹配', order: 11
    },
    {
      id: 'metric-fan-status', name: '风扇状态', type: 'fanStatus',
      match: ['*fan*', '*Fan*'],
      exclude: ['*speed*', '*rpm*', '*RPM*'],
      desc: '风扇运行状态键值匹配（排除转速项）', order: 12
    },
    {
      id: 'metric-fan-speed', name: '风扇转速', type: 'fanSpeed',
      match: ['*fan*speed*', '*FanSpeed*', '*fan*rpm*', '*Fan*RPM*', '*fan*'],
      exclude: [],
      desc: '风扇转速键值匹配', order: 13
    },
    {
      id: 'metric-model', name: '设备型号', type: 'model',
      match: ['*sysDescr*', '*model*', '*Model*', '*entPhysicalModelName*', '*hwEntityModelName*'],
      exclude: [],
      desc: '网络设备型号键值匹配', order: 14
    },
    {
      id: 'metric-serial', name: '序列号', type: 'serial',
      match: ['*serial*', '*Serial*', '*entPhysicalSerialNum*', '*hwEntitySerialNum*', '*sysObjectID*'],
      exclude: [],
      desc: '网络设备序列号键值匹配', order: 15
    },
  ]

  for (const m of defaults) {
    insertMetric.run(
      m.id, m.name, m.type,
      JSON.stringify(m.match),
      JSON.stringify(m.exclude),
      m.desc,
      m.order
    )
  }
  console.log('[DB] Initialized default metric configs')
}

// 迁移：为已存在的数据库补充新指标类型（发送/接收 丢包数/错误包数）——幂等
{
  const insertIfMissing = db.prepare(`
    INSERT OR IGNORE INTO metric_config (id, name, metric_type, match_keys, exclude_keys, description, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const newMetrics = [
    {
      id: 'metric-send-drops', name: '发送丢包数', type: 'sendDrops',
      match: ['*ifOutDiscards*', '*OutDiscards*', '*out*discards*'],
      exclude: [] as string[],
      desc: '端口发送方向丢包数键值匹配', order: 16
    },
    {
      id: 'metric-send-errors', name: '发送错误包数', type: 'sendErrors',
      match: ['*ifOutErrors*', '*OutErrors*', '*out*errors*'],
      exclude: [] as string[],
      desc: '端口发送方向错误包数键值匹配', order: 17
    },
    {
      id: 'metric-recv-drops', name: '接收丢包数', type: 'recvDrops',
      match: ['*ifInDiscards*', '*InDiscards*', '*in*discards*'],
      exclude: [] as string[],
      desc: '端口接收方向丢包数键值匹配', order: 18
    },
    {
      id: 'metric-recv-errors', name: '接收错误包数', type: 'recvErrors',
      match: ['*ifInErrors*', '*InErrors*', '*in*errors*'],
      exclude: [] as string[],
      desc: '端口接收方向错误包数键值匹配', order: 19
    },
  ]
  let added = 0
  for (const m of newMetrics) {
    const existing = db.prepare('SELECT id FROM metric_config WHERE id = ? OR metric_type = ?').get(m.id, m.type)
    if (!existing) {
      insertIfMissing.run(
        m.id, m.name, m.type,
        JSON.stringify(m.match),
        JSON.stringify(m.exclude),
        m.desc,
        m.order
      )
      added++
    }
  }
  if (added > 0) {
    console.log(`[DB] Inserted ${added} new metric configs (drops/errors)`)
  }
}

// 迁移：将旧版 host_config 中的指标键值/名称配置合并到 metric_config（幂等）
const metricMigrationFlag = db.prepare(`SELECT config_value FROM host_config WHERE config_type = 'metric_migration'`).get() as { config_value: string } | undefined
if (!metricMigrationFlag) {
  const legacyKeyRows = db.prepare(`
    SELECT config_type, config_key, config_value
    FROM host_config
    WHERE config_type IN ('cpu_keys', 'mem_keys', 'disk_keys', 'temp_keys', 'net_keys', 'uptime_keys')
  `).all() as Array<{ config_type: string; config_key: string; config_value: string }>

  const legacyNameRows = db.prepare(`
    SELECT config_key, config_value
    FROM host_config
    WHERE config_type = 'metric_names'
  `).all() as Array<{ config_key: string; config_value: string }>

  const typeMap: Record<string, string> = {
    cpu_keys: 'cpu',
    mem_keys: 'mem',
    disk_keys: 'disk',
    temp_keys: 'temp',
    net_keys: 'net',
    uptime_keys: 'uptime',
  }

  const matchMap = new Map<string, Set<string>>()

  for (const row of legacyKeyRows) {
    const type = typeMap[row.config_type]
    if (!type) continue
    try {
      const data = JSON.parse(row.config_value) as { keyPattern?: string; description?: string }
      if (data.keyPattern) {
        if (!matchMap.has(type)) matchMap.set(type, new Set())
        matchMap.get(type)!.add(data.keyPattern)
      }
    } catch {
      // 解析失败时直接使用 config_key 作为模式
      if (!matchMap.has(type)) matchMap.set(type, new Set())
      matchMap.get(type)!.add(row.config_key)
    }
  }

  for (const row of legacyNameRows) {
    const type = row.config_key
    if (!type) continue
    const names = (row.config_value || '').split(';').map(s => s.trim()).filter(Boolean)
    if (names.length > 0) {
      if (!matchMap.has(type)) matchMap.set(type, new Set())
      for (const name of names) matchMap.get(type)!.add(name)
    }
  }

  const updateMetric = db.prepare(`
    UPDATE metric_config
    SET match_keys = ?, exclude_keys = ?, updated_at = datetime('now')
    WHERE metric_type = ?
  `)

  for (const [type, patterns] of matchMap) {
    const existing = db.prepare(`SELECT match_keys, exclude_keys FROM metric_config WHERE metric_type = ?`).get(type) as { match_keys: string; exclude_keys: string } | undefined
    const existingMatch = existing ? (JSON.parse(existing.match_keys) as string[]).filter(Boolean) : []
    const existingExclude = existing ? (JSON.parse(existing.exclude_keys) as string[]).filter(Boolean) : []
    const mergedMatch = Array.from(new Set([...existingMatch, ...patterns]))
    const mergedExclude = Array.from(new Set(existingExclude))
    updateMetric.run(JSON.stringify(mergedMatch), JSON.stringify(mergedExclude), type)
  }

  db.prepare(`INSERT INTO host_config (id, config_type, config_key, config_value) VALUES (?, ?, ?, ?)`)
    .run('metric-migration', 'metric_migration', 'done', '1')
  console.log('[DB] Migrated legacy metric configs to metric_config')
}

// 主机构件配置表（持久化保存）
db.exec(`
  CREATE TABLE IF NOT EXISTS host_widget_configs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    config TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_host_widget_configs_name ON host_widget_configs(name);
`)

export default db