import { redact } from './redact.js'
import { problem } from '../core/errors.js'
// stdout in MCP mode belongs exclusively to the SDK. Never print raw exceptions.
export function output(value: object, failed = false) {
  const line = JSON.stringify(redact(value)) + '\n'
  if (failed) process.stderr.write(line)
  else process.stdout.write(line)
}
export function report(e: unknown) {
  output(problem(e), true)
  process.exitCode = 1
}
