import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Bridge } from '../dist/core/bridge.js'
import { Config } from '../dist/config/store.js'
import { localSystem } from '../dist/discovery/windows.js'
import { handle } from '../dist/dsh/settings.js'
import { adapter } from '../dist/core/registry.js'
import { sandbox, owner, url, serve } from './mocks/common.mjs'

// Model the Motrix 2.7.2 lifecycle. A successful transfer has a durable app ID
// and zero retained aria2 GIDs. A second add to the engine would duplicate it.
async function desktop(t) {
  const root = sandbox(t)
  for (const k of ['APPDATA', 'XDG_CONFIG_HOME']) {
    const old = process.env[k]
    process.env[k] = root
    t.after(() => {
      if (old === undefined) delete process.env[k]
      else process.env[k] = old
    })
  }
  const engine = await serve(t, ({ body }) => {
    const result =
      body.method === 'aria2.getVersion'
        ? { version: '1.37.0-motrix.29', enabledFeatures: [] }
        : body.method === 'aria2.addUri'
          ? '1234567890abcde0'
          : []
    if (body.method === 'aria2.tellStatus')
      return { id: body.id, jsonrpc: '2.0', error: { code: 1, message: 'GID not found' } }
    return { id: body.id, jsonrpc: '2.0', result }
  })
  const tasks = new Map(),
    faults = new Map()
  const api = await serve(t, ({ body }, res) => {
    const { method, params, id } = body
    const result = (x) => ({ jsonrpc: '2.0', id, result: x })
    if (faults.has(method)) {
      const [http, code] = faults.get(method)
      res.statusCode = http
      return {
        jsonrpc: '2.0',
        id,
        error: { code, message: 'private detail /private/PRIVATE/ token=DO_NOT_LOG' },
      }
    }
    if (method === 'engine/status') return result({ state: 'ready' })
    if (method === 'download/add') {
      const task = {
        id: randomUUID(),
        name: params.filename ?? 'f.bin',
        status: 'queued',
        saveDir: root,
        bytesTotal: 65536,
        bytesDone: 0,
        speedBps: 0,
        etaSec: null,
      }
      tasks.set(task.id, task)
      return result(task)
    }
    if (method === 'task/list') return result({ tasks: [...tasks.values()], total: tasks.size })
    const task = tasks.get(params.taskId)
    if (method === 'task/get') return result({ task: task ?? null })
    if (method === 'task/pause') task.status = 'paused'
    if (method === 'task/resume') task.status = 'downloading'
    if (method === 'task/remove') tasks.delete(params.taskId)
    return result({ ok: true })
  })
  const path = join(root, 'Programs', 'Motrix', 'Motrix.exe')
  const image = { path, product: 'Motrix', description: 'Motrix', major: 2 }
  const gui = { pid: 201, parent: 1, path, ports: [api.port] }
  const child = {
    pid: 202,
    parent: 201,
    path: join(root, 'Programs', 'Motrix', 'resources', 'aria2c.exe'),
    ports: [engine.port],
  }
  t.mock.method(localSystem, 'inspect', async () => ({ images: [image], processes: [gui, child] }))
  const dir = join(root, 'Motrix')
  mkdirSync(join(dir, 'bridge'), { recursive: true })
  const put = (file, data) => writeFileSync(join(dir, file), JSON.stringify(data))
  put('settings.json', {
    engine: { rpcPort: engine.port, rpcSecret: 'ENGINE_SAMPLE' },
    app: { defaultSaveDir: root, browserBridgeEnabled: true },
  })
  const endpoint = (patch = {}) =>
    put('bridge/endpoint.json', { port: api.port, pid: 201, localToken: 'LOCAL_SAMPLE', ...patch })
  endpoint()
  const b = new Bridge(new Config(join(root, 'bridge')), false)
  b.config.save({ mode: 'auto', defaultDownloader: 'motrix' })
  t.after(() => b.close())
  const call = (tool, args = {}) => b.call(tool, args, owner)
  return { call, b, api, engine, tasks, faults, gui, child, endpoint, root, put, image }
}

