import { Config } from '../config/store.js'
import { remember } from '../config/history.js'
import { adapter, registry } from './registry.js'
import { detectAll, resolveTarget, activeEndpoint } from './detect.js'
import { fail, problem } from './errors.js'
import { type Input, type Job, type Status, type Endpoint, terminal } from './types.js'
import { Tasks } from './tasks.js'
import { effectiveMode } from './mode.js'
import { corrected, retryWindow } from './retry.js'
import { Events } from './events.js'
import { knownSize } from './preview.js'
import { pending } from './queue.js'
import { waitFor } from './monitor.js'
import { parse, type Tool } from './schemas.js'
import { probe } from '../discovery/probe.js'
import { branded } from '../discovery/identity.js'
import { remoteId } from '../protocols/local-http.js'
import { redact } from '../security/redact.js'
import { Inputs } from '../security/sensitive-input.js'
import { Deletions } from '../security/confirmation.js'
import { purge } from '../security/purge.js'
import { torrentPath } from '../security/validation.js'
export type Call = { owner: string; signal?: AbortSignal; progress?: (v: Status) => Promise<void> }
export class Bridge {
  readonly jobs = new Tasks()
  readonly events = new Events()
  readonly inputs = new Inputs()
  readonly deletions = new Deletions()
  private timer?: NodeJS.Timeout
  private stopped = false
  constructor(
    readonly config: Config = new Config(),
    monitor = true,
  ) {
    if (monitor)
      this.timer = setInterval(() => {
        this.sweep()
        for (const j of this.jobs.values())
          if (j.remote && !terminal(j.view.status) && !j.busy) void this.refresh(j).catch(() => {})
      }, 2000).unref()
  }
  sweep() {
    this.jobs.sweep()
    this.inputs.sweep()
    this.deletions.sweep()
  }
  reset() {
    const pending = [...this.jobs.values()].filter((x) => x.view.status === 'pending').length
    const contexts = this.jobs.size
    for (const j of this.jobs.values())
      if (!terminal(j.view.status)) this.events.emit(j.owner, { ...j.view, status: 'removed' })
    this.jobs.clear()
    this.deletions.pending.clear()
    return { pending, contexts, inputs: this.inputs.clear() }
  }
  close() {
    this.stopped = true
    clearInterval(this.timer)
    this.reset()
    this.config.vault.memory.clear()
  }
  async purge() {
    const current = this.reset()
    return { ...current, ...(await purge(this.config)) }
  }
  private async select(id?: string) {
    if (id) return adapter(id).id
    const pref = this.config.read().defaultDownloader
    if (pref !== 'first') return adapter(pref).id
    const all = await detectAll(this.config)
    const live = all.filter(
      (v) => v.connected && (!branded(adapter(v.downloader)) || v.identity === 'verified'),
    )
    if (!live.length) {
      const unavailable = all.find((v) => v.identity === 'verified' && v.code)
      if (unavailable?.code) fail(unavailable.code)
    }
    return (
      live.find((v) => v.source === 'manual')?.downloader ??
      live.find((v) => v.source !== 'default')?.downloader ??
      live.find((v) => v.installed)?.downloader ??
      live[0]?.downloader ??
      fail('OFFLINE')
    )
  }
  async add(input: Input, owner: string, previous?: Pick<Job, 'port' | 'verified' | 'protocol'>) {
    const a = this.inputs.take(input)
    const id = await this.select(a.downloader)
    const cfg = this.config.read()
    if (!a.directory && cfg.directory) a.directory = cfg.directory
    if (a.torrentPath) a.torrentPath = await torrentPath(a.torrentPath)
    const j = this.jobs.create(owner, id, a)
    j.port = previous?.port
    j.verified = previous?.verified
    j.protocol = previous?.protocol
    if (effectiveMode(cfg, id) === 'manual') {
      j.view.status = 'submitting'
      try {
        const [target, size] = await Promise.all([
          resolveTarget(this.config, id, true, { requireOwner: j.verified }),
          knownSize(a),
        ])
        if (j.port && j.port !== target.endpoint.port) fail('CHANGED')
        if (target.bindingError) fail(target.bindingError)
        this.bindProtocol(j, target.endpoint)
        j.port = target.endpoint.port
        j.verified = j.verified || target.summary.identity === 'verified'
        j.view.size = size
        j.view.status = 'pending'
        return { ...pending(j), connected: target.summary.connected, confirmationRequired: true }
      } catch (e) {
        this.jobs.delete(j.id)
        throw e
      }
    }
    return this.submit(j)
  }
  private finish(j: Job, v: Status) {
    if (!this.jobs.has(j.id)) return
    j.view = { ...v, id: j.id, downloader: j.adapter }
    j.expires = Date.now() + retryWindow
    if (v.status !== 'failed') j.input = undefined
    try {
      remember(this.config, j.view)
    } catch {
      /* An optional history failure must not turn a completed download into a retry. */
    }
    this.events.emit(j.owner, j.view)
  }
  private bindProtocol(job: Job, e: Endpoint) {
    const protocol = e.desktop?.protocol ?? 'direct'
    if (job.protocol && job.protocol !== protocol) fail('CHANGED')
    job.protocol = protocol
    return e
  }
  private async endpoint(id: string, job?: Job, check = false): Promise<Endpoint> {
    const target = await resolveTarget(this.config, id, false, { requireOwner: job?.verified })
    if (job?.port && target.endpoint.port !== job.port) fail('CHANGED')
    if (job && target.summary.identity === 'verified') job.verified = true
    if (target.summary.code) fail(target.summary.code)
    if (check && !target.summary.connected) {
      const result = await probe(adapter(id), target.endpoint)
      if (!result.connected) fail(result.code ?? 'OFFLINE')
    }
    return job ? this.bindProtocol(job, target.endpoint) : target.endpoint
  }
  private async submit(j: Job) {
    if (j.busy || j.view.status !== 'pending') fail('LOCKED')
    j.busy = true
    j.view.status = 'submitting'
    try {
      const e = await this.endpoint(j.adapter, j, true)
      const a = adapter(j.adapter)
      if (this.stopped || !j.input || !this.jobs.has(j.id)) fail('MISSING')
      j.port = e.port
      j.remote = await a.add(e, j.input)
      j.view.status = 'waiting'
      return { ...j.view, taskId: j.adapter + ':' + j.remote }
    } catch (e) {
      this.finish(j, { ...j.view, status: 'failed', ...problem(e) })
      return j.view
    } finally {
      j.busy = false
    }
  }
  async approve(id: string, owner?: string) {
    const j = this.jobs.get(id) ?? fail('MISSING')
    if (owner && j.owner !== owner) fail('MISSING')
    return this.submit(j)
  }
  cancel(id: string, owner?: string) {
    const j = this.jobs.get(id) ?? fail('MISSING')
    if (owner && j.owner !== owner) fail('MISSING')
    if (j.view.status !== 'pending') fail('LOCKED')
    j.input = undefined
    this.jobs.delete(id)
    this.events.emit(j.owner, { ...j.view, status: 'removed' })
    return { id, status: 'cancelled' }
  }
  queue(owner?: string, privateView = false) {
    return [...this.jobs.values()]
      .filter((j) => j.view.status === 'pending' && (!owner || owner === j.owner))
      .map((j) => pending(j, privateView))
  }
  private async refresh(j: Job): Promise<Status> {
    if (!j.remote || j.busy || terminal(j.view.status)) return j.view
    j.busy = true
    const revision = j.revision
    try {
      const a = adapter(j.adapter)
      const e = await activeEndpoint(this.config, j.adapter, j.port ?? fail('CHANGED'), j.verified)
      const v = await a.status(this.bindProtocol(j, e), j.remote)
      if (j.revision !== revision || !this.jobs.has(j.id)) return j.view
      j.misses = 0
      j.remote = v.id
      v.id = j.id
      v.downloader = j.adapter
      if (v.filename === 'download') v.filename = j.view.filename
      if (
        v.status === 'failed' &&
        j.input &&
        effectiveMode(this.config.read(), j.adapter) === 'auto'
      ) {
        const next = corrected(j.input, j.retries, v.code)
        if (next) {
          j.retries++
          j.input = next
          try {
            const retryEndpoint = await activeEndpoint(this.config, j.adapter, e.port, j.verified)
            if (this.stopped || !this.jobs.has(j.id) || j.revision !== revision) fail('MISSING')
            j.remote = await a.add(this.bindProtocol(j, retryEndpoint), next)
            j.view = { ...j.view, status: 'waiting', speed: 0, eta: null }
            return j.view
          } catch (err) {
            this.finish(j, { ...v, ...problem(err) })
            return j.view
          }
        }
      }
      if (terminal(v.status)) this.finish(j, v)
      else j.view = v
    } catch (e) {
      if (++j.misses >= 3) this.finish(j, { ...j.view, status: 'failed', ...problem(e) })
    } finally {
      j.busy = false
    }
    return j.view
  }
  private async target(id: string, owner: string) {
    if (id.startsWith('db-')) {
      const j = this.jobs.owned(id, owner)
      if (!j.remote) fail('UNAVAILABLE')
      return {
        a: adapter(j.adapter),
        e: await this.endpoint(j.adapter, j),
        rid: j.remote,
        job: j,
      }
    }
    const [name, rid, extra] = id.split(':')
    if (extra !== undefined || !rid) fail('MISSING')
    const a = adapter(name)
    return {
      a,
      e: await this.endpoint(name),
      rid: remoteId(rid),
      job: [...this.jobs.values()].find(
        (j) => j.adapter === name && j.remote === rid && j.owner === owner,
      ),
    }
  }
  async status(id: string, owner: string): Promise<Status> {
    if (id.startsWith('db-')) return this.refresh(this.jobs.owned(id, owner))
    const { a, e, rid } = await this.target(id, owner)
    return { ...(await a.status(e, rid)), id, downloader: a.id }
  }
  private async control(
    tool: Tool,
    id: string,
    owner: string,
    erase = false,
    approved?: { port: number; filename: string },
  ) {
    const { a, e, rid, job } = await this.target(id, owner)
    if (job?.busy) fail('LOCKED')
    if (erase) {
      if (!a.capabilities.includes('deleteFiles')) fail('UNAVAILABLE')
      const current = await a.status(e, rid)
      if (!approved) return this.deletions.request(id, owner, current.filename, e.port)
      if (approved.port !== e.port || approved.filename !== current.filename) fail('CHANGED')
    }
    if (job) {
      job.busy = true
      job.revision++
    }
    try {
      if (tool === 'download_pause') await a.pause(e, rid)
      else if (tool === 'download_resume') await a.resume(e, rid)
      else await a.remove(e, rid, erase)
      if (job) {
        if (tool === 'download_remove') {
          if (!terminal(job.view.status)) this.finish(job, { ...job.view, status: 'removed' })
          job.input = undefined
          job.view.status = 'removed'
        } else job.view.status = tool === 'download_pause' ? 'paused' : 'waiting'
      }
      return { id, ok: true, filesDeleted: erase }
    } finally {
      if (job) job.busy = false
    }
  }
  async decideDelete(ticket: string, accepted: boolean) {
    const p = this.deletions.take(ticket)
    if (!accepted) return { cancelled: true }
    return this.control('download_remove', p.id, p.owner, true, p)
  }
  async execute(key: Tool, raw: unknown, call: Call): Promise<any> {
    if (this.stopped || call.signal?.aborted) fail('DENIED')
    this.sweep()
    const args = parse(key, raw) as Input & {
      id: string
      deleteFiles?: boolean
      timeoutSeconds?: number
    }
    const owner = call.owner
    switch (key) {
      case 'downloader_detect':
      case 'downloader_test':
        return { downloaders: await detectAll(this.config, args.downloader) }
      case 'downloader_settings': {
        const c = this.config.read()
        return {
          mode: c.mode,
          defaultDownloader: c.defaultDownloader,
          hasDirectory: !!c.directory,
          history: c.history,
          downloaders: [...registry.keys()].map((id) => ({
            id,
            port: c.downloaders[id]?.port,
            mode: effectiveMode(c, id),
          })),
        }
      }
      case 'download_add':
        return this.add(args, owner)
      case 'download_pending':
        return { tasks: this.queue(owner) }
      case 'download_cancel':
        return this.cancel(args.id, owner)
      case 'download_status':
        return this.status(args.id, owner)
      case 'download_list': {
        const id = await this.select(args.downloader)
        const a = adapter(id)
        const list = await a.list(await this.endpoint(id))
        return { tasks: list.map((v) => ({ ...v, id: id + ':' + v.id, downloader: id })) }
      }
      case 'download_pause':
      case 'download_resume':
      case 'download_remove':
        return this.control(key, args.id, owner, args.deleteFiles)
      case 'download_retry': {
        const j = this.jobs.owned(args.id, owner)
        if (j.view.status !== 'failed' || !j.input || !j.expires || j.expires <= Date.now())
          fail('EXPIRED')
        if (j.busy) fail('LOCKED')
        j.busy = true
        try {
          const { id, ...patch } = args
          const next = await this.add({ ...j.input, ...patch, downloader: j.adapter }, owner, j)
          j.input = undefined
          return next
        } finally {
          j.busy = false
        }
      }
      case 'download_wait':
        return waitFor(
          () => this.status(args.id, owner),
          args.timeoutSeconds ?? 30,
          call.signal,
          call.progress,
        )
    }
  }
  async call(key: Tool, raw: unknown, ctx: Call) {
    try {
      return redact(await this.execute(key, raw, ctx))
    } catch (e) {
      return problem(e)
    }
  }
}
