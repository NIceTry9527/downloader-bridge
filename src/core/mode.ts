import type { Settings } from '../config/schema.js'
export function effectiveMode(settings: Settings, id: string) {
  const mode = settings.downloaders[id]?.mode
  return mode && mode !== 'inherit' ? mode : settings.mode
}