test('Motrix v2 uses app task IDs for detection, add, progress, completion, list and controls after GID eviction', async (t) => {
  const { call, b, api, engine, tasks, root } = await desktop(t)
  const detect = await call('downloader_test', { downloader: 'motrix' })
  assert.equal(detect.downloaders[0].protocol, 'mdxp')
  assert.deepEqual(
    api.calls.map((c) => c.body.method),
    ['engine/status'],
  )
  const events = []
  b.events.on((o, v) => events.push([o, v]))
  const j = await call('download_add', {
    url,
    filename: 'f.bin',
    connections: 2,
    userAgent: 'sample',
    referer: 'https://example.invalid/',
    headers: { 'X-Test': 'sample' },
  })
  assert.equal(j.status, 'waiting')
  assert.equal(tasks.size, 1)
  const task = [...tasks.values()][0]
  assert.equal(j.taskId, 'motrix:' + task.id)
  const add = api.calls.find((c) => c.body.method === 'download/add').body.params
  assert.ok(add.idempotencyKey.length >= 8)
  assert.equal(add.kind, 'url')
  assert.deepEqual(add.uris, [url])
  assert.equal(add.saveDir, root)
  assert.equal(add.connections, 2)
  assert.deepEqual(Object.fromEntries(add.headers.map((h) => [h.name.toLowerCase(), h.value])), {
    'user-agent': 'sample',
    referer: 'https://example.invalid/',
    'x-test': 'sample',
  })
  Object.assign(task, { status: 'downloading', bytesDone: 32768, speedBps: 4096, etaSec: 8 })
  const running = await call('download_status', { id: j.id })
  assert.equal(running.progress, 50)
  assert.equal(running.eta, 8)
  assert.equal(
    (await b.call('download_status', { id: j.id }, { owner: 'different' })).code,
    'MISSING',
  )
  assert.ok((await call('download_pause', { id: j.taskId })).ok)
  assert.equal((await call('download_status', { id: j.taskId })).status, 'paused')
  assert.ok((await call('download_resume', { id: j.id })).ok)
  Object.assign(task, { status: 'completed', bytesDone: 65536, finalPath: join(root, 'f.bin') })
  const done = await call('download_wait', { id: j.id, timeoutSeconds: 1 }),
    list = await call('download_list')
  assert.equal(done.status, 'complete')
  assert.equal(done.completed, 65536)
  assert.equal(done.progress, 100)
  assert.equal(list.tasks[0].id, j.taskId)
  assert.equal(list.tasks[0].status, 'complete')
  assert.equal(events.length, 1)
  assert.equal(events[0][0], owner.owner)
  assert.equal(events[0][1].status, 'complete')
  assert.equal(b.jobs.get(j.id).input, undefined)
  assert.equal((await call('download_remove', { id: j.taskId })).filesDeleted, false)
  assert.deepEqual(api.calls.at(-1).body.params, { taskId: task.id, deleteFiles: false })
  assert.equal((await call('download_status', { id: j.taskId })).code, 'REMOTE_MISSING')
  assert.equal(api.calls.filter((c) => c.body.method === 'download/add').length, 1)
  assert.ok(
    engine.calls.every(
      (c) => c.body.method === 'aria2.getVersion' && c.body.params[0] === 'token:ENGINE_SAMPLE',
    ),
  )
  assert.ok(
    api.calls.every(
      (c) =>
        c.url === '/mdxp' &&
        c.headers.authorization === 'Bearer LOCAL_SAMPLE' &&
        !c.headers['x-api-token'],
    ),
  )
  assert.doesNotMatch(
    JSON.stringify([detect, j, done, events, list]),
    /ENGINE_SAMPLE|LOCAL_SAMPLE|TEST_ONLY|db-tests-|finalPath|saveDir/,
  )
})
for (const invalid of [
  'missing token',
  'wrong PID',
  'unowned port',
  'wrong parent',
  'disabled',
  'stale settings',
  'malformed',
])
  test(
    'Motrix 2 blocks ' + invalid + ' before transmitting task data or desktop credentials',
    async (t) => {
      const { endpoint, call, api, engine, gui, child, put } = await desktop(t)
      if (invalid === 'wrong PID') endpoint({ pid: 200 })
      if (invalid === 'unowned port') gui.ports = []
      if (invalid === 'wrong parent') child.parent = 300
      if (invalid === 'missing token') endpoint({ localToken: '' })
      if (invalid === 'malformed') endpoint({ localToken: 'bad\nvalue' })
      if (invalid === 'disabled')
        put('settings.json', {
          app: { browserBridgeEnabled: false },
          engine: { rpcPort: engine.port },
        })
      if (invalid === 'stale settings') put('settings.json', { engine: { rpcPort: 1 } })
      const j = await call('download_add', { url })
      assert.equal(j.status, 'failed')
      assert.equal(j.code, 'MOTRIX_API')
      assert.equal(api.calls.length, 0)
      assert.ok(engine.calls.every((c) => c.body.method === 'aria2.getVersion'))
    },
  )
