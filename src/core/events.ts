import type { Notice, Status } from './types.js'
import { redact } from '../security/redact.js'
export class Events {
  private subs = new Set<Notice>()
  on(fn: Notice) {
    this.subs.add(fn)
    return () => this.subs.delete(fn)
  }
  emit(owner: string, v: Status) {
    const safe = redact(v)
    for (const fn of this.subs) {
      try {
        fn(owner, safe)
      } catch {
        /* Consumer errors cannot resubmit a task. */
      }
    }
  }
}
