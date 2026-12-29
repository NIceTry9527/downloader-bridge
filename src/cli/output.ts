import { output } from '../security/logger.js'
import { redact } from '../security/redact.js'
export function show(value: any, json = false) {
  if (value.error || value.failed?.length) process.exitCode = 1
  if (!json && Array.isArray(value.tasks) && value.tasks.length) {
    const lines = redact(value.tasks).map((v: any) =>
      [
        v.id,
        v.filename,
        v.status,
        v.progress === null ? '?' : v.progress + '%',
        v.speed + ' B/s',
        v.eta === null ? '?' : v.eta + ' s',
      ].join('  '),
    )
    process.stdout.write(lines.join('\n') + '\n')
    return
  }
  output(value)
}