test('Motrix v2 handles pinned engine ports and fresh desktop tokens without saving them', async (t) => {
  const { endpoint, engine, api, call, b } = await desktop(t)
  b.config.vault.put = async () => undefined
  await handle(b, 'adopt', { id: 'motrix', expectedPort: engine.port })
  assert.equal(b.config.read().downloaders.motrix.port, engine.port)
  endpoint({ localToken: 'ROTATED_SAMPLE' })
  const j = await call('download_add', { url })
  assert.equal(j.status, 'waiting')
  assert.equal(api.calls.at(-1).headers.authorization, 'Bearer ROTATED_SAMPLE')
  assert.doesNotMatch(readFileSync(b.config.path, 'utf8'), /SAMPLE/)
  endpoint({ pid: 17 })
  assert.ok((await call('download_list')).error)
  assert.ok(engine.calls.every((c) => c.body.method === 'aria2.getVersion'))
})
test('MDXP mutations never fall back to a second add on host error or authentication failure', async (t) => {
  const { engine, api, call, faults } = await desktop(t)
  for (const [http, rpc, code] of [
    [400, -32602, 'INVALID'],
    [401, -32003, 'AUTH'],
    [500, -32001, 'UNAVAILABLE'],
    [404, -32005, 'UNAVAILABLE'],
  ]) {
    faults.set('download/add', [http, rpc])
    const j = await call('download_add', { url })
    assert.equal(j.status, 'failed')
    assert.equal(j.code, code)
    assert.doesNotMatch(JSON.stringify(j), /DO_NOT_LOG|PRIVATE/)
  }
  assert.equal(api.calls.filter((c) => c.body.method === 'download/add').length, 4)
  assert.ok(engine.calls.every((c) => c.body.method === 'aria2.getVersion'))
})
test('MDXP manual preview waits for consent and passes magnet and torrent only to the desktop', async (t) => {
  const { api, b, call, root } = await desktop(t)
  b.config.set('mode', 'manual')
  const magnet = 'magnet:?xt=urn:btih:' + 'a'.repeat(40)
  const path = join(root, 'sample.torrent')
  writeFileSync(path, 'de')
  for (const [args, expected] of [
    [{ url: magnet }, { kind: 'magnet', uri: magnet }],
    [
      { torrentPath: path, filename: 'sample.torrent' },
      { kind: 'torrent', base64: 'ZGU=', displayName: 'sample.torrent' },
    ],
  ]) {
    const j = await call('download_add', { ...args, directory: root })
    assert.equal(j.status, 'pending')
    assert.equal(api.calls.at(-1).body.method, 'engine/status')
    assert.equal((await b.approve(j.id, owner.owner)).status, 'waiting')
    const { idempotencyKey, ...params } = api.calls.at(-1).body.params
    assert.deepEqual(params, { saveDir: root, ...expected })
  }
})
test('Motrix 2 never resubmits through legacy RPC if the desktop disappears during automatic retry', async (t) => {
  const { call, tasks, api, engine, endpoint } = await desktop(t)
  const j = await call('download_add', { url })
  const task = [...tasks.values()][0]
  Object.assign(task, { status: 'error', error: 'HTTP 403' })
  endpoint({ pid: 999 })
  for (let i = 0; i < 3; i++) await call('download_status', { id: j.id })
  assert.equal(api.calls.filter((c) => c.body.method === 'download/add').length, 1)
  assert.equal(engine.calls.filter((c) => c.body.method === 'aria2.addUri').length, 0)
})
test('aria2 method/path errors cannot masquerade as a missing session', async (t) => {
  const engine = await serve(t, ({ body }) => ({
    jsonrpc: '2.0',
    id: body.id,
    error: { code: -32601, message: 'Method not found' },
  }))
  await assert.rejects(adapter('aria2').add({ port: engine.port }, { url }), {
    code: 'UNAVAILABLE',
  })
})

