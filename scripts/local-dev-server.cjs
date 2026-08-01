const { spawn, spawnSync } = require('node:child_process')
const { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } = require('node:fs')
const { request } = require('node:http')
const { resolve } = require('node:path')

const root = resolve(__dirname, '..')
const runtimeDir = resolve(root, '.runtime')
const pidPath = resolve(runtimeDir, 'dev-server.pid')
const logPath = resolve(runtimeDir, 'dev-server.log')
const vitePath = resolve(root, 'node_modules', 'vite', 'bin', 'vite.js')
const host = '127.0.0.1'
const port = 5173

const probe = () => new Promise(resolveProbe => {
  const req = request({ host, port, path: '/', method: 'HEAD', timeout: 1200 }, response => {
    response.resume()
    resolveProbe(response.statusCode >= 200 && response.statusCode < 500)
  })
  req.on('timeout', () => { req.destroy(); resolveProbe(false) })
  req.on('error', () => resolveProbe(false))
  req.end()
})

const waitUntilReady = async () => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await probe()) return true
    await new Promise(resolveWait => setTimeout(resolveWait, 250))
  }
  return false
}

const removePid = () => { if (existsSync(pidPath)) unlinkSync(pidPath) }

const start = async () => {
  if (await probe()) {
    process.stdout.write(`Global PathFinder is already available at http://${host}:${port}/\n`)
    return
  }
  mkdirSync(runtimeDir, { recursive: true })
  removePid()
  const prepare = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'data:prepare-runtime'], { cwd: root, stdio: 'inherit' })
  if (prepare.status !== 0) process.exit(prepare.status || 1)
  const log = openSync(logPath, 'a')
  const child = spawn(process.execPath, [vitePath, '--host', host, '--port', String(port), '--strictPort'], { cwd: root, detached: true, stdio: ['ignore', log, log] })
  closeSync(log)
  child.unref()
  writeFileSync(pidPath, `${child.pid}\n`)
  if (!(await waitUntilReady())) {
    process.stderr.write(`Server did not become ready. See ${logPath}\n`)
    process.exit(1)
  }
  process.stdout.write(`Global PathFinder is running independently at http://${host}:${port}/\n`)
}

const status = async () => {
  const ready = await probe()
  const pid = existsSync(pidPath) ? readFileSync(pidPath, 'utf8').trim() : 'unknown'
  process.stdout.write(ready ? `running · pid ${pid} · http://${host}:${port}/\n` : 'stopped\n')
  process.exitCode = ready ? 0 : 1
}

const stop = async () => {
  if (!existsSync(pidPath)) {
    process.stdout.write((await probe()) ? 'Port 5173 is active but is not managed by this project.\n' : 'Global PathFinder is already stopped.\n')
    return
  }
  const pid = Number(readFileSync(pidPath, 'utf8').trim())
  if (Number.isInteger(pid) && pid > 1) {
    try { process.kill(pid, 'SIGTERM') } catch (error) { if (error.code !== 'ESRCH') throw error }
  }
  removePid()
  process.stdout.write('Global PathFinder development server stopped.\n')
}

const command = process.argv[2] || 'start'
const main = async () => {
  if (command === 'start') await start()
  else if (command === 'status') await status()
  else if (command === 'stop') await stop()
  else throw new Error('Usage: node scripts/local-dev-server.cjs start|status|stop')
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.stack || error.message : String(error)}\n`)
  process.exitCode = 1
})
