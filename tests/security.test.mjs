import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { redact, scrub } from '../dist/security/redact.js'
import { translate } from '../dist/core/errors.js'
import { validate } from '../dist/security/validation.js'
import { Config } from '../dist/config/store.js'
import { probe } from '../dist/discovery/probe.js'
import { adapter } from '../dist/core/registry.js'
import { serve, sandbox, bridge, owner, url } from './mocks/common.mjs'
import { aria } from './mocks/aria2.mjs'
test('redact nested credentials, personal paths, URL queries and errors', () => {
  for (const s of [
    'userName: EXAMPLE_PRIVATE',
    'https://example.invalid/details?sign=EXAMPLE_PRIVATE',
    'Token: EXAMPLE_PRIVATE',
    'token:EXAMPLE_PRIVATE',
    'cookie:EXAMPLE_PRIVATE',
    'Authorization: Bearer EXAMPLE_PRIVATE',
    'RPC_SECRET=EXAMPLE_PRIVATE',
    'password = EXAMPLE_PRIVATE',
    '/home/EXAMPLE_PRIVATE/x',
    'C:\\Users\\EXAMPLE_PRIVATE\\file',
    'magnet:?xt=EXAMPLE_PRIVATE',
    'User-Agent: EXAMPLE_PRIVATE',
    'Referer:EXAMPLE_PRIVATE',
  ])
    assert.ok(!scrub(s).includes('EXAMPLE_PRIVATE'))
  const v = redact({
    params: ['token:EXAMPLE_PRIVATE'],
    headers: { anything: 'EXAMPLE_PRIVATE' },
    records: [
      {
        secret: 'EXAMPLE_PRIVATE',
        password: 'EXAMPLE_PRIVATE',
        cookie: 'EXAMPLE_PRIVATE',
        username: 'EXAMPLE_PRIVATE',
        path: 'EXAMPLE_PRIVATE',
      },
    ],
    file: { filename: 'C:\\EXAMPLE_PRIVATE\\f.zip' },
    exception: new Error('EXAMPLE_PRIVATE'),
  })
  assert.ok(!JSON.stringify(v).includes('EXAMPLE_PRIVATE'))
  assert.equal(v.file.filename, 'f.zip')
  assert.match(redact(translate('403')).error, /Referer/)
})
test('only explicit supported inputs, local torrent paths and safe request options', () => {
  for (const x of [
    { url: 'file:///test' },
    { url: 'https://pan.baidu.com/s/example' },
    { url: 'https://pan.quark.cn/s/x' },
    { url: 'https://115.com/x' },
    { url: 'https://u:p@example.invalid/a' },
    { url: 'thunder://test' },
    { url, filename: '../outside' },
    { url, userAgent: 'a\r\nb' },
    { url, headers: { Host: 'bad' } },
    { url, headers: { Cookie: 'a\r\nb' } },
    { url, headers: { 'X:Header': 'test' } },
    { torrentPath: '\\\\server\\x.torrent' },
    { url, torrentPath: 'x.torrent' },
    { url: 'magnet:?xt=no' },
  ])
    assert.throws(() => validate(x))
  assert.ok(validate({ url: 'magnet:?xt=urn:btih:' + 'a'.repeat(40) }))
})
test('protocol mismatch and redirects are not followed', async (t) => {
  const m = await serve(t, (_r, s) => {
    s.writeHead(302, { location: 'http://example.invalid' })
    s.end()
  })
  const r = await probe(adapter('aria2'), { port: m.port })
  assert.equal(r.connected, false)
  assert.equal(m.calls.length, 1)
  const c = new Config(sandbox(t))
  assert.throws(() => c.save({ host: 'localhost' }))
  assert.throws(() => c.set('downloaders.aria2.secret', 'TEST'))
  assert.throws(() => c.save({ downloaders: { aria2: { port: 1234, secret: 'TEST' } } }))
})
test('sensitive inputs are one-use, history is minimal, purge is scoped', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port)
  const config = b.config
  const dir = config.root
  const ref = b.inputs.stage({
    url,
    userAgent: 'PRIVATE_UA',
    referer: 'https://example.invalid/',
    headers: { Cookie: 'PRIVATE_COOKIE' },
  })
  const j = await b.call('download_add', ref, owner)
  assert.equal((await b.call('download_add', ref, owner)).code, 'EXPIRED')
  assert.deepEqual(readdirSync(dir), ['settings.json'])
  config.set('history', true)
  await b.approve(j.id)
  m.last().status = 'complete'
  await b.status(j.id, owner.owner)
  const data = JSON.parse(readFileSync(join(dir, 'history.jsonl')))
  assert.deepEqual(Object.keys(data).sort(), ['filename', 'result', 'size', 'time'])
  for (const path of readdirSync(dir))
    assert.doesNotMatch(
      readFileSync(join(dir, path), 'utf8'),
      /TEST_ONLY|example\.invalid|PRIVATE|Cookie/,
    )
  writeFileSync(join(dir, 'unrelated.txt'), 'leave')
  const r = await b.purge()
  assert.equal(r.history, 1)
  assert.equal(b.jobs.size, 0)
  assert.deepEqual(readdirSync(dir).sort(), ['settings.json', 'unrelated.txt'])
})
test('only centralized output paths can write logs', () => {
  for (const file of readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts'))) {
    const code = readFileSync(join('src', file), 'utf8')
    assert.doesNotMatch(code, /console\.|\.logger\.|process\.emitWarning/)
    if (!/(logger|output|prompt)\.ts$/.test(file))
      assert.doesNotMatch(code, /process\.(stdout|stderr)\.write/)
  }
})
