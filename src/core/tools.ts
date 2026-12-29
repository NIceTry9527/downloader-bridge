import type { Tool } from './schemas.js'
export const descriptions: Record<Tool, string> = {
  downloader_detect:
    'Detect local executables and test their API without creating tasks. installed=null is inconclusive. Only identity=verified attributes an endpoint to an application. Never returns credentials.',
  downloader_test: 'Check one local downloader. Does not submit a download.',
  downloader_settings:
    'Show current non-sensitive preferences. Open the native preferences form when available.',
  download_add:
    'Queue an explicit HTTP(S) direct URL, magnet URL, absolute torrentPath or local inputRef. No page resolution. Never approve on behalf of the user. Track the returned id with download_wait.',
  download_list:
    'List tasks on the selected or default downloader. Sizes are bytes, speed is bytes/s and ETA is seconds.',
  download_status: 'Read task progress or failure guidance using its id.',
  download_pause: 'Pause a running task.',
  download_resume: 'Resume a paused task.',
  download_remove:
    'Remove a task without deleting data by default. File deletion requires a separate human decision and downloader support.',
  download_retry:
    'Resubmit a recently failed task with corrected userAgent, referer or headers. Respects manual mode.',
  download_pending: 'Show redacted pending tasks from this session.',
  download_cancel: 'Discard a pending task from this session.',
  download_wait:
    'Wait for completion. Repeat if still running. Only the originating live session receives progress.',
}
export const names = Object.keys(descriptions) as Tool[]
