import type { Server } from '@modelcontextprotocol/sdk/server/index.js'
import type { Status } from '../core/types.js'
export function progress(server: Server, token?: number | string) {
  let n = 0
  return async (v: Status) => {
    if (token === undefined) return
    await server.notification({
      method: 'notifications/progress',
      params: {
        progressToken: token,
        progress: ++n,
        message: v.status + ' · ' + (v.progress ?? '?') + '% · ' + v.speed + ' B/s',
      },
    })
  }
}
