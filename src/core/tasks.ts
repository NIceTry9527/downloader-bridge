import { randomUUID } from 'node:crypto'
import { type Job, type Input, status, terminal } from './types.js'
import { summary } from '../security/validation.js'
import { fail } from './errors.js'
export class Tasks extends Map<string, Job> {
  create(owner: string, adapter: string, input: Input) {
    this.sweep()
    if (this.size >= 512) fail('LIMIT')
    const id = 'db-' + randomUUID()
    const job: Job = {
      id,
      adapter,
      owner,
      input,
      view: { ...status(id, 'pending', summary(input).filename), downloader: adapter },
      retries: 0,
      revision: 0,
      misses: 0,
    }
    this.set(id, job)
    return job
  }
  owned(id: string, owner: string) {
    const j = this.get(id)
    if (!j || j.owner !== owner) fail('MISSING')
    return j
  }
  sweep() {
    for (const j of this.values())
      if (j.expires && j.expires <= Date.now()) {
        j.input = undefined
        if (terminal(j.view.status)) this.delete(j.id)
      }
  }
  override clear() {
    for (const j of this.values()) {
      j.input = undefined
      j.revision++
    }
    super.clear()
  }
}
