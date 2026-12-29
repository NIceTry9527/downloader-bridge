// Opt in with --real. Uses the user's already running Motrix 2 desktop.
// A unique local HTTP fixture is the only task this check adds or removes.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { Bridge } from '../dist/core/bridge.js'
import { Config } from '../dist/config/store.js'
import { tools } from '../dist/dsh/tools.js'
import { output } from '../dist/security/logger.js'

let step = 'options'
function requireCheck(condition) {
  if (!condition) throw new Error('check failed')
}
async function check() {
  requireCheck(process.platform === 'win32' && process.argv[2] === '--real')
  for (const key of Object.keys(process.env)) if (/^DB_/i.test(key)) delete process.env[key]
  const home = resolve(tmpdir()),
    folder = mkdtempSync(join(home, 'db-motrix-'))
  const cfg = new Config(join(folder, 'state'))
  const b = new Bridge(cfg)
  const data = randomBytes(65536),
    filename = 'bridge-' + randomBytes(8).toString('hex') + '.bin',
    file = join(folder, filename)
  let headersOK = false
  let release,
    requests = 0,
    transfers = 0,
    added,
    detach,
    registry
  const held = new Promise((ok) => {
    release = ok
  })
  const src = createServer(async (req, res) => {
    if (req.url !== '/' + filename || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': data.length,
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    // Motrix can issue a metadata GET that cancels as soon as headers arrive.
    // Count completed response bodies separately from those short requests.
    headersOK ||=
      req.headers['x-example'] === 'fixture' &&
      req.headers['user-agent'] === 'downloader-bridge-smoke' &&
      req.headers.referer === 'http://127.0.0.1:' + src.address().port + '/' &&
      !req.headers.authorization &&
      !req.headers['x-api-token']
    requests++
    res.on('finish', () => {
      transfers++
    })
    res.write(data.subarray(0, 8192))
    await held
    if (!res.destroyed) res.end(data.subarray(8192))
  })
  const agent = { id: 'motrix-smoke', session: { id: 'motrix-smoke', append() {} } },
    notices = []
  let call,
    complete = false
  try {
    cfg.save({ mode: 'auto', defaultDownloader: 'motrix' })
    step = 'DSH registry'
    if (process.argv[3]) {
      const root = resolve(process.argv[3])
      requireCheck(JSON.parse(readFileSync(join(root, 'package.json'))).version === '0.2.3-alpha.4')
      const host = (mod) =>
        import(pathToFileURL(join(root, 'node_modules/@deepseek-ai', mod, 'lib/index.js')).href)
      const { Context } = await host('cordis'),
        { LocalJobRegistry } = await host('dsh-jobs-local')
      agent.ctx = new Context()
      agent.ctx.provide('agents', new Map([[agent.id, agent]]))
      registry = new LocalJobRegistry(agent.ctx, LocalJobRegistry.Config({}))
      detach = registry.attachController('motrix-smoke')
    }
    const defs = tools({ jobs: registry, tools: { register: (def) => def } }, b)
    call = (name, args = {}) => defs.find((d) => d.name === name).execute(args, { agent })
    b.events.on((owner, v) => notices.push({ owner, status: v.status, id: v.id }))
    step = 'verified Motrix MDXP endpoint'
    const hit = (await call('downloader_test', { downloader: 'motrix' })).downloaders[0]
    if (!hit?.connected) output({ step, code: hit?.code })
    requireCheck(hit?.identity === 'verified' && hit.protocol === 'mdxp' && hit.connected)
    await new Promise((ok, bad) => src.once('error', bad).listen(0, '127.0.0.1', ok))
    const list = async () => {
      const r = await call('download_list')
      requireCheck(Array.isArray(r.tasks))
      return r.tasks
    }
    step = 'initial list'
    requireCheck(!(await list()).some((t) => t.filename === filename))
    step = 'automatic add'
    const origin = 'http://127.0.0.1:' + src.address().port
    added = await call('download_add', {
      url: origin + '/' + filename,
      filename,
      directory: folder,
      connections: 1,
      userAgent: 'downloader-bridge-smoke',
      referer: origin + '/',
      headers: { 'X-Example': 'fixture' },
    })
    output({
      step,
      state: added.status,
      code: added.code,
      hasRemoteId: !!added.taskId,
      hasHostJob: !!added.jobId,
    })
    requireCheck(added.status === 'waiting' && added.taskId?.startsWith('motrix:'))
    step = 'live list'
    for (let i = 0; i < 100 && !requests; i++) await delay(100)
    const live = (await list()).find((t) => t.id === added.taskId)
    output({ step, state: live?.status, requests })
    requireCheck(requests >= 1 && live && ['waiting', 'active'].includes(live.status))
    release()
    step = 'completion and owner notification'
    const result = await call('download_wait', { id: added.id, timeoutSeconds: 40 })
    output({
      step,
      state: result.status,
      code: result.code,
      bytes: result.completed,
      progress: result.progress,
    })
    requireCheck(
      result.status === 'complete' && result.progress === 100 && result.completed === data.length,
    )
    requireCheck(
      notices.length === 1 &&
        notices[0].owner === agent.id &&
        notices[0].id === added.id &&
        notices[0].status === 'complete',
    )
    if (registry) {
      requireCheck(added.jobId)
      await registry.wait(added.jobId, 3000, agent.id)
      requireCheck(
        registry.list(agent.id).at(-1).status === 'completed' &&
          registry.list('other').length === 0,
      )
    }
    step = 'retained public task after engine eviction'
    await delay(2200)
    const listed = (await list()).filter((t) => t.id === added.taskId || t.filename === filename)
    const saved = await call('download_status', { id: added.taskId })
    requireCheck(
      saved.status === 'complete' &&
        listed.length === 1 &&
        listed[0].status === 'complete' &&
        listed[0].id === added.taskId,
    )
    step = 'byte equality'
    requireCheck(
      readFileSync(file).equals(data) &&
        headersOK &&
        transfers === 1 &&
        b.jobs.get(added.id)?.retries === 0,
    )
    output({
      step,
      bytes: data.length,
      identical: true,
      headersOK,
      requests,
      transfers,
      completedEntries: listed.length,
      notifications: notices.length,
      dshRegistry: !!registry,
    })
    step = 'remove task and retain file'
    const removed = await call('download_remove', { id: added.taskId })
    requireCheck(
      removed.ok &&
        removed.filesDeleted === false &&
        readFileSync(file).equals(data) &&
        !(await list()).some((t) => t.id === added.taskId),
    )
    complete = true
    output({ motrix: 'passed', removed: true, fileRetained: true })
  } finally {
    release()
    src.close()
    src.closeAllConnections()
    b.close()
    await detach?.()
    // On failure, leave the isolated download intact for inspection.
    if (
      (complete || (!added && !existsSync(file))) &&
      dirname(folder) === home &&
      basename(folder).startsWith('db-motrix-')
    )
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}
check().catch(() => {
  output({ motrix: 'failed', step }, true)
  process.exitCode = 1
})
