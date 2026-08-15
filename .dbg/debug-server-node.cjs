// Minimal Node.js debug server fallback for environments without Python.
// Usage: node .dbg/debug-server-node.cjs --session table-card-slow-load --outdir .dbg --clean --idle 1200
const http = require('http')
const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
function getArg(name, defaultValue) {
  const idx = args.indexOf(name)
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : defaultValue
}
function hasFlag(name) { return args.includes(name) }

const session = getArg('--session', 'default')
const outdir = getArg('--outdir', '.dbg')
const idleSeconds = parseInt(getArg('--idle', '0'), 10)
const clean = hasFlag('--clean')
const remote = hasFlag('--remote')

fs.mkdirSync(outdir, { recursive: true })
const logFile = path.join(outdir, `trae-debug-log-${session}.ndjson`)
const envFile = path.join(outdir, `${session}.env`)

if (clean && fs.existsSync(logFile)) {
  fs.writeFileSync(logFile, '')
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

let lastActivity = Date.now()

function startServer(port, host) {
  const apiUrl = `http://${host}:${port}/event`
  fs.writeFileSync(envFile, `DEBUG_SERVER_URL=${apiUrl}\nDEBUG_SESSION_ID=${session}\n`)

  const server = http.createServer((req, res) => {
    lastActivity = Date.now()
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      res.end()
      return
    }
    if (req.method === 'POST' && req.url === '/event') {
      let body = ''
      req.on('data', chunk => { body += chunk })
      req.on('end', () => {
        try {
          const event = JSON.parse(body)
          if (!event.ts) event.ts = Date.now()
          fs.appendFileSync(logFile, JSON.stringify(event) + '\n')
          res.writeHead(200, { 'Content-Type': 'text/plain', ...CORS })
          res.end('ok')
        } catch {
          res.writeHead(400, CORS)
          res.end('bad request')
        }
      })
      return
    }
    res.writeHead(404, CORS)
    res.end()
  })

  server.listen(port, host, () => {
    console.log('@@DEBUG_SERVER_INFO')
    console.log(JSON.stringify({
      api_url: apiUrl,
      session_id: session,
      log_dir: path.resolve(outdir),
      log_file: path.resolve(logFile),
      env_file: path.resolve(envFile),
    }))
    console.log('@@END_DEBUG_SERVER_INFO')
  })

  if (idleSeconds > 0) {
    setInterval(() => {
      if (Date.now() - lastActivity > idleSeconds * 1000) {
        console.log('Idle timeout reached, shutting down.')
        process.exit(0)
      }
    }, 1000)
  }
}

const startPort = parseInt(getArg('--port', '7777'), 10)
const host = remote ? '0.0.0.0' : '127.0.0.1'

function tryPort(port, retries) {
  const testServer = http.createServer()
  testServer.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && retries > 0) {
      tryPort(port + 1, retries - 1)
    } else {
      console.error(err)
      process.exit(1)
    }
  })
  testServer.once('listening', () => {
    testServer.close(() => startServer(port, host))
  })
  testServer.listen(port, host)
}

tryPort(startPort, 10)
