import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Config } from '../../dist/config/store.js'
import { Bridge } from '../../dist/core/bridge.js'
export function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'db-tests-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
export async function serve(t, reply) {
  const calls = []
  const server = createServer(async (r, s) => {
    let body = ''
    for await (const x of r) body += x
    const parsed = body ? JSON.parse(body) : null
    const call = { url: r.url, method: r.method, body: parsed, headers: r.headers }
    calls.push(call)
    const response = await reply(call, s)
    if (!s.writableEnded) {
      s.setHeader('content-type', 'application/json')
      s.end(JSON.stringify(response))
    }
  })
  await new Promise((res, rej) => server.once('error', rej).listen(0, '127.0.0.1', res))
  t.after(() => server.close())
  return { port: server.address().port, calls }
}
export function bridge(t, port, id = 'aria2', mode = 'manual') {
  const c = new Config(sandbox(t))
  c.save({ mode, defaultDownloader: id, downloaders: { [id]: { port } } })
  const b = new Bridge(c, false)
  t.after(() => b.close())
  return b
}
export const owner = { owner: 'session-a' }
export const url = 'https://example.invalid/f.bin?sign=TEST_ONLY&expires=123'
