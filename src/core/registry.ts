import { adapters } from './generated.js'
import type { Adapter } from './adapter.js'
import { fail } from './errors.js'
export const registry = new Map<string, Adapter>(adapters.map((a) => [a.id, a]))
if (registry.size !== adapters.length) throw new Error('Duplicate adapter ID')
export function adapter(id: string) {
  return registry.get(id) ?? fail('ADAPTER')
}
