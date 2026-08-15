# AI 巡检报告增强实施计划

## 1. 摘要

实现 AI 巡检报告的多项增强：
1. CPU、内存使用率按阈值配置进行着色和告警（目前仅磁盘支持）。
2. 报告表格所有列居中显示（含主机名称）。
3. 主机列表页表格列居中。
4. 支持导出 Word（.docx）和 PDF 格式。

## 2. 当前状态分析

### 2.1 阈值体系

- 阈值配置界面和前后端存储已完备：
  - 后端：`api/routes/hostConfig.ts` 提供 `GET/POST /api/host-config/thresholds`，数据存于 `host_config` 表。
  - 前端：`src/stores/thresholdStore.ts` 维护 CPU/内存/磁盘三级阈值。
- 但 `api/services/reportService.ts` 未读取该配置，仍使用硬编码常量 `DISK_USAGE_THRESHOLD = 70`。

### 2.2 报告表格样式

- `generateHtmlReport` 生成的报告中：
  - 表头已全局 `text-align: center`。
  - 普通单元格 `td` 已全局 `text-align: center`。
  - 主机名单元格特殊类 `td.hc` 为 `text-align: left`，需取消该特殊样式使主机名列也居中。
  - 多实例单元格 `stack` 使用 `align-items: flex-start`，需改为居中以配合整体布局。

### 2.3 多实例指标显示

- 风扇、网络等多实例指标已在 `getMetricDisplayName` / `cleanInstanceName` 中处理并按列堆叠显示，本次不再改动。

### 2.4 导出能力

- `api/routes/inspections.ts` 的 `/api/inspections/:id/export` 仅支持 `html` / `json`。
- 前端 `AIInspection.tsx` 的导出下拉菜单已有 PDF/HTML/Word 按钮，但 PDF/Word 仅弹出“开发中”提示。
- `package.json` 无 PDF/Word 生成依赖。

### 2.5 主机列表页

- `src/components/HostList.tsx` 表头和数据单元格均使用 `text-left`，需统一改为居中。

## 3. 拟议改动

### 3.1 后端：`api/services/reportService.ts`

#### 3.1.1 加载动态阈值配置

- 新增 `getThresholdConfig()`：从 `host_config` 表读取 `config_type = 'thresholds'`，解析为 `ThresholdConfig`，失败时返回默认阈值。
- `generateReport` 开头调用该函数，把阈值传入后续逻辑。

#### 3.1.2 通用化告警数据结构

- 将 `DiskAlert` 重命名为 `UsageAlert`（字段不变：hostName、metricName、instanceName、usage）。
- `TemplateReportData.diskAlerts` 改为 `usageAlerts`，包含 CPU/内存/磁盘三类高使用率告警。

#### 3.1.3 阈值颜色与告警判断

- 新增 `getThresholdColor(type, value, thresholds)`：按阈值级别 `maxValue` 降序，找到第一个 `value >= maxValue` 的级别，返回其颜色；无匹配时返回最小级别颜色。
- 新增 `getThresholdName(type, value, thresholds)`：同上，返回级别名称（用于告警文案）。
- 告警阈值取每个类型中“警告”级别（即除 `maxValue=0` 外最小的 maxValue）作为触发线。
- 在遍历主机实例时，对 CPU/内存/磁盘使用率分别判断：若 `avg >= 触发线` 则加入 `usageAlerts`。

#### 3.1.4 HTML 报告着色

- `formatValue` 增加阈值颜色参数，在 `generateHtmlReport` 中为 CPU/内存/磁盘单元格调用 `getThresholdColor`，用内联 `style="color: xxx"` 给数值着色。
- 单实例直接着色；多实例的每个 `sv` 行单独着色。

#### 3.1.5 告警展示

- HTML 中“磁盘告警（≥70%）”改为“使用率告警”，按类型分组列出：
  - CPU 告警（≥X%）
  - 内存告警（≥X%）
  - 磁盘告警（≥X%）
- 只显示有告警的分组，避免空分组占用空间。

#### 3.1.6 表格居中

- 移除 `td.hc` 的 `text-align: left`，改为 `text-align: center`。
- 调整 `.stack` 的 `align-items` 为 `center`。

### 3.2 后端：`api/routes/inspections.ts`

#### 3.2.1 扩展导出接口

- 在 `/api/inspections/:id/export` 中增加 `format` 处理：
  - `html`：保持现有行为，返回 HTML。
  - `json`：保持现有行为，返回 JSON。
  - `pdf`：调用 `reportService.generatePdfReport(reportData)`，返回 `application/pdf` 并设置 `Content-Disposition`。
  - `docx`：调用 `reportService.generateWordReport(reportData)`，返回 `application/vnd.openxmlformats-officedocument.wordprocessingml.document` 并设置下载头。

