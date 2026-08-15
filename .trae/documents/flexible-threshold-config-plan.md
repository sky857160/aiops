# 灵活阈值配置实施计划

## 1. 背景与目标

当前阈值配置仅支持全局的 CPU/内存/磁盘三类固定指标。用户反馈需要：
1. 保留全局默认阈值。
2. 支持按模板覆盖阈值（不同模板可采用不同标准）。
3. 支持按主机覆盖阈值（如某台交换机的端口流量等特殊场景）。
4. 模板监控项可自由添加到阈值配置中，不再局限于 CPU/内存/磁盘。

目标：将阈值系统从固定三类扩展为“规则驱动”模型，支持自定义规则，并能在全局/模板/主机三级作用域中继承和覆盖。

## 2. 当前状态分析

### 2.1 数据模型

- `src/stores/thresholdStore.ts`：`ThresholdConfig` 仅包含 `{ cpu, mem, disk }`。
- `api/routes/hostConfig.ts`： thresholds 端点直接存储/返回 `{ cpu, mem, disk }`。
- `api/services/reportService.ts`：硬编码使用 `isCpuMetric` / `isMemoryMetric` / `isDiskMetric` 判断类型，再取全局阈值。

### 2.2 前端 UI

- `src/components/ThresholdSettings.tsx`：三列网格展示 CPU/内存/磁盘阈值编辑器。

### 2.3 报告应用

- `generateHtmlReport` / `generateWordReport`：仅对 CPU/内存/磁盘数值着色和告警。

## 3. 拟议数据模型

```typescript
export interface ThresholdLevel {
  id: string
  name: string
  maxValue: number
  color: string
}

// 自定义规则：按监控项名称或 key_ 通配匹配
export interface ThresholdRule {
  id: string
  name: string           // 显示名称，如 "端口上行流量"
  matchName?: string     // 名称通配，如 "*Interface*Traffic*"
  matchKey?: string      // key_ 通配，如 "*ifHCInOctets*"
  levels: ThresholdLevel[]
}

export interface ScopeThresholdConfig {
  cpu?: ThresholdLevel[]
  mem?: ThresholdLevel[]
  disk?: ThresholdLevel[]
  custom?: ThresholdRule[]
}

export interface ThresholdConfig {
  global: ScopeThresholdConfig
  templates: Record<string, ScopeThresholdConfig>
  hosts: Record<string, ScopeThresholdConfig>
}
```

### 3.1 默认值

```typescript
const defaultThresholds: ThresholdConfig = {
  global: {
    cpu: [/* 现有默认 */],
    mem: [/* 现有默认 */],
    disk: [/* 现有默认 */],
    custom: [],
  },
  templates: {},
  hosts: {},
}
```

### 3.2 匹配优先级

应用阈值时按以下顺序查找，命中即停止：
1. 主机级覆盖（`hosts[hostid]`）
2. 模板级覆盖（`templates[templateId]`）
3. 全局默认（`global`）

在每一级内部：
1. 内置 cpu/mem/disk（通过 `isCpuMetric` / `isMemoryMetric` / `isDiskMetric` 判断）
2. 自定义规则（按 `matchName` / `matchKey` 通配匹配，两者同时指定时取 AND）

## 4. 实施步骤

### 4.1 后端数据迁移与校验

#### 4.1.1 `api/services/reportService.ts`

- 导出 `ThresholdConfig` / `ThresholdRule` / `ThresholdLevel` 类型。
- 新增 `migrateThresholdConfig(raw: any): ThresholdConfig`：将旧版 `{ cpu, mem, disk }` 迁移为新结构 `{ global: { cpu, mem, disk, custom: [] }, templates: {}, hosts: {} }`。
- 修改 `getThresholdConfig()`：读取数据库后先迁移/校验，再返回。
- 新增 `globMatch(text: string, pattern: string): boolean`：仅支持 `*` 通配的简单匹配。
- 新增 `findApplicableThreshold(name, key, thresholds, templateId?, hostid?)`：按优先级返回命中的 `ThresholdRule` 或内置类型。
- 修改 `generateReport`：将完整 `ThresholdConfig` 写入 `ReportData.thresholds`。
- 修改告警与着色逻辑：不再只处理 cpu/mem/disk，而是对所有数值指标尝试查找适用阈值；命中则着色，达到告警线则生成告警。

