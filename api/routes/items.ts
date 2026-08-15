import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'

interface HistoryRecord {
  clock: string
  value: string
}

const router = Router()

// GET /api/items/:itemid/history - 获取监控项历史数据
router.get('/:itemid/history', async (req: Request, res: Response) => {
  try {
    const { itemid } = req.params
    const from = parseInt(req.query.from as string) || Math.floor(Date.now() / 1000) - 3600
    const to = parseInt(req.query.to as string) || Math.floor(Date.now() / 1000)

    // 先获取监控项信息以确定数据类型
    const itemRes = await zabbixService.zabbixCall('item.get', {
      itemids: [itemid],
      output: ['itemid', 'name', 'key_', 'units', 'value_type'],
    })

    if (!itemRes.success || !itemRes.data || (itemRes.data as unknown[]).length === 0) {
      return res.json({ success: true, data: [] })
    }

    const item = itemRes.data[0]
    const valueType = parseInt(item.value_type) || 0  // 0=float, 1=char, 2=log, 3=uint64

    // 获取历史数据
    const historyRes = await zabbixService.zabbixCall('history.get', {
      itemids: [itemid],
      output: 'extend',
      history: valueType,
      sortfield: 'clock',
      sortorder: 'ASC',
      time_from: from,
      time_till: to,
      limit: 1000,
    })

    if (!historyRes.success) {
      return res.json({ success: true, data: [] })
    }

    // 格式化历史数据
    const historyData = ((historyRes.data || []) as HistoryRecord[]).map((h) => ({
      clock: parseInt(h.clock),
      value: parseFloat(h.value) || h.value,
    }))

    res.json({ success: true, data: historyData })
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

export default router