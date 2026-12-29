import test from 'node:test'
import assert from 'node:assert/strict'
import { aria } from './mocks/aria2.mjs'
import { url, owner, bridge } from './mocks/common.mjs'
import { Config } from '../dist/config/store.js'
test('default manual, no submission before confirmation, no self-approval, no replay', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port)
  const p = await b.call('download_add', { url }, owner)
  assert.equal(p.status, 'pending')
  assert.ok(!JSON.stringify(p).includes('TEST_ONLY'))
  assert.equal(m.received.length, 0)
  assert.equal(b.queue('another').length, 0)
  assert.equal((await b.call('download_add', { url, confirmed: true }, owner)).code, 'INVALID')
  await assert.rejects(b.approve(p.id, 'another'))
  await Promise.allSettled([b.approve(p.id), b.approve(p.id)])
  assert.equal(m.received.length, 1)
  const j = await b.call('download_add', { url }, owner)
  b.cancel(j.id, owner.owner)
  assert.equal(b.queue().length, 0)
  b.close()
  assert.equal(b.jobs.size, 0)
})
test('hot switch and adapter override, notification ownership, release on success', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port)
  const c = new Config(b.config.root)
  c.set('mode', 'auto')
  const events = []
  b.events.on((o, v) => events.push([o, v]))
  const a = await b.call('download_add', { url }, owner)
  assert.equal(a.status, 'waiting')
  m.last().status = 'complete'
  await b.status(a.id, owner.owner)
  await b.status(a.id, owner.owner)
  assert.equal(events.length, 1)
  assert.equal(events[0][0], owner.owner)
  assert.equal(b.jobs.get(a.id).input, undefined)
  c.set('downloaders.aria2.mode', 'manual')
  assert.equal((await b.call('download_add', { url }, owner)).status, 'pending')
  assert.equal(m.received.length, 1)
})
