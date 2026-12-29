import type { Tool } from '../core/schemas.js'
export function card(name: Tool) {
  return {
    card: 'generic',
    title: name,
    kind: [
      'download_status',
      'download_list',
      'download_pending',
      'downloader_settings',
      'downloader_detect',
    ].includes(name)
      ? 'read'
      : 'execute',
  }
}
