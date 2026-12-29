# downloader-bridge 0.1.2

> ## 🌐 [👉 点击切换到中文版 README](README.zh-CN.md)

<!-- Paste directly below the language-switch button at the top of README.md (v0.1.2). Do not replace the whole file with the local v0.1.0 README. -->

![Downloader Bridge settings page in DeepSeek Harness (demo data)](docs/screenshots/settings.png)

![downloader-bridge CLI output (demo)](docs/screenshots/cli.png)

The settings page lives inside DeepSeek Harness; the same bridge is available as an MCP server and a CLI. Screenshots use fictional demo data. See [CHANGELOG.md](CHANGELOG.md) for release notes.



[简体中文](README.zh-CN.md) · MIT · Windows first · Node.js 22.18.0 or newer

Send explicit download requests to local applications you already have. A single package supplies a standard MCP stdio server, a CLI and a DeepSeek Harness plugin. Approval is manual by default. History starts off. The package contains no download engine and starts no external settings panel.

Go straight to [DeepSeek Harness](#deepseek-harness) for a DSH-only installation. [Codex](#codex) has direct MCP and local plugin options.

## Before you start

- Keep `downloader-bridge-0.1.2.tgz` in a stable directory. Run the PowerShell examples there. This release has not been published to npm. Use the supplied archive. The package manager needs to resolve dependencies on first install.
- Open your own downloader and enable its local RPC or API. Restrict its listener to `127.0.0.1`. The bridge never changes downloader settings. Its API client uses IPv4 loopback only, with no remote host, proxy or custom endpoint path.
- DSH, MCP and CLI normally share the current Windows user's settings and stored credential references. Each process owns its own queue, input references, retry context and notifications. To override storage, pass the same dedicated absolute `DOWNLOADER_BRIDGE_HOME` to each host. Keep it separate from your downloads.

### CLI and generic MCP setup

```powershell
npm install --global .\downloader-bridge-0.1.2.tgz
downloader-bridge --version
downloader-bridge config get
downloader-bridge detect --json
```

`downloader-bridge mcp` waits silently for protocol input. Restart the Agent after installation so it can see the updated PATH. If a Windows client cannot start the npm shim, use Node directly.

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
node $entry --version
```

Merge the following entry into an existing `mcpServers` object and preserve other services. For the direct Node launch, set `command` to `node` and `args` to `["<ABSOLUTE_CLI_ENTRY>", "mcp"]`. Forward slashes work in Windows JSON paths.

```json
{
  "mcpServers": {
    "downloader-bridge": { "command": "downloader-bridge", "args": ["mcp"] }
  }
}
```

## DeepSeek Harness

This release targets DSH `0.2.3-alpha.4` on Windows. No global CLI installation is needed for DSH alone. Open your usual DSH entry point once to initialize the profile, identify its actual name, then fully quit that instance.

**Fully exit DSH before upgrading.** Let current work finish, quit the desktop app and tray, press Ctrl+C in terminals running `dsh` or `dsh web`, and stop any remaining DSH instance using the profile. Closing a window or browser tab can leave files locked. If pnpm reports `EPERM`, `EBUSY` or a rename failure, the profile manifest can still point at the old package while `node_modules` already has the new one. Leave unrelated Node processes alone.

**Choose the profile you run.** `app` and `web` have separate plugin lists even when their interfaces look alike. Enter `app` for `dsh --profile app` or `web` for `dsh web`. Desktop launchers may use `desktop` or a custom name. Check your launcher. An installation in a different profile will be invisible in your settings. The commands below list initialized profiles first. If yours is missing, check the launcher and `DSH_HOME`. A typo in an unchecked command can initialize a new profile.

```powershell
$pkg = (Resolve-Path -LiteralPath .\downloader-bridge-0.1.2.tgz -ErrorAction Stop).Path
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }
$root = Join-Path $dshHome 'profiles'
$profiles = @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction Stop |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'package.json') -PathType Leaf } |
    Select-Object -ExpandProperty Name)
