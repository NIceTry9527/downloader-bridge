import { randomUUID } from 'node:crypto'
import type { Input } from '../core/types.js'
import { addSchema } from '../core/schemas.js'
import { fail } from '../core/errors.js'
import { validate } from './validation.js'
export class Inputs {
  private refs = new Map<string, { input: Input; expires: number }>()
  stage(raw: unknown) {
    const x = addSchema.safeParse(raw)
    if (!x.success || x.data.inputRef) fail('INVALID')
    this.sweep()
    if (this.refs.size >= 50) fail('LIMIT')
    const ref = randomUUID()
    this.refs.set(ref, { input: validate(x.data), expires: Date.now() + 600000 })
    return { inputRef: ref }
  }
  take(input: Input) {
    if (!input.inputRef) return validate(input)
    if (input.url || input.torrentPath || input.headers || input.userAgent || input.referer)
      fail('INVALID')
    this.sweep()
    const row = this.refs.get(input.inputRef) ?? fail('EXPIRED')
    this.refs.delete(input.inputRef)
    const { inputRef, ...options } = input
    return validate({ ...options, ...row.input })
  }
  sweep() {
    for (const [k, v] of this.refs) if (v.expires <= Date.now()) this.refs.delete(k)
  }
  clear() {
    const n = this.refs.size
    this.refs.clear()
    return n
  }
}
