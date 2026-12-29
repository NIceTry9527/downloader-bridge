import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { randomUUID } from 'node:crypto'
import { Bridge } from '../core/bridge.js'
import { register } from './register.js'
export async function serve() {
  const b = new Bridge()
  const server = new Server(
    { name: 'downloader-bridge', version: '0.1.2' },
    { capabilities: { tools: {}, logging: {} } },
  )
  const owner = randomUUID()
  register(server, b, owner)
  // Each stdio transport has exactly one owner. Send terminal results only.
  const off = b.events.on((session, task) => {
    if (session !== owner || !['complete', 'failed'].includes(task.status)) return
    void server
      .sendLoggingMessage({
        level: task.status === 'failed' ? 'error' : 'notice',
        logger: 'downloader-bridge',
        data: { event: 'settled', task },
      })
      .catch(() => {})
  })
  server.onclose = () => {
    off()
    b.close()
  }
  process.stdin.once('end', () => {
    b.close()
    void server.close()
  })
  process.once('SIGINT', () => {
    b.close()
    void server.close()
  })
  await server.connect(new StdioServerTransport())
}
