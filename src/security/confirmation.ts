import { randomUUID } from 'node:crypto'
import { fail } from '../core/errors.js'
export class Deletions {
  readonly pending = new Map<
    string,
    { id: string; owner: string; filename: string; port: number; expires: number }
  >()
  request(id: string, owner: string, filename: string, port: number) {
    if (this.pending.size >= 40) fail('LIMIT')
    const ticket = randomUUID()
    this.pending.set(ticket, { id, owner, filename, port, expires: Date.now() + 90000 })
    return { confirmationRequired: true, ticket, filename }
  }
  take(ticket: string) {
    const p = this.pending.get(ticket)
    this.pending.delete(ticket)
    if (!p || Date.now() > p.expires) fail('EXPIRED')
    return p
  }
  sweep() {
    for (const [t, row] of this.pending) if (row.expires <= Date.now()) this.pending.delete(t)
  }
}
