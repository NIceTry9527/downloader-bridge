import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Config } from './store.js'
import type { Status } from '../core/types.js'
import { redact } from '../security/redact.js'
export function remember(config: Config, v: Status) {
  if (!config.read().history) return
  mkdirSync(config.root, { recursive: true, mode: 0o700 })
  const line = redact({
    filename: v.filename,
    size: v.size,
    time: new Date().toISOString(),
    result: v.status,
  })
  appendFileSync(join(config.root, 'history.jsonl'), JSON.stringify(line) + '\n', { mode: 0o600 })
}
