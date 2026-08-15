import { useState, useEffect, useCallback, useRef } from 'react'
import { Bell, RefreshCw } from 'lucide-react'

interface Problem {
  eventid: string
  objectid: string
  clock: string
  r_clock?: string
  status?: string
  name: string
  severity: string
  severityName?: string
  acknowledged: string
  opdata?: string
  hosts?: { hostid: string; name: string; host?: string; interface?: string }[]
}

// 统一判断已恢复：status='1' 优先；其次 r_clock > 0
function isResolvedProblem(p: Problem): boolean {
  if (typeof p.status === 'string' && p.status !== '') {
    return p.status === '1'
  }
  return !!p.r_clock && parseInt(p.r_clock, 10) > 0
}

interface AlertWidgetProps {
  id: string
  config?: { title?: string; settings?: { autoScroll?: boolean; scrollSpeed?: number } }
  onConfigChange?: (config: Record<string, unknown>) => void
  width?: number
  height?: number
  refreshTrigger?: number
  isAutoScroll?: boolean
  onAutoScrollChange?: (auto: boolean) => void
  onCountChange?: (count: number) => void
}

const severityColors: Record<string, string> = {
  '0': '#6b8299',
  '1': '#00d4ff',
  '2': '#ff9f43',
  '3': '#ff6b6b',
  '4': '#ff4757',
  '5': '#ff2e2e',
}

const severityLabels: Record<string, string> = {
  '0': '未定义',
  '1': '信息',
  '2': '警告',
  '3': '一般严重',
  '4': '严重',
  '5': '灾难',
}

// 替换Zabbix宏
function replaceMacros(text: string, host?: { name?: string; host?: string; interface?: string }): string {
  if (!text) return text
  let result = text
  if (host) {
    const hostName = host.name || host.host || ''
    const hostIp = host.interface || ''
    result = result.replace(/{HOST\.NAME}/g, hostName)
    result = result.replace(/{HOST\.IP}/g, hostIp)
    result = result.replace(/{HOST}/g, hostName)
  }
  // 清理 Zabbix 宏展开后可能出现的双百分号及空格，例如 "86.16 %%" -> "86.16%"
  result = result.replace(/%%/g, '%').replace(/\s+%/g, '%')
  return result
}

// 格式化持续时间（已恢复则停止计时，未恢复则从触发时间到现在）
function formatDuration(clock: string, rClock?: string): string {
  const start = parseInt(clock)
  if (!start) return '-'
  const end = rClock && parseInt(rClock) > 0 ? parseInt(rClock) : Math.floor(Date.now() / 1000)
  const diff = end - start
  if (diff < 0) return '-'
  if (diff < 60) return `${diff}秒`
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟`
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时${Math.floor((diff % 3600) / 60)}分`
  const days = Math.floor(diff / 86400)
  const hours = Math.floor((diff % 86400) / 3600)
  return `${days}天${hours}小时`
}

