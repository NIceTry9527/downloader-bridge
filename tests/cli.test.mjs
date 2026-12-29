import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { aria } from './mocks/aria2.mjs'
import { url, bridge } from './mocks/common.mjs'
const run = (dir, args, input = '') =>
  new Promise((res, rej) => {
    const p = spawn(process.execPath, ['dist/cli/index.js', ...args], {
      env: { ...process.env, DOWNLOADER_BRIDGE_HOME: dir },
      windowsHide: true,
    })
    let out = '',
      err = ''
    p.stdout.on('data', (c) => (out += c))
    p.stderr.on('data', (c) => (err += c))
    p.once('error', rej)
    p.on('exit', (code) => res({ out, err, code }))
    p.stdin.end(input)
  })
test('CLI preserves privacy, auto mode returns a reusable downloader id', async (t) => {
  const m = await aria(t)
  const dir = bridge(t, m.port).config.root
  let r = await run(dir, ['add', '--stdin'], JSON.stringify({ url }))
  assert.equal(r.code, 1)
  assert.equal(m.received.length, 0)
  assert.doesNotMatch(r.out + r.err, /TEST_ONLY/)
  assert.equal((await run(dir, ['config', 'set', 'mode', 'auto'])).code, 0)
  r = await run(dir, ['add', '--stdin', '--json', '--detach'], JSON.stringify({ url }))
  assert.equal(r.code, 0)
  const id = JSON.parse(r.out).id
  assert.match(id, /^aria2:/)
  assert.equal(JSON.parse((await run(dir, ['status', id])).out).progress, 50)
  assert.equal((await run(dir, ['purge'])).code, 0)
})

test(
  'CLI auto submission monitors retries in the foreground and returns the final remote ID',
  { timeout: 16000 },
  async (t) => {
    const m = await aria(t)
    const dir = bridge(t, m.port, 'aria2', 'auto').config.root
    const ticker = setInterval(() => {
      if (m.last())
        Object.assign(
          m.last(),
          m.received.length < 2
            ? { status: 'error', errorMessage: '403 ' + url }
            : { status: 'complete' },
        )
    }, 15)
    t.after(() => clearInterval(ticker))
    const r = await run(dir, ['add', '--stdin'], JSON.stringify({ url }))
    assert.equal(r.code, 0)
    assert.equal(m.received.length, 2)
    const v = JSON.parse(r.out)
    assert.equal(v.status, 'complete')
    assert.equal(v.id, 'aria2:' + m.last().gid)
    assert.doesNotMatch(r.out + r.err, /TEST_ONLY/)
  },
)
test('CLI session keeps its own pending queue and refuses piped approvals', async (t) => {
  const m = await aria(t)
  const dir = bridge(t, m.port).config.root
  const r = await run(
    dir,
    ['session'],
    [
      { command: 'add', args: { url } },
      { command: 'pending' },
      { command: 'confirm', args: { id: 'dummy' } },
      { command: 'purge' },
    ]
      .map((i) => JSON.stringify(i))
      .join('\n') + '\nexit\n',
  )
  assert.equal(r.code, 0)
  assert.doesNotMatch(r.out, /TEST_ONLY/)
  const lines = r.out
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
  assert.equal(lines[1].tasks[0].id, lines[0].id)
  assert.equal(lines[2].code, 'CONFIRM')
  assert.equal(lines.at(-1).pending, 1)
  assert.equal(m.received.length, 0)
})
