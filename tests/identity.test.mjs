import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Bridge } from '../dist/core/bridge.js'
import { Config } from '../dist/config/store.js'
import * as windows from '../dist/discovery/windows.js'
import { adapter } from '../dist/core/registry.js'
import { handle } from '../dist/dsh/settings.js'
import { aria } from './mocks/aria2.mjs'
import { sandbox, url, owner } from './mocks/common.mjs'

function setup(t) {
  const root = sandbox(t)
  for (const name of [
    'APPDATA',
    'LOCALAPPDATA',
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'ProgramFiles',
  ]) {
    const saved = process.env[name]
    process.env[name] = root
    t.after(() => {
      if (saved === undefined) delete process.env[name]
      else process.env[name] = saved
    })
  }
  const inventory = { images: [], processes: [] }
  t.mock.method(windows.localSystem, 'inspect', async () => inventory)
  const c = new Config(join(root, 'bridge'))
  c.save({ mode: 'auto', defaultDownloader: 'motrix' })
  const b = new Bridge(c, false)
  t.after(() => b.close())
  const put = (path, value) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const read = async (id) =>
    (await b.call('downloader_detect', { downloader: id }, owner)).downloaders[0]
  const install = (name = 'Motrix', product = name) => {
    const path = join(root, 'CUSTOM_DIRECTORY', name + '.exe')
    inventory.images.push({ path, product, description: product })
    return path
  }
  const start = (port, name = 'Motrix', engine = 'aria2c', product = name) => {
    const path = install(name, product)
    inventory.processes.push(
      { pid: 11, parent: 1, path, ports: [] },
      {
        pid: 12,
        parent: 11,
        path: join(root, 'CUSTOM_DIRECTORY', 'resources', engine + '.exe'),
        ports: [port],
      },
    )
  }
  return { inventory, put, install, start, read, b, root }
}

