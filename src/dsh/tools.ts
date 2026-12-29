import { descriptions, names } from '../core/tools.js'
import { jsonSchema, type Tool } from '../core/schemas.js'
import type { Bridge } from '../core/bridge.js'
import { watch } from './notifications.js'
import { card } from './presentation.js'
function parameters(name: Tool) {
  const s = jsonSchema(name)
  return Object.fromEntries(
    Object.entries(s.properties ?? {}).map(([key, spec]) => {
      const v = spec as any
      return [
        key,
        {
          type: v.type,
          ...(s.required?.includes(key) ? { required: true } : {}),
          description: key,
          ...(key === 'headers' ? { additionalProperties: true } : {}),
        },
      ]
    }),
  )
}
export function tools(ctx: any, b: Bridge) {
  return names.map((name) =>
    ctx.tools.register({
      name,
      description: descriptions[name],
      parameters: parameters(name),
      timeoutMs: 320000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args: unknown, value: object) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      presentCall: () => card(name),
      async execute(args: unknown, exec: any) {
        const owner = exec.agent?.id
        if (!owner) return { error: 'Session required.' }
        const result = await b.call(name, args, { owner, signal: exec.signal })
        if (name === 'downloader_settings') result.open = '设置 → Downloader Bridge'
        if (['download_add', 'download_retry'].includes(name) && result.id) {
          result.jobId = watch(ctx, b, exec, result.id)
          if (!result.jobId && result.status !== 'failed') result.monitor = 'download_wait'
        }
        if (result.confirmationRequired) result.open = '设置 → Downloader Bridge → 待确认'
        return result
      },
    }),
  )
}
