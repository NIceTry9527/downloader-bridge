import { createHash } from 'node:crypto'
import { fail } from '../core/errors.js'
export async function entry(scope: string, ref: string) {
  if (process.platform !== 'win32') return fail('SECRET')
  const { AsyncEntry } = await import('@napi-rs/keyring')
  return new AsyncEntry(
    'downloader-bridge-' +
      createHash('sha256')
        .update(scope + '|' + ref)
        .digest('hex')
        .slice(0, 16),
    ref,
  )
}