test('stale Motrix config cannot claim a shared aria2 server or disclose its key', async (t) => {
  const { put, read } = setup(t),
    m = await aria(t)
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'STALE' })
  const r = await read('motrix')
  assert.equal(r.connected, false)
  assert.equal(r.installed, null)
  assert.equal(m.calls.length, 0)
  assert.doesNotMatch(JSON.stringify(r), /STALE|CUSTOM_DIRECTORY/)
})
test('an empty Rayburst folder and a leftover preferences file are inconclusive', async (t) => {
  const { root, read, put } = setup(t),
    m = await aria(t)
  mkdirSync(join(root, 'Rayburst'))
  put('dev.aninsomniacy.rayburst/config.json', {
    preferences: { rpcListenPort: m.port, rpcSecret: 'STALE' },
  })
  const r = await read('rayburst')
  assert.equal(r.installed, null)
  assert.equal(r.connected, false)
  assert.equal(m.calls.length, 0)
})
test('an installer, an unrelated product or a browser launcher does not prove installation', async (t) => {
  const { install, read } = setup(t)
  install('Motrix Setup', 'Motrix')
  install('Motrix', 'Other')
  install('rayburst-browser-launcher', 'Rayburst')
  install('Rayburst', 'Rayburst Installer')
  for (const id of ['motrix', 'rayburst']) assert.equal((await read(id)).installed, null)
})
test('verified but stopped Motrix stays offline while unrelated aria2 serves the configured port', async (t) => {
  const { inventory, install, read, put } = setup(t),
    m = await aria(t)
  install()
  inventory.processes.push({
    pid: 77,
    parent: 1,
    path: install('aria2c', 'aria2'),
    ports: [m.port],
  })
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'STALE' })
  const r = await read('motrix')
  assert.equal(r.installed, true)
  assert.equal(r.connected, false)
  assert.equal(r.code, 'UNVERIFIED')
  assert.equal(m.calls.length, 0)
})
test('unverified endpoints cannot be used by first, default, explicit or repeated submissions and controls', async (t) => {
  const { put, b } = setup(t),
    m = await aria(t)
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'STALE' })
  for (const id of ['aria2', 'gopeed', 'rayburst']) {
    const a = adapter(id),
      old = a.ports
    a.ports = [m.port]
    t.after(() => {
      a.ports = old
    })
  }
  b.config.set('defaultDownloader', 'first')
  const p = await b.call('download_add', { url }, owner)
  assert.equal(p.code, 'OFFLINE')
  b.config.set('defaultDownloader', 'motrix')
  const result = await b.call('download_add', { url }, owner)
  assert.equal(result.status, 'failed')
  assert.equal((await b.call('download_retry', { id: result.id }, owner)).status, 'failed')
  for (const tool of [
    'download_list',
    'download_status',
    'download_pause',
    'download_resume',
    'download_remove',
  ]) {
    const r = await b.call(
      tool,
      tool === 'download_list' ? { downloader: 'motrix' } : { id: 'motrix:1234' },
      owner,
    )
    assert.ok(r.error)
  }
  assert.equal(m.calls.length, 0)
})
test('a real owner selects the modern engine port before older files and does not borrow their secret', async (t) => {
  const { start, read, put, b } = setup(t),
    m = await aria(t),
    old = await aria(t)
  start(m.port)
  put('Motrix/settings.json', { engine: { rpcPort: m.port, rpcSecret: 'CURRENT' } })
  put('Motrix/system.json', { 'rpc-listen-port': old.port, 'rpc-secret': 'OTHER' })
  const r = await read('motrix')
  assert.equal(r.installed, true)
  assert.equal(r.connected, true)
  assert.equal(r.identity, 'verified')
  assert.equal(r.port, m.port)
  assert.equal(r.source, 'config')
  assert.deepEqual(m.calls[0].body.params, ['token:CURRENT'])
  assert.equal(old.calls.length, 0)
  put('Motrix/settings.json', { engine: { rpcPort: m.port } })
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'OTHER' })
  await read('motrix')
  assert.deepEqual(m.calls.at(-1).body.params, [])
  assert.doesNotMatch(JSON.stringify(r), /CURRENT|OTHER|CUSTOM_DIRECTORY|exe/)
  assert.equal(b.config.hasKey('motrix'), false)
})
test('a different parent and an unrelated executable directory do not establish sidecar ownership', async (t) => {
  const { inventory, start, put, read, root } = setup(t),
    m = await aria(t)
  start(m.port)
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'STALE' })
  const child = inventory.processes[1]
  child.parent = 77
  child.path = join(root, 'CUSTOM_DIRECTORY-other', 'aria2c.exe')
  assert.equal((await read('motrix')).connected, false)
  assert.equal(m.calls.length, 0)
  child.path = join(root, 'CUSTOM_DIRECTORY', 'resources', 'extra', 'aria2c.exe')
  assert.equal((await read('motrix')).connected, true)
})
test('manual portable tests are labeled and never borrow an unverified discovered key', async (t) => {
  const { put, b, read } = setup(t),
    m = await aria(t)
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'STALE' })
  const r = await handle(b, 'test', { id: 'motrix', port: m.port, mode: 'inherit' })
  assert.equal(r.connected, true)
  assert.equal(r.identity, 'manual')
  assert.equal(r.installed, null)
  assert.equal(m.calls.length, 1)
  assert.deepEqual(m.calls[0].body.params, [])
  await b.config.update('motrix', m.port, 'inherit')
  assert.equal((await read('motrix')).identity, 'manual')
  assert.equal((await b.call('download_add', { url }, owner)).status, 'waiting')
  assert.equal(m.received.length, 1)
  assert.doesNotMatch(JSON.stringify(m.calls), /STALE/)
})
test('active jobs and automatic retries stop when the verified engine disappears', async (t) => {
  const { b, inventory, start, put } = setup(t),
    m = await aria(t)
  start(m.port)
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'CURRENT' })
  const j = await b.call('download_add', { url }, owner)
  assert.equal(j.status, 'waiting')
  Object.assign(m.last(), { status: 'error', errorMessage: '403' })
  const calls = m.calls.length
  inventory.processes = []
  for (let n = 0; n < 3; n++) await b.status(j.id, owner.owner)
  assert.equal(m.calls.length, calls)
  assert.equal(m.received.length, 1)
  assert.equal((await b.status(j.id, owner.owner)).status, 'failed')
})
test('adopted endpoints do not become generic manual overrides after owner loss', async (t) => {
  const { b, inventory, start, put } = setup(t),
    m = await aria(t)
  start(m.port)
  put('Motrix/system.json', { 'rpc-listen-port': m.port })
  const r = await handle(b, 'adopt', { id: 'motrix', expectedPort: m.port })
  assert.ok(r.saved)
  inventory.processes = []
  const calls = m.calls.length
  assert.equal((await b.call('download_add', { url }, owner)).status, 'failed')
  assert.equal(m.calls.length, calls)
})
for (const [name, engine, folder] of [
  ['Rayburst', 'aria2-next', 'dev.aninsomniacy.rayburst'],
  ['motrix-next', 'motrix-next-engine', 'com.motrix.next'],
]) {
  test(name + ' in a custom directory uses the matching preferences and port only', async (t) => {
    const { start, put, read } = setup(t),
      m = await aria(t)
    start(m.port, name, engine)
    if (name === 'motrix-next')
      put('dev.aninsomniacy.rayburst/config.json', {
        preferences: { rpcListenPort: m.port, rpcSecret: 'OTHER' },
      })
    put(folder + '/config.json', { preferences: { rpcListenPort: m.port, rpcSecret: 'TEST' } })
    const r = await read('rayburst')
    assert.equal(r.identity, 'verified')
    assert.equal(r.source, 'config')
    assert.equal(r.connected, true)
    assert.equal(r.port, m.port)
    assert.deepEqual(m.calls[0].body.params, ['token:TEST'])
    assert.doesNotMatch(JSON.stringify(r), /CUSTOM_DIRECTORY|TEST/)
  })
}
test('Rayburst runtime aria2.conf supports a non-default listener without a preferences file', async (t) => {
  const { start, put, read } = setup(t),
    m = await aria(t)
  start(m.port, 'Rayburst', 'aria2-next')
  put(
    'dev.aninsomniacy.rayburst/engine/aria2.conf',
    'rpc-listen-port=' + m.port + '\nrpc-secret=RUNTIME',
  )
  const r = await read('rayburst')
  assert.equal(r.source, 'config')
  assert.equal(r.connected, true)
  assert.deepEqual(m.calls[0].body.params, ['token:RUNTIME'])
})
test('a verified sidecar can expose its actual port without configuration files', async (t) => {
  const { start, read } = setup(t),
    m = await aria(t)
  start(m.port, 'Rayburst', 'aria2-next')
  const r = await read('rayburst')
  assert.equal(r.source, 'process')
  assert.equal(r.port, m.port)
  assert.equal(r.connected, true)
})

