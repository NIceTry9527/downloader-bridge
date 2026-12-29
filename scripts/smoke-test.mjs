// Explicitly opt in. Requires the user's own aria2c, never fetches a public file.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Config } from '../dist/config/store.js'
import { Bridge } from '../dist/core/bridge.js'
import { adapter } from '../dist/core/registry.js'
const file = Buffer.alloc(32768, 10)
const folder = mkdtempSync(join(tmpdir(), 'db-smoke-'))
const src = createServer((req, res) => {
  res.writeHead(200, { 'Content-Length': file.length, 'Content-Type': 'application/octet-stream' })
  res.end(file)
})
const listen = (s) =>
  new Promise((resolve) => s.listen(0, '127.0.0.1', () => resolve(s.address().port)))
const temp = createServer()
const port = await listen(temp)
await new Promise((resolve) => temp.close(resolve))
const sourcePort = await listen(src)
const key = randomUUID()
const child = spawn(
  'aria2c',
  [
    '--no-conf=true',
    '--disable-ipv6=true',
    '--enable-rpc=true',
    '--rpc-listen-all=false',
    '--rpc-listen-port=' + port,
    '--rpc-secret=' + key,
    '--enable-dht=false',
    '--enable-dht6=false',
    '--enable-peer-exchange=false',
    '--file-allocation=none',
    '--dir=' + folder,
  ],
  {
    windowsHide: true,
    cwd: folder,
    stdio: 'ignore',
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy|aria2/i.test(k))),
  },
)
let missing = false
child.on('error', () => {
  missing = true
})
const config = new Config(folder)
config.save({ mode: 'manual', defaultDownloader: 'aria2', downloaders: { aria2: { port } } })
config.vault.memory.set('rpc-aria2-' + port, key)
const b = new Bridge(config)
const owner = 'local-smoke'
try {
  let up = false
  for (let i = 0; i < 25 && !missing; i++) {
    try {
      up = await adapter('aria2').detect({ port, secret: key })
      if (up) break
    } catch {}
    await wait(200)
  }
  assert.ok(up, 'aria2c did not start')
  const { probe } = await import('../dist/discovery/probe.js')
  const denied = await probe(adapter('aria2'), { port, secret: randomUUID() })
  assert.equal(denied.code, 'AUTH')
  const queued = await b.call(
    'download_add',
    {
      url: 'http://127.0.0.1:' + sourcePort + '/fixture.bin',
      filename: 'fixture.bin',
      connections: 2,
      directory: folder,
    },
    { owner },
  )
  assert.equal(queued.status, 'pending')
  assert.equal((await b.call('download_list', {}, { owner })).tasks.length, 0)
  const job = await b.approve(queued.id, owner)
  assert.equal(job.status, 'waiting')
  const result = await b.call('download_wait', { id: job.id, timeoutSeconds: 12 }, { owner })
  assert.equal(result.status, 'complete')
  assert.ok(readFileSync(join(folder, 'fixture.bin')).equals(file))
  assert.equal((await b.call('download_remove', { id: job.id }, { owner })).filesDeleted, false)
  assert.ok(readFileSync(join(folder, 'fixture.bin')).equals(file))
  process.stdout.write(
    'aria2 smoke OK · isolated 32768 B loopback fixture · task removed, file retained\n',
  )
} finally {
  b.close()
  src.close()
  if (child.exitCode === null && !missing) {
    child.kill()
    await wait(350)
  }
  if (resolve(folder).startsWith(resolve(tmpdir())))
    rmSync(folder, { recursive: true, force: true, maxRetries: 4 })
}
