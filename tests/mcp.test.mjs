import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  LoggingMessageNotificationSchema,
  ElicitRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { aria } from './mocks/aria2.mjs'
import { bridge, url } from './mocks/common.mjs'
import { names } from '../dist/core/tools.js'
async function setup(t, forms) {
  const m = await aria(t)
  const b = bridge(t, m.port)
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/cli/index.js', 'mcp'],
    env: { DOWNLOADER_BRIDGE_HOME: b.config.root },
    stderr: 'pipe',
  })
  const c = new Client(
    { name: 'test', version: '0.1.2' },
    { capabilities: forms ? { elicitation: { form: {} } } : {} },
  )
  let debug = ''
  transport.stderr.on('data', (x) => (debug += x))
  if (forms) c.setRequestHandler(ElicitRequestSchema, forms)
  await c.connect(transport)
  t.after(async () => {
    await c.close()
    assert.doesNotMatch(debug, /TEST_ONLY/)
  })
  return {
    c,
    m,
    b,
    call: async (name, args = {}) =>
      (await c.callTool({ name, arguments: args })).structuredContent,
  }
}
test('official SDK negotiates stdio, tools and read-only pending state without forms', async (t) => {
  const { c, call, m } = await setup(t)
  assert.deepEqual(
    (await c.listTools()).tools.map((x) => x.name),
    names,
  )
  const p = await call('download_add', { url })
  assert.equal(p.status, 'pending')
  assert.equal(m.received.length, 0)
  assert.equal((await call('download_pending')).tasks.length, 1)
  assert.equal((await call('download_cancel', { id: p.id })).status, 'cancelled')
  assert.equal((await call('downloader_settings')).formAvailable, false)
})
test('MCP form enables human approval, native settings edit and wait for completion', async (t) => {
  let forms = 0
  const { call, m, b } = await setup(t, async (req) => {
    forms++
    assert.doesNotMatch(req.params.message, /TEST_ONLY/)
    const edit = req.params.requestedSchema.properties.mode
    return {
      action: 'accept',
      content: edit ? { mode: 'auto', defaultDownloader: 'aria2' } : { confirm: true },
    }
  })
  const p = await call('download_add', { url })
  assert.equal(p.status, 'waiting')
  assert.equal(m.received.length, 1)
  m.last().status = 'complete'
  assert.equal((await call('download_wait', { id: p.id })).status, 'complete')
  assert.equal((await call('downloader_settings')).saved, true)
  assert.equal(b.config.read().mode, 'auto')
  assert.equal(forms, 2)
})

test('MCP sends one redacted final result on the originating stdio transport', async (t) => {
  const { c, call, m } = await setup(t, async () => ({
    action: 'accept',
    content: { confirm: true },
  }))
  const notices = []
  c.setNotificationHandler(LoggingMessageNotificationSchema, (msg) => {
    notices.push(msg.params.data)
  })
  const p = await call('download_add', { url })
  m.last().status = 'complete'
  await call('download_wait', { id: p.id })
  await call('download_status', { id: p.id })
  assert.equal(notices.length, 1)
  assert.equal(notices[0].task.id, p.id)
  assert.equal(notices[0].task.status, 'complete')
  assert.doesNotMatch(JSON.stringify(notices), /TEST_ONLY|private/)
})
test('declining an MCP confirmation never submits or leaves a pending task', async (t) => {
  const { call, m } = await setup(t, async () => ({ action: 'decline' }))
  const p = await call('download_add', { url })
  assert.equal(p.status, 'cancelled')
  assert.deepEqual((await call('download_pending')).tasks, [])
  assert.equal(m.received.length, 0)
})
