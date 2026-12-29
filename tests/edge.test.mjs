import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { owner, bridge, url, sandbox } from './mocks/common.mjs'
import { aria } from './mocks/aria2.mjs'
import { resolveTarget } from '../dist/core/detect.js'
import { handle } from '../dist/dsh/settings.js'
import { normalizeTask } from '../dist/protocols/gopeed-api.js'
import { preview, knownSize, torrentBytes } from '../dist/core/preview.js'
import { redact, fileLabel } from '../dist/security/redact.js'
import { validate } from '../dist/security/validation.js'

test('credential never follows an environment override, new port or clear', async (t) => {
  const a = await aria(t),
    b = await aria(t),
    c = bridge(t, a.port).config
  const old = process.env.DB_ARIA2_PORT
  t.after(() => {
    if (old === undefined) delete process.env.DB_ARIA2_PORT
    else process.env.DB_ARIA2_PORT = old
  })
  c.vault.memory.set('rpc-aria2-' + a.port, 'SYNTHETIC')
  assert.equal((await resolveTarget(c, 'aria2')).endpoint.secret, 'SYNTHETIC')
  process.env.DB_ARIA2_PORT = String(b.port)
  await resolveTarget(c, 'aria2', true)
  assert.deepEqual(b.calls[0].body.params, [])
  delete process.env.DB_ARIA2_PORT
  await c.update('aria2', b.port, 'manual')
  assert.equal(c.vault.memory.get('rpc-aria2-' + a.port), undefined)
  assert.equal((await resolveTarget(c, 'aria2')).endpoint.secret, undefined)
})
test('vault unavailable gives explicit warning and never stores fallback secret', async (t) => {
  const a = await aria(t),
    b = bridge(t, a.port),
    c = b.config
  c.vault.put = async (ref, key) => {
    c.vault.memory.set(ref, key)
  }
  const r = await c.update('aria2', a.port, 'inherit', 'SYNTHETIC')
  assert.ok(r.warning)
  assert.ok(c.hasKey('aria2'))
  assert.doesNotMatch(readFileSync(c.path, 'utf8'), /credentialRef|SYNTHETIC/)
  await c.update('aria2', a.port, 'inherit', undefined, true)
  assert.equal(c.hasKey('aria2'), false)
})
test('manual approval checks the previewed endpoint again after configuration changes', async (t) => {
  const a = await aria(t),
    other = await aria(t),
    b = bridge(t, a.port)
  const p = await b.call('download_add', { url }, owner)
  await b.config.update('aria2', other.port, 'inherit')
  assert.equal((await b.approve(p.id, owner.owner)).code, 'CHANGED')
  assert.equal(a.received.length + other.received.length, 0)
})
test('DSH approval view masks link path, query, fragment and headers, and preserves destination', async (t) => {
  const a = await aria(t),
    b = bridge(t, a.port),
    directory = sandbox(t)
  const source = 'https://example.invalid/PRIVATE_DIR/f.bin?sign=TEST_ONLY#PRIVATE_FRAGMENT'
  const q = await b.call(
    'download_add',
    { url: source, directory, headers: { Cookie: 'PRIVATE_COOKIE' } },
    owner,
  )
  assert.equal(q.sourcePreview, undefined)
  assert.equal(q.saveTo, '[local directory]')
  const {
    items: [item],
  } = await handle(b, 'queue')
  assert.equal(item.sourcePreview, 'https://example.invalid/…/f.bin?…')
  assert.equal(item.saveTo, directory)
  assert.doesNotMatch(JSON.stringify(item), /PRIVATE_|TEST_ONLY/)
  assert.equal(a.received.length, 0)
})
test('size hints are local only, bounded for malformed torrent data and optional on magnets', async (t) => {
  const uri = 'magnet:?xt=urn:btih:' + 'a'.repeat(40) + '&xl=125&dn=archive.zip'
  assert.equal(await knownSize({ url: uri }), 125)
  assert.equal(preview({ url: uri }), 'magnet · archive.zip')
  assert.equal(await knownSize({ url }), 0)
  const a = await aria(t),
    b = bridge(t, a.port),
    file = join(sandbox(t), 'test.torrent')
  writeFileSync(file, 'd4:infod6:lengthi42eee')
  assert.equal((await b.call('download_add', { torrentPath: file }, owner)).size, 42)
  assert.equal(torrentBytes(Buffer.from('d4:infod5:filesld6:lengthi42eed6:lengthi9eeeee')), 51)
  for (const bad of ['d4:info', 'l'.repeat(100), 'd4:infod6:lengthi-2eee', '200:ab'])
    assert.equal(torrentBytes(Buffer.from(bad)), 0)
  assert.equal(a.received.length, 0)
})
test('Gopeed structured TaskError uses detail for 403 without echoing server data', () => {
  const v = normalizeTask({
    id: 'unit',
    status: 'error',
    error: { code: 'unknown', detail: '403 ' + url },
  })
  assert.equal(v.code, '403')
  assert.doesNotMatch(JSON.stringify(v), /TEST_ONLY/)
})
test('unexpected input, nested secrets and personal paths cannot become debug text', () => {
  const safe = redact({
    headers: { cookie: 'SYNTHETIC' },
    credentials: 'SYNTHETIC',
    items: [
      '/opt/SYNTHETIC/f.zip',
      'https://example.invalid/SYNTHETIC/f.zip?x=SYNTHETIC',
      'user=SYNTHETIC',
      'api-key: SYNTHETIC',
      'https://example.invalid/%2FSYNTHETIC',
    ],
  })
  assert.doesNotMatch(JSON.stringify(safe), /SYNTHETIC/)
  assert.equal(fileLabel('a'.repeat(64)), 'download')
  assert.throws(() => validate({ url, headers: { Referer: 'file:///private' } }))
})
