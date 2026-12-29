import { win32 } from 'node:path'
import { registry } from '../core/registry.js'
import type { Adapter, Application, EngineOwner } from '../core/adapter.js'
import { localSystem, type Image, type Inventory, type Running } from './windows.js'

const normalized = (s: string) => s.toLowerCase().replace(/[-_ ]/g, '')
const pathKey = (s: string) => win32.normalize(s).toLowerCase()
const base = (s: string) => win32.basename(s).toLowerCase()
export const branded = (a: Adapter) => a.applications?.some((app) => app.engines?.length) ?? false
function matches(app: Application, image: Image) {
  if (!app.files.some((file) => base(file) === base(image.path))) return false
  if (/installer|uninstall|setup|launcher/i.test(image.product + ' ' + image.description))
    return false
  const product = normalized(image.product || image.description || '')
  return product
    ? product === normalized(app.name) || product === normalized(base(image.path).slice(0, -4))
    : !!app.optionalProduct
}
export interface Evidence {
  windows: boolean
  installed: Set<string>
  owners: Map<number, ({ id: string; app: Application } & EngineOwner) | null>
}
export function identify(inventory: Inventory): Evidence {
  const installed = new Set<string>()
  const embedded = new Set<string>()
  const filesByAdapter = new Map<string, string[]>()
  const owners: Evidence['owners'] = new Map()
  const running: { id: string; app: Application; proc: Running; major?: number }[] = []
  const versions = new Map(inventory.images.map((i) => [pathKey(i.path), i.major]))
  for (const a of registry.values())
    for (const app of a.applications ?? []) {
      const paths = new Set(
        inventory.images.filter((i) => matches(app, i)).map((i) => pathKey(i.path)),
      )
      filesByAdapter.set(a.id, [...(filesByAdapter.get(a.id) ?? []), ...paths])
      for (const proc of inventory.processes)
        if (paths.has(pathKey(proc.path)))
          running.push({ id: a.id, app, proc, major: versions.get(pathKey(proc.path)) })
    }
  for (const proc of inventory.processes) {
    // A branded engine must belong to a running, validated parent application.
    // A PID match and an installation path match that point at different apps are ambiguous.
    const engineParents = running.filter(
      ({ app, proc: gui }) =>
        app.engines?.includes(base(proc.path)) &&
        (proc.parent === gui.pid ||
          pathKey(proc.path).startsWith(win32.dirname(pathKey(gui.path)) + '\\')),
    )
    if (engineParents.length) embedded.add(pathKey(proc.path))
    const direct = running.filter(({ app, proc: main }) => !app.engines && proc.pid === main.pid)
    const contenders = engineParents.length ? engineParents : direct
    const first = contenders[0]
    const unique = first && contenders.every((entry) => entry.app === first.app)
    const parent = engineParents.find((c) => c.proc.pid === proc.parent)
    const major = parent?.major ?? first?.major
    for (const port of proc.ports) {
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue
      owners.set(
        port,
        unique && !owners.has(port)
          ? {
              id: first.id,
              app: first.app,
              major,
              parent: parent && { pid: parent.proc.pid, ports: parent.proc.ports },
            }
          : null,
      )
    }
  }
  for (const [id, files] of filesByAdapter)
    if (files.some((f) => !embedded.has(f))) installed.add(id)
  return { installed, owners, windows: inventory.windows !== false }
}
// Concurrent callers share only an in-flight query, never a previously accepted owner.
const inspecting = new Map<boolean, Promise<Evidence>>()
export function inspectSystem(liveOnly = false) {
  const pending = inspecting.get(liveOnly)
  if (pending) return pending
  const apps = [...registry.values()].flatMap((a) => a.applications ?? [])
  const query = localSystem
    .inspect(apps, liveOnly)
    .then(identify)
    .finally(() => {
      inspecting.delete(liveOnly)
    })
  inspecting.set(liveOnly, query)
  return query
}
