import { useState } from 'react'
import { Settings } from 'lucide-react'

interface TextConfig {
  title?: string
  content?: string
  fontSize?: number
  fontColor?: string
  textAlign?: 'left' | 'center' | 'right'
  fontWeight?: 'normal' | 'bold'
}

interface TextWidgetProps {
  id: string
  config?: TextConfig
  onConfigChange?: (config: TextConfig) => void
  width?: number
  height?: number
}

export default function TextWidget({ config, onConfigChange }: TextWidgetProps) {
  const [showSettings, setShowSettings] = useState(false)
  const [content, setContent] = useState(config?.content || '双击编辑文本内容')
  const [fontSize, setFontSize] = useState(config?.fontSize || 16)
  const [fontColor, setFontColor] = useState(config?.fontColor || '#ffffff')
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>(config?.textAlign || 'left')
  const [fontWeight, setFontWeight] = useState<'normal' | 'bold'>(config?.fontWeight || 'normal')

  const handleConfigUpdate = (updates: Partial<TextConfig>) => {
    const newConfig = { ...config, ...updates }
    onConfigChange?.(newConfig)
  }

  return (
    <div className="h-full w-full flex items-center justify-center p-4 relative group">
      {/* Settings button */}
      <button
        onClick={() => setShowSettings(!showSettings)}
        className="absolute top-2 right-2 z-10 p-1 rounded bg-[#0d1a30] text-[#4a6a8a] hover:text-[#00d4ff] opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <Settings size={14} />
      </button>

      {/* Settings panel */}
      {showSettings && (
        <div className="absolute top-8 right-2 z-20 p-3 bg-[#0d1a30] border border-[#1e3a5a] rounded-lg shadow-xl w-64">
          <div className="space-y-3">
            <div>
              <label className="text-[10px] text-[#4a6a8a]">文本内容</label>
              <textarea
                value={content}
                onChange={e => {
                  setContent(e.target.value)
                  handleConfigUpdate({ content: e.target.value })
                }}
                className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
                rows={3}
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[10px] text-[#4a6a8a]">字号</label>
                <input
                  type="number"
                  value={fontSize}
                  onChange={e => {
                    setFontSize(Number(e.target.value))
                    handleConfigUpdate({ fontSize: Number(e.target.value) })
                  }}
                  className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-[#4a6a8a]">颜色</label>
                <input
                  type="color"
                  value={fontColor}
                  onChange={e => {
                    setFontColor(e.target.value)
                    handleConfigUpdate({ fontColor: e.target.value })
                  }}
                  className="w-full mt-1 h-7 bg-[#0a1628] border border-[#1e3a5a] rounded cursor-pointer"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[10px] text-[#4a6a8a]">对齐</label>
                <select
                  value={textAlign}
                  onChange={e => {
                    setTextAlign(e.target.value as 'left' | 'center' | 'right')
                  handleConfigUpdate({ textAlign: e.target.value as 'left' | 'center' | 'right' })
                  }}
                  className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
                >
                  <option value="left">左对齐</option>
                  <option value="center">居中</option>
                  <option value="right">右对齐</option>
                </select>
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-[#4a6a8a]">粗细</label>
                <select
                  value={fontWeight}
                  onChange={e => {
                    setFontWeight(e.target.value as 'normal' | 'bold')
                    handleConfigUpdate({ fontWeight: e.target.value as 'normal' | 'bold' })
                  }}
                  className="w-full mt-1 bg-[#0a1628] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
                >
                  <option value="normal">正常</option>
                  <option value="bold">粗体</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Text content */}
      <div
        className="w-full h-full flex items-center overflow-auto"
        style={{
          fontSize: `${fontSize}px`,
          color: fontColor,
          textAlign: textAlign,
          fontWeight: fontWeight,
        }}
      >
        {content}
      </div>
    </div>
  )
}