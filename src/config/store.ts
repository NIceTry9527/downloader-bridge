import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { schema, secret, type Settings } from './schema.js'
import { Vault } from '../security/credentials.js'
import { storeRoot } from './defaults.js'
import { adapter, registry } from '../core/registry.js'
import { fail } from '../core/errors.js'
export function credentialName(id: string, port: number) {
  return 'rpc-' + id + '-' + port
}
export class Config {
  readonly path: string
  readonly vault: Vault
  constructor(readonly root = storeRoot()) {
    this.path = join(root, 'settings.json')
    this.vault = new Vault(root)
  }
  read(overrides = true): Settings {
    try {
      const x = schema.parse(
        existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : {},
      )
      if (overrides) {
        const env = process.env
        if (env.DB_MODE) x.mode = env.DB_MODE as Settings['mode']
        if (env.DB_DOWNLOADER) x.defaultDownloader = env.DB_DOWNLOADER
        if (env.DB_DIRECTORY) x.directory = env.DB_DIRECTORY
        for (const id of registry.keys()) {
          const p = env['DB_' + id.toUpperCase() + '_PORT']
          if (p) x.downloaders[id] = { ...x.downloaders[id], port: Number(p) }
        }
      }
      return schema.parse(x)
    } catch {
      return fail('STORAGE')
    }
  }
  save(input: unknown) {
    const result = schema.safeParse(input)
    if (!result.success) fail('CONFIG')
    const data = result.data
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    const tmp = this.path + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, this.path)
    } finally {
      rmSync(tmp, { force: true })
    }
    return data
  }
  set(key: string, value: unknown) {
    const x = this.read(false)
    if (['mode', 'history', 'directory', 'defaultDownloader'].includes(key))
      return this.save({ ...x, [key]: value })
    const parts = /^downloaders\.([a-z0-9-]+)\.(port|mode)$/.exec(key)
    if (!parts) fail('CONFIG')
    const [, id, field] = parts
    adapter(id)
    if (field === 'port' && x.downloaders[id]?.credentialRef) fail('CONFIG')
    if (field === 'port' && x.downloaders[id]?.port !== value && x.downloaders[id])
      delete x.downloaders[id].requireOwner
    x.downloaders[id] = { ...x.downloaders[id], [field]: value }
    return this.save(x)
  }
  // Credentials are bound to the persisted port. Environment overrides never move a key.
  async credential(id: string, port: number) {
    adapter(id)
    const row = this.read(false).downloaders[id]
    if (!row || port !== row.port) return undefined
    const ref = credentialName(id, port)
    if (row.credentialRef && row.credentialRef !== ref) fail('SECRET')
    return this.vault.get(ref, !!row.credentialRef)
  }
  hasKey(id: string) {
    const row = this.read(false).downloaders[id]
    return (
      !!row?.port && (!!row.credentialRef || !!this.vault.memory.get(credentialName(id, row.port)))
    )
  }
  async update(
    id: string,
    port: number | undefined,
    mode: 'auto' | 'manual' | 'inherit',
    value?: string,
    clear = false,
    adopted = false,
  ) {
    const a = adapter(id)
    if (value !== undefined && (!secret.safeParse(value).success || clear)) fail('CONFIG')
    if (value && port === undefined) {
      if (a.applications?.some((app) => app.engines?.length)) fail('CONFIG')
      port = a.ports[0]
    }
    const state = this.read(false)
    const old = state.downloaders[id] ?? {}
    const next = { ...old, port, mode }
    if (adopted && port) next.requireOwner = true
    else if (port !== old.port || !port) delete next.requireOwner
    state.downloaders[id] = next
    if (!schema.safeParse(state).success) fail('CONFIG')
    const oldRef = old.port ? credentialName(id, old.port) : undefined
    if (old.credentialRef && old.credentialRef !== oldRef) fail('SECRET')
    if (clear || port !== old.port) {
      if (oldRef) await this.vault.remove(oldRef, !!old.credentialRef)
      delete next.credentialRef
    }
    let warning: string | undefined
    if (value && port) {
      const name = credentialName(id, port)
      const ref = await this.vault.put(name, value)
      if (ref) next.credentialRef = ref
      else {
        if (next.credentialRef) {
          this.vault.memory.delete(name)
          fail('SECRET')
        }
        warning = '系统凭据库不可用。密钥仅保留在本进程内，退出即失效。'
      }
    }
    try {
      this.save(state)
    } catch {
      if (value && port && next.credentialRef !== old.credentialRef)
        await this.vault.remove(credentialName(id, port), !!next.credentialRef)
      fail('STORAGE')
    }
    return { saved: true, warning, port, hasKey: this.hasKey(id) }
  }
}
