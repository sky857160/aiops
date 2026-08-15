# 拓扑图连线支持多触发器（多条平行线）

## Context

当前一条连线(link)只能绑定一个 Zabbix 触发器，触发时整条线变红。用户希望支持"多条链路聚合"场景：一条逻辑连线可绑定多个触发器（每个对应一条物理链路），UI 上从单个下拉改为"添加触发器"按钮可加多条；渲染时按触发器数量画出多条平行线，每条线对应一个触发器，独立变色（触发则该线变红）。

已与用户确认的边界：
- **只有触发器是多条**；流动样式(dash/long/dot)、带宽、发送/接收流量监控项仍在**整条连线级别统一配置**，中间只显示一个标签。
- 触发器的"源/目标主机"侧别**整条连线统一**（共用 link 的 triggerSide），不每条独立。
- 0 个触发器时画 1 条绿色默认线（保持兼容）。
- 判定语义沿用 Zabbix 原生：trigger.value 0=OK / 1=PROBLEM。

## 数据模型

新增子表（[db.ts](file:///e:/TR/aiops/api/db.ts) 紧邻现有 `CREATE TABLE` 块，沿用 `IF NOT EXISTS` 模式）：

```sql
CREATE TABLE IF NOT EXISTS topology_link_triggers (
  link_id TEXT NOT NULL,
  trigger_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, trigger_id),
  FOREIGN KEY (link_id) REFERENCES topology_links(id) ON DELETE CASCADE
)
```

一次性数据迁移（db.ts 迁移段，仿现有 `PRAGMA table_info` 检查风格）：对 `topology_links.trigger_id` 非空的行，`INSERT OR IGNORE INTO topology_link_triggers (link_id, trigger_id, sort_order) SELECT id, trigger_id, 0 FROM topology_links WHERE trigger_id IS NOT NULL`。保留 `trigger_id` 列不删（SQLite 删列需重建表），新代码不再读写它。

外键已开（[db.ts#L21](file:///e:/TR/aiops/api/db.ts#L21) `foreign_keys = ON`），删除 link 时子表自动级联清理。

## 改动文件

### 1. `api/services/topologyService.ts`

- `TopologyLink` interface（[L16-L31](file:///e:/TR/aiops/api/services/topologyService.ts#L16-L31)）：`triggerId: string | null` → `triggers: string[]`。
- `getAllLinks()`（[L112-L130](file:///e:/TR/aiops/api/services/topologyService.ts#L112-L130)）：主查询去掉 `trigger_id` 映射；额外一次 `SELECT link_id, trigger_id FROM topology_link_triggers ORDER BY link_id, sort_order`，内存按 link_id 分组挂到 `triggers`。
- `createLink(data)`（[L132-L175](file:///e:/TR/aiops/api/services/topologyService.ts#L132-L175)）：data 增 `triggers?: string[]`；INSERT link 后批量 `INSERT INTO topology_link_triggers`。
- `updateLink(data)`（[L177-L205](file:///e:/TR/aiops/api/services/topologyService.ts#L177-L205)）：data 增可选 `triggers`；若提供则 `DELETE FROM topology_link_triggers WHERE link_id=?` 后重新批量插入（事务包裹）。

### 2. `api/routes/topology.ts`

- `POST /links`（[L38-L46](file:///e:/TR/aiops/api/routes/topology.ts#L38-L46)）：body 字段 `triggerId` → `triggers`（数组），透传 service。
- `PUT /links/:id`（[L48-L51](file:///e:/TR/aiops/api/routes/topology.ts#L48-L51)）：同上，service.updateLink 已透传 `req.body`。
- `POST /links/status`（[L138-L186](file:///e:/TR/aiops/api/routes/topology.ts#L138-L186)）：请求体 `links: [{id, triggers: string[], bandwidthItemid, sendItemid, recvItemid}]`；对每个 link 的每个 triggerid 调 `zabbixService.getTriggerValue`，响应 `results[link.id] = { triggers: Array<{triggerid, value}>, bandwidthValue, sendValue, recvValue }`。

### 3. `src/components/TopologyCanvas.tsx`

- `Link` interface（[L17-L31](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L17-L31)）：`triggerId: string | null` → `triggers: string[]`。
- `LinkStatus` interface（[L35-L40](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L35-L40)）：`triggerValue: number | null` → `triggers: Array<{ triggerid: string; value: number | null }>`。
- `fetchStatus` body（[L111](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L111)）：`triggerId: l.triggerId` → `triggers: l.triggers`。
- **link 渲染块重写**（[L296-L360](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L296-L360)）：
  - `const N = link.triggers.length`。
  - 计算垂直偏移：`dx=tgt.x-src.x, dy=tgt.y-src.y, L=max(1,hypot(dx,dy)), px=-dy/L, py=dx/L, spacing=8`。
  - `N===0`：画 1 条无偏移绿色默认线（沿用 flowStyle，无 trigger 状态）。
  - `N>=1`：循环 i∈0..N-1，`off=(i-(N-1)/2)*spacing`，起点 `(src.x+px*off, src.y+py*off)`，终点同理；`value=status?.triggers[i]?.value`，`isProblem=value===1` → 红色 alert dash / 绿色按 flowStyle。
  - 中间标签（label/bandwidth/send/recv）保持 1 个，位置在 src/tgt 中点（不偏移）；边框颜色：`link.triggers` 中任一 PROBLEM 则红，否则绿。
  - 点击编辑的隐形粗 hit area、删除按钮挂在中心区域（不随平行线偏移），保留现有交互。

### 4. `src/components/LinkModal.tsx`

- 状态（[L34-L35](file:///e:/TR/aiops/src/components/LinkModal.tsx#L34-L35)）：`triggerId` 单值 → `triggers: string[]`；`triggerSide` 保留单值（link 级别统一）。
- 初始化 useEffect（[L56-L87](file:///e:/TR/aiops/src/components/LinkModal.tsx#L56-L87)）：`editItem.triggerId` → `editItem.triggers || []`。
- trigger 区 UI（[L236-L267](file:///e:/TR/aiops/src/components/LinkModal.tsx#L236-L267)）重写：
  - 侧别切换按钮（源/目标）保留单个，控制 `triggersFor(triggerSide)` 的可选项来源。
  - 已添加触发器列表：每项 `[优先级] description` + `×` 删除按钮。
  - 底部"添加触发器"按钮：点击展开一个 `<select>`（或直接一个 select），列出当前 side `triggersFor(triggerSide)` 中**尚未添加**的触发器，选中后 push 进 `triggers`。
  - 空列表提示"未添加触发器（连线始终绿色）"。
- `handleSave` body（[L135-L147](file:///e:/TR/aiops/src/components/LinkModal.tsx#L135-L147)）：`triggerId` → `triggers`。

## 验证

1. **迁移**：现有带单个 `trigger_id` 的连线重启后仍显示 1 条线，触发时变红。
2. **多触发器**：编辑连线添加 2 个触发器 → 画 2 条平行线（间距 8px），手动触发其中一个 → 仅该条线变红，另一条保持绿色流动。
3. **0 触发器**：清空触发器 → 1 条绿色默认线。
4. **统一属性**：流动样式、带宽、发送/接收流量仍按连线配置，中间标签 1 个不重复。
5. **side 统一**：切换源/目标侧别，所有触发器候选项跟随切换。
6. **删除级联**：删除连线，子表记录随之清除（外键 CASCADE）。
7. `node_modules\.bin\tsc --noEmit` 通过。
8. 回归：设备节点 Zabbix 状态（上一功能）不受影响。
