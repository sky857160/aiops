import { useEffect, useRef, useState } from 'react'
import type { WidgetConfig, CommonStyle, VideoLinksConfig } from '@/stores/dashboardStore'

// ============= 公共样式处理 =============
function applyStyle(style?: CommonStyle): React.CSSProperties {
  if (!style) return {}
  return {
    transform: style.rotate ? `rotate(${style.rotate}deg)` : undefined,
    opacity: style.opacity,
    borderWidth: style.borderActive ? style.borderWidth : undefined,
    borderStyle: style.borderActive ? style.borderStyle : undefined,
    borderColor: style.borderActive ? style.borderColor : undefined,
    borderRadius: style.borderRadius,
    backgroundColor: style.backgroundColor,
    backdropFilter: style.backdropFilter,
  }
}

// ============= 图片组件 Picture =============
interface PictureProps {
  config?: WidgetConfig
}

export function Picture({ config }: PictureProps) {
  const style = config?.style || {}
  const settings = config?.settings || {}
  const url = settings.url || config?.propValue?.url || ''
  const flip = settings.flip || { horizontal: false, vertical: false }
  const hyperlinks = settings.hyperlinks as { enable?: boolean; linkContent?: string; openNewWindow?: boolean } | undefined

  const handleClick = () => {
    if (hyperlinks?.enable && hyperlinks.linkContent) {
      if (hyperlinks.openNewWindow) {
        window.open(hyperlinks.linkContent, '_blank')
      } else {
        window.location.href = hyperlinks.linkContent
      }
    }
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center overflow-hidden ${hyperlinks?.enable ? 'cursor-pointer' : ''}`}
      style={applyStyle(style)}
      onClick={handleClick}
    >
      {url ? (
        <img
          src={url}
          alt="图片"
          className="max-w-full max-h-full object-contain"
          style={{
            transform: `scaleX(${flip.horizontal ? -1 : 1}) scaleY(${flip.vertical ? -1 : 1})`
          }}
        />
      ) : (
        <div className="text-[#4a6a8a] text-xs flex flex-col items-center gap-2">
          <span>🖼️</span>
          <span>请配置图片URL</span>
        </div>
      )}
    </div>
  )
}

// ============= 视频组件 DeVideo =============
interface DeVideoProps {
  config?: WidgetConfig
}

export function DeVideo({ config }: DeVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const settings = config?.settings || {}
  const videoLinks = (settings.videoLinks as VideoLinksConfig | undefined) || { videoType: 'web' }
  const videoType = videoLinks.videoType || 'web'

  const webConfig = videoLinks.web || {
    src: '',
    autoplay: true,
    muted: true,
    loop: true,
    preload: 'auto'
  }

  const flvConfig = videoLinks.flv || {
    url: '',
    autoplay: false,
    loop: true
  }

  const src = videoType === 'web' ? webConfig.src : flvConfig.url

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black/20 rounded">
        <div className="text-[#4a6a8a] text-xs flex flex-col items-center gap-2">
          <span>🎬</span>
          <span>请配置视频源</span>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-full relative bg-black rounded overflow-hidden">
      <video
        ref={videoRef}
        className="w-full h-full"
        src={src}
        autoPlay={videoType === 'web' ? webConfig.autoplay : flvConfig.autoplay}
        muted={videoType === 'web' ? webConfig.muted : true}
        loop={videoType === 'web' ? webConfig.loop : flvConfig.loop}
        preload={videoType === 'web' ? webConfig.preload : 'auto'}
        playsInline
        controls
      />
    </div>
  )
}

// ============= 流媒体组件 DeStreamMedia =============
interface DeStreamMediaProps {
  config?: WidgetConfig
}

export function DeStreamMedia({ config }: DeStreamMediaProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const settings = config?.settings || {}
  const videoLinks = (settings.videoLinks as VideoLinksConfig | undefined) || { videoType: 'flv' }

  // FLV流媒体配置
  const flvConfig = videoLinks.flv || {
    url: '',
    isLive: true,
    autoplay: true,
    loop: true
  }

  const src = flvConfig.url

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black/20 rounded">
        <div className="text-[#4a6a8a] text-xs flex flex-col items-center gap-2">
          <span>📡</span>
          <span>请配置流媒体源</span>
          <span className="text-[10px] text-[#4a6a8a]/60">支持FLV格式</span>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-full relative bg-black rounded overflow-hidden">
      <video
        ref={videoRef}
        className="w-full h-full"
        src={src}
        autoPlay={flvConfig.autoplay}
        muted
        loop={flvConfig.loop}
        playsInline
        controls
      />
      {flvConfig.isLive && (
        <div className="absolute top-2 right-2 px-2 py-1 bg-red-500/80 rounded text-xs text-white">
          LIVE
        </div>
      )}
    </div>
  )
}

// ============= 网页组件 DeFrame =============
interface DeFrameProps {
  config?: WidgetConfig
}

export function DeFrame({ config }: DeFrameProps) {
  const settings = config?.settings || {}
  const frameLinks = settings.frameLinks || {}
  const src = frameLinks.src || config?.propValue?.url || ''

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0d1421] rounded">
        <div className="text-[#4a6a8a] text-xs flex flex-col items-center gap-2">
          <span>🌐</span>
          <span>请配置网页URL</span>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-full rounded overflow-hidden">
      <iframe
        src={src}
        className="w-full h-full border-none"
        title={frameLinks.frameName || '嵌入网页'}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      />
    </div>
  )
}

// ============= 时钟组件 DeTimeClock =============
interface DeTimeClockProps {
  config?: WidgetConfig
}

export function DeTimeClock({ config }: DeTimeClockProps) {
  const [time, setTime] = useState(new Date())
  const settings = config?.settings || {}
  const formatInfo = settings.formatInfo || {
    openMode: '0',
    showWeek: false,
    showDate: true,
    dateFormat: 'yyyy-MM-dd',
    timeFormat: 'HH:mm:ss'
  }
  const style = config?.style || {}

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // 格式化日期
  const formatDate = () => {
    const y = time.getFullYear()
    const m = String(time.getMonth() + 1).padStart(2, '0')
    const d = String(time.getDate()).padStart(2, '0')
    return formatInfo.dateFormat
      .replace('yyyy', String(y))
      .replace('MM', m)
      .replace('dd', d)
  }

  // 格式化时间
  const formatTime = () => {
    const h = String(time.getHours()).padStart(2, '0')
    const m = String(time.getMinutes()).padStart(2, '0')
    const s = String(time.getSeconds()).padStart(2, '0')
    return formatInfo.timeFormat
      .replace('HH', h)
      .replace('mm', m)
      .replace('ss', s)
  }

  // 获取星期
  const getWeek = () => {
    const weeks = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
    return weeks[time.getDay()]
  }

  return (
    <div 
      className="w-full h-full flex flex-col items-center justify-center"
      style={{
        ...applyStyle(style),
        fontSize: style.height && style.height < 100 ? 16 : 24,
        fontWeight: 'bold',
        color: (style as CommonStyle).color || '#00d4ff'
      }}
    >
      {formatInfo.openMode === '0' ? (
        // 数字时钟
        <>
          {formatInfo.showDate && (
            <div className="text-sm opacity-70">{formatDate()}</div>
          )}
          <div className="text-2xl font-mono">{formatTime()}</div>
          {formatInfo.showWeek && (
            <div className="text-sm opacity-70">{getWeek()}</div>
          )}
        </>
      ) : (
        // 指针表盘（简化实现）
        <div className="relative w-20 h-20">
          <svg viewBox="0 0 100 100" className="w-full h-full">
            <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeWidth="2" />
            {/* 时针 */}
            <line
              x1="50" y1="50" x2="50" y2="30"
              stroke="currentColor"
              strokeWidth="4"
              transform={`rotate(${time.getHours() * 30 + time.getMinutes() * 0.5}, 50, 50)`}
            />
            {/* 分针 */}
            <line
              x1="50" y1="50" x2="50" y2="20"
              stroke="currentColor"
              strokeWidth="2"
              transform={`rotate(${time.getMinutes() * 6}, 50, 50)`}
            />
            {/* 秒针 */}
            <line
              x1="50" y1="50" x2="50" y2="15"
              stroke="#ff6b6b"
              strokeWidth="1"
              transform={`rotate(${time.getSeconds() * 6}, 50, 50)`}
            />
            <circle cx="50" cy="50" r="3" fill="currentColor" />
          </svg>
        </div>
      )}
    </div>
  )
}

// ============= 矩形组件 RectShape =============
interface RectShapeProps {
  config?: WidgetConfig
}

export function RectShape({ config }: RectShapeProps) {
  const style = config?.style || {}
  
  return (
    <div 
      className="w-full h-full rounded"
      style={{
        ...applyStyle(style),
        backgroundColor: style.backgroundColor || 'rgba(236, 231, 231, 0.1)',
        border: style.borderActive ? `${style.borderWidth || 1}px ${style.borderStyle || 'solid'} ${style.borderColor || '#cccccc'}` : undefined,
      }}
    />
  )
}

// ============= 圆形组件 CircleShape =============
interface CircleShapeProps {
  config?: WidgetConfig
}

export function CircleShape({ config }: CircleShapeProps) {
  const style = config?.style || {}
  
  return (
    <div 
      className="w-full h-full rounded-full"
      style={{
        ...applyStyle(style),
        backgroundColor: style.backgroundColor || 'rgba(236, 231, 231, 0.1)',
        border: style.borderActive ? `${style.borderWidth || 1}px ${style.borderStyle || 'solid'} ${style.borderColor || '#cccccc'}` : undefined,
      }}
    />
  )
}

// ============= 三角形组件 SvgTriangle =============
interface SvgTriangleProps {
  config?: WidgetConfig
}

export function SvgTriangle({ config }: SvgTriangleProps) {
  const style = config?.style || {}
  
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full">
      <polygon
        points="50,10 90,90 10,90"
        fill={style.backgroundColor || 'rgba(236, 231, 231, 0.1)'}
        stroke={style.borderActive ? style.borderColor || '#cccccc' : 'none'}
        strokeWidth={style.borderActive ? style.borderWidth || 1 : 0}
      />
    </svg>
  )
}

// ============= 图标组件 CanvasIcon =============
interface CanvasIconProps {
  config?: WidgetConfig
}

export function CanvasIcon({ config }: CanvasIconProps) {
  const style = config?.style || {}
  const icon = config?.propValue || '📍'
  
  return (
    <div 
      className="w-full h-full flex items-center justify-center text-2xl"
      style={{
        color: (style as CommonStyle).color || '#00d4ff',
      }}
    >
      {icon}
    </div>
  )
}

// ============= SVG边框映射（参考DataEase Board组件） =============
const BORDER_SVGS: Record<string, string> = {
  board_1: `<svg preserveAspectRatio="none meet" viewBox="0 0 1644 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1640.887937 1021.823295H2.217725V3.070588h1204.352664l1.02353 0.682352 75.741159 57.317634h357.552859v960.752721zM8.017724 1016.023296h1627.070214V66.870573H1281.629196L1204.523331 8.870586H8.017724v1007.15271z" />
    <path d="M1593.123242 1013.635061h50.152929v9.894116h-50.152929z" />
    <path d="M1643.289819 973.250012v50.152929h-9.894116v-50.152929zM10.276311 973.84707v50.15293h-9.894115v-50.15293z" />
    <path d="M50.436185 1023.447294H0.283255v-9.894115h50.15293zM50.436185 10.620821H0.283255v-9.894115h50.15293z" />
    <path d="M0.000078 50.743165V0.590235h9.894116v50.15293zM1396.264464 54.247046h-73.011748l-45.376461-34.117639h73.011748z" />
    <path d="M1485.311502 54.247046h-63.799985l-45.376461-34.117639H1439.935042z" />
    <path d="M1565.146778 54.247046h-54.588223l-45.37646-34.117639h54.929399z" />
    <path d="M1636.111467 54.247046h-45.717636l-45.035284-34.117639h90.75292z" />
  </svg>`,
  board_2: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 295.936l3.754667 3.754667v15.36l-1.706667 1.365333v143.018667H0z" />
    <path d="M16.042667 106.496v-15.701333L27.306667 80.213333v15.701334z" />
    <path d="M1614.165333 25.6h-23.210666L1565.696 0H72.704l-25.258667 25.6H24.576L0 49.834667v239.957333l4.778667 4.778667V212.309333l7.168-7.168V77.824l2.048 1.706667v7.850666l12.288-11.605333v-12.629333L75.093333 15.018667h53.930667l9.557333-10.581334H1499.818667l9.557333 10.581334H1563.306667l48.810666 48.128v12.629333l12.288 11.605333v-7.850666l2.048-1.706667v127.317333l7.168 7.168v82.261334l4.778667-4.778667V49.834667z" />
  </svg>`,
  board_3: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1453.672972 11.602085H704.997267L694.077658 0.682476H1463.910105z" />
    <path d="M1637.600139 170.960131h-2.047427v-163.794137h-166.182802l-11.602085 12.625798H700.902414l-12.28456-12.625798h-651.764173L3.412378 41.63101v12.28456H1.364951v-13.308273L35.829968 4.777329h653.811599l12.28456 12.625798h754.817985l11.602084-12.625798h169.253943z" />
  </svg>`,
  board_4: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M10.581333 109.226667h-10.24V53.589333L53.930667 0h68.266666v10.24H58.026667L10.581333 58.026667zM1638.058667 122.197333h-10.24V58.026667L1580.373333 10.24h-51.541333V0h55.637333l53.589334 53.589333z" />
    <path d="M1569.109333 1001.472h-335.189333L1225.386667 986.453333H419.84l-8.533333 14.677334h-344.746667L24.576 959.488V70.314667L66.56 28.330667h344.746667l8.533333 14.677333h805.546667l8.533333-14.677333h338.602667L1611.093333 70.314667V959.146667l-41.984 42.325333z" />
  </svg>`,
  board_5: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1624.064 1009.664H14.677333V18.090667h1609.386667v991.573333z m-1604.266667-5.12h1599.146667V23.210667H19.797333v981.333333z" />
    <path d="M148.48 16.042667H11.264v137.216h10.922667V90.794667l6.485333-4.437334V33.450667h52.906667l4.437333-6.485334h62.464zM11.264 874.154667v137.216h137.216v-10.922667H86.016l-4.437333-6.485333H28.672v-52.906667l-6.485333-4.437333v-62.464z" />
  </svg>`,
  board_6: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1203.882667 23.893333l74.752 66.56 2.048 1.706667H1614.506667v881.322667l-19.797334 23.210666H44.714667L23.893333 976.554667V48.810667L46.08 23.893333h1157.802667m2.389333-6.826666H43.008L17.066667 46.08V979.626667l24.917333 23.893333h1556.138667l23.210666-27.306667V85.333333h-338.261333L1206.272 17.066667z" />
    <path d="M30.378667 106.837333l-17.066667 13.994667V38.570667l24.234667-23.893334h185.685333l-19.114667 17.066667H44.373333l-13.994666 13.994667z" />
  </svg>`,
  board_7: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1626.453333 1012.053333H11.946667V11.946667h1614.506666v1000.106666z m-1611.093333-3.413333h1607.68V15.36H15.36v993.28z" />
    <path d="M18.773333 47.104h-10.24V8.533333h38.570667v10.24H18.773333zM47.104 1015.466667H8.533333v-38.570667h10.24v28.330667h28.330667z" />
  </svg>`,
  board_8: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M1596.416 1018.88H8.533333V85.333333l41.301334-44.373333h344.746666l33.450667-34.133333h1205.248v965.632l-36.864 46.421333z m-1584.469333-3.413333h1582.762666l35.157334-44.373334V10.24H429.397333L395.946667 44.373333H51.2L11.946667 86.698667v928.768z" />
    <path d="M243.712 3.413333l-30.72 30.72h27.306667l30.72-30.72z" />
  </svg>`,
  board_9: `<svg preserveAspectRatio="none meet" viewBox="0 0 1638 1024" xmlns="http://www.w3.org/2000/svg">
    <path d="M30.72 121.856H23.893333V21.162667h664.576v6.826666H30.72z" />
    <path d="M44.373333 154.965333l-20.48 16.042667V16.725333h196.266667l-18.773333 20.48H44.373333z" />
    <path d="M1390.933333 983.04H22.186667V564.224l23.210666-18.432v-138.581333l-11.264-11.605334V155.648h6.826667V392.533333l11.264 11.946667v144.725333l-23.210667 18.432V976.213333H1389.226667l51.2-24.576 3.072 6.144z" />
  </svg>`
}

// ============= 边框组件 CanvasBoard =============
interface CanvasBoardProps {
  config?: WidgetConfig
}

export function CanvasBoard({ config }: CanvasBoardProps) {
  const style = config?.style || {}
  const settings = (config?.settings as { borderType?: string; content?: React.ReactNode } | undefined) || {}
  // 边框类型：glow（发光）或 board_1 到 board_9（SVG装饰）
  const borderType = settings.borderType || 'glow'
  // 边框颜色
  const borderColor = (style as CommonStyle).borderColor || '#00d4ff'
  
  // 如果是 SVG 边框
  if (borderType.startsWith('board_')) {
    const svgContent = BORDER_SVGS[borderType] || BORDER_SVGS.board_1
    return (
      <div className="w-full h-full relative overflow-hidden">
        {/* SVG边框层 */}
        <div 
          className="absolute inset-0 pointer-events-none"
          style={{ color: borderColor }}
          dangerouslySetInnerHTML={{ __html: svgContent }}
        />
        {/* 内容层 */}
        <div className="absolute inset-0 p-3">
          {config?.title && (
            <div className="text-sm text-[#e0e8f0] mb-2">{config.title}</div>
          )}
          {settings.content}
        </div>
      </div>
    )
  }
  
  // 默认发光边框
  return (
    <div 
      className="w-full h-full rounded-lg relative overflow-hidden"
      style={{
        ...applyStyle(style),
        backgroundColor: style.backgroundColor || 'rgba(255, 255, 255, 0.05)',
        border: '2px solid',
        borderColor: borderColor,
        boxShadow: `0 0 20px ${borderColor}40, inset 0 0 20px ${borderColor}10`,
      }}
    >
      <div className="w-full h-full p-4">
        {config?.title && (
          <div className="text-sm text-[#e0e8f0] mb-2">{config.title}</div>
        )}
      </div>
    </div>
  )
}

// ============= 装饰组件 DeDecoration =============
interface DeDecorationProps {
  config?: WidgetConfig
}

export function DeDecoration({ config }: DeDecorationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const settings = config?.settings || {}

  // 默认装饰配置
  const color0 = settings.color0 || '#00ff88'
  const color1 = settings.color1 || '#00d4ff'
  const color2 = settings.color2 || '#0099ff'
  const dur = settings.dur || 6
  const reverse = settings.reverse || false

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationId: number
    const startTime = Date.now()

    const animate = () => {
      const elapsed = (Date.now() - startTime) / 1000
      const progress = (elapsed % dur) / dur

      // 设置画布大小
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (rect) {
        canvas.width = rect.width
        canvas.height = rect.height
      }

      // 清空画布
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // 绘制渐变装饰
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, reverse ? 0 : canvas.height)
      gradient.addColorStop(0, color0)
      gradient.addColorStop(0.5, color1)
      gradient.addColorStop(1, color2)

      // 动画效果 - 流动线条
      const lineCount = 5
      for (let i = 0; i < lineCount; i++) {
        const y = (progress + i / lineCount) % 1 * canvas.height
        ctx.beginPath()
        ctx.strokeStyle = gradient
        ctx.lineWidth = 2
        ctx.moveTo(0, y)
        ctx.lineTo(canvas.width, y)
        ctx.stroke()
      }

      animationId = requestAnimationFrame(animate)
    }

    animate()

    return () => {
      if (animationId) cancelAnimationFrame(animationId)
    }
  }, [color0, color1, color2, dur, reverse])

  return (
    <div className="w-full h-full overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  )
}

// ============= 动态背景组件 DynamicBackground =============
interface DynamicBackgroundProps {
  config?: WidgetConfig
}

export function DynamicBackground({ config }: DynamicBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const style = config?.style || {}

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationId: number

    const animate = () => {
      // 设置画布大小
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (rect) {
        canvas.width = rect.width
        canvas.height = rect.height
      }

      // 清空画布
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // 绘制动态背景粒子
      const particles = 20
      for (let i = 0; i < particles; i++) {
        const x = Math.random() * canvas.width
        const y = Math.random() * canvas.height
        const radius = Math.random() * 3 + 1
        
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(0, 212, 255, ${Math.random() * 0.5 + 0.2})`
        ctx.fill()
      }

      animationId = requestAnimationFrame(animate)
    }

    animate()

    return () => {
      if (animationId) cancelAnimationFrame(animationId)
    }
  }, [])

  return (
    <div 
      className="w-full h-full overflow-hidden rounded"
      style={{
        backgroundColor: style.backgroundColor || 'rgba(236, 231, 231, 0.1)'
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  )
}

