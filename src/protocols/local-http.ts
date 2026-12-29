import { request } from 'node:http'
import { BridgeError, fail } from '../core/errors.js'
// Constant IPv4 loopback, no DNS, proxy, redirected requests or ambient cookies.
export function localRequest(
  port: number,
  path: string,
  method: string,
  payload?: unknown,
  secret?: string,
  timeout = 8000,
): Promise<any> {
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^\/(?:jsonrpc$|mdxp$|api\/v1\/)/.test(path)
  )
    fail('INVALID')
  const body = payload === undefined ? undefined : Buffer.from(JSON.stringify(payload))
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body) {
      headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = String(body.length)
    }
    if (path === '/mdxp') {
      if (!secret || method !== 'POST' || !/^[A-Za-z0-9_-]{1,1024}$/.test(secret))
        return reject(new BridgeError('AUTH'))
      if (body && body.length > 4 * 1024 * 1024) return reject(new BridgeError('REQUEST_SIZE'))
      headers.Authorization = 'Bearer ' + secret
    } else if (secret) headers['X-Api-Token'] = secret
    const req = request(
      { hostname: '127.0.0.1', family: 4, port, path, method, headers, agent: false },
      (res) => {
        const status = res.statusCode ?? 0
        // aria2 uses HTTP 400 for JSON-RPC errors, including authentication failures.
        const rpcError =
          (path === '/jsonrpc' && status === 400) ||
          (path === '/mdxp' && [400, 404, 429, 500].includes(status))
        if (status !== 200 && status !== 201 && !rpcError) {
          res.destroy()
          reject(new BridgeError([401, 403].includes(status) ? 'AUTH' : 'PROTOCOL'))
          return
        }
        const parts: Buffer[] = []
        let total = 0
        res.on('error', () => reject(new BridgeError('OFFLINE')))
        res.on('data', (data: Buffer) => {
          total += data.length
          if (total > 8 * 1024 * 1024) {
            reject(new BridgeError('PROTOCOL'))
            res.destroy()
          } else parts.push(data)
        })
        res.on('end', () => {
          try {
            const value = JSON.parse(Buffer.concat(parts).toString('utf8'))
            if (rpcError && !value?.error) reject(new BridgeError('PROTOCOL'))
            else resolve(value)
          } catch {
            reject(new BridgeError('PROTOCOL'))
          }
        })
      },
    )
    const clock = setTimeout(() => req.destroy(new BridgeError('TIMEOUT')), timeout)
    req.once('close', () => clearTimeout(clock))
    req.on('error', (e) => reject(e instanceof BridgeError ? e : new BridgeError('OFFLINE')))
    req.end(body)
  })
}
export function remoteId(x: unknown) {
  return typeof x === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(x) ? x : fail('PROTOCOL')
}