test('DSH cannot turn an adopted endpoint into a manual test using its stored key', async (t) => {
  const { b, inventory, start, put } = setup(t),
    m = await aria(t)
  start(m.port)
  put('Motrix/system.json', { 'rpc-listen-port': m.port })
  await handle(b, 'adopt', { id: 'motrix', expectedPort: m.port })
  inventory.processes = []
  b.config.vault.memory.set('rpc-motrix-' + m.port, 'STORED')
  const calls = m.calls.length
  const r = await handle(b, 'test', { id: 'motrix', mode: 'inherit', port: m.port })
  assert.equal(r.connected, false)
  assert.equal(m.calls.length, calls)
})
test('a known conflicting owner blocks even a pinned Motrix port and an explicit DSH key', async (t) => {
  const { b, inventory, install, read } = setup(t),
    m = await aria(t)
  inventory.processes.push({
    pid: 10,
    path: install('aria2c', 'aria2'),
    parent: 1,
    ports: [m.port],
  })
  await b.config.update('motrix', m.port, 'inherit')
  assert.equal((await read('motrix')).code, 'UNVERIFIED')
  const r = await handle(b, 'test', { id: 'motrix', mode: 'inherit', port: m.port, secret: 'TEST' })
  assert.equal(r.connected, false)
  assert.equal(m.calls.length, 0)
})
test('live app metadata and an ambiguous parent or path never authorize a key', async (t) => {
  const { b, inventory, start, put, install, read } = setup(t),
    m = await aria(t)
  start(m.port)
  inventory.processes.push({ pid: 13, parent: 0, path: install('motrix-next'), ports: [] })
  put('Motrix/system.json', { 'rpc-listen-port': m.port, 'rpc-secret': 'OMIT' })
  assert.equal((await read('motrix')).connected, false)
  assert.equal((await read('rayburst')).connected, false)
  assert.ok((await b.call('download_list', { downloader: 'motrix' }, owner)).error)
  assert.equal(m.calls.length, 0)
})
test('a verified owner cannot be replaced between preview and manual approval', async (t) => {
  const { b, inventory, start } = setup(t),
    m = await aria(t)
  start(m.port)
  await b.config.update('motrix', m.port, 'manual')
  const pending = await b.call('download_add', { url }, owner)
  assert.equal(pending.status, 'pending')
  inventory.processes = []
  const r = await b.approve(pending.id, owner.owner)
  assert.equal(r.status, 'failed')
  assert.equal(m.received.length, 0)
})
test('automatic selection skips a manual protocol-only branded pin', async (t) => {
  const { b } = setup(t),
    m = await aria(t)
  await b.config.update('motrix', m.port, 'auto')
  b.config.set('defaultDownloader', 'first')
  const r = await b.call('download_add', { url }, owner)
  assert.equal(r.code, 'OFFLINE')
  assert.equal(m.received.length, 0)
})
test('a stale key cannot follow an automatically discovered port change', async (t) => {
  const { start, put, read } = setup(t),
    m = await aria(t),
    old = await aria(t)
  start(m.port, 'Rayburst', 'aria2-next')
  put('dev.aninsomniacy.rayburst/config.json', {
    preferences: { rpcListenPort: old.port, rpcSecret: 'STALE' },
  })
  const r = await read('rayburst')
  assert.equal(r.port, m.port)
  assert.equal(r.source, 'process')
  assert.equal(r.connected, true)
  assert.deepEqual(m.calls[0].body.params, [])
  assert.equal(old.calls.length, 0)
})
test('a bundled engine alone does not establish a separate aria2 installation', async (t) => {
  const { inventory, start, read } = setup(t),
    m = await aria(t)
  start(m.port)
  inventory.images.push({ path: inventory.processes[1].path, product: '', description: '' })
  const r = await read('aria2')
  assert.equal(r.installed, null)
  assert.equal(r.connected, false)
  assert.equal((await read('motrix')).connected, true)
})
test('a manual key with no port cannot silently pin the reference port for Rayburst', async (t) => {
  const { b } = setup(t)
  for (const action of ['test', 'save'])
    await assert.rejects(handle(b, action, { id: 'rayburst', mode: 'inherit', secret: 'TEST' }), {
      code: 'CONFIG',
    })
})

