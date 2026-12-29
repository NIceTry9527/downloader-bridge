import { ariaAdapter } from '../protocols/aria2-rpc.js'
import type { Adapter } from '../core/adapter.js'
import type { Endpoint } from '../core/types.js'
import { fail } from '../core/errors.js'
import { bindDesktop, mdxp } from '../protocols/motrix-mdxp.js'
const engine = ariaAdapter(
  'motrix',
  'Motrix',
  [16800],
  [
    ...['settings.json', 'system.json', 'user.json', 'aria2.conf'].flatMap((file) => [
      'roaming:Motrix/' + file,
      'config:Motrix/' + file,
    ]),
  ],
  [{ name: 'Motrix', files: ['Motrix/Motrix.exe'], engines: ['aria2c.exe'] }],
  (version, endpoint) => {
    // Never submit through an unverified manual pin to the v2 engine.
    if (/-motrix\./i.test(version) && !endpoint.desktop) fail('MOTRIX_API')
  },
)
const test = async (e: Endpoint) =>
  (await engine.testConnection(e)) && (!e.desktop || mdxp.test(e.desktop))
// All operations on a v2 task must use the same public Motrix ID. Its
// completed engine GID may already have been evicted before our first poll.
const adapter: Adapter = {
  ...engine,
  bindDesktop,
  detect: test,
  testConnection: test,
  add: (e, a) => (e.desktop ? mdxp.add(e.desktop, a) : engine.add(e, a)),
  list: (e) => (e.desktop ? mdxp.list(e.desktop) : engine.list(e)),
  status: (e, id) => (e.desktop ? mdxp.status(e.desktop, id) : engine.status(e, id)),
  pause: (e, id) => (e.desktop ? mdxp.control(e.desktop, id, 'task/pause') : engine.pause(e, id)),
  resume: (e, id) =>
    e.desktop ? mdxp.control(e.desktop, id, 'task/resume') : engine.resume(e, id),
  async remove(e, id, erase) {
    if (erase) fail('UNAVAILABLE')
    if (e.desktop) return mdxp.control(e.desktop, id, 'task/remove')
    return engine.remove(e, id, false)
  },
}
export default adapter
