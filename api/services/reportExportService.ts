import {
  Document, Paragraph, Table, TableCell, TableRow, TextRun,
  AlignmentType, WidthType, HeadingLevel, Packer, convertInchesToTwip
} from 'docx'
import {
  getMetricDisplayName,
  getThresholdColor,
  getAlertThreshold,
  getAlertThresholdByLevels,
  findApplicableThreshold,
  migrateThresholdConfig,
  isCpuMetric,
  isMemoryMetric,
  isDiskMetric,
  isByteUnit,
  isBitUnit,
  formatBytesAdaptive,
  formatBitsAdaptive,
  type ReportData,
  type ThresholdConfig,
  type HostMetricData,
} from './reportService.js'

const defaultThresholds: ThresholdConfig = migrateThresholdConfig({
  cpu: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
  mem: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
  disk: [
    { id: '1', name: '正常', maxValue: 0, color: '#00ff88' },
    { id: '2', name: '警告', maxValue: 60, color: '#facc15' },
    { id: '3', name: '严重', maxValue: 80, color: '#ff9f43' },
    { id: '4', name: '紧急', maxValue: 90, color: '#ef4444' },
  ],
})

function getMetricType(name: string, key: string): 'cpu' | 'mem' | 'disk' | null {
  if (isCpuMetric(name, key)) return 'cpu'
  if (isMemoryMetric(name, key)) return 'mem'
  if (isDiskMetric(name, key)) return 'disk'
  return null
}

function buildHostAnalysis(host: HostMetricData, thresholds: ThresholdConfig, templateId: string): string {
  const alerts: { label: string; value: string; levelName: string }[] = []
  for (const m of host.metrics) {
    const applicable = findApplicableThreshold(m.name, m.key, thresholds, templateId, host.hostid)
    if (!applicable) continue
    const threshold = getAlertThresholdByLevels(applicable.levels)
    if (threshold <= 0) continue
    for (const inst of m.instances) {
      if (inst.current === null || inst.current === undefined) continue
      if (inst.current >= threshold) {
        const displayName = getMetricDisplayName(m.name, m.key)
        const instLabel = cleanInstanceName(inst.instanceName, m.name)
        const label = instLabel ? `${displayName}(${instLabel})` : displayName
        const levelName = applicable.levels
          .slice()
          .sort((a, b) => b.maxValue - a.maxValue)
          .find(l => inst.current! >= l.maxValue)?.name || '异常'
        alerts.push({
          label,
          value: formatValue(inst.current, m.units, m.name, m.key),
          levelName,
        })
      }
    }
  }
  if (alerts.length === 0) return '各项指标正常'
  const alertText = alerts.map(a => `${a.label} ${a.value} [${a.levelName}]`).join('、')
  return `异常指标：${alertText}`
}

const isStandardUsageSingle = (m: { name: string; key: string; instances: { instanceName: string }[] }) =>
  m.instances.length === 1 && ['CPU使用率', '内存使用率', '磁盘使用率'].includes(getMetricDisplayName(m.name, m.key))

function formatValue(v: number | null, units: string, name: string = '', key: string = ''): string {
  if (v === null || v === undefined) return '-'
  const u = (units || '').trim()
  if (u === '%' || u === '%%') return v.toFixed(1) + '%'
  if (u === '°C' || u.toLowerCase().includes('celsius')) return v.toFixed(1) + '°C'
  if (isByteUnit(u)) return formatBytesAdaptive(v, u)
  if (isBitUnit(u)) return formatBitsAdaptive(v, u)
  if (u === 's' || u === 'uptime') {
    const days = Math.floor(v / 86400)
    const hours = Math.floor((v % 86400) / 3600)
    return `${days}天${hours}小时`
  }
  if (!u && (isCpuMetric(name, key) || isMemoryMetric(name, key) || isDiskMetric(name, key))) {
    return v.toFixed(1) + '%'
  }
  return v.toFixed(2) + (u ? ' ' + u : '')
}

function toDocxColor(color: string | undefined): string | undefined {
  if (!color) return undefined
  const hex = color.startsWith('#') ? color.slice(1) : color
  if (hex.length === 3) {
    return hex.split('').map(c => c + c).join('')
  }
  return hex
}

