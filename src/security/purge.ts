import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { credentialName, type Config } from '../config/store.js'
import { registry } from '../core/registry.js'
export async function purge(config: Config) {
  const state = config.read(false)
  let credentials = 0,
    references = 0
  const failed: string[] = []
  for (const id of registry.keys()) {
    const cfg = state.downloaders[id]
    try {
      if (
        cfg?.port &&
        (await config.vault.remove(credentialName(id, cfg.port), !!cfg.credentialRef))
      )
        credentials++
      if (cfg?.credentialRef) {
        delete cfg.credentialRef
        references++
      }
    } catch {
      failed.push(id)
    }
  }
  config.vault.memory.clear()
  if (references) config.save(state)
  const path = join(config.root, 'history.jsonl')
  const history = existsSync(path)
    ? readFileSync(path, 'utf8').split('\n').filter(Boolean).length
    : 0
  rmSync(path, { force: true })
  return { history, credentials, references, failed, logs: 0, cache: 0, downloadsDeleted: 0 }
}
