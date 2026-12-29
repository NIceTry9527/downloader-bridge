import { homedir } from 'node:os'
import { join } from 'node:path'
export function locations(list: string[]) {
  const home = homedir(),
    env = process.env,
    mac = join(home, 'Library/Application Support')
  const roots: Record<string, string> = {
    home,
    roaming: env.APPDATA || (process.platform === 'darwin' ? mac : join(home, '.config')),
    local: env.LOCALAPPDATA || join(home, '.local/share'),
    config: env.XDG_CONFIG_HOME || join(home, '.config'),
    data: env.XDG_DATA_HOME || join(home, '.local/share'),
  }
  return [
    ...new Set(
      list.map((loc) => {
        const [key, rel] = loc.split(':')
        return join(roots[key], rel)
      }),
    ),
  ]
}
