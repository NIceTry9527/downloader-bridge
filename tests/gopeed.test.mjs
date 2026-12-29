import test from 'node:test'
import assert from 'node:assert/strict'
import { go } from './mocks/gopeed.mjs'
import { bridge, url, owner } from './mocks/common.mjs'
import { adapter } from '../dist/core/registry.js'
test('Gopeed token, req.extra.header, options and control verbs', async (t) => {
  const m = await go(t),
    a = adapter('gopeed'),
    e = { port: m.port, secret: 'TEST' }
  assert.ok(await a.detect(e))
  const id = await a.add(e, {
    url,
    connections: 3,
    userAgent: 'UA',
    headers: { 'X-Test': 'sample' },
  })
  assert.equal(m.calls[1].headers['x-api-token'], 'TEST')
  assert.deepEqual(m.calls[1].body, {
    req: { url, extra: { header: { 'user-agent': 'UA', 'x-test': 'sample' } } },
    opts: { extra: { connections: 3 } },
  })
  assert.equal((await a.list(e))[0].eta, 7)
  await a.pause(e, id)
  assert.equal((await a.status(e, id)).status, 'paused')
  await a.resume(e, id)
  await a.remove(e, id)
  assert.match(m.calls.at(-1).url, /force=false/)
})
test('deleting files requires a separate expiring decision', async (t) => {
  const m = await go(t)
  const b = bridge(t, m.port, 'gopeed', 'auto')
  const j = await b.call('download_add', { url }, owner)
  const pending = await b.call('download_remove', { id: j.id, deleteFiles: true }, owner)
  assert.equal(pending.confirmationRequired, true)
  assert.ok(!m.calls.some((c) => c.method === 'DELETE'))
  await b.decideDelete(pending.ticket, true)
  assert.match(m.calls.at(-1).url, /force=true/)
  await assert.rejects(b.decideDelete(pending.ticket, true))
})
