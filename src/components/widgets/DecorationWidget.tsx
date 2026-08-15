import { useState } from 'react'
import { Settings } from 'lucide-react'

interface DecorationConfig {
  borderColor?: string
  borderWidth?: number
  backgroundColor?: string
  borderRadius?: number
  decorationType?: string
}

interface DecorationWidgetProps {
  id: string
  type: 'rect' | 'border' | 'decoration'
  config?: DecorationConfig
  onConfigChange?: (config: DecorationConfig) => void
  width?: number
  height?: number
}

export default function DecorationWidget({ type, config, onConfigChange }: DecorationWidgetProps) {
  const [showSettings, setShowSettings] = useState(false)
  const [borderColor, setBorderColor] = useState(config?.borderColor || '#1e3a5a')
  const [backgroundColor, setBackgroundColor] = useState(config?.backgroundColor || 'transparent')
  const [borderWidth, setBorderWidth] = useState(config?.borderWidth || 1)
  const [borderRadius, setBorderRadius] = useState(config?.borderRadius || 8)
  const [decorationType, setDecorationType] = useState(config?.decorationType || 'line')

  const handleConfigUpdate = (updates: Partial<DecorationConfig>) => {
    onConfigChange?.({ ...config, ...updates })
  }

  if (type === 'decoration') {
    return (
      <div className="h-full w-full relative group">
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="absolute top-1 right-1 z-10 p-1 rounded bg-[#0d1a30] text-[#4a6a8a] hover:text-[#00d4ff] opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <Settings size={12} />
        </button>
        
        {showSettings && (
          <div className="absolute top-8 right-1 z-20 p-2 bg-[#0d1a30] border border-[#1e3a5a] rounded-lg">
            <select
              value={decorationType}
              onChange={e => {
                setDecorationType(e.target.value)
                handleConfigUpdate({ decorationType: e.target.value })
              }}
              className="bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
            >
              <option value="line">线条</option>
              <option value="dots">点线</option>
              <option value="gradient">渐变</option>
              <option value="glow">发光</option>
            </select>
          </div>
        )}

        {decorationType === 'line' && (
          <div className="h-full flex items-center">
            <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-[#00d4ff] to-transparent" />
          </div>
        )}
        {decorationType === 'dots' && (
          <div className="h-full flex items-center justify-around px-4">
            {Array.from({ length: 20 }).map((_, i) => (
              <div key={i} className="w-1 h-1 rounded-full bg-[#00d4ff]/50" />
            ))}
          </div>
        )}
        {decorationType === 'gradient' && (
          <div className="h-full bg-gradient-to-r from-[#00d4ff]/10 via-[#00ff88]/10 to-[#00d4ff]/10" />
        )}
        {decorationType === 'glow' && (
          <div className="h-full flex items-center justify-center">
            <div className="w-1/2 h-[2px] bg-[#00d4ff] rounded-full animate-pulse" style={{ boxShadow: '0 0 10px #00d4ff, 0 0 20px #00d4ff' }} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div 
      className="h-full w-full relative group"
      style={{
        backgroundColor,
        borderColor,
        borderWidth,
        borderRadius,
        borderStyle: type === 'border' ? 'solid' : 'none',
      }}
    >
      <button
        onClick={() => setShowSettings(!showSettings)}
        className="absolute top-1 right-1 z-10 p-1 rounded bg-[#0d1a30] text-[#4a6a8a] hover:text-[#00d4ff] opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <Settings size={12} />
      </button>

      {showSettings && (
        <div className="absolute top-8 right-1 z-20 p-3 bg-[#0d1a30] border border-[#1e3a5a] rounded-lg space-y-2 w-48">
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="text-[10px] text-[#4a6a8a]">边框颜色</label>
              <input
                type="color"
                value={borderColor}
                onChange={e => {
                  setBorderColor(e.target.value)
                  handleConfigUpdate({ borderColor: e.target.value })
                }}
                className="w-full h-6 mt-1 bg-transparent border border-[#1e3a5a] rounded cursor-pointer"
              />
            </div>
            <div className="flex-1">
              <label className="text-[10px] text-[#4a6a8a]">背景色</label>
              <input
                type="color"
                value={backgroundColor === 'transparent' ? '#000000' : backgroundColor}
                onChange={e => {
                  setBackgroundColor(e.target.value)
                  handleConfigUpdate({ backgroundColor: e.target.value })
                }}
                className="w-full h-6 mt-1 bg-transparent border border-[#1e3a5a] rounded cursor-pointer"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="text-[10px] text-[#4a6a8a]">边框宽度</label>
              <input
                type="number"
                value={borderWidth}
                onChange={e => {
                  setBorderWidth(Number(e.target.value))
                  handleConfigUpdate({ borderWidth: Number(e.target.value) })
                }}
                className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
              />
            </div>
            <div className="flex-1">
              <label className="text-[10px] text-[#4a6a8a]">圆角</label>
              <input
                type="number"
                value={borderRadius}
                onChange={e => {
                  setBorderRadius(Number(e.target.value))
                  handleConfigUpdate({ borderRadius: Number(e.target.value) })
                }}
                className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}