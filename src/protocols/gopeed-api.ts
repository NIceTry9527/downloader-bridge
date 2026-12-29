import type { Endpoint, Input, State } from '../core/types.js'
import { status } from '../core/types.js'
import { fail, translate } from '../core/errors.js'
import { localRequest, remoteId } from './local-http.js'
import { fileLabel } from '../security/redact.js'
import { httpHeaders, torrentPath, validate } from '../security/validation.js'
import { pathToFileURL } from 'node:url'
export async function api(e: Endpoint, route: string, method = 'GET', body?: unknown) {
  const res = await localRequest(
    e.port,
    '/api/v1/' + route,
    method,
    body,
    e.secret,
    route === 'info' ? 1400 : 12000,
  )
  if (
    [401, 403, 1001].includes(res?.code) ||
    (res?.code !== 0 && /unauthor|forbidden/i.test(String(res?.msg ?? '')))
  )
    fail('AUTH')
  if (res?.code !== 0) fail(res?.code === 1000 ? 'MISSING' : 'PROTOCOL')
  return res.data
}
export async function createBody(a: Input) {
  validate(a)
  const url = a.torrentPath ? pathToFileURL(await torrentPath(a.torrentPath)).href : a.url
  const header = httpHeaders(a)
  return {
    req: { url, ...(Object.keys(header).length ? { extra: { header } } : {}) },
    opts: {
      path: a.directory,
      name: a.filename,
      ...(a.connections ? { extra: { connections: a.connections } } : {}),
    },
  }
}
export function normalizeTask(t: any) {
  const st: Record<string, State> = {
    ready: 'waiting',
    wait: 'waiting',
    waiting: 'waiting',
    running: 'active',
    active: 'active',
    pause: 'paused',
    paused: 'paused',
    done: 'complete',
    complete: 'complete',
    error: 'failed',
    failed: 'failed',
    removed: 'removed',
    seeding: 'complete',
  }
  const v = status(
    remoteId(t.id),
    st[t.status] ?? 'unknown',
    fileLabel(t.meta?.opts?.name || t.name || t.meta?.res?.name),
    t.meta?.res?.size || t.size,
    t.progress?.downloaded,
    t.progress?.speed,
  )
  return v.status === 'failed'
    ? Object.assign(
        v,
        translate(t.error?.detail ?? t.error?.message ?? t.error ?? t.message ?? t.progress?.error),
      )
    : v
}
