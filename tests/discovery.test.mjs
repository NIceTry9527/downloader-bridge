import test from 'node:test'
import assert from 'node:assert/strict'
import { parseConnection } from '../dist/discovery/config-reader.js'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Config } from '../dist/config/store.js'
import { localSystem } from '../dist/discovery/windows.js'
import { resolveTarget } from '../dist/core/detect.js'
import { aria } from './mocks/aria2.mjs'
import { sandbox } from './mocks/common.mjs'
test('read bare aria2.conf, Motrix JSON, Tauri preferences and Gopeed API', () => {
  assert.deepEqual(parseConnection('# comment\nrpc-listen-port=6810\nrpc-secret=FAKE=='), {
    port: 6810,
    secret: 'FAKE==',
  })
  assert.deepEqual(parseConnection('{"rpc-listen-port":"16800","rpc-secret":"TEST"}'), {
    port: 16800,
    secret: 'TEST',
  })
  assert.deepEqual(parseConnection('{"preferences":{"rpcListenPort":29100,"rpcSecret":"TEST"}}'), {
    port: 29100,
    secret: 'TEST',
  })
  assert.deepEqual(parseConnection('{"api":{"address":"127.0.0.1:9999","token":"TEST"}}'), {
    port: 9999,
    secret: 'TEST',
  })
  for (const bad of [
    '{',
    'invalid',
    'rpc-listen-port=65536',
    'rpc-listen-port=-2',
    '{"engine":{"rpcPort":0,"rpcSecret":"IGNORED"}}',
    '{"preferences":{"rpcListenPort":false,"rpcSecret":"IGNORED"}}',
    '{"api":{"address":"example.invalid:9999","token":"TEST"}}',
  ])
    assert.equal(parseConnection(bad), undefined)
})
test('auto-detected key stays in memory until human opts in', async (t) => {
  const dir = sandbox(t),
    m = await aria(t)
  const old = process.env.APPDATA
  process.env.APPDATA = dir
  t.after(() => {
    if (old === undefined) delete process.env.APPDATA
    else process.env.APPDATA = old
  })
  const folder = join(dir, 'dev.aninsomniacy.rayburst')
  mkdirSync(folder)
  const file = join(folder, 'config.json')
  const raw = JSON.stringify({ preferences: { rpcListenPort: m.port, rpcSecret: 'NO_WRITE' } })
  writeFileSync(file, raw)
  const path = join(dir, 'Rayburst.exe')
  t.mock.method(localSystem, 'inspect', async () => ({
    images: [{ path, product: 'Rayburst', description: 'Rayburst' }],
    processes: [
      { pid: 1, parent: 0, path, ports: [] },
      { pid: 2, parent: 1, path: join(dir, 'aria2-next.exe'), ports: [m.port] },
    ],
  }))
  const c = new Config(dir)
  const x = await resolveTarget(c, 'rayburst', true)
  assert.ok(x.summary.connected)
  assert.equal(x.summary.source, 'config')
  assert.ok(!JSON.stringify(x.summary).includes('NO_WRITE'))
  assert.equal(c.read().downloaders.rayburst, undefined)
  assert.equal(readFileSync(file, 'utf8'), raw)
  assert.equal(m.received.length, 0)
})
