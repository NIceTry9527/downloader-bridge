export type Mode = 'manual' | 'auto'
// A desktop API, when present, belongs to the verified parent of this engine.
// Its short-lived credential is never an engine credential or a persisted setting.
export type DesktopAPI = { protocol: 'mdxp'; port: number; secret: string; directory?: string }
export type Endpoint = { port: number; secret?: string; desktop?: DesktopAPI }
export type Input = {
  url?: string
  torrentPath?: string
  inputRef?: string
  directory?: string
  filename?: string
  downloader?: string
  userAgent?: string
  referer?: string
  headers?: Record<string, string>
  connections?: number
}
export type State =
  | 'pending'
  | 'submitting'
  | 'waiting'
  | 'active'
  | 'paused'
  | 'complete'
  | 'failed'
  | 'removed'
  | 'unknown'
export type Status = {
  id: string
  status: State
  filename: string
  size: number
  completed: number
  speed: number
  progress: number | null
  eta: number | null
  error?: string
  code?: string
  downloader?: string
}
export interface Probe {
  downloader: string
  installed: boolean | null
  identity: 'verified' | 'unverified' | 'manual' | 'protocol'
  code?: string
  connected: boolean
  source: string
  port: number
  protocol?: string
  apiPort?: number
  protected: boolean
  error?: string
}
export type Job = {
  id: string
  owner: string
  adapter: string
  port?: number
  remote?: string
  verified?: boolean
  protocol?: string
  view: Status
  input?: Input
  expires?: number
  retries: number
  misses: number
  revision: number
  busy?: boolean
  retryOf?: string
}
export type Notice = (owner: string, view: Status) => void
export type PublicResult = Record<string, unknown>
export function status(
  id: string,
  state: State,
  filename: string,
  size = 0,
  completed = 0,
  speed = 0,
): Status {
  size = Math.max(0, Number(size) || 0)
  completed = Math.max(0, Number(completed) || 0)
  speed = state === 'active' ? Math.max(0, Number(speed) || 0) : 0
  return {
    id,
    status: state,
    filename,
    size,
    completed,
    speed,
    progress:
      state === 'complete'
        ? 100
        : size
          ? Math.min(100, Math.round((completed * 10000) / size) / 100)
          : null,
    eta:
      state === 'complete'
        ? 0
        : speed && size
          ? Math.ceil(Math.max(0, size - completed) / speed)
          : null,
  }
}
export const terminal = (state: State) => ['complete', 'failed', 'removed'].includes(state)
