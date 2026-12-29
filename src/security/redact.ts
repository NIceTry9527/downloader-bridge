import { basename } from 'node:path'
const privateKey =
  /^(?:url|uri|magnet|paths?|directory|torrentPath|user(name)?|password|passwd|headers?|cookies?|set-cookie|authorization|proxy-authorization|user-?agent|referer|request|raw|stack|params|body|input|credentials?|credentialRef|api[-_]?token|rpc[-_]?secret|.*(?:token|secret|api[-_]?key)|sign(?:ature)?|expires?)$/i
const mask = '[redacted]'
export function fileLabel(value: unknown) {
  let name = basename(
    String(value ?? '')
      .split(/[?#]/)[0]
      .replaceAll('\\', '/'),
  ).slice(0, 160)
  try {
    name = decodeURIComponent(name)
  } catch {}
  if (
    !name ||
    /^\.{1,2}$/.test(name) ||
    /^(?:[a-f0-9]{32,}|[a-z0-9_-]{40,})$/i.test(name) ||
    /[\u202a-\u202e\u2066-\u2069]/.test(name) ||
    /[/\\\x00-\x1f\x7f<>:"|*?&=]|(?:token|secret|password|cookie|authorization|bearer|sign(?:ature)?|expires?)[._-]/i.test(
      name,
    )
  )
    return 'download'
  return name
}
export function scrub(text: string): string {
  if (
    /(?:cookie|authorization|passwd|password|(?:rpc[-_]?)?secret|user[-_]?agent|referer|user(?:name)?|token|signature|expires?|x-api-key|api[-_]key|set-cookie|auth|\bsign)\s*["']?\s*[:=]|\bbearer\s+|magnet:\?/i.test(
      text,
    )
  )
    return mask
  if (/(?:\b[a-z]:[\\/]|\\\\|(?:^|[\s('"=])\/(?!\/)[^\s/]+\/|~[\\/])/i.test(text)) return mask
  return text
    .replace(/https?:\/\/[^\s<>"']+/gi, (u) => {
      try {
        const x = new URL(u)
        return x.hostname + ' / ' + fileLabel(x.pathname)
      } catch {
        return mask
      }
    })
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
}
export function redact<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (key, x) => {
      if (privateKey.test(key)) return mask
      if (x instanceof Error) return mask
      if (typeof x === 'string') return key === 'filename' ? fileLabel(x) : scrub(x)
      return x
    }),
  ) as T
}
