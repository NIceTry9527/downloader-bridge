import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { type Input, type Endpoint, type State, status } from '../core/types.js'
import type { Adapter, Application } from '../core/adapter.js'
import { fail, translate } from '../core/errors.js'
import { localRequest, remoteId } from './local-http.js'
import { validate, torrentPath, httpHeaders } from '../security/validation.js'
import { fileLabel } from '../security/redact.js'
export function rpcBody(method: string, params: unknown[], secret?: string) {
  return {
    jsonrpc: '2.0',
    id: randomUUID(),
    method: 'aria2.' + method,
    params: secret ? ['token:' + secret, ...params] : params,
  }
}
async function rpc(e: Endpoint, method: string, ...params: unknown[]) {
  const req = rpcBody(method, params, e.secret)
  const res = await localRequest(
    e.port,
    '/jsonrpc',
    'POST',
    req,
    undefined,
    method === 'getVersion' ? 5000 : 8000,
  )
  if (res?.jsonrpc !== '2.0' || res.id !== req.id) fail('PROTOCOL')
  if (res.error) {
    if (/authorized|authentication|secret/i.test(res.error.message)) fail('AUTH')
    if (
      ['tellStatus', 'pause', 'unpause', 'remove', 'removeDownloadResult'].includes(method) &&
      /\bgid\b.*\bnot found\b/i.test(res.error.message)
    )
      fail('REMOTE_MISSING')
    fail('UNAVAILABLE')
  }
  if (!('result' in res)) fail('PROTOCOL')
  return res.result
}
export function options(a: Input) {
  const o: Record<string, string | string[]> = {}
  if (a.directory) o.dir = a.directory
  if (a.filename) o.out = a.filename
  if (a.connections) {
    o.split = String(a.connections)
    o['max-connection-per-server'] = String(a.connections)
  }
  const h = httpHeaders(a)
  for (const k of ['user-agent', 'referer'])
    if (h[k]) {
      o[k] = h[k]
      delete h[k]
    }
  if (Object.keys(h).length) o.header = Object.entries(h).map(([k, v]) => k + ': ' + v)
  return o
}
const fields = [
  'gid',
  'status',
  'files',
  'totalLength',
  'completedLength',
  'downloadSpeed',
  'errorCode',
  'errorMessage',
  'followedBy',
  'bittorrent',
  'seeder',
]
function normalize(x: any) {
  const st: Record<string, State> = {
    active: 'active',
    complete: 'complete',
    waiting: 'waiting',
    paused: 'paused',
    removed: 'removed',
    error: 'failed',
  }
  const v = status(
    remoteId(x.gid),
    x.seeder === 'true' ? 'complete' : (st[x.status] ?? 'unknown'),
    fileLabel(x.bittorrent?.info?.name || x.files?.[0]?.path),
    x.totalLength,
    x.completedLength,
    x.downloadSpeed,
  )
  return v.status === 'failed'
    ? Object.assign(v, translate(x.errorMessage, String(x.errorCode)))
    : v
}
export function ariaAdapter(
  id: string,
  label: string,
  ports: number[],
  locations: string[],
  applications: Application[] = [],
  validateVersion?: (version: string, e: Endpoint) => void,
): Adapter {
  const test = async (e: Endpoint) => {
    const response = await rpc(e, 'getVersion')
    if (typeof response?.version !== 'string' || !Array.isArray(response.enabledFeatures))
      return false
    validateVersion?.(response.version, e)
    return true
  }
  return {
    id,
    label,
    ports,
    locations,
    applications,
    capabilities: [
      'http',
      'https',
      'magnet',
      'torrent',
      'headers',
      'connections',
      'pause',
      'resume',
      'remove',
    ],
    detect: test,
    testConnection: test,
    async add(e, a) {
      validate(a)
      if (a.torrentPath) {
        const file = await readFile(await torrentPath(a.torrentPath))
        return remoteId(await rpc(e, 'addTorrent', file.toString('base64'), [], options(a)))
      }
      return remoteId(await rpc(e, 'addUri', [a.url], options(a)))
    },
    async list(e) {
      const sets = await Promise.all([
        rpc(e, 'tellActive', fields),
        rpc(e, 'tellWaiting', 0, 1000, fields),
        rpc(e, 'tellStopped', -1, 1000, fields),
      ])
      return sets
        .flat()
        .filter((x) => !x.followedBy?.length)
        .map(normalize)
    },
    async status(e, id) {
      let x = await rpc(e, 'tellStatus', remoteId(id), fields)
      // Magnet metadata may be replaced by the real BitTorrent job.
      if (x.followedBy?.[0]) x = await rpc(e, 'tellStatus', remoteId(x.followedBy[0]), fields)
      return normalize(x)
    },
    async pause(e, id) {
      await rpc(e, 'pause', remoteId(id))
    },
    async resume(e, id) {
      await rpc(e, 'unpause', remoteId(id))
    },
    async remove(e, id, files) {
      if (files) fail('UNAVAILABLE')
      const x = await this.status(e, id)
      await rpc(
        e,
        ['complete', 'failed', 'removed'].includes(x.status) ? 'removeDownloadResult' : 'remove',
        x.id,
      )
    },
  }
}
