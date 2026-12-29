import type { Bridge } from '../core/bridge.js'
import { terminal } from '../core/types.js'
// The DSH job owns the monitor only. Ending a session never deletes a download.
export function watch(ctx: any, b: Bridge, exec: any, id: string) {
  const j = b.jobs.get(id)
  if (!j || !exec.agent || terminal(j.view.status)) return
  try {
    const jobs = ctx.get?.('jobs') ?? ctx.jobs
    if (!jobs) return
    return jobs.start({
      kind: 'download',
      label: 'Downloader Bridge · ' + j.adapter,
      owner: exec.agent.id,
      ...(exec.callId && exec.rootCallId
        ? { toolCall: { callId: exec.callId, rootCallId: exec.rootCallId } }
        : {}),
      run() {
        let settle: (result: any) => void
        const done = new Promise((resolve) => {
          settle = resolve
        })
        const off = b.events.on((owner, v) => {
          if (owner !== j.owner || v.id !== id) return
          off()
          settle({
            status:
              v.status === 'complete' ? 'completed' : v.status === 'removed' ? 'killed' : 'failed',
            detail: [v.filename, v.status, v.error].filter(Boolean).join(' · '),
          })
        })
        return {
          done,
          cancel() {
            off()
            j.input = undefined
            j.revision++
            b.jobs.delete(id)
            settle({ status: 'killed' })
          },
        }
      },
    })
  } catch {
    return undefined
  }
}
