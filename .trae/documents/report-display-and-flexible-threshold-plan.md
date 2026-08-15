# 巡检报告展示优化与灵活阈值配置实施计划

## 1. 摘要

本次实施针对用户两条反馈：
1. **报告展示**：HTML 报告多实例指标需按实例分行堆叠显示（与 Word 一致）；CPU/内存单实例指标应直接显示数值，不带冗余实例标签。
2. **阈值配置**：将阈值系统从全局固定 CPU/内存/磁盘三类，扩展为“全局默认 + 模板覆盖 + 主机覆盖 + 自定义规则”的灵活模型。

## 2. 当前状态分析

### 2.1 报告展示

- `api/services/reportService.ts` 的 `generateHtmlReport`（约 L938-L1074）已按实例生成 `<div class="sv">` 堆叠单元格，但实例标签清洗逻辑存在冗余回退，导致 CPU/内存单实例仍会显示 "CPU 使用率 0.6%"、"Physical Memory 16.8%" 等标签。
- `api/services/reportExportService.ts` 的 `generateWordReport`（约 L265-L304）同样基于 `cleanInstanceName` 生成标签，单实例 CPU/内存标签未被抑制。
- 两个文件的 `cleanInstanceName` 在清洗结果为空时会回退为原始实例名，无法表达“该实例名无意义”这一信息。

### 2.2 阈值配置

- `src/stores/thresholdStore.ts` 当前模型为 `{ cpu, mem, disk }`，仅支持全局三级阈值。
- `api/routes/hostConfig.ts` `/thresholds` 接口直接读写旧结构。
- `api/services/reportService.ts` 仅对 `isCpuMetric` / `isMemoryMetric` / `isDiskMetric` 命中指标着色和告警，无法支持模板/主机级覆盖，也无法自定义网络流量等规则。
- `src/components/ThresholdSettings.tsx` 当前仅有三列网格编辑器，缺少作用域切换与自定义规则编辑。

## 3. 拟议变更

### 3.1 新增实例标签语义判断（reportService.ts / reportExportService.ts）

**目标**：区分“有意义的实例名”与“冗余实例名”。

在 `api/services/reportService.ts` 中新增：

```typescript
function isRedundantInstanceName(instanceName: string, metricName: string, metricKey: string): boolean {
  const cleaned = cleanInstanceName(instanceName, metricName, metricKey)
  const base = cleanName(metricName)
  if (!cleaned) return true
  if (cleaned === base) return true
  if (cleaned === instanceName.trim()) return true
  return false
}
```

并在 `generateHtmlReport` 的单元格渲染处将判断条件改为：

```typescript
const metricType = getMetricType(hostMetric.name, hostMetric.key)
const singleInstance = hostMetric.instances.length === 1
const redundantLabel = singleInstance && isRedundantInstanceName(hostMetric.instances[0].instanceName, hostMetric.name, hostMetric.key)
if (singleInstance && (metricType === 'cpu' || metricType === 'mem' || redundantLabel)) {
  // 直接显示数值
} else {
  // 带实例标签堆叠显示
}
```

在 `api/services/reportExportService.ts` 中做相同调整。

**文件**：
- `api/services/reportService.ts`（L897 附近 `cleanInstanceName` 之后，L997-L1010 渲染逻辑）
- `api/services/reportExportService.ts`（L72-L104 `cleanInstanceName` 之后，L275-L299 渲染逻辑）

### 3.2 确保 HTML 多实例按实例分行堆叠

**目标**：HTML 中磁盘分区、风扇、网络流量等多实例指标，每个实例独占一行。

当前 `.stack` 与 `.sv` 样式已设置为 flex 纵向布局，无需改动结构。本次计划验证并保留：

```html
<td class="stack">
  <div class="sv">C: 18.0%</div>
  <div class="sv">D: 2.8%</div>
</td>
```

如渲染后仍为一行，检查 `.sv` 是否被外部样式覆盖，必要时显式添加 `display: block`。

**文件**：
- `api/services/reportService.ts`（L1049-L1057 CSS 与 L1002-L1009 堆叠逻辑）

### 3.3 阈值数据模型升级

**目标**：支持全局/模板/主机三级作用域，每级可覆盖 cpu/mem/disk 并添加自定义规则。

在 `src/stores/thresholdStore.ts` 中重新定义类型：

```typescript
export interface ThresholdLevel {
  id: string
  name: string
  maxValue: number
  color: string
}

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
  custom?: ThresholdRule[]
}

export interface ThresholdConfig {
  global: ScopeThresholdConfig
  templates: Record<string, ScopeThresholdConfig>
  hosts: Record<string, ScopeThresholdConfig>
}
```

默认值保持现有 CPU/内存/磁盘阈值，并新增空 `custom`、空 `templates`、空 `hosts`。

**文件**：
- `src/stores/thresholdStore.ts`
- `api/services/reportService.ts`（导出共享类型）
- `api/services/reportExportService.ts`（复用类型）

### 3.4 后端阈值配置迁移与匹配逻辑

在 `api/services/reportService.ts` 中新增：

1. **`migrateThresholdConfig(raw)`**：将旧版 `{ cpu, mem, disk }` 迁移为新版 `{ global: { cpu, mem, disk, custom: [] }, templates: {}, hosts: {} }`。
2. **`globMatch(text, pattern)`**：仅支持 `*` 通配的简易匹配，用于 `matchName` / `matchKey`。
3. **`findApplicableThreshold(name, key, thresholds, templateId?, hostid?)`**：
   - 按主机 → 模板 → 全局顺序查找。
   - 每级内部先匹配内置 cpu/mem/disk，再按 `matchName` / `matchKey` 匹配自定义规则。
   - 返回 `{ type?: 'cpu'|'mem'|'disk', rule?: ThresholdRule, levels: ThresholdLevel[] }` 或 `null`。
