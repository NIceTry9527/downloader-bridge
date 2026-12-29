import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { apply } from '../dist/dsh/index.js'
import { names } from '../dist/core/tools.js'
const root = resolve(process.argv[2])
const { version } = JSON.parse(readFileSync(join(root, 'package.json')))
assert.equal(version, '0.2.3-alpha.4')
const host = await import(
  pathToFileURL(join(root, 'node_modules/@deepseek-ai/dsh-tools/lib/index.js')).href
)
const defs = [],
  clean = []
apply({
  effect: (fn) => clean.push(fn()),
  inject: () => {},
  tools: { register: (d) => defs.push(d) },
})
try {
  for (const def of defs) {
    host.parameterSchemaSpecToJsonSchema(def.parameters)
    host.valueSchemaSpecToJsonSchema(def.output.schema)
    host.projectToolSchema(def, true)
    if (def.name === 'download_add')
      assert.deepEqual(
        host.validateArgs(def.parameters, {
          url: 'https://example.invalid/a',
          headers: { 'X-Example': 'fixture' },
          connections: 2,
        }),
        [],
      )
  }
  assert.deepEqual(
    defs.map((d) => d.name),
    names,
  )
  process.stdout.write('DSH ' + version + ' · ' + defs.length + ' real tool schemas verified\n')
} finally {
  for (const dispose of clean) dispose()
}

// Use the versioned host's own job registry and Cordis service container with a
// synthetic session sink. No model, real user settings or downloads are used.
const dsh = (mod) =>
  import(pathToFileURL(join(root, 'node_modules/@deepseek-ai', mod, 'lib/index.js')).href)
const { Context } = await dsh('cordis')
const { LocalJobRegistry } = await dsh('dsh-jobs-local')
const { Bridge } = await import('../dist/core/bridge.js')
const { watch } = await import('../dist/dsh/notifications.js')
const ctx = new Context(),
  records = []
const agent = {
  id: 'fixture-session',
  ctx,
  session: { id: 'fixture-session', append: (event, data) => records.push({ event, data }) },
}
ctx.provide('agents', new Map([[agent.id, agent]]))
const jobs = new LocalJobRegistry(ctx, LocalJobRegistry.Config({}))
const detach = jobs.attachController('fixture')
const bridge = new Bridge(undefined, false)
try {
  for (const [status, outcome] of [
    ['complete', 'completed'],
    ['failed', 'failed'],
  ]) {
    const j = bridge.jobs.create(agent.id, 'aria2', {
      url: 'https://example.invalid/file.zip?sign=PRIVATE',
    })
    const id = watch({ jobs }, bridge, { agent }, j.id)
    assert.ok(id)
    assert.equal(jobs.list('other').length, 0)
    bridge.events.emit(agent.id, { ...j.view, status })
    await jobs.wait(id, 2000, agent.id)
    assert.equal(jobs.list(agent.id).at(-1).status, outcome)
    jobs.remove(id, agent.id)
  }
  assert.equal(records.filter((x) => x.event === 'job/settled').length, 2)
  assert.doesNotMatch(JSON.stringify(records), /PRIVATE/)
  process.stdout.write('DSH job registry · two owner-scoped terminal outcomes verified\n')
} finally {
  bridge.close()
  await detach()
}
