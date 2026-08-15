# AI 巡检报告增强计划

## 背景

继续优化 AI 巡检报告：

1. 多实例指标（风扇、链路上下行流量等）当前显示杂乱，需要按指标类型合并成一列并在单元格内堆叠显示，同时清理实例标签。
2. 报告中只有磁盘使用固定 70% 阈值告警，CPU、内存也需要使用阈值配置进行着色和告警。
3. 报告表格和主机列表表格的列需要居中。
4. 需要支持导出 Word 和 PDF。

## 方案

### 1. 多实例指标显示清理

**文件：** `api/services/reportService.ts`

- 保持“一列一种指标类型、单元格内堆叠多个实例”的现有结构。
- 改进 `getMetricDisplayName(name, key)`：对风扇、网络、温度等非 CPU/内存/磁盘指标，保留有意义的部分作为列名，避免产生空或“风扇”这类残留列名。
- 改进 `cleanInstanceName(instanceName, metricName)`：
  - 风扇：统一提取 Fan1/Fan2/Fan3/Fan4 等标签。
  - 链路流量：保留“上行”“下行”或网卡名。
  - 网络接口：清理为简洁接口名。
- 堆叠显示格式：`Fan1 42.0% / Fan2 43.0%` 等，与磁盘 `C: 18% / D: 2.8%` 保持一致。

### 2. CPU/内存阈值在报告中生效

**文件：**

- `api/routes/hostConfig.ts`：新增 `GET /api/host-config/thresholds` 和 `POST /api/host-config/thresholds`，使用 `host_config` 表（`config_type='thresholds'`）持久化阈值。
- `src/stores/thresholdStore.ts`：加载/保存阈值时同步到后端 API，localStorage 仅作为降级缓存。
- `src/components/ThresholdSettings.tsx`：保存阈值时调用后端 API。
- `api/services/reportService.ts`：
  - 加载阈值配置。
  - 替换固定 `DISK_USAGE_THRESHOLD = 70`，改为使用阈值配置中 disk 的“严重/紧急”级别。
  - 对 CPU、内存、磁盘单元格按阈值着色（文字颜色或单元格背景色，保持简洁）。
  - 新增 CPU、内存阈值告警列表，与磁盘告警并列展示。

### 3. 表格列居中

**文件：**

- `api/services/reportService.ts`：修改 HTML/CSS，表头 `th` 和单元格 `td` 全部 `text-align: center`，移除 `td.hc` 的左对齐。
- `src/components/HostList.tsx`：将所有表头 `th` 和单元格 `td` 的 `text-left` 改为 `text-center`，保持内容美观（名称列可保留左对齐，按用户要求统一居中）。

### 4. Word 与 PDF 导出

**依赖：**

- `docx`：生成真正的 `.docx` 文件。
- `puppeteer`：将 HTML 渲染为 PDF。

**文件：**

- `api/services/reportService.ts`：
  - 新增 `generateWordReport(data: ReportData): Promise<Buffer>`：用 docx 生成表格型 Word 报告，包含标题、统计卡片、各模板主机表、告警列表。
  - 新增 `generatePdfReport(data: ReportData): Promise<Buffer>`：用 puppeteer 渲染 `generateHtmlReport` 输出的 HTML 为 PDF。
- `api/routes/inspections.ts`：
  - 导出路由 `/api/inspections/:id/export` 支持 `format=docx` 和 `format=pdf`。
  - 设置对应 `Content-Type` 和 `Content-Disposition`。
- `src/components/AIInspection.tsx`：
  - 将 `handleExport` 中 PDF/Word 的“开发中”提示改为真实跳转/下载。

## 验证

1. 运行 `npm run check` 通过 TypeScript 检查。
2. 在“主机个性化配置”中设置 CPU/内存/磁盘阈值，保存后刷新确认持久化到后端。
3. 导出 HTML/Word/PDF，检查：
   - 风扇、链路流量等多实例指标是否按类型一列、实例堆叠显示。
   - CPU/内存/磁盘是否按阈值着色，超标项是否出现在告警区。
   - 所有列是否居中。
4. 检查主机列表页各列是否居中。
