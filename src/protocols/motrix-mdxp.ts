import { randomUUID } from 'node:crypto'
import { readFile, lstat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { EngineOwner } from '../core/adapter.js'
import { type DesktopAPI, type Endpoint, type Input, type State, status } from '../core/types.js'
import { fail, translate } from '../core/errors.js'
import { fileLabel } from '../security/redact.js'
import { httpHeaders, localPath, torrentPath, validate } from '../security/validation.js'
import { localRequest, remoteId } from './local-http.js'

// Motrix Desktop owns the endpoint file and rotates its token on startup.
// No network address, credential or path from it becomes a bridge preference.
async function json(file: string, limit: number) {
  try {
    const st = await lstat(file)
    if (st.isFile() && st.size <= limit)
      return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
  } catch {
    /* The app may be starting or shutting down. */
  }
  return fail('MOTRIX_API')
}
export async function bindDesktop(e: Endpoint, owner: EngineOwner, file?: string) {
  if (!owner.major || owner.major < 2) return
  if (!owner.parent || !file || basename(file) !== 'settings.json') fail('MOTRIX_API')
  const prefs = await json(file, 2_000_000)
  if (prefs?.engine?.rpcPort !== e.port || prefs.app?.browserBridgeEnabled === false)
    fail('MOTRIX_API')
  const ep = await json(join(dirname(file), 'bridge', 'endpoint.json'), 8192)
  if (
    !ep ||
    ep.pid !== owner.parent.pid ||
    !Number.isSafeInteger(ep.pid) ||
    ep.pid < 1 ||
    !Number.isInteger(ep.port) ||
    ep.port < 1 ||
    ep.port > 65535 ||
    ep.port === e.port ||
    !owner.parent.ports.includes(ep.port) ||
    typeof ep.localToken !== 'string' ||
    !/^[A-Za-z0-9_-]{1,1024}$/.test(ep.localToken)
  )
    fail('MOTRIX_API')
  e.desktop = {
    protocol: 'mdxp',
    port: ep.port,
    secret: ep.localToken,
    directory: typeof prefs.app?.defaultSaveDir === 'string' ? prefs.app.defaultSaveDir : undefined,
  }
}

type Method =
  | 'engine/status'
  | 'download/add'
  | 'task/list'
  | 'task/get'
  | 'task/pause'
  | 'task/resume'
  | 'task/remove'
// Motrix 2.7.2 / @motrix/mdxp 0.10.1, unary JSON-RPC. No automatic re-POST
// on transport errors. An ambiguous response may have created a real task.
async function rpc(api: DesktopAPI, method: Method, params: object = {}) {
  const id = randomUUID()
  const value = await localRequest(
    api.port,
    '/mdxp',
    'POST',
    { jsonrpc: '2.0', id, method, params },
    api.secret,
    method === 'download/add' ? 30000 : 5000,
  )
  if (value?.jsonrpc !== '2.0' || value.id !== id) fail('PROTOCOL')
  if (value.error) {
    switch (value.error.code) {
      case -32602:
        fail('INVALID')
      case -32003:
      case -32006:
        fail('AUTH')
      case -32002:
        if (method.startsWith('task/') && method !== 'task/list') fail('REMOTE_MISSING')
    }
    fail('UNAVAILABLE')
  }
  if (!value.result || typeof value.result !== 'object') fail('PROTOCOL')
  return value.result
}
const states: Record<string, State> = {
  queued: 'waiting',
  fetching_metadata: 'waiting',
  downloading: 'active',
  finalizing: 'active',
  paused: 'paused',
  seeding: 'complete',
  completed: 'complete',
  error: 'failed',
}
function normalize(t: any) {
  if (!t || typeof t.status !== 'string' || !Object.hasOwn(states, t.status)) fail('PROTOCOL')
  const v = status(
    remoteId(t.id),
    states[t.status],
    fileLabel(t.name),
    t.bytesTotal ?? 0,
    t.bytesDone,
    t.speedBps,
  )
  if (v.status === 'active' && Number.isFinite(t.etaSec) && t.etaSec >= 0)
    v.eta = Math.ceil(t.etaSec)
  if (v.progress === null && typeof t.progress === 'number' && t.progress > 0 && t.progress <= 1)
    v.progress = Math.round(t.progress * 10000) / 100
  if (v.status === 'failed') Object.assign(v, translate(t.error))
  return v
}
async function addParams(api: DesktopAPI, a: Input) {
  validate(a)
  const saveDir = localPath(a.directory || api.directory || fail('MOTRIX_DIR'))
  const common = { saveDir, idempotencyKey: randomUUID() }
  if (a.torrentPath) {
    const data = await readFile(await torrentPath(a.torrentPath))
    return { ...common, kind: 'torrent', base64: data.toString('base64'), displayName: a.filename }
  }
  if (/^magnet:\?/i.test(a.url!))
    return { ...common, kind: 'magnet', uri: 'magnet:' + a.url!.slice(7) }
  return {
    ...common,
    kind: 'url',
    uris: [a.url],
    filename: a.filename,
    connections: a.connections,
    headers: Object.entries(httpHeaders(a)).map(([name, value]) => ({ name, value })),
  }
}
export const mdxp = {
  async test(api: DesktopAPI) {
    const { state } = await rpc(api, 'engine/status')
    if (state !== 'ready') fail('OFFLINE')
    return true
  },
  async add(api: DesktopAPI, a: Input) {
    const task = await rpc(api, 'download/add', await addParams(api, a))
    return remoteId(task.id)
  },
  async list(api: DesktopAPI) {
    const { tasks } = await rpc(api, 'task/list', { limit: 1000, offset: 0 })
    if (!Array.isArray(tasks)) fail('PROTOCOL')
    return tasks.map(normalize)
  },
  async status(api: DesktopAPI, id: string) {
    const { task } = await rpc(api, 'task/get', { taskId: remoteId(id) })
    if (task === null) fail('REMOTE_MISSING')
    if (task?.id !== id) fail('PROTOCOL')
    return normalize(task)
  },
  async control(api: DesktopAPI, id: string, method: 'task/pause' | 'task/resume' | 'task/remove') {
    const result = await rpc(api, method, {
      taskId: remoteId(id),
      ...(method === 'task/remove' ? { deleteFiles: false } : {}),
    })
    if (result.ok !== true) fail('PROTOCOL')
  },
}
