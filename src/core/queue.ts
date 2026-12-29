import type { Job } from './types.js'
import { fail } from './errors.js'
import { preview } from './preview.js'
import { summary } from '../security/validation.js'
export function pending(job: Job, privateView = false) {
  const a = job.input ?? fail('MISSING')
  return {
    ...job.view,
    ...summary(a),
    target: job.adapter,
    port: job.port,
    saveTo: privateView
      ? (a.directory ?? '下载器默认目录')
      : a.directory
        ? '[local directory]'
        : '[default]',
    ...(privateView ? { sourcePreview: preview(a) } : {}),
  }
}
