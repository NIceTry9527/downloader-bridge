import { createInterface } from 'node:readline'
import { fail } from '../core/errors.js'
// A private inherited stdin pipe is the IPC boundary. No public pipe name or TCP listener.
export async function* requests() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false })
  try {
    for await (const line of rl) {
      if (!line.trim()) continue
      if (line.length > 128000) fail('LIMIT')
      yield line
    }
  } finally {
    rl.close()
  }
}