test('a pinned generic RPC secret is withheld from a verified branded engine', async (t) => {
  const { b, start } = setup(t),
    m = await aria(t)
  start(m.port)
  await b.config.update('aria2', m.port, 'auto')
  b.config.vault.memory.set('rpc-aria2-' + m.port, 'STORED')
  const result = await b.call('download_add', { url, downloader: 'aria2' }, owner)
  assert.equal(result.code, 'UNVERIFIED')
  assert.equal(m.calls.length, 0)
})
test('automatic branded submission probes the verified service only once', async (t) => {
  const { b, start } = setup(t),
    m = await aria(t)
  start(m.port)
  const result = await b.call('download_add', { url }, owner)
  assert.equal(result.status, 'waiting')
  assert.deepEqual(
    m.calls.map((c) => c.body.method),
    ['aria2.getVersion', 'aria2.addUri'],
  )
})
test('manual retry preserves the previous port even if the default changed', async (t) => {
  const { b, start, inventory } = setup(t),
    m = await aria(t),
    other = await aria(t)
  start(m.port)
  const j = await b.call('download_add', { url }, owner)
  assert.equal(j.status, 'waiting')
  Object.assign(m.last(), { status: 'error', errorMessage: '404' })
  assert.equal((await b.status(j.id, owner.owner)).status, 'failed')
  inventory.processes[1].ports = [other.port]
  const result = await b.call('download_retry', { id: j.id }, owner)
  assert.equal(result.code, 'CHANGED')
  assert.equal(other.received.length, 0)
})