#### 4.1.2 `api/services/reportExportService.ts`

- 复用 `reportService.ts` 的匹配与迁移函数。
- Word/PDF 导出中对所有命中阈值的指标应用颜色和告警。

#### 4.1.3 `api/routes/hostConfig.ts`

- `GET /api/host-config/thresholds`：读取旧配置后迁移返回；保存时以新结构写入。
- `POST /api/host-config/thresholds`：接收新结构，校验 `global` 存在且 `cpu/mem/disk` 为数组。

### 4.2 前端状态管理

#### 4.2.1 `src/stores/thresholdStore.ts`

- 更新 `ThresholdConfig` 类型为新结构。
- 更新默认值和 `isValidConfig` 校验。
- 保留对 cpu/mem/disk 的便捷操作，路径变为 `thresholds.global.cpu` 等。
- 新增操作：
  - `setTemplateThreshold(templateId, config)`
  - `removeTemplateThreshold(templateId)`
  - `setHostThreshold(hostid, config)`
  - `removeHostThreshold(hostid)`
  - `addCustomRule(scope, scopeId?, rule)`
  - `updateCustomRule(scope, scopeId?, id, updates)`
  - `removeCustomRule(scope, scopeId?, id)`
- `getThresholdColor(name, key, value, templateId?, hostid?)`：对外提供统一阈值颜色查询。

### 4.3 前端 UI

#### 4.3.1 `src/components/ThresholdSettings.tsx`

- 增加作用域切换：全局 / 模板 / 主机。
- 全局作用域：保留现有 CPU/内存/磁盘编辑器，并新增“自定义规则”区域。
- 模板作用域：下拉选择模板，编辑该模板的 CPU/内存/磁盘覆盖值和自定义规则。
- 主机作用域：下拉/搜索选择主机，编辑该主机的 CPU/内存/磁盘覆盖值和自定义规则。
- 自定义规则编辑器：规则名称、名称通配、key 通配、阈值级别列表。
- 重置默认时清空 templates 和 hosts。

### 4.4 主机列表

#### 4.4.1 `src/components/HostList.tsx`

- `UsageBar` 当前只支持 cpu/mem/disk。保持现状：主机列表仍使用全局 CPU/内存/磁盘阈值显示进度条颜色。
- 若后续需要主机级覆盖影响主机列表，可在 `UsageBar` 中传入 hostid 查询覆盖值（本次不实现，避免范围蔓延）。

### 4.5 报告应用

#### 4.5.1 `api/services/reportService.ts`

- 告警收集：遍历所有主机指标实例，对命中规则的实例检查是否超过告警线，生成告警。
- 告警文案显示规则名称（来自 `ThresholdRule.name` 或内置类型名称）。
- HTML/Word 表格中，所有命中阈值的数值按级别着色。

## 5. 兼容性

- 旧版 `{ cpu, mem, disk }` 配置通过迁移函数自动升级，用户无感知。
- 前端 localStorage 中的旧配置同样迁移后加载。
- 数据库中仍只保存一条 `config_type = 'thresholds'` 记录，格式为新结构。

## 6. 验证

1. `npm run check` 通过。
2. `npx tsx api/server.ts` 可正常启动。
3. 在“主机个性化配置”中：
   - 全局 CPU 阈值修改后，报告中 CPU 列颜色变化。
   - 为某个模板设置内存阈值覆盖，该模板下主机的内存数值使用模板阈值。
   - 为某个主机设置磁盘阈值覆盖，该主机磁盘数值使用主机阈值。
   - 添加自定义规则（如匹配 `*ifHCInOctets*`），报告中对应网络流量列显示颜色和告警。
4. 导出 HTML/Word/PDF，确认颜色与告警一致。