$profiles
$profileName = Read-Host 'Enter the active profile name, e.g. app or web'
if ($profileName -cnotin $profiles) { throw 'Unknown profile. Check the name and DSH_HOME.' }
dsh --version
if ($LASTEXITCODE -ne 0) { throw 'DSH version check failed.' }
dsh plugin --profile $profileName add $pkg
if ($LASTEXITCODE -ne 0) { throw 'Installation failed. Fully exit DSH and retry before restarting.' }

$dir = Join-Path $root $profileName
$manifest = Get-Content -LiteralPath (Join-Path $dir 'package.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$installed = Get-Content -LiteralPath (Join-Path $dir 'node_modules/downloader-bridge/package.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$spec = [string]$manifest.dependencies.'downloader-bridge'
$bundles = @($manifest.dsh.profile.bundles | Where-Object { $_ -ceq 'downloader-bridge' })
if (!$spec.StartsWith('file:') -or [IO.Path]::GetFullPath($spec.Substring(5)) -ne $pkg -or
    $installed.name -cne 'downloader-bridge' -or $installed.version -cne '0.1.2' -or $bundles.Count -ne 1) {
    throw 'Dependency, installed package or bundle mismatch. Repair before restarting.'
}
$dump = dsh --profile $profileName --dump-config | Out-String
if ($LASTEXITCODE -ne 0 -or $dump -notmatch 'downloader-bridge') { throw 'Plugin missing from the effective configuration. Repair before restarting.' }
Write-Output "OK  $profileName  downloader-bridge  $($installed.version)"
```

**Run the same commands for a fresh installation or an upgrade.** DSH records the local tarball as a `file:` dependency. The check compares its path, installed version, single bundle entry and effective configuration. Restart through the usual launcher or `dsh --profile $profileName` only after seeing `OK  <profile>  downloader-bridge  0.1.2`.

**If pnpm fails or versions disagree**, leave DSH closed. Check the tray and server terminals, keep both archives and repeat the entire block for the same profile. If the mismatch persists, back up its configuration and lockfile, run `dsh plugin --profile $profileName remove downloader-bridge`, verify exit code 0 and repeat the install and checks. Preserve the profile, avoid manual version edits and avoid `--from-default-profile` on an existing profile. The global CLI version is independent of DSH.

1. The installer adds the package to `dsh.profile.bundles`. The package uses `dsh.bundle.patch` to reference `cordis.patch.yml`. No hand-edited bundle list or additional MCP registration is needed.
2. Open the account menu, then **Settings → Downloader Bridge**. The same component is registered in plugin configuration. DSH renders the page inside its web UI. Headless and TUI profiles do not have this page.
3. Choose **Detect** or **Test connection**. Testing reads version or service information only. Select **Use detected settings** to pin a successful result and store the available key. Enter the actual port before entering a key. Motrix and Rayburst reject a manually supplied key without a port. The host is read-only.
4. Save the default downloader, directory and mode. Each adapter can inherit or override the global mode. To verify, ask the Agent to run `downloader_detect` and `download_list`. Review the masked source, filename, size hint, destination and downloader in **Pending** before approving a manual request.
5. For sensitive inputs, paste a direct URL or a `download_add` JSON object into **Private input**. Share only the resulting `inputRef` with the running DSH instance. Treat it as a temporary secret. It expires in ten minutes, is consumed once and is cleared on purge or process exit.

The settings route uses DSH's owner-authenticated `connection.fetch.register`. It requires JSON POST with a custom header and disables response caching. The plugin attaches a `jobs.start` job to the originating session. When no controller is available, use the returned `monitor=download_wait` fallback. Stopping tracking leaves the download alone.

To uninstall, run `dsh plugin --profile $profileName remove downloader-bridge` and restart that profile. Keep the local tarball available for pnpm reinstalls.

## Codex

Choose one registration method. The following direct registration avoids Windows shim lookup. Check the entry under **Settings → MCP servers** or run `/mcp` in an interactive CLI session.

```powershell
npm install --global .\downloader-bridge-0.1.2.tgz
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
node $entry --version
codex mcp add downloader-bridge -- node $entry mcp
codex mcp get downloader-bridge
codex mcp list
codex
```

For a manual configuration in `~/.codex/config.toml` use this alternative. A copy is in `integrations/codex/config.example.toml`. Restart Codex after registration changes.

```toml
[mcp_servers.downloader-bridge]
command = "downloader-bridge"
args = ["mcp"]
startup_timeout_sec = 20
tool_timeout_sec = 330
```

For the optional local marketplace and skill, install the tgz globally first and keep `downloader-bridge` on PATH. Skip direct registration when using the plugin.

```powershell
Expand-Archive .\downloader-bridge-0.1.2-source.zip -DestinationPath .\bridge-src
$repo = (Resolve-Path .\bridge-src\downloader-bridge-0.1.2).Path
codex plugin marketplace add $repo
codex plugin add downloader-bridge@downloader-bridge-local
codex mcp list
```

To verify in a fresh conversation, ask the Agent to call `downloader_settings`, wait for your choice, then call `downloader_test` for aria2 without adding a task. Interactive clients supporting MCP elicitation can edit mode, default downloader, directory, minimal history, ports and per-adapter modes. Download and permanent deletion use separate confirmations. Port `0` means automatic. Clear a bound credential before changing the port in this form.

Codex CLI 0.180.0 App Server was tested with `on-request` approvals. Its API delivered and accepted settings and confirmation forms. The `never` policy suppressed the form during testing. Desktop rendering depends on the client. The public plugin interface did not document adding an arbitrary settings sidebar section. Codex manages MCP registration in native settings and requests detailed preferences inside a conversation. No separate browser panel is required. Keep keys out of TOML, conversations and MCP forms.

Use `codex mcp remove downloader-bridge` for a direct registration. Remove marketplace installations through plugin management.

## Claude Code

Install the CLI above. Use the `mcpServers` fragment in `integrations/claude-code.json` or run the following commands.

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
claude mcp add --transport stdio --scope user downloader-bridge -- node $entry mcp
claude mcp get downloader-bridge
claude mcp list
```

Open `/mcp` and ask for `downloader_detect`. Review and approve trusted project configurations if you use `.mcp.json`.

## Gemini CLI

After CLI installation, run these commands or merge `integrations/gemini-cli.json` into `~/.gemini/settings.json`.

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
gemini mcp add -s user -t stdio downloader-bridge node $entry mcp
gemini mcp list
```

Open `/mcp` in Gemini and call `downloader_test` for your running downloader. Check the installed client's help if older command options differ.

## Cursor

Install the CLI and merge `integrations/cursor.json` into the project's `.cursor/mcp.json` or your `~/.cursor/mcp.json`. Open an existing user file with `notepad (Join-Path $HOME '.cursor/mcp.json')`. Enable the server in Cursor's MCP or Tools & Integrations settings. Check the tool list and ask the chat to run `downloader_detect`. Use the direct Node entry above if necessary.

## Pi

After CLI installation, check `pi mcp --help`. With native MCP support use the following commands or merge `integrations/pi.json` into `~/.pi/agent/mcp.json`.

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
pi mcp add downloader-bridge -- node $entry mcp
pi mcp list
pi mcp show downloader-bridge
```

Open `/mcp` in a Pi session or run `pi mcp call downloader-bridge downloader_detect '{}'`. For older distributions without `pi mcp`, call `downloader-bridge detect --json` and `downloader-bridge list --json` from the Agent's shell. The Claude Code, Gemini CLI, Cursor and Pi examples have not been run on those four clients.

## Supported downloaders

| Application and ID | Port | Configuration and discovery | Coverage |
| --- | --- | --- | --- |
| aria2 · `aria2` | 6800 | Enable JSON-RPC at `/jsonrpc`. Looks for `rpc-listen-port` and `rpc-secret` in `.aria2/aria2.conf` and common configuration folders. Supply the raw secret. The adapter adds `token:`. | Real process and mock |
| Rayburst / Motrix Next · `rayburst` | 29100 as a reference | Identifies `aria2-next` and legacy engines. Reads `engine/aria2.conf` or `preferences.rpcListenPort` and `preferences.rpcSecret` from `config.json`. | Source, simulated processes and mock RPC |
| Motrix · `motrix` | Engine reference 16800, MDXP discovered | Motrix 2 on Windows uses application task IDs. Legacy versions retain aria2 JSON-RPC. See below for discovery. | Real 2.7.2 add, list, completion, remove and file check. Legacy tasks use mock RPC |
| Gopeed · `gopeed` | 9999 or dynamic | Enable the local API and supply the actual port and API token. Looks for common JSON settings and local listeners of the Windows Gopeed process. Uses `/api/v1/info` and `X-Api-Token`. | Mock REST |

Without a pinned port the bridge checks known read-only configuration files, application listeners and reference ports. Each key stays paired with its own record. Detection never launches an app, takes focus, scans port ranges or traverses whole drives.

- `installed=true` indicates an executable. On Windows the bridge checks common system and user installation roots, uninstall registrations, App Paths, application registrations and paths of relevant processes. It validates the executable format and file name. Motrix, Motrix Next and Rayburst also require matching product information. A directory, installer or old configuration alone is inconclusive. `null` means insufficient evidence.
- `connected=true` means the API responded successfully. `identity=verified` ties a listener to the application. For Motrix and Rayburst, discovery checks the engine's parent process or its location relative to a running application. A standalone aria2 service on 16800 cannot establish a Motrix connection. With `identity=unverified` the bridge withholds discovered keys and tasks from that candidate.
- `identity=manual` is an explicitly selected port with a protocol check only. `first` skips unverified manual Motrix and Rayburst connections. For portable installations or restricted systems, verify the port in the app, select the downloader explicitly, enter the port and test it. Known ownership conflicts block the connection. Process verification is Windows-specific. On other systems standalone aria2 and Gopeed may show `identity=protocol`. Manual setup is available there for legacy Motrix and Rayburst.
- Pins created via **Use detected settings** keep requiring ownership checks for verified endpoints. When upgrading from 0.1.0, review any Motrix or Rayburst port previously pinned in error. Saving an empty port restores detection and removes the credential bound to the old port.

### Motrix 2.7.2 on Windows

1. Open **Settings → Integration** in Motrix and enable **Connect browser extensions** (or **Allow external clients to connect**, depending on the view). Save and verify the default download directory. The browser extension and the Motrix CLI are optional.
2. Leave the Motrix port blank in Downloader Bridge or keep a correct **engine RPC port** such as 16800. Select **Test connection** and look for `MDXP`. With the CLI, run `downloader-bridge test motrix --json`. Check `connected=true`, `identity=verified` and `protocol=mdxp`. The engine uses `port`. The separately discovered `apiPort` belongs to Motrix and needs no manual entry.
3. Run `download_list` with `downloader=motrix` in DSH or MCP. For a live submission use the optional local test below. A `motrix:<application-task-id>` works across processes. Get fresh IDs from the list for older tasks. Legacy GIDs cannot be converted directly. The bridge returns up to the first 1000 tasks.

The installed Windows layout uses `%APPDATA%\Motrix\settings.json` for `engine.rpcPort`, `engine.rpcSecret` and `app.defaultSaveDir`. Discovery also checks the process and listener in `bridge\endpoint.json` against the parent of the engine. The rotating local token stays in memory and goes only to the verified `127.0.0.1` listener at `/mdxp`. Connection tests query the engine version and `engine/status`. The per-task destination takes priority over the bridge default, then the Motrix default. Legacy configuration files include `system.json`, `user.json` and `aria2.conf`.

Motrix 2 can retire completed engine GIDs while retaining its application records. If 0.1.1 reported `MISSING`, check completed tasks and the destination before resubmitting. On `MOTRIX_API` check the integration switch, engine port, process permissions and standard configuration directory. Submissions stop if the desktop endpoint cannot be verified. `REMOTE_MISSING` indicates a missing downloader record. `MISSING` applies to bridge sessions. Motrix 2 support requires Windows process verification and a readable standard configuration layout. Motrix may issue an additional metadata request to the source. The 4 MiB MDXP request limit applies after Base64 encoding of torrents.

### Rayburst paths

[Rayburst v4.1.4 startup](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/lib.rs) and [preferences](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src/stores/preference.ts) use `config.json` in the application data directory. Windows candidates include `%APPDATA%\dev.aninsomniacy.rayburst\config.json`. The [runtime engine code](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/engine/config.rs) also writes `%LOCALAPPDATA%\dev.aninsomniacy.rayburst\engine\aria2.conf`, which is checked first. [29100 is the upstream default](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/engine/lifecycle.rs). The actual listener takes precedence and there is no unconditional fallback to 16800. Older [Motrix Next](https://github.com/AnInsomniacy/rayburst/blob/v3.9.6/src-tauri/tauri.conf.json) has a separate `com.motrix.next` configuration. These paths and ports were checked against source and fixtures. Live Rayburst verification is pending.

Additional adapters are extension points only. This version has no qBittorrent, IDM, FDM, AB Download Manager, Thunder, BitComet, JDownloader, Neat Download Manager, EagleGet or Persepolis support. It rejects `thunder://`.

## Shared tools and behavior

| Tools | Arguments and purpose |
| --- | --- |
| `downloader_detect`, `downloader_test` | Optional `downloader` for detection, required for testing. Neither creates tasks. |
| `downloader_settings` | No arguments. Shows safe preferences, points to DSH settings or requests an MCP form when available. |
| `download_add` | Exactly one of `url`, `torrentPath` or `inputRef`. Optional `directory`, `filename`, `downloader`, `userAgent`, `referer`, `headers` object and `connections` from 1 to 16. |
| `download_pending`, `download_cancel` | List this session's pending tasks or cancel by `id`. No approval tool is exposed to the model. |
| `download_list`, `download_status` | List by optional `downloader` or read one `id`. Size and completion use bytes, speed uses bytes/s, progress uses percent, ETA uses seconds. Unknown progress and ETA can be null. |
| `download_pause`, `download_resume`, `download_remove` | Control by `id`. `deleteFiles` defaults to false. Only Gopeed can delete data after separate human approval. The aria2 family never deletes files through the filesystem. |
| `download_retry` | Use a failed `db-` ID in the original live session. Replace `userAgent`, `referer` or `headers` without repeating the URL. The current mode still applies. |
| `download_wait` | Takes `id` and optional `timeoutSeconds` from 1 to 300, default 30. Repeat while the task is running. |

- **Manual** keeps tasks in memory until approved. The preview omits intermediate paths and query values. Sizes can come from magnet `xl` and local torrent lengths. HTTP sources are never contacted in advance, so size may be unknown. Changing the target port invalidates the old approval. Clients without forms can only queue or cancel a manual request. Cancel and resubmit in DSH or an interactive terminal if necessary. A separate process cannot approve it.
- **Automatic** submits directly to the default or selected downloader. On definite HTTP 403 or network failures the running bridge may add a missing generic UA and `Accept` header, with at most two retries. It never invents identity, access credentials or referrers. It skips 401, 404, 429 and ambiguous submission timeouts. No page parsing or access-control bypass is included.
- **Notifications** use DSH jobs or a redacted standard MCP terminal message on the originating stdio connection. Some hosts hide messages. Use `download_wait` to collect the result reliably while connected. A shared MCP connection cannot distinguish separate host chats. When a process exits its downloader can continue, but bridge approval, retries and notifications stop.
- A live `db-…` ID follows automatic retries. Completion and removal release sensitive inputs. Failed input stays in memory for at most ten minutes for a corrected retry. A purge or exit also releases it. Use `aria2:<GID>` or the equivalent native ID across processes while the downloader retains the task. One-shot CLI commands return this form of ID.

## CLI examples

Run examples selectively. Replace `example.invalid` with a direct URL you have permission to download. `config secret` hides terminal input. Verify the ID before using `remove` on a real task.

```powershell
downloader-bridge config get
downloader-bridge config set defaultDownloader aria2
downloader-bridge config set directory (Join-Path $HOME 'Downloads')
downloader-bridge config set downloaders.aria2.port 6800
downloader-bridge config secret aria2
downloader-bridge test aria2
downloader-bridge config set mode manual
downloader-bridge add 'https://example.invalid/file.zip' -d aria2 --connections 4 --filename 'file.zip' --wait
downloader-bridge list aria2 --json
$id = 'aria2:<GID>'
downloader-bridge status $id
downloader-bridge pause $id
downloader-bridge resume $id
downloader-bridge wait $id --timeout 20
downloader-bridge remove $id
```

```powershell
downloader-bridge config set mode auto
downloader-bridge config set downloaders.gopeed.mode manual
downloader-bridge config set downloaders.gopeed.mode inherit
downloader-bridge config set mode manual
downloader-bridge config set downloaders.aria2.port auto
downloader-bridge config adopt rayburst
downloader-bridge config clear-secret aria2
downloader-bridge config set defaultDownloader first
downloader-bridge config set history false
```

- `add` also accepts `--torrent <absolute-path>`, `--directory`, `--user-agent`, `--referer`, repeatable `--header` and `--stdin`. An interactive terminal prompts for one hidden JSON line with `--stdin`. Prefer DSH private input or send a `download_add` JSON object through a private stdin pipe. Do not paste signed URLs, cookies or keys into shell history or scripts.
- Automatic `add` stays in the foreground by default. `--detach` returns immediately after submission and ends tracking. In manual mode type `y` at the interactive prompt and use `--wait` to remain connected. A noninteractive one-shot command cannot approve a request and exits nonzero, clearing its queue. `remove <id> --delete-files` requires separate confirmation.
- `downloader-bridge session` reads JSON Lines, maintains the in-process queue and emits `settled` events. Replace IDs with returned values. Approval requires an interactive terminal. Use `cancel` to discard a request, type `exit` alone to quit and use `retry` only after a recent failure.

```jsonl
{"command":"add","args":{"url":"https://example.invalid/file.zip","downloader":"aria2"}}
{"command":"pending"}
{"command":"confirm","args":{"id":"<db-id>"}}
{"command":"wait","args":{"id":"<db-id>","timeoutSeconds":15}}
{"command":"retry","args":{"id":"<failed-db-id>","userAgent":"<AUTHORIZED_UA>"}}
```

## Privacy and purge

- Inputs are restricted to direct HTTP/HTTPS URLs, valid magnets or local absolute `.torrent` paths up to 8 MiB. URL credentials, network shares, known cloud-drive domains and unsafe headers are rejected. No string check can establish that every arbitrary HTTP URL points to a file. Supply direct links only. There are no cloud-drive resolvers.
- The bridge never persists raw links, UA, Referer, headers, torrent data or queues. Output is centrally redacted. Custom headers are handed to your downloader for the intended source. Never include RPC keys in download headers. The host chat, shell, browser, operating system and downloader have independent retention policies. Check the downloader's own session and history settings.
- `%LOCALAPPDATA%/downloader-bridge/settings.json` contains ordinary preferences, the chosen default directory and credential references. Windows Credential Manager entries are scoped by settings location, downloader and port. Changing a saved port removes its previous reference. If the vault is unavailable the bridge warns and keeps a new key only for the current process. A one-shot command loses that key immediately on exit. Use existing downloader configuration or enter it again in DSH. There is no plaintext fallback.
- `config set history true` enables `history.jsonl` with filename, size, time and result only. Turning history off keeps earlier entries. Use `downloader-bridge purge` or **Clear local data**. Review `pending`, `contexts`, `inputs`, `history`, `credentials`, `references`, `logs`, `cache` and `failed`. Log and cache counts are normally zero. Failed credential deletions keep a reference for retry. Preferences, downloader configuration, tasks and files survive. Clear other live processes separately or close them.
- Optional overrides are `DB_MODE`, `DB_DOWNLOADER`, `DB_DIRECTORY`, `DB_ARIA2_PORT`, `DB_RAYBURST_PORT`, `DB_MOTRIX_PORT` and `DB_GOPEED_PORT`. Leave the corresponding override unset to use live settings changes.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Connection or authentication failure | Check the running application, enabled RPC, IPv4 loopback listener, real port and raw key. Gopeed may change ports after restart. |
| Port in use or protocol mismatch | Change the port inside the downloader, then test and save the new port. Never send keys to an unidentified service. |
| HTTP 403 or another failure | Check access rights, expiry, authorized UA, Referer and headers. Use `download_retry` for a correction. Resolve authorization on 401, check the link on 404 and wait on 429. After submission timeout check the list before resending. |
| No pending item or notification | Return to the same process and check forms, job support or `download_wait`. After restart only the downloader's own list survives. |
| Missing DSH settings | Match your running profile to the installation command. Check `app`, `web` and `desktop` carefully, inspect `--dump-config`, fully quit and restart through the usual entry point. |

## Development and verification

Run these in the extracted source root. The optional `node` checks require the specified DSH installation, Windows Credential Manager and the installed `aria2c`. On Windows, `check-ownership.mjs` launches a standalone aria2c on 16800 if free or a temporary port otherwise. It submits no tasks. The vault check writes and removes random test credentials in a temporary scope. The download check serves a temporary loopback fixture only.

```powershell
npm ci
npm run build
npm test
npm run verify
$dshRoot = Join-Path (Split-Path (Get-Command dsh).Path) 'node_modules/@deepseek-ai/dsh'
node scripts/check-dsh.mjs $dshRoot
node scripts/check-vault.mjs
node scripts/smoke-test.mjs
node scripts/check-ownership.mjs
npm pack
```

**Optional live acceptance check.** Run the following from the built source tree with Motrix 2.7.2 running and integration enabled. The script uses isolated bridge settings and a random 64 KiB loopback file. It calls the DSH tools, checks active and completed listings, one notification and byte equality, removes its own task and checks that the file remains. It then cleans its temporary directory. A failed check may leave the test task and file. Omit `$dshRoot` to skip the DSH job registry. To reproduce the standalone 16800 collision in isolation, exit Motrix before the separate ownership test.

```powershell
node scripts/check-motrix.mjs --real $dshRoot
```

| Path | Responsibility |
| --- | --- |
| `src/core`, `src/config` | Shared schemas, jobs, owner events, retries, settings and optional history. |
| `src/adapters`, `src/protocols`, `src/discovery` | One module per downloader, shared transports and read-only configuration discovery. Default-export an `Adapter` from a new module. The build generates the registry automatically. |
| `src/security` | Validation, credential handling, secondary approval, redaction and purge. |
| `src/mcp`, `src/cli`, `src/runtime` | Official MCP SDK server, command-line entry and long-lived session. |
| `src/dsh`, `client.js`, `cordis.patch.yml`, `locale` | DSH tools, notifications, authenticated settings, native UI and bundle. |
| `integrations`, `.agents/plugins` | Codex manifests, skill, local marketplace and Agent examples. |
| `tests`, `scripts` | Mock services, unit tests, protocol and local acceptance checks. |

## Interface references

[MCP](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation) · [DSH 0.2.3-alpha.4](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.3-alpha.4) · [dsh-aria2-rpc](https://github.com/Rosmeowtis/dsh-aria2-rpc) · [dsh-gopeed-downloader](https://github.com/Keridium/dsh-gopeed-downloader) · [Codex MCP](https://developers.openai.com/codex/mcp/) · [Codex plugins](https://developers.openai.com/codex/plugins/) · [Codex App Server](https://developers.openai.com/codex/app-server/) · [Claude Code](https://code.claude.com/docs/en/mcp) · [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) · [Cursor](https://cursor.com/docs/context/mcp) · [Pi](https://pi.dev/docs/latest/mcp) · [aria2](https://aria2.github.io/manual/en/html/aria2c.html#rpc-interface) · [Rayburst](https://github.com/AnInsomniacy/rayburst) · [Motrix](https://github.com/agalwood/Motrix) · [Gopeed](https://github.com/GopeedLab/gopeed) · [Motrix 2.7.2 MDXP](https://github.com/agalwood/Motrix/blob/v2.7.2/e2e/bridge/cli-pair-and-download.spec.ts) · [MDXP](https://github.com/motrixapp/mdxp) · [Motrix 2.7.2 completion cleanup](https://github.com/agalwood/Motrix/blob/v2.7.2/src/core/task/completed-engine-task-cleanup.ts)
