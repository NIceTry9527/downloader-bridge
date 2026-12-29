import type { Bridge } from '../core/bridge.js'
import { adapter } from '../core/registry.js'
import { resolveTarget } from '../core/detect.js'
import { fail } from '../core/errors.js'
import { hidden, confirm } from './prompt.js'
export async function settings(bridge: Bridge, args: string[]) {
  const [action, key, value] = args
  const c = bridge.config
  if (action === 'get' || !action) {
    const s = c.read()
    return {
      mode: s.mode,
      history: s.history,
      defaultDownloader: s.defaultDownloader,
      hasDirectory: !!s.directory,
      downloaders: Object.fromEntries(
        Object.entries(s.downloaders).map(([id, r]) => [
          id,
          { port: r.port, mode: r.mode, hasKey: c.hasKey(id) },
        ]),
      ),
    }
  }
  if (action === 'set') {
    if (value === undefined || args.length !== 3) fail('CONFIG')
    if (key.endsWith('.port')) {
      const [, id] = /^downloaders\.([a-z0-9-]+)\.port$/.exec(key) ?? []
      adapter(id)
      return c.update(
        id,
        value === 'auto' ? undefined : Number(value),
        c.read(false).downloaders[id]?.mode ?? 'inherit',
      )
    }
    if (key === 'history' && !['true', 'false'].includes(value)) fail('CONFIG')
    c.set(key, key === 'history' ? value === 'true' : value)
    return { saved: true }
  }
  adapter(key)
  const s = c.read(false).downloaders[key]
  if (action === 'secret' && args.length === 2)
    return c.update(key, s?.port, s?.mode ?? 'inherit', await hidden())
  if (action === 'clear-secret')
    return c.update(key, s?.port, s?.mode ?? 'inherit', undefined, true)
  if (action === 'adopt') {
    const f = await resolveTarget(c, key, true)
    if (!f.summary.connected || f.summary.source === 'manual') fail(f.summary.code ?? 'UNVERIFIED')
    if (!(await confirm('Save ' + key + ' 127.0.0.1:' + f.summary.port + ' in preferences?')))
      fail('DENIED')
    return c.update(
      key,
      f.endpoint.port,
      s?.mode ?? 'inherit',
      f.endpoint.secret,
      false,
      f.summary.identity === 'verified',
    )
  }
  return fail('CONFIG')
}
