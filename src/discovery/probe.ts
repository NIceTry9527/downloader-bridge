import type { Adapter } from '../core/adapter.js'
import type { Endpoint } from '../core/types.js'
import { problem, fail } from '../core/errors.js'
export async function probe(a: Adapter, endpoint: Endpoint) {
  try {
    if (!(await a.testConnection(endpoint))) fail('PROTOCOL')
    return { connected: true, error: undefined, code: undefined }
  } catch (e) {
    return { connected: false, ...problem(e) }
  }
}