### 3.3 后端：新增导出实现 `api/services/reportExportService.ts`（可选，若代码量过大）

为保持 `reportService.ts` 不致过度膨胀，可在同目录新增 `reportExportService.ts`，导出：
- `generatePdfReport(data: ReportData): Promise<Buffer>`
- `generateWordReport(data: ReportData): Promise<Buffer>`

`reportService.ts` 保留 `generateHtmlReport` 用于 HTML 和作为 PDF/Word 的数据源。

#### 3.3.1 PDF 导出

- 使用 `puppeteer`。
- 用 `generateHtmlReport` 生成完整 HTML。
- 启动无头浏览器，设置 `printBackground: true`、`format: 'A4'`、`margin` 等，输出 PDF Buffer。
- 使用 `Buffer.from` 返回。

#### 3.3.2 Word 导出

- 使用 `docx` 库直接生成 `.docx`，不依赖 HTML 转换，避免样式丢失。
- 文档结构：
  - 标题：报告标题
  - 巡检方式、巡检时间
  - 统计卡片（主机总数、在线、离线、停用）
  - 每个模板：
    - 模板名称标题
    - 使用率告警列表（如有）
    - 主机指标表格（列：主机名称、接口、各指标列）
- 表格单元格统一居中对齐；多实例单元格内使用换行或文本数组实现堆叠效果。
- 数值颜色通过 `docx` 的 `color` 属性按阈值设置。

### 3.4 依赖：`package.json`

- `dependencies` 增加：
  - `puppeteer`: ^22.x（或当前最新稳定版）
  - `docx`: ^9.x（或当前最新稳定版）
- 安装后需重新执行 `npm install`。

### 3.5 前端：`src/components/AIInspection.tsx`

#### 3.5.1 更新导出处理

- `handleExport` 改为根据 format 拼接不同 URL 并触发下载：
  - `html`：`/api/inspections/${task.id}/export?download=true&format=html`
  - `pdf`：`/api/inspections/${task.id}/export?download=true&format=pdf`
  - `docx`：`/api/inspections/${task.id}/export?download=true&format=docx`
- 通过创建临时 `<a>` 元素触发下载，而非 `window.open`，避免 PDF 在浏览器标签中打开。
- 保留异常提示兜底。

### 3.6 前端：`src/components/HostList.tsx`

#### 3.6.1 表头居中

- 所有 `<th>` 的 `text-left` 改为 `text-center`。

#### 3.6.2 数据单元格居中

- 所有 `<td>` 增加 `text-center`。
- 名称列保留图标和名称但整体居中（使用 `justify-center`）。
- 磁盘、网络等多行内容列也居中显示。

### 3.7 TypeScript 类型更新

- `reportService.ts` 中：
  - `DiskAlert` → `UsageAlert`。
  - `TemplateReportData.diskAlerts` → `usageAlerts`。
- 检查 `inspectionService.ts` 是否引用 `diskAlerts`，如有则同步更新。

## 4. 假设与决策

1. **PDF 方案**：采用 `puppeteer`，因为它能最忠实地还原现有 HTML/CSS 样式。若部署环境无法下载 Chromium，可后续替换为 `playwright` 或预装 Chromium 方案。
2. **Word 方案**：采用 `docx` 原生生成，不转换 HTML，确保 Word 中表格、颜色、对齐稳定可用。
3. **阈值触发线**：以阈值配置中除 `maxValue=0` 外最小的级别作为告警触发线（即“警告”级别）。例如默认配置中 CPU/内存/磁盘触发线均为 60%。
4. **着色对象**：报告表格中的 CPU/内存/磁盘数值按 `avg`（历史平均值）着色；当前值（current）在同一单元格中若存在，也使用相同颜色。
5. **主机列表居中**：用户提到“主机名称还有其他列要居中”，计划同时处理报告表格和主机列表表格的居中，以保持一致性。

## 5. 验证步骤

1. 运行 `npm install` 安装新增依赖。
2. 运行 `npm run check`（前端 TypeScript 检查）和 `npm run server:dev`（后端编译）。
3. 在“主机个性化配置”中确认 CPU/内存/磁盘阈值存在默认值。
4. 执行一次 AI 巡检任务，查看后端日志确认阈值配置已加载。
5. 打开生成的 HTML 报告：
   - 主机名、接口、各指标列均居中。
   - CPU/内存/磁盘数值按阈值显示颜色。
   - 存在 CPU/内存/磁盘高使用率时，顶部出现对应告警分组。
   - 风扇、网络等多实例指标仍单列堆叠显示。
6. 在前端点击“导出 PDF”和“导出 Word”，确认文件下载成功且内容完整、格式正确。
7. 进入主机列表页，确认所有列居中对齐。
