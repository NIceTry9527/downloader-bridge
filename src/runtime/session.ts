import type { Bridge } from '../core/bridge.js'
import { output } from '../security/logger.js'
import { problem, fail } from '../core/errors.js'
import { owner, commandName } from '../cli/commands.js'
import { requests } from './local-ipc.js'
export async function session(b: Bridge) {
  const off = b.events.on((o, v) => {
    if (o === owner) output({ event: 'settled', task: v })
  })
  for await (const line of requests()) {
    if (line === 'exit') break
    try {
      const raw = JSON.parse(line)
      const { command, args = {} } = raw
      if (command === 'confirm' || command === 'delete-files') {
        if (!process.stdin.isTTY || !process.stderr.isTTY) fail('CONFIRM')
        output(
          command === 'confirm'
            ? await b.approve(args.id, owner)
            : await b.decideDelete(args.ticket, true),
        )
      } else if (command === 'purge') output(await b.purge())
      else output(await b.call(commandName(command), args, { owner }))
    } catch (e) {
      output(problem(e))
    }
  }
  off()
}
