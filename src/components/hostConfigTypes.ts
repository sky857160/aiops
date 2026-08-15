export type BuiltinColumnKey = 'interface' | 'availability' | 'status' | 'cpu' | 'memory' | 'disk' | 'network' | 'uptime'

interface ThresholdConfig {
  value: number
  color: string
}

export interface ColumnConfig {
  id: string
  name: string
  dataSourceType: 'hostName' | 'itemValue' | 'text' | 'builtin'
  data: string
  text: string
  itemName: string
  itemNames?: string[]
  hostItems?: Record<string, string[]>
  builtinKey?: BuiltinColumnKey
  color: string
  displayValueAs: 'numeric' | 'text' | 'binary'
  displayType: 'asis' | 'bar' | 'indicator' | 'sparkline'
  thresholds: ThresholdConfig[]
  decimals: number
}

export interface HostTag {
  tag: string
  operator: 'contains' | 'equals' | 'exists' | 'notlike' | 'notequal' | 'notexists'
  value: string
}

export interface HostWidgetConfig {
  name: string
  showTitle: boolean
  refreshInterval: string
  hostGroupIds: string[]
  hostIds: string[]
  tagEvalType: 'and' | 'or'
  tags: HostTag[]
  showMaintenance: boolean
  columns: ColumnConfig[]
  orderBy: string
  orderDir: 'top' | 'bottom'
  hostLimit: number
  sampleHostId?: string  // 所有主机配置中用于加载可选监控项的样本主机
}

export const BUILTIN_LABELS: Record<BuiltinColumnKey, string> = {
  interface: '接口',
  availability: '可用性',
  status: '状态',
  cpu: 'CPU使用率',
  memory: '内存使用率',
  disk: '磁盘使用率',
  network: '网络',
  uptime: '运行时间',
}

export const DEFAULT_BASE_COLOR = '#4CAF50'

export function makeDefaultHostColumns(): ColumnConfig[] {
  const base = (over: Partial<ColumnConfig>): ColumnConfig => ({
    id: '', name: '', dataSourceType: 'builtin', data: '', text: '', itemName: '',
    color: DEFAULT_BASE_COLOR, displayValueAs: 'numeric', displayType: 'asis',
    thresholds: [], decimals: 1, ...over,
  })
  return [
    base({ id: 'col-name', name: '名称', dataSourceType: 'hostName' }),
    base({ id: 'col-interface', name: '接口', builtinKey: 'interface' }),
    base({ id: 'col-availability', name: '可用性', builtinKey: 'availability' }),
    base({ id: 'col-status', name: '状态', builtinKey: 'status' }),
    base({ id: 'col-cpu', name: 'CPU使用率', builtinKey: 'cpu', displayType: 'bar' }),
    base({ id: 'col-memory', name: '内存使用率', builtinKey: 'memory', displayType: 'bar' }),
    base({ id: 'col-disk', name: '磁盘使用率', builtinKey: 'disk', displayType: 'bar' }),
    base({ id: 'col-network', name: '网络', builtinKey: 'network' }),
    base({ id: 'col-uptime', name: '运行时间', builtinKey: 'uptime' }),
  ]
}
