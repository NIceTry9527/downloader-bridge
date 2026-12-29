import { readFile } from 'node:fs/promises'
import { fileLabel } from '../security/redact.js'
import type { Input } from './types.js'

// Decode only the length fields of a bounded local torrent. Never query a source
// server before approval. Malformed and unsupported metadata mean “unknown”.
export function torrentBytes(data: Buffer): number {
  let i = 0,
    entries = 0,
    total = 0
  const invalid = (): never => {
    throw new Error('metadata')
  }
  function number(end: number) {
    const from = i
    while (i < data.length && data[i] !== end && i - from < 18) i++
    if (i === from || data[i] !== end) invalid()
    const s = data.toString('latin1', from, i++)
    if (!/^-?\d+$/.test(s) || !Number.isSafeInteger(Number(s))) invalid()
    return Number(s)
  }
  function bytes() {
    const n = number(58)
    if (n < 0 || i + n > data.length) invalid()
    i += n
    return n <= 12 ? data.toString('latin1', i - n, i) : ''
  }
  function walk(path: string, depth: number) {
    if (depth > 40 || ++entries > 150000 || i >= data.length) invalid()
    const c = data[i]
    if (c === 105) {
      i++
      const n = number(101)
      if (path === '/info/length' || path === '/info/files/*/length') {
        if (n < 0 || !Number.isSafeInteger(total + n)) invalid()
        total += n
      }
    } else if (c === 100 || c === 108) {
      i++
      while (data[i] !== 101) {
        const key = c === 100 ? bytes() : '*'
        walk(path + '/' + key, depth + 1)
      }
      i++
    } else bytes()
  }
  try {
    walk('', 0)
    return i === data.length ? total : 0
  } catch {
    return 0
  }
}
export async function knownSize(input: Input) {
  if (input.torrentPath) {
    try {
      return torrentBytes(await readFile(input.torrentPath))
    } catch {
      return 0
    }
  }
  if (input.url?.toLowerCase().startsWith('magnet:')) {
    const n = Number(new URL(input.url).searchParams.get('xl'))
    if (Number.isSafeInteger(n) && n > 0) return n
  }
  return 0
}
// Intended for the approving human. Never send query values, raw paths or hashes.
export function preview(input: Input) {
  if (input.torrentPath) return 'torrent · ' + fileLabel(input.torrentPath)
  const u = new URL(input.url!)
  if (u.protocol === 'magnet:') return 'magnet · ' + fileLabel(u.searchParams.get('dn'))
  return u.origin + '/…/' + fileLabel(u.pathname) + (u.search ? '?…' : '')
}
