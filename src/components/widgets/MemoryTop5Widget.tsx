import MetricTop5Widget from './MetricTop5Widget'

interface MemoryTop5WidgetConfig {
  title?: string
}

interface MemoryTop5WidgetProps {
  id: string
  config?: MemoryTop5WidgetConfig
  onConfigChange?: (config: MemoryTop5WidgetConfig) => void
  width?: number
  height?: number
  refreshTrigger?: number
}

export default function MemoryTop5Widget(props: MemoryTop5WidgetProps) {
  return <MetricTop5Widget {...props} metric="memory" />
}
