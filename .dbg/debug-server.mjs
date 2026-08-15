import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function parseArgs() {
  const args = process.argv.slice(2)
  const result = {
    host: '127.0.0.1',
    port: 7777,
    session: '',
    outdir: '.dbg',
    clean: false,
    idle: 0,
    remote: false,
  }
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--host': result.host = args[++i]; break
      case '--port': result.port = parseInt(args[++i], 10); break
      case '--session': result.session = args[++i]; break
      case '--outdir': result.outdir = args[++i]; break
      case '--clean': result.clean = true; break
      case '--idle': result.idle = parseInt(args[++i], 10); break
      case '--remote': result.remote = true; break
    }
  }
  return result
}

const args = parseArgs()
if (!args.session) {
  console.error('[Error] --session is required')
  process.exit(1)
}

const outdir = path.isAbsolute(args.outdir) ? args.outdir : path.resolve(__dirname, args.outdir)
fs.mkdirSync(outdir, { recursive: true })

const logFile = path.join(outdir, `trae-debug-log-${args.session}.ndjson`)
const envFile = path.join(outdir, `${args.session}.env`)

if (args.clean && fs.existsSync(logFile)) {
  fs.writeFileSync(logFile, '')
}

let logCount = 0
let lastEventTs = Date.now()
let startTime = Date.now()

function writeEnv(apiUrl) {
  fs.writeFileSync(envFile, `DEBUG_SERVER_URL=${apiUrl}\nDEBUG_SESSION_ID=${args.session}\n`)
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS)
    res.end()
    return
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host}`)

  if (req.method === 'GET' && parsedUrl.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', ...CORS_HEADERS })
    res.end(JSON.stringify({
      status: 'ok',
      session_id: args.session,
      uptime: Math.floor((Date.now() - startTime) / 1000),
      log_count: logCount,
      last_event_ts: lastEventTs,
    }))
    return
  }

  if (req.method === 'GET' && parsedUrl.pathname === '/logs') {
    const logs = []
    if (fs.existsSync(logFile)) {
      const content = fs.readFileSync(logFile, 'utf-8')
      for (const line of content.split('\n')) {
        if (line.trim()) {
          try { logs.push(JSON.parse(line)) } catch {}
        }
      }
    }
    const lastN = parseInt(parsedUrl.searchParams.get('last') || '0', 10)
    const hypothesisId = parsedUrl.searchParams.get('hypothesisId')
    const runId = parsedUrl.searchParams.get('runId')
    const filtered = logs
      .filter(l => !hypothesisId || l.hypothesisId === hypothesisId)
      .filter(l => !runId || l.runId === runId)
    const result = lastN > 0 ? filtered.slice(-lastN) : filtered
    res.writeHead(200, { 'Content-Type': 'application/json', ...CORS_HEADERS })
    res.end(JSON.stringify(result, null, 2))
    return
  }

  if (req.method === 'DELETE' && parsedUrl.pathname === '/logs') {
    fs.writeFileSync(logFile, '')
    logCount = 0
    res.writeHead(200, CORS_HEADERS)
    res.end('ok')
    return
  }

  if (req.method === 'POST' && parsedUrl.pathname === '/event') {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try {
        const event = JSON.parse(body)
        const sessionId = event.sessionId || args.session
        if (!event.ts) event.ts = Date.now()
        const targetFile = path.join(outdir, `trae-debug-log-${sessionId}.ndjson`)
        fs.appendFileSync(targetFile, JSON.stringify(event) + '\n')
        logCount++
        lastEventTs = Date.now()
        res.writeHead(200, CORS_HEADERS)
        res.end('ok')
      } catch {
        res.writeHead(400, CORS_HEADERS)
        res.end('bad request')
      }
    })
    return
  }

  res.writeHead(404, CORS_HEADERS)
  res.end('not found')
})

function tryListen(port) {
  server.listen(port, args.host, () => {
    const displayHost = args.remote ? '0.0.0.0' : args.host
    const baseUrl = `http://${displayHost}:${port}`
    const apiUrl = `${baseUrl}/event`
    writeEnv(apiUrl)
    console.log(`[Debug Server] Listening on ${baseUrl}`)
    console.log('@@DEBUG_SERVER_INFO')
    console.log(JSON.stringify({
      base_url: baseUrl,
      api_url: apiUrl,
      session_id: args.session,
      log_dir: outdir,
      log_file: logFile,
      env_file: envFile,
      endpoints: {
        'POST /event': 'Submit log event',
        'GET /health': 'Server health check',
        'GET /logs': 'Get all logs (supports ?last=N&hypothesisId=X&runId=Y)',
        'DELETE /logs': 'Clear all logs for this session',
      },
    }, null, 2))
    console.log('@@END_DEBUG_SERVER_INFO')

    if (args.idle > 0) {
      setInterval(() => {
        if (Date.now() - lastEventTs > args.idle * 1000) {
          console.log(`[Debug Server] Idle for ${args.idle}s, exiting...`)
          process.exit(0)
        }
      }, 5000)
    }
  })
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && args.port < args.port + 10) {
    console.log(`[Debug Server] Port ${args.port} occupied, trying ${args.port + 1}...`)
    args.port++
    tryListen(args.port)
  } else {
    console.error('[Error] Failed to start server:', err.message)
    process.exit(1)
  }
})

tryListen(args.port)
