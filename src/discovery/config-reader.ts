import { readFile, lstat } from 'node:fs/promises'
import { port, secret } from '../config/schema.js'
import type { Endpoint } from '../core/types.js'
export function parseConnection(text: string): Endpoint | undefined {
  try {
    text = text.replace(/^\uFEFF/, '').trim()
    const x = text.startsWith('{')
      ? JSON.parse(text)
      : Object.fromEntries(
          text.split(/\r?\n/).flatMap((l) => {
            const m = /^\s*(rpc-secret|rpc-listen-port)\s*=\s*(.*?)\s*$/.exec(l)
            return m ? [[m[1], m[2]]] : []
          }),
        )
    const v = x.preferences ?? x.engine ?? x.api ?? x.API ?? x
    if (v.address !== undefined && !/^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):\d+$/.test(v.address))
      return
    const num =
      v['rpc-listen-port'] ??
      v.rpcListenPort ??
      v.rpcPort ??
      v.port ??
      /^(?:127\.0\.0\.1|localhost|0\.0\.0\.0):(\d+)$/.exec(v.address ?? '')?.[1]
    const key = v['rpc-secret'] ?? v.rpcSecret ?? v.apiToken ?? v.token
    if (num === undefined && !key) return
    if (
      num !== undefined &&
      ((typeof num !== 'string' && typeof num !== 'number') || !/^\d{1,5}$/.test(String(num)))
    )
      return
    return {
      port: num !== undefined ? port.parse(Number(num)) : 0,
      secret: key ? secret.parse(key) : undefined,
    }
  } catch {
    return
  }
}
export async function readKnown(file: string) {
  try {
    const stat = await lstat(file)
    if (!stat.isFile() || stat.size > 2_000_000) return
    return parseConnection(await readFile(file, 'utf8'))
  } catch {
    return
  }
}
