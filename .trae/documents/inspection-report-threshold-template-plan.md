# AI 巡检报告显示优化与模板/主机阈值配置完善计划

## 1. 目标摘要

1. **统一单实例使用率显示**：在 Word/PDF/HTML 三种报告格式中，当 `CPU使用率/内存使用率/磁盘使用率` 这类指标只有 **一个实例** 时，单元格内只显示数值（如 `0.6%`），不再出现 `CPU 使用率 0.6%`、`Physical Memory 16.8%` 等多余标签。
2. **HTML 多实例堆叠显示**：多实例指标（风扇、链路上/下行流量、磁盘分区等）在 HTML 报告中也像 Word 一样，在同一单元格内按实例分行堆叠显示，而不是挤在一行。
3. **按模板初始化主机阈值**：在“主机个性化配置 → 阈值配置”中，为某台主机添加覆盖阈值时，自动根据该主机关联的模板阈值生成初始配置，实现“全局默认 + 模板覆盖 + 主机覆盖”的灵活配置。
4. **完善自定义规则编辑**：自定义阈值规则支持编辑各级别的名称、阈值、颜色，而不仅是展示。

---

## 2. 当前状态分析

| 模块 | 当前行为 | 存在问题 |
|------|----------|----------|
| `api/services/reportService.ts` 的 `generateHtmlReport` | 已按 `cpu/mem` 单实例走数值直接显示；多实例使用 `.stack` + `.sv` div 堆叠 | 依赖 `isCpuMetric/isMemoryMetric` 识别，当监控项名称/key 不完全匹配时会误走带标签分支；`.stack` 在某些渲染环境下可能不折行 |
| `api/services/reportExportService.ts` 的 `generateWordReport` | 与 HTML 类似，已做 cpu/mem 单实例特殊处理 | 同样依赖类型识别； redundant-label 判断对 `Physical Memory` 这类实例名不够鲁棒 |
| `src/components/ThresholdSettings.tsx` | 支持全局/模板/主机三级作用域；自定义规则可新增/删除 | 自定义规则的 `levels` 无法编辑；主机覆盖配置默认克隆全局配置，未关联模板 |
| `api/routes/hosts.ts` | 提供 `/api/hosts` 主机列表 | 没有接口返回某主机已关联的模板列表 |

> 阈值的后端模型（`ThresholdConfig.global/templates/hosts` + `custom` 规则）和报告侧的匹配逻辑（`findApplicableThreshold`，host > template > global）已经存在，本次主要补齐 UI 与显示细节。

---

## 3. 具体改动方案

### 3.1 报告服务：`api/services/reportService.ts`

在 `generateHtmlReport` 内部增加一个辅助判断：

```ts
const displayName = getMetricDisplayName(hostMetric.name, hostMetric.key)
const isStandardUsageSingle = hostMetric.instances.length === 1 &&
  ['CPU使用率', '内存使用率', '磁盘使用率'].includes(displayName)
```

修改单元格渲染逻辑：

- 当 `isStandardUsageSingle` 为真时，直接输出 `formatValue(...)`，不附加实例名。
- 多实例分支中，每个实例用 `<div class="sv">...</div>` 包裹，并在实例之间插入 `<br>`，确保即使 CSS 未生效也能折行。
- 告警摘要里的实例标签，如果 `cleanInstanceName` 结果与指标显示名相同或为空，则省略。

### 3.2 Word 导出：`api/services/reportExportService.ts`

同步上述判断逻辑：

```ts
const displayName = getMetricDisplayName(hostMetric.name, hostMetric.key)
const isStandardUsageSingle = singleInstance &&
  ['CPU使用率', '内存使用率', '磁盘使用率'].includes(displayName)
```

在生成 `TableCell` 时：

- `isStandardUsageSingle` 或 `metricType === 'cpu'/'mem'/'disk'` 或 `redundantLabel` 成立时，直接输出一个带颜色的数值 Paragraph。
- 否则按实例生成多个 Paragraph 堆叠。

### 3.3 主机模板接口：`api/routes/hosts.ts`

新增接口：

```ts
// GET /api/hosts/:hostid/templates
router.get('/:hostid/templates', async (req, res) => {
  // 通过 Zabbix host.get 的 selectParentTemplates 获取该主机关联模板
  // 返回 { success: true, data: [{ templateid, name }] }
})
```

用于前端在选择主机时即时拉取其模板。

### 3.4 阈值设置 UI：`src/components/ThresholdSettings.tsx`

1. **获取主机关联模板**
   - 加载主机列表后，按需或批量调用 `/api/hosts/:hostid/templates`。
   - 维护 `hostTemplateMap: Record<hostid, { templateid, name }[]>`。

2. **主机覆盖配置初始化**
   - 当用户在“主机”作用域点击“添加主机覆盖配置”时，`ensureScopeConfig` 不再简单克隆全局配置。
   - 改为按 `cpu/mem/disk` 逐个取：
     - 若该主机已存在覆盖 → 保留；
     - 否则取该主机 **第一个已配置阈值** 的关联模板；
     - 否则回退到全局默认。
   - 生成新的 `ScopeThresholdConfig` 并通过 `setScopeConfig` 写入。

3. **自定义规则级别编辑**
   - 在 `CustomRuleEditor` 中为每条规则增加小型阈值级别编辑器：
     - 名称、阈值（≥）、颜色。
     - 支持添加、删除、修改规则内的级别。
   - 复用 `generateId()` 生成级别 id，保存时通过 `updateCustomRule` 更新整条规则的 `levels`。

### 3.5 阈值存储：`src/stores/thresholdStore.ts`

- 无需改变数据结构。
- 确保 `setScopeConfig(scope, scopeId, config)` 在主机作用域下能正确合并/覆盖 `thresholds.hosts[scopeId]`。

---

## 4. 假设与决策

- **单实例使用率指标**：凡显示名为 `CPU使用率/内存使用率/磁盘使用率` 且只有一个实例时，统一只显示数值，不再显示实例标签。
- **多实例指标**：继续按“单列表头 + 单元格内多行堆叠”的方式展示，不拆成多列。
- **主机阈值初始化**：按“主机 > 模板 > 全局”的优先级取初始值；当主机关联多个模板时，按模板在前端下拉中的顺序取第一个有该类型配置的模板。
- **阈值匹配优先级**：报告生成侧保持 `host > template > global`，与初始化逻辑一致。

---

## 5. 验证步骤

1. 运行 `npm run build`（或 `npx tsc --noEmit`），确认 `reportService.ts`、`reportExportService.ts`、`ThresholdSettings.tsx`、`hosts.ts` 无 TypeScript 错误。
2. 生成一份 AI 巡检报告：
   - HTML 中 `CPU使用率/内存使用率` 单实例单元格只显示数值。
   - HTML 中风扇、链路上下行流量等多实例单元格内每个实例单独一行。
   - Word 导出与 HTML 显示一致，单实例无冗余标签。
3. 打开“主机个性化配置 → 阈值配置”：
   - 切换到“主机”，选择一台已关联模板且有模板阈值覆盖的主机，点击“添加主机覆盖配置”，确认 CPU/内存/磁盘初始值来自模板配置。
   - 在“全局”或“模板/主机”作用域下添加自定义规则，能正常编辑各级别的名称、阈值、颜色并保存。
4. 保存阈值后刷新页面，确认配置持久化且报告颜色/告警按新阈值生效。
