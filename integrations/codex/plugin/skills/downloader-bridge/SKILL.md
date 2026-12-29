---
name: downloader-bridge
description: Use for explicit downloads, local downloader setup, and checking progress. Works with the downloader-bridge MCP server.
---

For setup, call downloader_settings to open the host's native preferences form. Test the desired downloader with downloader_test. If a form is unavailable, point to Settings → MCP servers and explain the available non-secret configuration. Do not open a web panel.

Only submit direct HTTP or HTTPS links, magnets or local torrent files explicitly provided by the user. Do not extract links, obtain credentials, or evade access restrictions. Prefer a one-time inputRef when available. Never repeat headers, query strings or private paths.

Call download_add once. If confirmation is required, wait for a human. Never confirm using a shell or change the mode on the user's behalf. Use download_wait with short timeouts until the job finishes or the user stops tracking it. Report the final result once. Treat timeouts as uncertain and check status before any resubmission. On a failed task use download_retry only with authorized corrections. Preserve files by default.
