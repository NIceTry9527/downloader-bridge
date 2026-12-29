// Windows integration. Use only the locally installed aria2c, without submitting tasks.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { adapter } from '../dist/core/registry.js'
import { detectAll, resolveTarget } from '../dist/core/detect.js'
import { Config } from '../dist/config/store.js'
if (process.platform !== 'win32') throw Error('Windows is required')
const root = mkdtempSync(join(tmpdir(), 'db-check-'))
const free = (p) =>
  new Promise((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(p, '127.0.0.1', () => {
      const port = s.address().port
      s.close(() => resolve(port))
    })
  })
let child
try {
  const port = await free(16800).catch(() => free(0))
  for (const k of [
    'APPDATA',
    'LOCALAPPDATA',
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'USERPROFILE',
    'HOME',
  ])
    process.env[k] = root
  for (const k of Object.keys(process.env)) if (k.startsWith('DB_')) delete process.env[k]
  mkdirSync(join(root, 'Motrix'))
  writeFileSync(
    join(root, 'Motrix', 'settings.json'),
    JSON.stringify({ engine: { rpcPort: port } }),
  )
  const config = new Config(join(root, 'bridge'))
  child = spawn(
    'aria2c',
    [
      '--no-conf=true',
      '--enable-rpc=true',
      '--rpc-listen-all=false',
      '--rpc-listen-port=' + port,
      '--disable-ipv6=true',
      '--enable-dht=false',
      '--enable-dht6=false',
      '--enable-peer-exchange=false',
      '--dir=' + root,
    ],
    { cwd: root, windowsHide: true, stdio: 'ignore' },
  )
  await once(child, 'spawn')
  let ready = false
  for (let i = 0; i < 25 && child.exitCode === null; i++) {
    try {
      if (await adapter('aria2').detect({ port })) {
        ready = true
        break
      }
    } catch {}
    await delay(100)
  }
  assert.ok(ready && child.exitCode === null, 'isolated aria2c failed to start')
  const rows = await detectAll(config)
  const standalone = rows.find((row) => row.downloader === 'aria2')
  const shell = rows.find((row) => row.downloader === 'motrix')
  assert.equal(standalone.port, port)
  assert.equal(standalone.connected, true)
  assert.equal(standalone.identity, 'verified')
  // A running Motrix can have its own real connection on a different port.
  // Test the actual conflict separately, regardless of automatic selection.
  const conflict = (await resolveTarget(config, 'motrix', true, { manual: { port } })).summary
  assert.equal(conflict.port, port)
  assert.equal(conflict.connected, false)
  assert.equal(conflict.code, 'UNVERIFIED')
  if (shell.port === port) {
    assert.equal(shell.connected, false)
    assert.equal(shell.code, 'UNVERIFIED')
  } else assert.equal(shell.identity, 'verified')
  assert.ok(
    rows
      .filter((row) => row.downloader !== 'aria2')
      .every((row) => row.port !== port || !row.connected),
  )
  assert.ok(!JSON.stringify(rows).includes(root))
  process.stdout.write(
    'Windows OK · standalone aria2c on ' +
      port +
      ' detected · stale Motrix configuration rejected · no downloads\n',
  )
} finally {
  if (child?.pid && child.exitCode === null) {
    const ended = once(child, 'exit')
    child.kill()
    await ended
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 4 })
}
