import { cn } from '@/lib/utils'

const SEVERITY_STYLES: Record<string, string> = {
  '灾难': 'bg-red-900/40 text-red-400 border-red-500/40',
  '严重': 'bg-red-800/30 text-red-300 border-red-400/30',
  '一般': 'bg-orange-900/30 text-orange-400 border-orange-500/30',
  '警告': 'bg-yellow-900/30 text-yellow-400 border-yellow-500/30',
  '信息': 'bg-blue-900/30 text-blue-400 border-blue-500/30',
  '未分类': 'bg-gray-800/30 text-gray-400 border-gray-500/30',
}

type Block =
  | { type: 'code'; lang: string; content: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blank' }

function parseBlocks(text: string): Block[] {
  const lines = text.split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    // Code fence
    const fence = line.match(/^```(\w*)$/)
    if (fence) {
      const lang = fence[1] || ''
      const codeLines: string[] = []
      i++
      while (i < lines.length && !/^```$/.test(lines[i])) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing fence
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') })
      continue
    }
    // Table: header row + separator row
    if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1])) {
      const headers = line.slice(1, -1).split('|').map(s => s.trim())
      const rows: string[][] = []
      i += 2 // skip header + separator
      while (i < lines.length && /^\|.*\|$/.test(lines[i])) {
        rows.push(lines[i].slice(1, -1).split('|').map(s => s.trim()))
        i++
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }
    // Unordered list
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }
    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }
    // Heading
    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      i++
      continue
    }
    // Blank line
    if (line.trim() === '') {
      blocks.push({ type: 'blank' })
      i++
      continue
    }
    // Paragraph: collect consecutive non-block lines
    const paraLines: string[] = []
    while (i < lines.length) {
      const l = lines[i]
      if (l.trim() === '') break
      if (/^```/.test(l)) break
      if (/^\|.*\|$/.test(l)) break
      if (/^[-*]\s+/.test(l)) break
      if (/^\d+\.\s+/.test(l)) break
      if (/^#{1,3}\s+/.test(l)) break
      paraLines.push(l)
      i++
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') })
  }
  return blocks
}

const INLINE_REGEX = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[(?:灾难|严重|一般|警告|信息|未分类)\])|(\[[^\]]+\]\((?:https?:\/\/|\/)[^)]+\))/g

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  let last = 0
  let key = 0
  let m: RegExpExecArray | null
  while ((m = INLINE_REGEX.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index))
    if (m[1]) {
      nodes.push(
        <code key={key++} className="px-1 py-0.5 rounded bg-[#0a0f1a] text-[#00ff88] font-mono text-[12px]">
          {m[1].slice(1, -1)}
        </code>
      )
    } else if (m[2]) {
      nodes.push(
        <strong key={key++} className="text-[#00d4ff] font-semibold">
          {m[2].slice(2, -2)}
        </strong>
      )
    } else if (m[3]) {
      const label = m[3].slice(1, -1)
      nodes.push(
        <span key={key++} className={cn(
          'inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border align-middle mr-1',
          SEVERITY_STYLES[label] || 'bg-gray-800/30 text-gray-400 border-gray-500/30'
        )}>
          {label}
        </span>
      )
    } else if (m[4]) {
      const linkMatch = m[4].match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        nodes.push(
          <a key={key++} href={linkMatch[2]} target="_blank" rel="noopener noreferrer"
            className="text-[#00d4ff] underline hover:text-[#00ff88]">
            {linkMatch[1]}
          </a>
        )
      }
    }
    last = m.index + m[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export default function MarkdownRenderer({ content }: { content: string }) {
  const blocks = parseBlocks(content)
  return (
    <div className="space-y-0.5">
      {blocks.map((b, i) => {
        if (b.type === 'code') {
          return (
            <pre key={i} className="my-2 p-3 rounded-lg bg-[#0a0f1a] border border-[#1e2d4a] overflow-x-auto">
              <code className="font-mono text-[12px] text-[#c0d0e0] whitespace-pre">{b.content}</code>
            </pre>
          )
        }
        if (b.type === 'table') {
          return (
            <div key={i} className="my-2 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#00d4ff]/10">
                    {b.headers.map((h, j) => (
                      <th key={j} className="px-2 py-1.5 text-left text-[#00d4ff] font-semibold border border-[#1e2d4a]">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r} className={r % 2 === 0 ? 'bg-[#0d1421]' : ''}>
                      {row.map((c, j) => (
                        <td key={j} className="px-2 py-1.5 text-[#c0d0e0] border border-[#1e2d4a]">
                          {renderInline(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (b.type === 'ul') {
          return (
            <ul key={i} className="my-1 space-y-0.5 list-disc list-inside text-[#c0d0e0]">
              {b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}
            </ul>
          )
        }
        if (b.type === 'ol') {
          return (
            <ol key={i} className="my-1 space-y-0.5 list-decimal list-inside text-[#c0d0e0]">
              {b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}
            </ol>
          )
        }
        if (b.type === 'heading') {
          const cls = b.level <= 2
            ? 'text-sm font-semibold text-[#e0e8f0] mt-2 mb-1'
            : 'text-[13px] font-semibold text-[#e0e8f0] mt-1.5 mb-0.5'
          return <div key={i} className={cls}>{renderInline(b.text)}</div>
        }
        if (b.type === 'paragraph') {
          return <p key={i} className="my-1 min-h-[1.5em] leading-relaxed">{renderInline(b.text)}</p>
        }
        return <div key={i} className="h-1.5" />
      })}
    </div>
  )
}
