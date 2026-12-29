import test from 'node:test'
import assert from 'node:assert/strict'
import { aria } from './mocks/aria2.mjs'
import { url, owner, bridge } from './mocks/common.mjs'
import { translate } from '../dist/core/errors.js'
test('translate source failures without copying response details', () => {
  assert.match(translate('403 secret').error, /UA/)
  assert.equal(translate('429').code, '429')
  assert.equal(translate('', '9').code, 'DISK')
  assert.equal(translate('opaque').code, 'FAILED')
})
test('no more than two retries and one final notification, manual resend retains original link', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port, 'aria2', 'auto')
  const events = []
  b.events.on((o, s) => events.push(s))
  const { id } = await b.call('download_add', { url }, owner)
  for (let i = 0; i < 3; i++) {
    Object.assign(m.last(), { status: 'error', errorMessage: '403 ' + url })
    await b.status(id, owner.owner)
  }
  assert.equal(m.received.length, 3)
  assert.equal(events.length, 1)
  assert.equal(events[0].code, '403')
  assert.ok(!JSON.stringify(events).includes('TEST_ONLY'))
  assert.ok(m.received[1].params[1]['user-agent'])
  assert.ok(m.received[2].params[1].header)
  const re = await b.call('download_retry', { id, userAgent: 'alt' }, owner)
  assert.equal(re.status, 'waiting')
  assert.deepEqual(m.received[3].params[0], [url])
  assert.equal(m.received[3].params[1]['user-agent'], 'alt')
  assert.equal(b.jobs.get(id).input, undefined)
})
test('no automatic retry on 401, expiration destroys context', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port, 'aria2', 'auto')
  const { id } = await b.call('download_add', { url }, owner)
  Object.assign(m.last(), { status: 'error', errorMessage: 'HTTP 401' })
  await b.status(id, owner.owner)
  assert.equal(m.received.length, 1)
  b.jobs.get(id).expires = 1
  b.sweep()
  assert.equal(b.jobs.size, 0)
})
