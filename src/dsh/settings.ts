import { z } from 'zod'
import { registry, adapter } from '../core/registry.js'
import type { Bridge } from '../core/bridge.js'
import { resolveTarget, detectAll } from '../core/detect.js'
import { mode, name, directory, port, secret } from '../config/schema.js'
import { fail } from '../core/errors.js'
import { redact } from '../security/redact.js'
export function snapshot(b: Bridge) {
  const c = b.config.read()
  return {
    mode: c.mode,
    defaultDownloader: c.defaultDownloader,
    directory: c.directory,
    history: c.history,
    downloaders: [...registry.values()].map((a) => {
      const s = c.downloaders[a.id]
      return {
        id: a.id,
        label: a.label,
        mode: s?.mode ?? 'inherit',
        host: '127.0.0.1',
        port: s?.port,
        placeholder: a.ports[0],
        hasKey: b.config.hasKey(a.id),
      }
    }),
  }
}
const globalSettings = z.strictObject({
  mode,
  defaultDownloader: z.union([name, z.literal('first')]),
  directory,
  history: z.boolean(),
})
const row = z.strictObject({
  id: name,
  mode: z.enum(['auto', 'manual', 'inherit']),
  port: port.optional(),
  secret: secret.optional(),
  clear: z.boolean().optional(),
})
const idSchema = z.string().max(150)
export async function handle(b: Bridge, action: string, x: unknown) {
  switch (action) {
    case 'settings':
      return snapshot(b)
    case 'queue':
      return {
        items: b.queue(undefined, true),
        deletions: [...b.deletions.pending].map(([ticket, p]) => ({
          ticket,
          filename: p.filename,
        })),
      }
    case 'globals': {
      const v = globalSettings.parse(x)
      b.config.save({ ...b.config.read(false), ...v })
      return { saved: true }
    }
    case 'save': {
      const v = row.parse(x)
      return b.config.update(v.id, v.port, v.mode, v.secret, v.clear)
    }
    case 'test': {
      const v = row.parse(x)
      if (!v.port && !v.secret && !v.clear)
        return (await resolveTarget(b.config, v.id, true)).summary
      const a = adapter(v.id)
      if (v.secret && !v.port && a.applications?.some((app) => app.engines?.length)) fail('CONFIG')
      const port = v.port ?? (v.secret ? a.ports[0] : b.config.read().downloaders[v.id]?.port)
      if (!port) fail('CONFIG')
      return (
        await resolveTarget(b.config, v.id, true, {
          manual: { port, secret: v.secret, clear: v.clear },
        })
      ).summary
    }
    case 'detect':
      return { items: await detectAll(b.config) }
    case 'adopt': {
      const { id, expectedPort } = z.strictObject({ id: name, expectedPort: port }).parse(x)
      const found = await resolveTarget(b.config, id, true)
      if (
        !found.summary.connected ||
        found.summary.source === 'manual' ||
        expectedPort !== found.endpoint.port
      )
        fail('CHANGED')
      return b.config.update(
        id,
        expectedPort,
        b.config.read().downloaders[id]?.mode ?? 'inherit',
        found.endpoint.secret,
        false,
        found.summary.identity === 'verified',
      )
    }
    case 'stage':
      return b.inputs.stage(x)
    case 'approve':
      return redact(await b.approve(idSchema.parse(x)))
    case 'cancel':
      return b.cancel(idSchema.parse(x))
    case 'delete': {
      const v = z.strictObject({ ticket: idSchema, approved: z.boolean() }).parse(x)
      return redact(await b.decideDelete(v.ticket, v.approved))
    }
    case 'purge':
      return b.purge()
    default:
      fail('INVALID')
  }
}