test('Motrix v2 identifies a desktop engine behind a manual pin without disclosing a credential', async (t) => {
  const { b, call, engine, api, gui, child } = await desktop(t)
  gui.ports = []
  child.ports = []
  b.config.set('downloaders.motrix.port', engine.port)
  const result = await call('download_add', { url })
  assert.equal(result.code, 'MOTRIX_API')
  assert.equal(engine.calls.length, 1)
  assert.deepEqual(engine.calls[0].body.params, [])
  assert.equal(api.calls.length, 0)
})
test('Motrix v2 distinguishes an explicit 403 from a vanished task and limits retries', async (t) => {
  const { call, tasks, api, engine } = await desktop(t)
  const j = await call('download_add', { url })
  for (let i = 0; i < 3; i++) {
    Object.assign([...tasks.values()].at(-1), {
      status: 'error',
      error: '403 PRIVATE /private/PLACEHOLDER/',
    })
    const result = await call('download_status', { id: j.id })
    assert.equal(result.status, i === 2 ? 'failed' : 'waiting')
    if (i === 2) assert.equal(result.code, '403')
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE|PLACEHOLDER/)
  }
  const adds = api.calls.filter((c) => c.body.method === 'download/add').map((c) => c.body.params)
  assert.equal(adds.length, 3)
  assert.equal(new Set(adds.map((p) => p.idempotencyKey)).size, 3)
  assert.ok(adds[1].headers.some((h) => h.name === 'user-agent'))
  assert.ok(adds[2].headers.some((h) => h.name === 'accept'))
  assert.ok(engine.calls.every((c) => c.body.method === 'aria2.getVersion'))
})
test('Motrix manual approval does not switch protocols when a legacy engine replaces the desktop', async (t) => {
  const { call, b, image, api, engine } = await desktop(t)
  b.config.set('mode', 'manual')
  const j = await call('download_add', { url })
  assert.equal(j.status, 'pending')
  image.major = 1
  const result = await b.approve(j.id, owner.owner)
  assert.equal(result.status, 'failed')
  assert.ok(api.calls.every((c) => c.body.method === 'engine/status'))
  assert.ok(engine.calls.every((c) => c.body.method === 'aria2.getVersion'))
})
test('Motrix v2 refuses an oversized encoded torrent before uploading it', async (t) => {
  const { call, api, root } = await desktop(t)
  const torrentPath = join(root, 'large.torrent')
  writeFileSync(torrentPath, Buffer.alloc(3 * 1024 * 1024))
  const r = await call('download_add', { torrentPath })
  assert.equal(r.code, 'REQUEST_SIZE')
  assert.ok(api.calls.every((c) => c.body.method === 'engine/status'))
})
test('Motrix v2 cannot deliver a job to the wrong parent on manual approval', async (t) => {
  const { call, b, api, endpoint } = await desktop(t)
  b.config.set('mode', 'manual')
  const j = await call('download_add', { url })
  assert.equal(j.status, 'pending')
  endpoint({ pid: 222 })
  const result = await b.approve(j.id, owner.owner)
  assert.equal(result.code, 'MOTRIX_API')
  assert.ok(api.calls.every((c) => c.body.method === 'engine/status'))
})
