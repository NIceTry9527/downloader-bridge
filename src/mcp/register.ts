import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { Server } from '@modelcontextprotocol/sdk/server/index.js'
import type { Bridge } from '../core/bridge.js'
import { descriptions, names } from '../core/tools.js'
import { jsonSchema, type Tool } from '../core/schemas.js'
import { fail, problem } from '../core/errors.js'
import { redact } from '../security/redact.js'
import { registry } from '../core/registry.js'
import { preview } from '../core/preview.js'
import { progress } from './notifications.js'
function forms(server: Server) {
  const f = server.getClientCapabilities()?.elicitation
  return !!f && ('form' in f || !Object.keys(f).length)
}
async function decision(server: Server, message: string, signal: AbortSignal) {
  const response = await server.elicitInput(
    {
      mode: 'form',
      message,
      requestedSchema: {
        type: 'object',
        properties: { confirm: { type: 'boolean', title: '确认 / Confirm', default: false } },
        required: ['confirm'],
      },
    },
    { signal, timeout: 180000 },
  )
  return response.action === 'accept' && response.content?.confirm === true
}
async function prefs(server: Server, b: Bridge, signal: AbortSignal) {
  const settings = b.config.read(false)
  const properties: any = {
    mode: {
      type: 'string',
      title: 'Mode · 工作模式',
      enum: ['manual', 'auto'],
      default: settings.mode,
    },
    defaultDownloader: {
      type: 'string',
      title: 'Default downloader · 默认下载器',
      enum: ['first', ...registry.keys()],
      default: settings.defaultDownloader,
    },
    directory: {
      type: 'string',
      title: 'Default directory · 保存目录',
      default: settings.directory,
    },
    history: {
      type: 'boolean',
      title: 'Minimal history · 最小化历史记录',
      default: settings.history,
    },
  }
  for (const a of registry.values()) {
    const row = settings.downloaders[a.id]
    properties[a.id + 'Port'] = {
      type: 'integer',
      title: a.label + ' · 127.0.0.1 (0 = auto)',
      minimum: 0,
      maximum: 65535,
      default: row?.port ?? 0,
    }
    properties[a.id + 'Mode'] = {
      type: 'string',
      title: a.label + ' · Mode',
      enum: ['inherit', 'manual', 'auto'],
      default: row?.mode ?? 'inherit',
    }
  }
  const response = await server.elicitInput(
    {
      mode: 'form',
      message: 'Downloader Bridge · 本机设置。密钥请通过系统凭据管理器或本机安全输入设置。',
      requestedSchema: { type: 'object', properties, required: ['mode', 'defaultDownloader'] },
    },
    { signal, timeout: 180000 },
  )
  if (response.action !== 'accept' || !response.content) return false
  const v = response.content
  const draft: any = b.config.read(false)
  if (JSON.stringify(draft) !== JSON.stringify(settings)) fail('CHANGED')
  for (const k of ['mode', 'defaultDownloader', 'directory', 'history']) if (k in v) draft[k] = v[k]
  for (const id of registry.keys()) {
    const row = (draft.downloaders[id] ??= {})
    const port = v[id + 'Port']
    if (port !== undefined) {
      if (b.config.hasKey(id) && row.port !== (port || undefined)) fail('CONFIG')
      if (row.port !== (port || undefined)) delete row.requireOwner
      row.port = port || undefined
    }
    if (v[id + 'Mode']) row.mode = v[id + 'Mode']
  }
  b.config.save(draft)
  return true
}
export function register(server: Server, b: Bridge, owner: string) {
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: names.map((name) => ({
      name,
      description: descriptions[name],
      inputSchema: jsonSchema(name) as any,
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async (req, extra) => {
    const key = req.params.name as Tool
    const signal = extra.signal
    const ctx = { owner, signal, progress: progress(server, req.params._meta?.progressToken) }
    let result: any
    try {
      if (!names.includes(key)) fail('INVALID')
      result = await b.call(key, req.params.arguments ?? {}, ctx)
      if (!result.error && key === 'downloader_settings') {
        if (forms(server)) {
          const saved = await prefs(server, b, signal)
          result = { ...(await b.call(key, {}, ctx)), saved }
        } else result.formAvailable = false
      }
      if (result.confirmationRequired && forms(server)) {
        if (result.ticket) {
          const ok = await decision(
            server,
            '永久删除下载文件和任务 / Delete files and task? ' + result.filename,
            signal,
          )
          result = await b.decideDelete(result.ticket, ok)
        } else {
          const j = b.jobs.owned(result.id, owner)
          const msg = [
            '确认下载 / Confirm download',
            preview(j.input!),
            result.filename,
            result.target + ' · 127.0.0.1:' + result.port,
            j.input?.directory ?? '下载器默认目录',
            result.size ? result.size + ' B' : '大小未知',
          ].join('\n')
          const ok = await decision(server, msg, signal)
          result = ok ? await b.approve(j.id, owner) : b.cancel(j.id, owner)
        }
      } else if (result.confirmationRequired)
        result.instructions =
          'This host has no form support. Use the interactive CLI or a form-capable client. No task has been sent.'
    } catch (e) {
      if (
        result?.confirmationRequired &&
        result.id &&
        b.jobs.get(result.id)?.view.status === 'pending'
      )
        b.cancel(result.id, owner)
      result = problem(e)
    }
    const safe = redact(result)
    return {
      isError: !!safe.error,
      content: [{ type: 'text' as const, text: JSON.stringify(safe) }],
      structuredContent: safe,
    }
  })
}
