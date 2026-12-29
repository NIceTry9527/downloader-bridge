import { Bridge } from '../core/bridge.js'
import { tools } from './tools.js'
import { route } from './routes.js'
export const name = 'downloader-bridge'
export const inject = ['tools']
export function apply(ctx: any) {
  const bridge = new Bridge()
  ctx.effect(() => {
    const dispose = tools(ctx, bridge)
    return () => {
      bridge.close()
      for (const d of dispose) if (typeof d === 'function') d()
    }
  })
  // The DSH connection enforces owner identity, authentication and trusted origin.
  ctx.inject(['connection'], (host: any) => host.connection.fetch.register(route(bridge)))
}
