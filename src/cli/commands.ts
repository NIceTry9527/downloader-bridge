import { parseArgs } from 'node:util'
import type { Bridge } from '../core/bridge.js'
import type { Tool } from '../core/schemas.js'
import { names } from '../core/tools.js'
import { terminal } from '../core/types.js'
import { fail } from '../core/errors.js'
import { output } from '../security/logger.js'
import { settings } from './config.js'
import { confirm, hidden } from './prompt.js'
export const owner = 'cli'
export function commandName(verb: string) {
  const tool = (['detect', 'test', 'settings'].includes(verb) ? 'downloader_' : 'download_') + verb
  if (!names.includes(tool as Tool)) fail('INVALID')
  return tool as Tool
}
export async function command(b: Bridge, args: string[]) {
  const { values: v, positionals: p } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      stdin: { type: 'boolean' },
      wait: { type: 'boolean' },
      detach: { type: 'boolean' },
      'delete-files': { type: 'boolean' },
      downloader: { type: 'string', short: 'd' },
      directory: { type: 'string' },
      filename: { type: 'string' },
      torrent: { type: 'string' },
      'user-agent': { type: 'string' },
      referer: { type: 'string' },
      header: { type: 'string', multiple: true },
      connections: { type: 'string' },
      timeout: { type: 'string' },
    },
  })
  const [verb, ...rest] = p
  if (
    (v.wait && v.detach) ||
    (v.detach && verb !== 'add') ||
    (v.wait && !['add', 'wait'].includes(verb))
  )
    fail('INVALID')
  if (verb === 'config') return settings(b, rest)
  if (verb === 'purge') return b.purge()
  const tool = commandName(verb)
  const input: any = {}
  if (v.downloader) input.downloader = v.downloader
  if (v.directory) input.directory = v.directory
  if (v.filename) input.filename = v.filename
  if (v.connections) input.connections = Number(v.connections)
  if (v.torrent) input.torrentPath = v.torrent
  if (v['user-agent']) input.userAgent = v['user-agent']
  if (v.referer) input.referer = v.referer
  if (v.timeout) input.timeoutSeconds = Number(v.timeout)
  if (v['delete-files']) input.deleteFiles = true
  if (v.header)
    input.headers = Object.fromEntries(
      v.header.map((h) => {
        const i = h.indexOf(':')
        if (i < 1) fail('INVALID')
        return [h.slice(0, i), h.slice(i + 1).trim()]
      }),
    )
  if (rest.length > 1) fail('INVALID')
  if (rest[0]) {
    if (verb === 'add') {
      if (/\.torrent$/i.test(rest[0]) && !/^https?:/i.test(rest[0])) input.torrentPath = rest[0]
      else input.url = rest[0]
    } else if (['list', 'test', 'detect'].includes(verb)) input.downloader = rest[0]
    else input.id = rest[0]
  }
  if (v.stdin) {
    const raw = (await hidden('Request JSON (hidden) > ')).trim()
    try {
      const data = JSON.parse(raw)
      if (!data || typeof data !== 'object' || Array.isArray(data)) fail('INVALID')
      for (const [k, x] of Object.entries(data))
        Object.defineProperty(input, k, { value: x, enumerable: true })
    } catch {
      fail('INVALID')
    }
  }
  let result = await b.call(tool, input, { owner })
  const foreground = !!v.wait || (!v.detach && verb === 'add' && !result.confirmationRequired)
  if (result.confirmationRequired) {
    if (!process.stdin.isTTY || !process.stderr.isTTY)
      return {
        ...result,
        ephemeral: true,
        error:
          'A human confirmation is required. Use an interactive terminal, session or DSH. Nothing submitted.',
      }
    output(result, true)
    if (result.ticket) {
      return b.decideDelete(result.ticket, await confirm('Permanently delete files?'))
    }
    const j = b.jobs.owned(result.id, owner)
    const item = b.queue(owner, true).find((x) => x.id === j.id) ?? fail('MISSING')
    if (
      !(await confirm(
        [
          item.sourcePreview,
          item.saveTo,
          'Send to ' + j.adapter + ' at 127.0.0.1:' + j.port + '?',
        ].join('\n'),
      ))
    )
      return b.cancel(j.id, owner)
    result = await b.approve(j.id, owner)
  }
  if (foreground && result.id && !result.error && result.status !== 'cancelled') {
    const id = result.id
    do {
      result = await b.call('download_wait', { id, timeoutSeconds: 60 }, { owner })
    } while (!result.error && !terminal(result.status) && result.status !== 'pending')
    const job = b.jobs.get(id)
    if (job?.remote) result = { ...result, id: job.adapter + ':' + job.remote }
  } else if (result.taskId) result = { ...result, id: result.taskId }
  return result
}
