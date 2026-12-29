#!/usr/bin/env node
import { Bridge } from '../core/bridge.js'
import { report } from '../security/logger.js'
import { show } from './output.js'
import { command } from './commands.js'
async function main() {
  const args = process.argv.slice(2)
  if (!args[0] || ['help', '--help', '-h'].includes(args[0])) {
    show({
      name: 'downloader-bridge',
      version: '0.1.2',
      usage: 'downloader-bridge <command> [--json]',
      commands: [
        'mcp',
        'detect',
        'test <downloader>',
        'add <URL> | --torrent <file> | --stdin [--wait | --detach]',
        'list',
        'status|pause|resume|remove|wait <id>',
        'session (JSON Lines: add, pending, confirm, cancel, retry, wait, remove, delete-files, ...)',
        'config get|set|secret|clear-secret|adopt',
        'purge',
      ],
      options: [
        '--downloader',
        '--directory',
        '--filename',
        '--user-agent',
        '--referer',
        '--header',
        '--connections',
        '--delete-files',
      ],
    })
    return
  }
  if (args[0] === '--version') {
    show({ version: '0.1.2' })
    return
  }
  if (args[0] === 'mcp') {
    await (await import('../mcp/server.js')).serve()
    return
  }
  const bridge = new Bridge()
  try {
    if (args[0] === 'session') {
      await (await import('../runtime/session.js')).session(bridge)
      return
    }
    show(await command(bridge, args), args.includes('--json'))
  } finally {
    bridge.close()
  }
}
main().catch(report)
