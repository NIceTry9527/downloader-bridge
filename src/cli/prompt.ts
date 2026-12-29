import { createInterface } from 'node:readline/promises'
import { fail } from '../core/errors.js'
export async function confirm(text: string) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return false
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  try {
    return (await rl.question(text + ' [y/N] ')).trim().toLowerCase() === 'y'
  } finally {
    rl.close()
  }
}
export async function hidden(label = 'RPC key (hidden) > ') {
  const input = process.stdin
  if (!input.isTTY) return (await stdin()).trim()
  process.stderr.write(label)
  input.setRawMode(true)
  input.resume()
  return new Promise<string>((resolve, reject) => {
    let value = ''
    const done = (cancel = false) => {
      input.off('data', read)
      input.setRawMode(false)
      input.pause()
      process.stderr.write('\n')
      if (cancel) reject(new Error())
      else resolve(value)
    }
    function read(b: Buffer) {
      for (const ch of b.toString()) {
        if (ch === '\x03') return done(true)
        if (ch === '\r' || ch === '\n') return done()
        if (ch === '\b' || ch === '\x7f') value = value.slice(0, -1)
        else value += ch
        if (value.length > 128000) return done(true)
      }
    }
    input.on('data', read)
  })
}
export async function stdin() {
  let s = ''
  process.stdin.setEncoding('utf8')
  for await (const x of process.stdin) {
    s += x
    if (s.length > 128000) fail('LIMIT')
  }
  return s
}
