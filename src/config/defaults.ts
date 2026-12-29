import { join } from 'node:path'
import { homedir } from 'node:os'
export function storeRoot() {
  return (
    process.env.DOWNLOADER_BRIDGE_HOME ||
    join(
      process.platform === 'win32'
        ? process.env.LOCALAPPDATA || homedir()
        : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'),
      'downloader-bridge',
    )
  )
}
