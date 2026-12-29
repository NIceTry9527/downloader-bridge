import type { Input } from './types.js'
export const retryWindow = 600000
// Use only compatibility headers. Never invent credentials or retry an authorization challenge.
export function corrected(input: Input, attempt: number, code?: string): Input | undefined {
  if (!input.url?.match(/^https?:/i) || attempt >= 2 || !['403', 'NETWORK'].includes(code ?? ''))
    return
  const old = Object.keys(input.headers ?? {}).map((k) => k.toLowerCase())
  if (attempt === 0 && !input.userAgent && !old.includes('user-agent'))
    return { ...input, userAgent: 'downloader-bridge/0.1.2' }
  if (!old.includes('accept')) return { ...input, headers: { ...input.headers, Accept: '*/*' } }
  return
}