export default function AlertWidget(props: AlertWidgetProps) {
  const { config, refreshTrigger, isAutoScroll = true, onCountChange } = props
  const [problems, setProblems] = useState<Problem[]>([])
  const [loading, setLoading] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const scrollSpeedSeconds = config?.settings?.scrollSpeed || 5

  const fetchProblems = useCallback(async () => {
    try {
      const res = await fetch('/api/problems')
      const d = await res.json()
      if (d.success) setProblems(d.data || [])
    } catch (e) {
      console.error('Failed to fetch problems:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchProblems()
    const timer = setInterval(fetchProblems, 30000)
    return () => clearInterval(timer)
  }, [fetchProblems])

  useEffect(() => {
    if (refreshTrigger) {
      fetchProblems()
    }
  }, [refreshTrigger, fetchProblems])

  // 排序：未恢复在前，已恢复在后；同状态内按 severity 降序
  const sortedProblems = [...problems].sort((a, b) => {
    const aResolved = isResolvedProblem(a)
    const bResolved = isResolvedProblem(b)
    if (aResolved !== bResolved) return aResolved ? 1 : -1
    return parseInt(b.severity) - parseInt(a.severity)
  })

  // 自动滚动
  useEffect(() => {
    if (!isAutoScroll || sortedProblems.length === 0) {
      if (scrollIntervalRef.current) { clearInterval(scrollIntervalRef.current); scrollIntervalRef.current = null }
      return
    }

    const scrollStep = 1
    const scrollDelay = 50
    let pauseCount = 0

    scrollIntervalRef.current = setInterval(() => {
      if (!scrollRef.current) return
      const { scrollTop, scrollHeight, clientHeight } = scrollRef.current

      if (scrollHeight <= clientHeight + 5) {
        // 内容不足以滚动，暂停后再次检查
        pauseCount++
        return
      }

      // 接近底部时，回到顶部
      if (scrollTop + clientHeight >= scrollHeight - 5) {
        pauseCount++
        if (pauseCount >= scrollSpeedSeconds * (1000 / scrollDelay)) {
          if (scrollRef.current) scrollRef.current.scrollTop = 0
          pauseCount = 0
        }
      } else {
        pauseCount = 0
        scrollRef.current.scrollTop += scrollStep
      }
    }, scrollDelay)

    return () => {
      if (scrollIntervalRef.current) { clearInterval(scrollIntervalRef.current); scrollIntervalRef.current = null }
    }
  }, [isAutoScroll, sortedProblems.length, scrollSpeedSeconds])

  const prevCountRef = useRef<number | null>(null)

  useEffect(() => {
    if (prevCountRef.current !== problems.length) {
      prevCountRef.current = problems.length
      onCountChange?.(problems.length)
    }
  }, [problems.length, onCountChange])

  return (
    <div className="h-full flex flex-col bg-transparent rounded-xl overflow-hidden">
      {/* Content */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto">
        {loading && problems.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-[#4a6a8a]">
            <RefreshCw size={16} className="animate-spin mr-2" />加载中...
          </div>
        ) : problems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full">
            <div className="w-12 h-12 rounded-xl bg-[#00ff88]/10 flex items-center justify-center mb-2">
              <Bell size={24} className="text-[#00ff88]" />
            </div>
            <div className="text-xs text-[#00ff88]">无告警</div>
            <div className="text-[10px] text-[#4a6a8a]">系统运行正常</div>
          </div>
        ) : (
          <table className="w-full text-[11px] tech-table">
            <thead className="sticky top-0 z-10">
              <tr className="tech-header-row">
                <th className="tech-header-cell tech-header-cell-first">状态</th>
                <th className="tech-header-cell">主机名称</th>
                <th className="tech-header-cell">IP</th>
                <th className="tech-header-cell">告警详情</th>
                <th className="tech-header-cell">严重性</th>
                <th className="tech-header-cell tech-header-cell-last">持续时间</th>
              </tr>
            </thead>
            <tbody>
              {sortedProblems.map(p => {
                const sev = p.severity || '0'
                const color = severityColors[sev] || severityColors['0']
                const host = p.hosts?.[0]
                const hostName = host?.name || host?.host || '未知'
                const hostIp = host?.interface || '-'
                const alertName = replaceMacros(p.name, host)
                const isResolved = isResolvedProblem(p)

                return (
                  <tr key={p.eventid} className={`border-b border-[#1e3a5a]/10 hover:bg-[#0d1a30] ${isResolved ? 'opacity-60' : ''}`}>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] whitespace-nowrap ${
                        isResolved
                          ? 'bg-[#00ff88]/15 text-[#00ff88] border border-[#00ff88]/30'
                          : 'bg-[#ff9f43]/15 text-[#ff9f43] border border-[#ff9f43]/30'
                      }`}>
                        {isResolved ? '已恢复' : '告警'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center text-[#e0e8f0]">{hostName}</td>
                    <td className="px-3 py-2 text-center text-white">{hostIp}</td>
                    <td className="px-3 py-2 text-left text-[#e0e8f0] max-w-[200px]">
                      <div className="break-words whitespace-pre-wrap leading-relaxed" title={alertName}>{alertName}</div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className="inline-flex items-center justify-center px-3 py-0.5 rounded-full text-[10px] font-medium border backdrop-blur-md"
                        style={{ color, borderColor: color, backgroundColor: 'rgba(255, 255, 255, 0.12)' }}
                      >
                        {p.severityName || severityLabels[sev]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center text-white whitespace-nowrap">{formatDuration(p.clock, p.r_clock)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      <style>{`
        .tech-table {
          --tech-header-top: #0c5aa0;
          --tech-header-mid: #094178;
          --tech-header-bottom: #052a50;
          --tech-line: rgba(100, 180, 255, 0.35);
          --tech-row-odd: rgba(8, 35, 75, 0.32);
          --tech-row-even: rgba(12, 45, 95, 0.32);
        }
        .tech-header-row {
          background: linear-gradient(180deg, var(--tech-header-top) 0%, var(--tech-header-mid) 60%, var(--tech-header-bottom) 100%);
          box-shadow: inset 0 1px 0 rgba(120, 200, 255, 0.35), 0 3px 10px rgba(0, 0, 0, 0.35);
        }
        .tech-header-cell {
          position: sticky;
          top: 0;
          z-index: 10;
          text-align: center;
          padding: 10px 8px;
          font-size: 11px;
          font-weight: 600;
          color: #ffffff;
          letter-spacing: 0.04em;
          background: linear-gradient(180deg, var(--tech-header-top) 0%, var(--tech-header-mid) 60%, var(--tech-header-bottom) 100%);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tech-header-cell:not(.tech-header-cell-last)::after {
          content: '';
          position: absolute;
          right: 0;
          top: 18%;
          bottom: 18%;
          width: 1px;
          background: var(--tech-line);
          transform: skewX(-15deg);
          transform-origin: center;
          pointer-events: none;
        }
        .tech-header-cell-first {
          padding-left: 14px;
        }
        .tech-header-cell-last {
          padding-right: 14px;
        }
        .tech-table tbody tr {
          background: var(--tech-row-odd);
          border-bottom: 1px solid rgba(60, 130, 210, 0.18);
          transition: background 200ms ease;
        }
        .tech-table tbody tr:nth-child(even) {
          background: var(--tech-row-even);
        }
        .tech-table tbody tr:hover {
          background: rgba(30, 100, 180, 0.22);
        }
      `}</style>
    </div>
  )
}