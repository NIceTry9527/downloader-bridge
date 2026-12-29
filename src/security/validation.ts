import { stat, realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { Input } from '../core/types.js'
import { fail } from '../core/errors.js'
import { fileLabel } from './redact.js'
export function localPath(p: string) {
  if (
    !isAbsolute(p) ||
    (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(p)) ||
    /^[\\/]{2}|(?:^|[\\/])\.\.(?:$|[\\/])|[\x00-\x1f<>|"?*]/.test(p) ||
    p.replace(/^[a-z]:/i, '').includes(':')
  )
    fail('INVALID')
  return p
}
export function web(value: string) {
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return fail('INVALID')
  }
  if (
    !/^https?:\/\//i.test(value) ||
    /[\x00-\x20\\]/.test(value) ||
    u.username ||
    u.password ||
    /(^|\.)(pan\.baidu\.com|yun\.baidu\.com|pan\.quark\.cn|115\.com|115cdn\.com|aliyundrive\.com|alipan\.com|pan\.xunlei\.com)\.?$/i.test(
      u.hostname,
    )
  )
    fail('INVALID')
  return u
}
export function validate(a: Input) {
  if (Number(!!a.url) + Number(!!a.torrentPath) !== 1) fail('INVALID')
  if (a.url) {
    if (/^magnet:\?/i.test(a.url)) {
      if (
        /[\s\x00-\x1f]/.test(a.url) ||
        !new URL(a.url).searchParams
          .getAll('xt')
          .some((x) =>
            /^urn:(?:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})|btmh:1220[a-f0-9]{64})$/i.test(x),
          )
      )
        fail('INVALID')
    } else web(a.url)
  }
  if (a.torrentPath && !/\.torrent$/i.test(localPath(a.torrentPath))) fail('FILE')
  if (a.directory) localPath(a.directory)
  if (
    a.filename &&
    (/[\\/:<>"|?*\x00-\x1f]|[. ]$/.test(a.filename) ||
      /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(a.filename))
  )
    fail('INVALID')
  if (a.referer) web(a.referer)
  if (a.userAgent && /[\x00-\x1f]/.test(a.userAgent)) fail('INVALID')
  if (Object.keys(a.headers ?? {}).length > 40) fail('INVALID')
  for (const [k, v] of Object.entries(a.headers ?? {})) {
    if (k.toLowerCase() === 'referer') web(v)
    if (
      !/^[a-z0-9-]{1,80}$/i.test(k) ||
      /^(?:host|content-length|transfer-encoding|connection|proxy-authorization|upgrade|constructor|prototype)$/i.test(
        k,
      ) ||
      /[\x00-\x1f\x7f]/.test(v)
    )
      fail('INVALID')
  }
  if ((a.headers || a.referer || a.userAgent) && !a.url?.match(/^https?:/i)) fail('INVALID')
  return a
}
export async function torrentPath(path: string) {
  const file = localPath(await realpath(localPath(path)).catch(() => fail('FILE')))
  const s = await stat(file).catch(() => fail('FILE'))
  if (!/\.torrent$/i.test(file) || !s.isFile() || s.size < 1 || s.size > 8 * 1024 * 1024)
    fail('FILE')
  return file
}
export function summary(a: Input) {
  const link = a.url?.match(/^https?:/i) ? web(a.url) : undefined
  return {
    domain: link?.hostname ?? (a.torrentPath ? 'torrent' : 'magnet'),
    filename: fileLabel(
      a.filename ??
        a.torrentPath ??
        link?.pathname ??
        (a.url ? new URL(a.url).searchParams.get('dn') : undefined),
    ),
  }
}
export function httpHeaders(a: Input) {
  const entries = Object.entries(a.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
  const h: Record<string, string> = Object.fromEntries(entries)
  if (a.userAgent) h['user-agent'] = a.userAgent
  if (a.referer) h.referer = a.referer
  return h
}