function parseInlineMarkdown(text: string): TextRun[] {
  const runs: TextRun[] = []
  const regex = /\*\*([^*]+)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) runs.push(new TextRun({ text: text.slice(last, m.index) }))
    runs.push(new TextRun({ text: m[1], bold: true }))
    last = m.index + m[0].length
  }
  if (last < text.length) runs.push(new TextRun({ text: text.slice(last) }))
  return runs.length ? runs : [new TextRun({ text })]
}

function parseAnalysisParagraphs(text: string): Paragraph[] {
  const paragraphs: Paragraph[] = []
  // 去掉下载链接行
  const cleaned = text
    .split('\n')
    .filter(line => !line.includes('[点击下载 Word 报告]'))
    .join('\n')
  const blocks = cleaned.split(/\n\s*\n/).filter(b => b.trim())
  for (const block of blocks) {
    const lines = block.split('\n').filter(l => l.trim())
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('# ')) {
        paragraphs.push(new Paragraph({
          text: trimmed.slice(2),
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 },
        }))
      } else if (trimmed.startsWith('## ')) {
        paragraphs.push(new Paragraph({
          text: trimmed.slice(3),
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 150, after: 80 },
        }))
      } else if (trimmed.startsWith('- ')) {
        paragraphs.push(new Paragraph({
          children: parseInlineMarkdown(trimmed.slice(2)),
          spacing: { before: 40, after: 40 },
          bullet: { level: 0 },
        }))
      } else {
        paragraphs.push(new Paragraph({
          children: parseInlineMarkdown(trimmed),
          spacing: { before: 40, after: 40 },
        }))
      }
    }
  }
  return paragraphs
}

