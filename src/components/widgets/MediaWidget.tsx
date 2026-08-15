import { useState } from 'react'
import { Image, Video, Globe, Settings, X } from 'lucide-react'

interface MediaConfig {
  title?: string
  src?: string
  url?: string
}

interface MediaWidgetProps {
  id: string
  type: 'image' | 'video' | 'iframe'
  config?: MediaConfig
  onConfigChange?: (config: MediaConfig) => void
  width?: number
  height?: number
}

export default function MediaWidget({ type, config, onConfigChange }: MediaWidgetProps) {
  const [showSettings, setShowSettings] = useState(false)
  const [src, setSrc] = useState(config?.src || config?.url || '')

  const handleConfigUpdate = (updates: Partial<MediaConfig>) => {
    onConfigChange?.({ ...config, ...updates })
  }

  const IconComponent = type === 'image' ? Image : type === 'video' ? Video : Globe
  const placeholder = type === 'image' ? '图片URL' : type === 'video' ? '视频URL' : '网页URL'

  return (
    <div className="h-full flex flex-col bg-gradient-to-br from-[#0a1628] to-[#0d1a30] rounded-xl overflow-hidden border border-[#1e3a5a]/30">
      {/* Header */}
      <div className="shrink-0 px-4 py-2 border-b border-[#1e3a5a]/30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <IconComponent size={14} className="text-[#00d4ff]" />
          <span className="text-sm font-semibold text-white">
            {type === 'image' ? '图片' : type === 'video' ? '视频' : '网页'}
          </span>
        </div>
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="p-1 rounded text-[#4a6a8a] hover:text-[#00d4ff]"
        >
          <Settings size={14} />
        </button>
      </div>

      {/* Settings */}
      {showSettings && (
        <div className="shrink-0 px-4 py-2 border-b border-[#1e3a5a]/30 bg-[#0a1628] flex gap-2">
          <input
            type="text"
            value={src}
            onChange={e => {
              setSrc(e.target.value)
              handleConfigUpdate({ src: e.target.value, url: e.target.value })
            }}
            placeholder={placeholder}
            className="flex-1 bg-[#0d1a30] border border-[#1e3a5a] rounded px-2 py-1 text-xs text-white"
          />
          {src && (
            <button
              onClick={() => {
                setSrc('')
                handleConfigUpdate({ src: '', url: '' })
              }}
              className="p-1 rounded text-[#4a6a8a] hover:text-red-400"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        {src ? (
          type === 'image' ? (
            <img src={src} alt="" className="w-full h-full object-contain" />
          ) : type === 'video' ? (
            <video src={src} controls className="w-full h-full" />
          ) : (
            <iframe src={src} className="w-full h-full border-0" title="iframe" />
          )
        ) : (
          <div className="flex flex-col items-center text-[#4a6a8a]">
            <IconComponent size={32} />
            <span className="text-xs mt-2">请输入{placeholder}</span>
          </div>
        )}
      </div>
    </div>
  )
}