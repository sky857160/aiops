/**
 * This is a API server
 */

import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import authRoutes from './routes/auth.js'
import datasourceRoutes from './routes/datasources.js'
import aiModelRoutes from './routes/aiModels.js'
import chatRoutes from './routes/chat.js'
import topologyRoutes from './routes/topology.js'
import hostRoutes from './routes/hosts.js'
import templateRoutes from './routes/templates.js'
import inspectionRoutes from './routes/inspections.js'
import hostConfigRoutes from './routes/hostConfig.js'
import problemsRoutes from './routes/problems.js'
import itemsRoutes from './routes/items.js'
import networkDeviceRoutes from './routes/networkDevices.js'
import metricConfigRoutes from './routes/metricConfig.js'
import resourcesRoutes from './routes/resources.js'

// load env
dotenv.config()

const app: express.Application = express()

app.use(cors())
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

/**
 * API Routes
 */
app.use('/api/auth', authRoutes)
app.use('/api/datasources', datasourceRoutes)
app.use('/api/ai-models', aiModelRoutes)
app.use('/api/chat', chatRoutes)
app.use('/api/topology', topologyRoutes)
app.use('/api/hosts', hostRoutes)
app.use('/api/templates', templateRoutes)
app.use('/api/inspections', inspectionRoutes)
app.use('/api/host-config', hostConfigRoutes)
app.use('/api/problems', problemsRoutes)
app.use('/api/items', itemsRoutes)
app.use('/api/network-devices', networkDeviceRoutes)
app.use('/api/metric-config', metricConfigRoutes)
app.use('/api/resources', resourcesRoutes)

/**
 * health
 */
app.use(
  '/api/health',
  (req: Request, res: Response): void => {
    res.status(200).json({
      success: true,
      message: 'ok',
    })
  },
)

/**
 * error handler middleware
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((error: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error('[SERVER ERROR]', error.stack || error.message)
  res.status(500).json({
    success: false,
    error: 'Server internal error',
    detail: error.message,
  })
})

/**
 * 404 handler
 */
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'API not found',
  })
})

export default app
