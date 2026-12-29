import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aria } from './mocks/aria2.mjs'
import { url, sandbox } from './mocks/common.mjs'
import { adapter } from '../dist/core/registry.js'
import { rpcBody } from '../dist/protocols/aria2-rpc.js'
test('JSON-RPC authentication occupies exactly the first position', () => {
  const req = rpcBody('tellStatus', ['gid'], 'SAMPLE')
  assert.equal(req.jsonrpc, '2.0')
  assert.equal(req.method, 'aria2.tellStatus')
  assert.deepEqual(req.params, ['token:SAMPLE', 'gid'])
  assert.deepEqual(rpcBody('getVersion', []).params, [])
})
for (const id of ['aria2', 'rayburst', 'motrix'])
  test(id + ' constructs options, lists and controls tasks', async (t) => {
    const m = await aria(t),
      a = adapter(id),
      e = { port: m.port, secret: 'FAKE' }
    assert.ok(await a.detect(e))
    assert.equal(m.received.length, 0)
    const rid = await a.add(e, {
      url,
      filename: 'f.bin',
      userAgent: 'Agent',
      referer: 'https://example.invalid/',
      connections: 4,
      headers: { 'X-Example': 'x' },
    })
    const p = m.received[0].params
    assert.deepEqual(p, [
      'token:FAKE',
      [url],
      {
        out: 'f.bin',
        'user-agent': 'Agent',
        referer: 'https://example.invalid/',
        split: '4',
        'max-connection-per-server': '4',
        header: ['x-example: x'],
      },
    ])
    const [item] = await a.list(e)
    assert.equal(item.progress, 50)
    assert.equal(item.eta, 8)
    assert.equal(item.filename, 'f.bin')
    assert.ok(!JSON.stringify(item).includes('private'))
    await a.pause(e, rid)
    assert.equal((await a.status(e, rid)).status, 'paused')
    await a.resume(e, rid)
    await assert.rejects(a.remove(e, rid, true))
    await a.remove(e, rid)
    assert.equal(m.tasks.size, 0)
    const path = join(sandbox(t), 'fixture.torrent')
    writeFileSync(path, 'de')
    await a.add(e, { torrentPath: path })
    assert.equal(m.received[1].method, 'aria2.addTorrent')
    assert.equal(m.received[1].params[1], Buffer.from('de').toString('base64'))
  })
