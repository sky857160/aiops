import { Router, type Request, type Response } from 'express'
import * as zabbixService from '../services/zabbixService.js'

const router = Router()

// GET /api/network-devices/groups - 网络设备相关的主机组
router.get('/groups', async (_req: Request, res: Response) => {
  try {
    const result = await zabbixService.getNetworkDeviceHostGroups()
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/network-devices - 网络设备主机列表
router.get('/', async (req: Request, res: Response) => {
  try {
    const name = (req.query.name as string) || undefined
    const groupIds = req.query.groupIds
      ? (Array.isArray(req.query.groupIds) ? req.query.groupIds as string[] : [req.query.groupIds as string])
      : undefined
    const status = (req.query.status as 'any' | 'enabled' | 'disabled') || 'any'

    const result = await zabbixService.getNetworkDevices({ name, groupIds, status })
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

// GET /api/network-devices/:hostid/overview - 网络设备主机概览
router.get('/:hostid/overview', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const result = await zabbixService.getNetworkDeviceOverview(hostid)
    if (result.success) {
      res.json({ success: true, data: result.data })
    } else {
      res.status(500).json({ success: false, error: result.error })
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

function parseTimeParam(v: unknown): number | undefined {
  if (typeof v === 'number') return v
  if (typeof v === 'string') {
    const n = parseInt(v, 10)
    return isNaN(n) ? undefined : n
  }
  return undefined
}

// POST /api/network-devices/:hostid/port-traffic - 端口发送/接收速率历史
// 支持单端口（兼容旧版）或多端口批量查询
router.post('/:hostid/port-traffic', async (req: Request, res: Response) => {
  try {
    const { hostid } = req.params
    const { ports, index, name, from, to } = req.body || {}

    if (Array.isArray(ports) && ports.length > 0) {
      const parsedPorts: zabbixService.NetworkPort[] = ports.map((p: unknown) => {
        const port = p as Record<string, unknown>
        const idx = typeof port.index === 'number' ? port.index : parseInt(String(port.index), 10) || 0
        return {
          itemid: '',
          index: idx,
          name: typeof port.name === 'string' ? port.name : '',
          status: 0,
          type: 'OTHER',
          portNumber: idx,
          speedMbps: 0,
          sendItemid: typeof port.sendItemid === 'string' ? port.sendItemid : undefined,
          recvItemid: typeof port.recvItemid === 'string' ? port.recvItemid : undefined,
          sendDropsItemid: typeof port.sendDropsItemid === 'string' ? port.sendDropsItemid : undefined,
          sendErrorsItemid: typeof port.sendErrorsItemid === 'string' ? port.sendErrorsItemid : undefined,
          recvDropsItemid: typeof port.recvDropsItemid === 'string' ? port.recvDropsItemid : undefined,
          recvErrorsItemid: typeof port.recvErrorsItemid === 'string' ? port.recvErrorsItemid : undefined,
        }
      })
      const result = await zabbixService.getNetworkDevicePortTrafficMulti(hostid, parsedPorts, parseTimeParam(from), parseTimeParam(to))
      if (result.success) {
        res.json({ success: true, data: result.data })
      } else {
        res.status(500).json({ success: false, error: result.error })
      }
    } else {
      const idx = typeof index === 'number' ? index : parseInt(index, 10) || 0
      const port: zabbixService.NetworkPort = {
        itemid: '',
        index: idx,
        name: typeof name === 'string' ? name : '',
        status: 0,
        type: 'OTHER',
        portNumber: idx,
        speedMbps: 0,
      }
      const result = await zabbixService.getNetworkDevicePortTraffic(hostid, port, parseTimeParam(from), parseTimeParam(to))
      if (result.success) {
        res.json({ success: true, data: result.data })
      } else {
        res.status(500).json({ success: false, error: result.error })
      }
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) })
  }
})

export default router