4. 修改 `getThresholdColor`、`getThresholdName`、`getAlertThreshold` 为基于 `findApplicableThreshold` 的版本。

在 `generateReport` 中：
- 使用 `migrateThresholdConfig(getThresholdConfig())` 加载完整配置。
- 告警收集改为遍历所有主机的所有指标实例，对每个数值调用 `findApplicableThreshold`，若存在且平均值 ≥ 告警线，则生成告警（告警 `type` 字段扩展为字符串，可为 `'cpu'|'mem'|'disk'|rule.name`）。
- 将完整 `thresholds` 写入 `ReportData.thresholds`。

**文件**：
- `api/services/reportService.ts`（L88-L183 阈值相关函数，L414-L852 报告生成）

### 3.5 后端 API 适配

在 `api/routes/hostConfig.ts` 中：

- `GET /api/host-config/thresholds`：读取数据库后调用 `migrateThresholdConfig`，返回新结构。
- `POST /api/host-config/thresholds`：校验 `global.cpu/mem/disk` 为数组；保存为新结构。

**文件**：
- `api/routes/hostConfig.ts`（L173-L235）

### 3.6 前端状态管理升级

在 `src/stores/thresholdStore.ts` 中：

- 更新 `ThresholdState` 类型。
- 更新 `loadFromServer` 以迁移旧 localStorage 数据。
- 保留对全局 CPU/内存/磁盘的便捷操作，路径改为 `thresholds.global.cpu` 等。
- 新增操作：
  - `setTemplateThreshold(templateId, config)` / `removeTemplateThreshold(templateId)`
  - `setHostThreshold(hostid, config)` / `removeHostThreshold(hostid)`
  - `addCustomRule(scope, scopeId?, rule)` / `updateCustomRule(...)` / `removeCustomRule(...)`
- 将 `getThresholdColor(type, value)` 改为 `getThresholdColor(name, key, value, templateId?, hostid?)`，内部按新规则匹配。

**文件**：
- `src/stores/thresholdStore.ts`

### 3.7 前端 UI：按模板/主机配置阈值

在 `src/components/ThresholdSettings.tsx` 中：

1. 在“阈值配置”区域顶部增加作用域切换 Tab：`全局` / `模板` / `主机`。
2. **全局作用域**：保留当前三列 CPU/内存/磁盘编辑器，并在下方新增“自定义规则”列表。
3. **模板作用域**：
   - 下拉选择模板（复用 `/api/host-config/templates` 接口）。
   - 显示该模板的 CPU/内存/磁盘覆盖编辑器（若未覆盖则显示全局值作为占位，保存时只写差异）。
   - 显示该模板的自定义规则列表。
4. **主机作用域**：
   - 下拉/搜索选择主机（调用 `/api/hosts` 或 Zabbix 主机接口）。
   - 显示该主机的 CPU/内存/磁盘覆盖编辑器。
   - 显示该主机的自定义规则列表。
5. **自定义规则编辑器**：规则名称、名称通配（`matchName`）、key 通配（`matchKey`）、阈值级别列表。
6. 重置默认时清空 `templates` 与 `hosts`。

为简化首版实现，模板/主机级配置只保存完整的 `ScopeThresholdConfig`（允许空数组表示未覆盖），不采用“只写差异”策略。

**文件**：
- `src/components/ThresholdSettings.tsx`

### 3.8 报告导出服务适配

在 `api/services/reportExportService.ts` 中：

- 复用 `reportService.ts` 导出的 `migrateThresholdConfig`、`findApplicableThreshold`、`getThresholdColor`。
- 修改 Word 表格渲染逻辑，对所有命中规则的指标实例应用颜色。
- 告警分组从固定 `cpu/mem/disk` 改为按命中的规则/类型名称动态分组。
- PDF 导出复用 `generateHtmlReport`，因此自动获得 HTML 侧的修复。

**文件**：
- `api/services/reportExportService.ts`

## 4. 假设与决策

1. **多实例显示**：磁盘分区、风扇、网络流量等多实例指标仍按项目记忆约定“合并为单列、实例值堆叠显示”，本次仅修复 HTML 不堆叠与单实例冗余标签问题。
2. **CPU/内存单实例**：无论实例名是否冗余，单实例 CPU/内存均直接显示数值，因为列名已表达含义。
3. **阈值作用域**：优先级为主机 > 模板 > 全局；每级内部先内置规则后自定义规则。
4. **自定义规则匹配**：`matchName` 与 `matchKey` 同时存在时取 AND，仅支持 `*` 通配。
5. **告警对象**：除保留 CPU/内存/磁盘外，自定义规则达到告警线时也生成告警，告警类型显示为规则名称。
6. **兼容性**：旧版 `{ cpu, mem, disk }` 配置自动迁移为新结构，用户无感知。

## 5. 验证步骤

1. 运行 `npm run check`，确认 TypeScript 无错误。
2. 启动后端 `npx tsx api/server.ts`，确认无异常。
3. 在“主机个性化配置”中：
   - 全局修改 CPU 阈值，生成报告后 CPU 列颜色变化。
   - 为某模板配置内存阈值覆盖，该模板下主机内存使用新阈值着色。
   - 为某主机配置磁盘阈值覆盖，该主机磁盘使用新阈值着色。
   - 添加自定义规则匹配 `*ifHCInOctets*`，网络流量列显示颜色与告警。
4. 查看 HTML 报告：
   - 单实例 CPU/内存列仅显示数值（如 `0.6%`、`16.8%`）。
   - 多实例磁盘/风扇/网络指标在同一单元格内按实例分行显示。
5. 导出 Word/PDF，确认与 HTML 展示一致。
