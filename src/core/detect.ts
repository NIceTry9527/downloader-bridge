import type { Endpoint, Probe } from './types.js'
import { adapter, registry } from './registry.js'
import type { Config } from '../config/store.js'
import type { Adapter } from './adapter.js'
import { locations } from '../discovery/locations.js'
import { readKnown } from '../discovery/config-reader.js'
import { branded, inspectSystem, type Evidence } from '../discovery/identity.js'
import { probe } from '../discovery/probe.js'
import { BridgeError, fail, problem } from './errors.js'

export type Found = { endpoint: Endpoint; summary: Probe; bindingError?: string }
type Options = {
  evidence?: Evidence
  manual?: Endpoint & { clear?: boolean }
  onlyPort?: number
  requireOwner?: boolean
}
type Candidate = Endpoint & { source: string; configId?: string; file?: string }

async function readCandidates(a: Adapter): Promise<Candidate[]> {
  const entries = await Promise.all(
    locations(a.locations).map(async (file) => {
      const e = await readKnown(file)
      if (!e) return
      const configId = a.applications?.find(
        (app) => app.configId && file.split(/[\\/]/).includes(app.configId),
      )?.configId
      return { file, source: 'config', port: e.port || a.ports[0], secret: e.secret, configId }
    }),
  )
  return entries.filter((x) => x !== undefined)
}

// Manual pins and automatically adopted endpoints have different trust boundaries.
// Discovery checks port ownership before accessing a credential or sending a request.
export async function resolveTarget(
  config: Config,
  id: string,
  diagnose = false,
  options: Options = {},
): Promise<Found> {
  const a = adapter(id)
  const chosen = config.read().downloaders[id]
  const pin = options.manual?.port ?? chosen?.port
  const adopted = !!chosen?.requireOwner && pin === chosen.port
  if (pin && options.onlyPort && pin !== options.onlyPort) fail('CHANGED')
  const manual = !!pin && !adopted
  const checkOwner =
    !manual || branded(a) || options.requireOwner || options.manual?.secret || config.hasKey(id)
  const evidence =
    options.evidence ??
    (checkOwner ? await inspectSystem(!diagnose || !!options.onlyPort) : undefined)
  const needsOwner =
    !!options.requireOwner ||
    adopted ||
    (!manual && (branded(a) || (evidence?.windows && !!a.applications?.length)))
  const installed = evidence?.installed.has(id) ? true : null
  const candidates = pin && !evidence?.owners.get(pin) ? [] : await readCandidates(a)
  const ownPorts = [...(evidence?.owners ?? [])]
    .filter(([, o]) => o?.id === id)
    .map(([port]) => port)
    .slice(0, 6)
  const order: Candidate[] = pin
    ? [{ port: pin, source: manual ? 'manual' : 'adopted' }]
    : [
        ...candidates,
        ...ownPorts.map((port) => ({ port, source: 'process' })),
        ...a.ports.map((port) => ({ port, source: 'default' })),
      ]
  const seen = new Set<number>()
  let first: Found | undefined, blocked: Found | undefined
  for (const c of order) {
    const { port, source } = c
    if (seen.has(port) || (options.onlyPort && options.onlyPort !== port)) continue
    const owner = evidence?.owners.get(port)
    const verified = owner?.id === id
    if (verified && c.configId && owner.app.configId !== c.configId) continue
    seen.add(port)
    const conflict = evidence?.owners.has(port) && !verified
    if (!verified && (needsOwner || conflict)) {
      const code =
        conflict || !installed || options.requireOwner || adopted ? 'UNVERIFIED' : 'OFFLINE'
      const result: Found = {
        endpoint: { port },
        summary: {
          downloader: id,
          installed,
          port,
          source,
          identity: 'unverified',
          protected: false,
          connected: false,
          ...problem(new BridgeError(code)),
        },
      }
      if (!blocked || conflict) blocked = result
      continue
    }
    // Select a whole record. Never borrow another file's key or move it to a different port.
    const same = verified
      ? candidates.find(
          (x) => x.port === port && (!x.configId || x.configId === owner.app.configId),
        )
      : undefined
    const secret = options.manual?.clear
      ? undefined
      : (options.manual?.secret ??
        (pin ? await config.credential(id, port) : undefined) ??
        same?.secret)
    const endpoint: Endpoint = { port, secret }
    const summary: Probe = {
      downloader: id,
      installed,
      source,
      port,
      identity: verified ? 'verified' : manual ? 'manual' : 'protocol',
      protected: !!secret,
      connected: false,
    }
    const result: Found = { endpoint, summary }
    if (verified && a.bindDesktop) {
      try {
        await a.bindDesktop(endpoint, owner, same?.file)
        if (endpoint.desktop) {
          summary.protocol = endpoint.desktop.protocol
          summary.apiPort = endpoint.desktop.port
          summary.protected = true
        }
      } catch (err) {
        if (!diagnose) throw err
        const fault = problem(err)
        result.bindingError = fault.code
        Object.assign(summary, fault)
        first ??= result
        continue
      }
    }
    if (options.onlyPort || (!diagnose && pin)) return result
    Object.assign(summary, await probe(a, endpoint))
    first ??= result
    if (summary.connected || summary.code === 'AUTH') return result
  }
  if (first) return first
  if (blocked && diagnose) return blocked
  return fail(blocked?.summary.code ?? (options.onlyPort ? 'CHANGED' : 'OFFLINE'))
}

// Job polling is restricted to its accepted port, never probes other engines.
export async function activeEndpoint(
  config: Config,
  id: string,
  port: number,
  requireOwner = false,
): Promise<Endpoint> {
  return (await resolveTarget(config, id, false, { onlyPort: port, requireOwner })).endpoint
}
export async function detectAll(config: Config, only?: string) {
  const ids = only ? [adapter(only).id] : [...registry.keys()]
  const evidence = await inspectSystem()
  return Promise.all(
    ids.map(async (id) => {
      try {
        return (await resolveTarget(config, id, true, { evidence })).summary
      } catch (err) {
        return {
          downloader: id,
          connected: false,
          identity: 'unverified',
          source: 'unknown',
          installed: null,
          ...problem(err),
        }
      }
    }),
  )
}
