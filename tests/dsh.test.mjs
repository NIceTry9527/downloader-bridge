import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { apply } from '../dist/dsh/index.js'
import { route } from '../dist/dsh/routes.js'
import { watch } from '../dist/dsh/notifications.js'
import { bridge, owner, url } from './mocks/common.mjs'
import { aria } from './mocks/aria2.mjs'
import { names } from '../dist/core/tools.js'
test('client contributes native settings and plugin page using the same component', () => {
  const slots = {}
  let module
  const window = {
    __ModuleLoader__: {
      load(x) {
        module = x
      },
    },
  }
  vm.runInNewContext(readFileSync('client.js', 'utf8'), { window })
  assert.equal(module.id, 'downloader-bridge')
  module
    .factory(() => ({}))
    .apply({
      slots: {
        inject: (_s, cb) => cb(),
        register: (s, f) => {
          slots[s.name] = f
        },
      },
    })
  assert.equal(typeof slots['settings.section'], 'function')
  assert.equal(slots['settings.section'], slots['plugins.bundle.config'])
})
test('host registers shared toolset and owner-only DSH connection', () => {
  const defs = [],
    cleanup = []
  let endpoint
  const ctx = {
    tools: {
      register: (d) => {
        defs.push(d)
        return () => {}
      },
    },
    effect: (fn) => cleanup.push(fn()),
    inject: (s, cb) =>
      cb({
        connection: {
          fetch: {
            register: (r) => {
              endpoint = r
            },
          },
        },
      }),
  }
  apply(ctx)
  assert.deepEqual(
    defs.map((d) => d.name),
    names,
  )
  assert.equal(endpoint.path, '/api/downloader-bridge.settings')
  assert.equal(endpoint.requestBody, 'buffered')
  assert.equal(defs.find((d) => d.name === 'download_add').parameters.headers.type, 'object')
  cleanup.forEach((f) => f())
})
test('settings require POST custom header, no secret readback, testing creates no tasks', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port)
  const api = route(b)
  const post = (action, data, extra = {}) =>
    api.fetch(
      new Request('http://127.0.0.1' + api.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...extra },
        body: JSON.stringify({ action, data }),
      }),
    )
  assert.equal((await post('settings')).status, 403)
  const headers = { 'X-Downloader-Bridge': 'settings' }
  const r = await post(
    'test',
    { id: 'aria2', mode: 'inherit', secret: 'FAKE', port: m.port },
    headers,
  )
  assert.equal(r.status, 200)
  assert.equal((await r.json()).result.connected, true)
  assert.equal(m.received.length, 0)
  const cfg = await post('settings', {}, headers)
  assert.equal(cfg.headers.get('cache-control'), 'no-store')
  assert.doesNotMatch(await cfg.text(), /FAKE/)
})
test('DSH background job settles only for originating session', async (t) => {
  const m = await aria(t),
    b = bridge(t, m.port, 'aria2', 'auto')
  const { id } = await b.call('download_add', { url }, owner)
  let spec, hooks
  const result = watch(
    {
      jobs: {
        start: (v) => {
          spec = v
          hooks = v.run()
          return 'job-id'
        },
      },
    },
    b,
    { agent: { id: owner.owner } },
    id,
  )
  assert.equal(result, 'job-id')
  assert.equal(spec.owner, owner.owner)
  b.events.emit('wrong', { id, status: 'failed' })
  m.last().status = 'complete'
  await b.status(id, owner.owner)
  const done = await hooks.done
  assert.equal(done.status, 'completed')
  assert.doesNotMatch(done.detail, /TEST_ONLY/)
})
