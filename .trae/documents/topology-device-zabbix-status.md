# 拓扑图设备节点展示 Zabbix 主机状态

## Context

当前拓扑图中，Zabbix 状态只绑在**连线(link)**上：连线的 `triggerId` 触发时连线变红，设备节点本身不展示任何 Zabbix 状态。用户希望设备节点也直接反映所关联 Zabbix 主机的告警状态——无告警显示"正常"，有告警在节点上显示触发器名称（多个时显示计数），使运维一眼就能定位故障设备。

判定语义与 Zabbix 原生一致（trigger.value: 0=OK, 1=PROBLEM），复用现有 `trigger.get` 调用模式。

## 设计决策（已与用户确认）

- 多个 PROBLEM 触发器：**只显示计数** `告警 ×N`，hover 显示全部触发器名称（SVG `<title>`）。
- 单个 PROBLEM 触发器：显示该触发器 `description`（满足"显示触发器名称"的原诉求）。
- 告警视觉：**图标背景圆环描边变红 + 轻微脉冲**，下方红字。
- 未关联 Zabbix 主机的设备：**不显示状态行**。
- Zabbix 调用失败时：该 hostid 不出现在响应中，前端按"未知"处理，**不显示状态行**（避免误显示"正常"）。
- 保留现有连线告警逻辑不动，本改动为增量。

## 改动文件

### 1. `api/services/zabbixService.ts` — 新增批量获取问题触发器

新增导出函数 `getProblemTriggersByHosts(hostids: string[])`：
- 复用 `zabbixCall('trigger.get', ...)`（[L74](file:///e:/TR/aiops/api/services/zabbixService.ts#L74)）。
- 参数：`{ hostids, output: ['triggerid','description','priority','value'], filter: { value: 1 }, selectHosts: ['hostid'] }`。
- `filter: { value: 1 }` 仅返回当前处于 PROBLEM 状态的触发器，语义与现有 `getTriggerValue`（[L115](file:///e:/TR/aiops/api/services/zabbixService.ts#L115)）一致。
- 返回 `{ success, data?, error? }`，`data` 为触发器数组。

### 2. `api/routes/topology.ts` — 新增设备状态批量接口

新增 `POST /devices/status` 路由，紧邻现有 `POST /links/status`（[L138](file:///e:/TR/aiops/api/routes/topology.ts#L138)）：
- 请求体：`{ hostids: string[] }`。
- 调用 `zabbixService.getProblemTriggersByHosts(hostids)`。
- 响应：`{ success, data: { [hostid]: { count: number, triggers: Array<{triggerid, description, priority}> } } }`。
- 将返回的触发器按 `hosts[0].hostid` 分组；请求但未出现在结果中的 hostid 补 `count: 0, triggers: []`（调用成功时）。
- 调用失败：`success: false`，`data: {}`（前端按未知处理）。

### 3. `src/components/TopologyCanvas.tsx` — 前端轮询与渲染

**类型与状态**（参考现有 `LinkStatus` 模式 [L35](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L35)）：
- 新增 `interface DeviceStatus { count: number; triggers: Array<{ triggerid: string; description: string; priority: string }> }`。
- 新增 state：`const [deviceStatus, setDeviceStatus] = useState<Record<string, DeviceStatus>>({})`。

**轮询逻辑**：
- 新增 `fetchDeviceStatus` callback：收集 `devices.filter(d => d.hostid).map(d => d.hostid)`，去重后 POST `/api/topology/devices/status`，set state。
- 新增 useEffect：依赖 `[devices]`，`fetchDeviceStatus()` 后 `setInterval(fetchDeviceStatus, 15000)`，cleanup 清除。与现有 `fetchStatus`（[L105-L122](file:///TR/aiops/src/components/TopologyCanvas.tsx#L105-L122)）独立，不受 `links.length === 0` 早退影响。
- `handleRefresh`（[L124](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L124)）改为 `await Promise.all([fetchStatus(), fetchDeviceStatus()])`。

**节点渲染**（device 渲染块 [L368-L430](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L368-L430)）：
- 计算 `const status = device.hostid ? deviceStatus[device.hostid] : undefined`。
- `const isProblem = !!status && status.count > 0`。
- 图标背景圆环（[L388](file:///e:/TR/aiops/src/components/TopologyCanvas.tsx#L388)）：`stroke={isProblem ? '#ef4444' : '#1e2d4a'}`，问题态加 `className="animate-pulse"`。
- 名称下方新增状态文本行（`y = bgR + 30`）：
  - `status` 为 undefined（无 hostid 或未知）：不渲染。
  - `status.count === 0`：`<text fill="#00ff88">● 正常</text>`。
  - `status.count === 1`：`<text fill="#ef4444">● {triggers[0].description}</text>`，超长时截断（如 14 字符）。
  - `status.count > 1`：`<text fill="#ef4444">● 告警 ×{count}</text>`，外层包 `<title>` 列出全部 `{description}` 换行。
- 单触发器文本同样包 `<title>` 显示完整名称（防截断）。

## 验证

1. **启动服务**：`npm run dev`（前后端），打开拓扑图页。
2. **无告警设备**：关联一台正常 Zabbix 主机的设备，节点下方应显示绿色"● 正常"，15s 内刷新。
3. **单告警设备**：在 Zabbix 上手动触发一台主机的某个触发器（或选一台已知有 PROBLEM 的主机），节点描边变红脉冲，下方红字显示触发器名称。
4. **多告警设备**：选一台有 ≥2 个 PROBLEM 触发器的主机，显示"● 告警 ×N"，鼠标悬浮出现全部触发器名称列表。
5. **未关联主机设备**：节点下方只有名称，无状态行。
6. **刷新按钮**：点击右上角刷新，设备状态立即更新。
7. **Zabbix 不可用**：停掉 Zabbix 或改错 token，节点不显示状态行（不误报"正常"），控制台/网络面板可见请求失败。
8. **回归**：连线告警（红线）逻辑不受影响，仍按原 `triggerId` 工作。
