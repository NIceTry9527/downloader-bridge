import { setTimeout as pause } from 'node:timers/promises'
import { terminal, type Status } from './types.js'
export async function waitFor(
  read: () => Promise<Status>,
  seconds: number,
  signal?: AbortSignal,
  progress?: (s: Status) => Promise<void>,
) {
  const stop = Date.now() + seconds * 1000
  for (;;) {
    const s = await read()
    if (terminal(s.status) || s.status === 'pending' || Date.now() >= stop || signal?.aborted)
      return s
    await progress?.(s)
    await pause(Math.min(1200, Math.max(1, stop - Date.now())), undefined, { signal })
  }
}
