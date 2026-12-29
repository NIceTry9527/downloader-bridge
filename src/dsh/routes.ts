import { ZodError } from 'zod'
import { BridgeError, problem } from '../core/errors.js'
import type { Bridge } from '../core/bridge.js'
import { handle } from './settings.js'
export function route(b: Bridge) {
  return {
    path: '/api/downloader-bridge.settings',
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(r: Request) {
      const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
      if (
        r.method !== 'POST' ||
        r.headers.get('x-downloader-bridge') !== 'settings' ||
        !r.headers.get('content-type')?.startsWith('application/json')
      )
        return new Response(null, { status: 403, headers })
      try {
        const { action, data } = (await r.json()) as any
        return Response.json({ ok: true, result: await handle(b, action, data) }, { headers })
      } catch (e) {
        return Response.json(
          {
            ok: false,
            ...problem(
              e instanceof ZodError || e instanceof SyntaxError ? new BridgeError('INVALID') : e,
            ),
          },
          { status: 400, headers },
        )
      }
    },
  }
}
