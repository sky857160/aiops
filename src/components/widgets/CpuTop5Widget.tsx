import MetricTop5Widget from './MetricTop5Widget'

interface CpuTop5WidgetConfig {
  title?: string
}

interface CpuTop5WidgetProps {
  id: string
  config?: CpuTop5WidgetConfig
  onConfigChange?: (config: CpuTop5WidgetConfig) => void
  width?: number
  height?: number
  refreshTrigger?: number
}

export default function CpuTop5Widget(props: CpuTop5WidgetProps) {
  return <MetricTop5Widget {...props} metric="cpu" />
}