function cleanName(n: string): string {
  let result = n.replace(/\s*\{#[A-Z_]+\}/g, '').replace(/^\[\s*\]\s*[:：]\s*/, '').replace(/^[:：]\s*/, '').replace(/\s+/g, ' ').trim()
  const colonIndex = result.lastIndexOf(':')
  if (colonIndex > 0) {
    result = result.substring(colonIndex + 1).trim()
  }
  return result
}

function cleanInstanceName(instanceName: string, metricName: string): string {
  const base = cleanName(metricName)
  let result = instanceName.trim()

  if (base && result.endsWith(base)) {
    result = result.substring(0, result.length - base.length).trim()
    if (result.endsWith(':') || result.endsWith('：')) {
      result = result.substring(0, result.length - 1).trim()
    }
  }
  if (base && result.startsWith(base)) {
    result = result.substring(base.length).trim()
    if (result.startsWith(':') || result.startsWith('：')) {
      result = result.substring(1).trim()
    }
  }

  const winDriveMatch = result.match(/\[([A-Z]:)\\?/i)
  if (winDriveMatch) return winDriveMatch[1]

  const linuxPathMatch = result.match(/\[(\/[^,\]]*)/)
  if (linuxPathMatch) return linuxPathMatch[1]

  const fanMatch = result.match(/(?:风扇\s*)?(Fan\s*\d+)/i)
  if (fanMatch) return fanMatch[1].replace(/\s+/g, '')

  const netIfMatch = result.match(/Interface\s+([^\s:\]]+)/i)
  if (netIfMatch) return netIfMatch[1]

  result = result.replace(/^\[(.*)\]$/, '$1').trim()

  return result || instanceName
}

function isRedundantInstanceName(instanceName: string, metricName: string): boolean {
  const cleaned = cleanInstanceName(instanceName, metricName)
  const base = cleanName(metricName)
  if (!cleaned) return true
  if (cleaned === base) return true
  if (cleaned === instanceName.trim()) return true
  return false
}

function getThresholds(data: ReportData): ThresholdConfig {
  return data.thresholds || defaultThresholds
}

export async function generateWordReport(data: ReportData, aiAnalysis?: string): Promise<Buffer> {
  const thresholds = getThresholds(data)

  const children: (Paragraph | Table)[] = []

  children.push(
    new Paragraph({
      text: data.title,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [
        new TextRun({ text: `巡检方式：${data.inspectMode}`, size: 20 }),
        new TextRun({ text: `    巡检时间：${data.inspectTime}`, size: 20 }),
      ],
      alignment: AlignmentType.CENTER,
      spacing: { after: 300 },
    })
  )

  const stats = data.hostStats
  const statRows = [
    new TableRow({
      children: ['巡检主机', '在线主机', '离线主机', '停用主机'].map(label =>
        new TableCell({
          children: [new Paragraph({ text: label, alignment: AlignmentType.CENTER })],
          shading: { fill: 'F5F5F5' },
          width: { size: 25, type: WidthType.PERCENTAGE },
        })
      ),
    }),
    new TableRow({
      children: [
        { text: String(stats.total), color: '00D4FF' },
        { text: String(stats.online), color: '00FF88' },
        { text: String(stats.offline), color: 'FF9F43' },
        { text: String(stats.disabled), color: '8899AA' },
      ].map(item =>
        new TableCell({
          children: [new Paragraph({
            children: [new TextRun({ text: item.text, bold: true, size: 32, color: item.color })],
            alignment: AlignmentType.CENTER,
          })],
          width: { size: 25, type: WidthType.PERCENTAGE },
        })
      ),
    }),
  ]
  children.push(
    new Table({
      rows: statRows,
      width: { size: 100, type: WidthType.PERCENTAGE },
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({ spacing: { after: 300 } })
  )

  const finalAnalysis = aiAnalysis ?? data.aiAnalysis
  if (finalAnalysis?.trim()) {
    children.push(
      new Paragraph({
        text: 'AI 智能分析',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 300, after: 200 },
      }),
      ...parseAnalysisParagraphs(finalAnalysis.trim())
    )
  }

  for (const tpl of data.templateReports) {
    children.push(
      new Paragraph({
        text: tpl.templateName,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 300, after: 200 },
      })
    )

    if (tpl.usageAlerts.length > 0) {
      const groups = new Map<string, typeof tpl.usageAlerts>()
      for (const alert of tpl.usageAlerts) {
        if (!groups.has(alert.type)) groups.set(alert.type, [])
        groups.get(alert.type)!.push(alert)
      }
      const paragraphs: Paragraph[] = []
      for (const [type, alerts] of groups) {
        const first = alerts[0]
        const threshold = getAlertThreshold(first.metricName, first.metricKey, thresholds, tpl.templateId, first.hostid)
        const alertText = `${type}告警（≥ ${threshold}%）：`
        const runs: TextRun[] = [new TextRun({ text: alertText, bold: true, color: 'C77800' })]
        for (const a of alerts) {
          const color = getThresholdColor(a.metricName, a.metricKey, a.usage, thresholds, tpl.templateId, a.hostid)
          const instLabel = cleanInstanceName(a.instanceName, a.metricName)
          const displayName = getMetricDisplayName(a.metricName, a.metricKey)
          const redundant = !instLabel || instLabel === displayName || instLabel === a.instanceName.trim()
          const labelPart = redundant ? '' : `${instLabel} `
          runs.push(new TextRun({
            text: ` ${a.hostName} ${labelPart}${formatValue(a.usage, '%', a.metricName)}`,
            color: toDocxColor(color),
          }))
        }
        paragraphs.push(new Paragraph({ children: runs, spacing: { after: 100 } }))
      }
      children.push(
        new Table({
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: paragraphs,
                  shading: { fill: 'FFF8E6' },
                  width: { size: 100, type: WidthType.PERCENTAGE },
                }),
              ],
            }),
          ],
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
        new Paragraph({ spacing: { after: 200 } })
      )
    }

    if (tpl.hosts.length === 0) {
      children.push(new Paragraph({ text: '未找到该模板下的主机', alignment: AlignmentType.CENTER }))
      continue
    }

    interface Column {
      metricKey: string
      metricName: string
      units: string
    }
    const columns: Column[] = []
    const columnKeySet = new Set<string>()
    for (const host of tpl.hosts) {
      for (const m of host.metrics) {
        if (!columnKeySet.has(m.key)) {
          columnKeySet.add(m.key)
          columns.push({ metricKey: m.key, metricName: getMetricDisplayName(m.name, m.key), units: m.units })
        }
      }
    }

    const headerCells = ['主机名称', '接口', ...columns.map(c => c.metricName)].map(text =>
      new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text, bold: true })], alignment: AlignmentType.CENTER })],
        shading: { fill: 'F5F5F5' },
        verticalAlign: 'center',
      })
    )
    const tableRows: TableRow[] = [new TableRow({ children: headerCells })]

    for (const host of tpl.hosts) {
      const cells: TableCell[] = [
        new TableCell({ children: [new Paragraph({ text: host.name, alignment: AlignmentType.CENTER })], verticalAlign: 'center' }),
        new TableCell({ children: [new Paragraph({ text: host.interface, alignment: AlignmentType.CENTER })], verticalAlign: 'center' }),
      ]
      for (const col of columns) {
          const hostMetric = host.metrics.find(hm => hm.key === col.metricKey)
          if (!hostMetric || hostMetric.instances.length === 0) {
            cells.push(new TableCell({ children: [new Paragraph({ text: '-', alignment: AlignmentType.CENTER })], verticalAlign: 'center' }))
          } else {
            const metricType = getMetricType(hostMetric.name, hostMetric.key)
            const singleInstance = hostMetric.instances.length === 1
            const redundantLabel = singleInstance && isRedundantInstanceName(hostMetric.instances[0].instanceName, hostMetric.name)
            // 标准使用率（CPU/内存/磁盘）单实例，或实例标签冗余时，直接显示数值
            if (singleInstance && (isStandardUsageSingle(hostMetric) || metricType === 'cpu' || metricType === 'mem' || metricType === 'disk' || redundantLabel)) {
              const inst = hostMetric.instances[0]
              const color = getThresholdColor(hostMetric.name, hostMetric.key, inst.current, thresholds, tpl.templateId, String(host.hostid))
              const text = formatValue(inst.current, col.units, hostMetric.name, hostMetric.key)
              cells.push(new TableCell({
                children: [new Paragraph({
                  children: [new TextRun({ text, color: color ? toDocxColor(color) : undefined, size: 18 })],
                  alignment: AlignmentType.CENTER,
                })],
                verticalAlign: 'center',
              }))
            } else {
              const instanceParagraphs = hostMetric.instances.map(inst => {
                const label = cleanInstanceName(inst.instanceName, hostMetric.name)
                const color = getThresholdColor(hostMetric.name, hostMetric.key, inst.current, thresholds, tpl.templateId, String(host.hostid))
                const text = `${label ? label + ' ' : ''}${formatValue(inst.current, col.units, hostMetric.name, hostMetric.key)}`
                return new Paragraph({
                  children: [new TextRun({ text, color: color ? toDocxColor(color) : undefined, size: 18 })],
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 20, after: 20 },
                })
              })
              cells.push(new TableCell({ children: instanceParagraphs, verticalAlign: 'center' }))
            }
          }
        }
      tableRows.push(new TableRow({ children: cells }))
    }

    children.push(
      new Table({
        rows: tableRows,
        width: { size: 100, type: WidthType.PERCENTAGE },
        alignment: AlignmentType.CENTER,
      })
    )

    if (tpl.hosts.length > 0) {
      const analysisHeaderRow = new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: '主机名称', bold: true })], alignment: AlignmentType.CENTER })],
            shading: { fill: 'F5F5F5' },
            width: { size: 25, type: WidthType.PERCENTAGE },
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: 'AI 分析', bold: true })], alignment: AlignmentType.CENTER })],
            shading: { fill: 'F5F5F5' },
            width: { size: 75, type: WidthType.PERCENTAGE },
          }),
        ],
      })
      const analysisRows = tpl.hosts.map(host => new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ text: host.name, alignment: AlignmentType.CENTER })],
            verticalAlign: 'center',
            width: { size: 25, type: WidthType.PERCENTAGE },
          }),
          new TableCell({
            children: [new Paragraph({ text: data.hostAiAnalysis?.[host.hostid] || buildHostAnalysis(host, thresholds, tpl.templateId) })],
            verticalAlign: 'center',
            width: { size: 75, type: WidthType.PERCENTAGE },
          }),
        ],
      }))
      children.push(
        new Paragraph({
          text: '主机指标分析',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 250, after: 150 },
        }),
        new Table({
          rows: [analysisHeaderRow, ...analysisRows],
          width: { size: 100, type: WidthType.PERCENTAGE },
          alignment: AlignmentType.CENTER,
        }),
        new Paragraph({ spacing: { after: 200 } })
      )
    }
  }

  if (data.templateReports.length === 0) {
    children.push(
      new Paragraph({
        text: '未配置关键指标，请先在"主机个性化配置"中配置模板的关键监控项',
        alignment: AlignmentType.CENTER,
      })
    )
  }

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: {
            top: convertInchesToTwip(0.5),
            right: convertInchesToTwip(0.5),
            bottom: convertInchesToTwip(0.5),
            left: convertInchesToTwip(0.5),
          },
        },
      },
      children,
    }],
  })

  const buffer = await Packer.toBuffer(doc)
  return Buffer.from(buffer)
}
