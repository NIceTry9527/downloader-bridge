# downloader-bridge 0.1.2

> ## 🌐 [👉 Switch to English README](README.md)

<!-- 粘贴到 README.zh-CN.md（v0.1.2）顶部语言切换按钮下方。不要用本机 v0.1.0 的 README 整文件覆盖。 -->

![DeepSeek Harness 中的 Downloader Bridge 设置页（演示数据）](docs/screenshots/settings.png)

![downloader-bridge 命令行输出（演示）](docs/screenshots/cli.png)

设置页内嵌于 DeepSeek Harness；同一桥接器也可作为 MCP 服务与命令行使用。截图为虚构演示数据。版本记录见 [CHANGELOG.md](CHANGELOG.md)。



[English](README.md) · MIT · Windows 优先 · Node.js 22.18.0 或更高版本

把用户明确提供的下载地址交给本机已安装的下载器。一个包提供标准 MCP stdio 服务、命令行和 DeepSeek Harness 插件。首次使用默认手动确认，历史默认关闭。没有内置下载引擎，也不启动外部设置面板。

**使用 DSH 的用户可以直接跳到 [DeepSeek Harness](#deepseek-harness)**。如果只用 DSH，不需要全局安装 CLI。Codex 用户请看 [Codex](#codex)。

## 安装前

- 将 `downloader-bridge-0.1.2.tgz` 保存在固定目录，在该目录打开 PowerShell。包没有发布到 npm，第一次安装需要包管理器获取依赖。不要直接从公共注册表安装同名包。
- 先安装并打开自己的下载器，开启本机 RPC 或 API，限制监听到 `127.0.0.1`。桥接器不修改下载器配置。只有本机 IPv4 回环可用，不能填写远程主机、代理或自定义接口路径。
- DSH、CLI 与 MCP 默认读取同一 Windows 用户的设置和凭据。内存队列、临时引用、失败上下文和通知属于各自的进程。若使用 `DOWNLOADER_BRIDGE_HOME`，为各宿主指定相同的专用绝对目录。不要把它指向下载目录。

### 通用 CLI 与 MCP

```powershell
npm install --global .\downloader-bridge-0.1.2.tgz
downloader-bridge --version
downloader-bridge config get
downloader-bridge detect --json
```

`downloader-bridge mcp` 等待 MCP 客户端从标准输入发消息，直接启动后静默等待属于正常现象。安装后重开 Agent 让它继承 PATH。Windows 上如果宿主找不到 npm 的命令包装器，使用 `node` 直接启动入口。

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
node $entry --version
```

通用 stdio 配置如下。向现有文件的 `mcpServers` 合并同名项，保留其他服务。需要时把 `command` 改成 `node`，把 `args` 改成 `["<ABSOLUTE_CLI_ENTRY>", "mcp"]`。Windows 的 JSON 路径可使用正斜杠。

```json
{
  "mcpServers": {
    "downloader-bridge": { "command": "downloader-bridge", "args": ["mcp"] }
  }
}
```

## DeepSeek Harness

目标版本为 Windows 上的 `0.2.3-alpha.4`。仅使用 DSH 时无需全局安装 CLI。首次使用先从平常的入口启动一次 DSH，确认使用的 profile 名称，再完全退出该实例。

**升级前请完全退出 DSH。** 先等当前操作结束，退出桌面端和系统托盘，在运行 `dsh` 或 `dsh web` 的终端按 Ctrl+C，停止仍在使用该 profile 的后台实例。仅关闭窗口或网页可能仍有进程持有文件锁。此时 pnpm 可能报 `EPERM`、`EBUSY` 或重命名失败，导致 profile 的 `package.json` 仍指向旧包而 `node_modules` 已是新版。不要强退无关的 Node 进程。

**请核对 profile。** `app` 和 `web` 分别管理插件，两边的界面可能很像。若启动的是 `dsh --profile app`，就输入 `app`。若启动的是 `dsh web`，就输入 `web`。桌面启动器也可能使用 `desktop` 或自定义名称，以启动配置为准。安装到另一个 profile 后，当前设置页看不到插件。下面的命令先列出已初始化的 profile，输入时只填名称。若没看到目标，请检查 `DSH_HOME` 和启动入口，避免拼写错误导致意外创建新 profile。

```powershell
$pkg = (Resolve-Path -LiteralPath .\downloader-bridge-0.1.2.tgz -ErrorAction Stop).Path
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }
$root = Join-Path $dshHome 'profiles'
$profiles = @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction Stop |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'package.json') -PathType Leaf } |
    Select-Object -ExpandProperty Name)
$profiles
$profileName = Read-Host '输入当前使用的 profile 名称，例如 app 或 web'
if ($profileName -cnotin $profiles) { throw '未找到该 profile，请核对名称和 DSH_HOME' }
dsh --version
if ($LASTEXITCODE -ne 0) { throw '无法运行 DSH' }
dsh plugin --profile $profileName add $pkg
if ($LASTEXITCODE -ne 0) { throw '安装失败，请完全退出 DSH 后重试，暂勿启动' }

$dir = Join-Path $root $profileName
$manifest = Get-Content -LiteralPath (Join-Path $dir 'package.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$installed = Get-Content -LiteralPath (Join-Path $dir 'node_modules/downloader-bridge/package.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$spec = [string]$manifest.dependencies.'downloader-bridge'
$bundles = @($manifest.dsh.profile.bundles | Where-Object { $_ -ceq 'downloader-bridge' })
if (!$spec.StartsWith('file:') -or [IO.Path]::GetFullPath($spec.Substring(5)) -ne $pkg -or
    $installed.name -cne 'downloader-bridge' -or $installed.version -cne '0.1.2' -or $bundles.Count -ne 1) {
    throw '依赖、实际版本或 bundle 不一致，暂勿启动，请按下方步骤修复'
}
$dump = dsh --profile $profileName --dump-config | Out-String
if ($LASTEXITCODE -ne 0 -or $dump -notmatch 'downloader-bridge') { throw '组合配置未加载插件，请先修复' }
Write-Output "OK  $profileName  downloader-bridge  $($installed.version)"
```

**安装和升级共用上面的命令。** 本地包的依赖是 `file:` 加 tgz 路径。脚本会核对该路径、实际安装版本、唯一的 bundle 及最终配置。看到 `OK  <profile>  downloader-bridge  0.1.2` 后再从原入口重启，命令行可用 `dsh --profile $profileName`。

**安装失败或版本不一致时**，保持 DSH 关闭，检查托盘和服务端终端，保留新旧 tgz，重新执行整段命令并选择同一 profile。若仍有残留，先备份该 profile 的配置和锁文件，执行 `dsh plugin --profile $profileName remove downloader-bridge`，确认退出码为 0 后再执行上面的安装和检查。不要删除整个 profile、手改版本号或用 `--from-default-profile` 覆盖配置。全局 CLI 的版本不能证明 DSH 加载的版本。

1. 安装器将包加入该 profile 的 `dsh.profile.bundles`。包用 `dsh.bundle.patch` 引用 `cordis.patch.yml`，无需手改 profile 或再挂一份 MCP。
2. 从左下角账号菜单打开 **设置 → Downloader Bridge**。同一组件也注册在插件配置入口。这个页面在 DSH 内渲染。TUI 与 headless 没有 Web 设置页。
3. 点「自动探测」或某一栏的「测试连接」。测试只查询版本或服务信息。点击「确认使用探测结果」才固定端口和保存可用凭据。端口留空表示自动探测。手动填密钥时请先核对并填写实际端口，Motrix 和 Rayburst 会拒绝缺端口的密钥。主机只读。
4. 选择默认下载器、保存目录、模式并保存。每一栏可独立设为继承、手动或自动。验证时让 Agent 调用 `downloader_detect` 和 `download_list`。手动任务出现在「待确认」，确认前请检查来源、文件名、大小提示、目标和保存目录。
5. 私密地址可以在「私密输入」中粘贴直链或 `download_add` 参数 JSON，生成一次性 `inputRef`，只把引用交给当前 DSH 实例的 Agent。十分钟内使用，取用一次后失效。把引用当作临时机密。退出或清理会丢弃未用输入。

设置路由使用 DSH `connection.fetch.register` 的 owner 身份检查，仅允许带专用头的 JSON POST，响应禁止缓存。后台任务通过 DSH 的 `jobs.start` 归属到发起会话。若宿主未提供任务控制器，返回 `monitor=download_wait`。停止跟踪不会删除下载文件。

卸载时运行 `dsh plugin --profile $profileName remove downloader-bridge`，再重启相同 profile。请保留本地 tgz 以便 pnpm 后续重装。

## Codex

**选一种注册方式即可**。推荐以下直接注册方式。安装后从 Codex **设置 → MCP 服务器** 查看服务，或用 CLI 的 `/mcp` 查看工具。

```powershell
npm install --global .\downloader-bridge-0.1.2.tgz
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
node $entry --version
codex mcp add downloader-bridge -- node $entry mcp
codex mcp get downloader-bridge
codex mcp list
codex
```

如果手动编辑 `~/.codex/config.toml`，可改用以下配置。完整示例在 `integrations/codex/config.example.toml`。更改注册信息后重开 Codex。

```toml
[mcp_servers.downloader-bridge]
command = "downloader-bridge"
args = ["mcp"]
startup_timeout_sec = 20
tool_timeout_sec = 330
```

也可先全局安装 tgz，然后从源码压缩包加载本地插件和技能。不要与上面的直接注册并用。插件需要 PATH 中的 `downloader-bridge`。

```powershell
Expand-Archive .\downloader-bridge-0.1.2-source.zip -DestinationPath .\bridge-src
$repo = (Resolve-Path .\bridge-src\downloader-bridge-0.1.2).Path
codex plugin marketplace add $repo
codex plugin add downloader-bridge@downloader-bridge-local
codex mcp list
```

验证时在新会话输入「请调用 downloader_settings，等我选择设置，再用 downloader_test 测试 aria2，不要新建下载」。在支持 MCP elicitation 的交互会话里，设置表单可编辑模式、默认下载器、目录、历史以及各端口和模式。下载和永久删除分别请求确认。端口 `0` 表示自动探测。更改已绑定密钥的端口前请先清除密钥。

本版在 Codex CLI 0.180.0 的 App Server 上实测了 `on-request` 策略下的表单请求和回传。`never` 策略下本次测试没有发出交互表单。桌面端的具体呈现取决于客户端。公开插件接口未见注入任意设置侧栏的入口，因此 Codex 的原生设置页管理 MCP 注册，详细设置由会话内表单提供。没有独立网页或弹出的管理面板。不要把密钥写入 TOML、聊天或表单。

清除直接注册可运行 `codex mcp remove downloader-bridge`。通过插件方式安装时从插件管理页卸载。

## Claude Code

先完成通用 CLI 安装。可用 `integrations/claude-code.json` 的 `mcpServers` 片段，或运行以下命令。

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
claude mcp add --transport stdio --scope user downloader-bridge -- node $entry mcp
claude mcp get downloader-bridge
claude mcp list
```

在交互会话中用 `/mcp` 查看服务，再调用 `downloader_detect`。使用项目级 `.mcp.json` 时先审阅并允许可信配置。

## Gemini CLI

完成通用安装后运行以下命令，或把 `integrations/gemini-cli.json` 合并至 `~/.gemini/settings.json`。

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
gemini mcp add -s user -t stdio downloader-bridge node $entry mcp
gemini mcp list
```

在 Gemini CLI 中运行 `/mcp`，让 Agent 调用 `downloader_test` 并指定已开启的下载器。请先检查本机版本，旧版 CLI 的选项可能不同。

## Cursor

完成通用安装，将 `integrations/cursor.json` 的 `mcpServers` 合并到项目 `.cursor/mcp.json` 或用户 `~/.cursor/mcp.json`。在 PowerShell 中可用 `notepad (Join-Path $HOME '.cursor/mcp.json')` 编辑现有文件。在 Cursor 设置的 MCP 或 Tools & Integrations 页面启用服务，检查工具列表并从聊天调用 `downloader_detect`。无法启动时使用上面的 Node 绝对入口。

## Pi

先安装 CLI，并运行 `pi mcp --help`。具有内置 MCP 子命令的版本可运行以下命令，或合并 `integrations/pi.json` 至 `~/.pi/agent/mcp.json`。

```powershell
$entry = Join-Path (npm root -g) 'downloader-bridge/dist/cli/index.js'
pi mcp add downloader-bridge -- node $entry mcp
pi mcp list
pi mcp show downloader-bridge
```

Pi 会话中用 `/mcp` 查看工具，或运行 `pi mcp call downloader-bridge downloader_detect '{}'` 验证。旧版或不同分发若没有 `pi mcp`，请直接让 Agent 执行 `downloader-bridge detect --json` 和 `downloader-bridge list --json`。未对上述四个其他客户端逐一实机测试。

## 下载器配置

| 名称与 ID | 本机端口 | 发现和设置方式 | 验证范围 |
| --- | --- | --- | --- |
| aria2 · `aria2` | 6800 | 开启 JSON-RPC，路径 `/jsonrpc`。读取 `.aria2/aria2.conf` 及常用配置目录的 `rpc-listen-port`、`rpc-secret`。填写原始密钥，协议层自动添加 `token:` 前缀。 | 实机和模拟 |
| Rayburst / Motrix Next · `rayburst` | 29100 仅作参考 | 识别 `aria2-next` 或旧版引擎，读取 `engine/aria2.conf` 或 `config.json` 中的 `preferences.rpcListenPort`、`preferences.rpcSecret`。 | 源码、模拟进程与模拟 RPC |
| Motrix · `motrix` | 引擎参考端口 16800，MDXP 自动读取 | Windows 上 Motrix 2 使用应用级任务 ID，旧版保留 aria2 JSON-RPC。探测设置和本机接口的步骤见下文。 | 2.7.2 实机提交、列表、完成、移除与文件校验。旧版任务使用模拟 RPC |
| Gopeed · `gopeed` | 9999 或动态端口 | 开启本机 API，填写实际端口与 API Token。尝试识别常用 JSON 设置和 Windows 上 Gopeed 进程的本机监听端口。通过 `/api/v1/info` 验证，使用 `X-Api-Token`。 | 模拟 REST |

未固定端口时，桥接器只读检查已知配置、应用进程的监听端口和参考端口。每条配置里的密钥只与该条端口配对。探测不启动下载器，不切换窗口，不扫描端口段或整块磁盘。

- `installed=true` 表示找到了程序文件。Windows 下检查常用安装目录、用户安装目录、卸载注册表、App Paths、应用注册信息和相关运行进程的路径。程序要符合可执行文件格式和预期文件名。Motrix、Motrix Next 与 Rayburst 还需要匹配产品信息。空目录、安装包和残留配置均不能证明已安装。`null` 表示证据不足。
- `connected=true` 表示接口测试通过。`identity=verified` 表示核实了程序与监听端口的归属。Motrix 和 Rayburst 还会比对运行中的主程序与下载引擎的父进程或安装目录。独立 aria2 即使占用 16800，也不能冒充 Motrix。`identity=unverified` 时不向该候选端口发送自动读取的密钥或任务。
- `identity=manual` 表示手填端口，仅核实协议。`first` 略过这类未核实归属的 Motrix 和 Rayburst。便携版或系统权限受限时，先在下载器中核对端口，再显式选择该下载器、填写端口并测试。发现已知归属冲突会拒绝连接。非 Windows 系统没有本版的进程归属核验，独立 aria2、Gopeed 可显示 `identity=protocol`，旧版 Motrix 和 Rayburst 可手动配置。
- 选择「确认使用探测结果」绑定的已核实端口，后续仍需通过归属检查。由 0.1.0 升级时，如果曾经误选 Motrix 或 Rayburst，请核对旧版固定端口。要恢复探测，清空端口后保存，旧端口绑定的凭据也会移除。

### Motrix 2.7.2 实机配置

1. 打开 Motrix，在 **设置 → 集成** 中开启「连接浏览器扩展」（部分界面为「允许外部客户端连接」），保存设置。无需另装浏览器扩展或 Motrix CLI。先检查 Motrix 的默认下载目录。
2. 在 Downloader Bridge 的 Motrix 栏将端口留空，或填原来的**引擎 RPC 端口**。已有正确的 16800 绑定可以保留。点「测试连接」，应看到 `MDXP`。也可运行 `downloader-bridge test motrix --json`，确认 `connected=true`、`identity=verified`、`protocol=mdxp`。引擎端口为 `port`，应用接口端口为 `apiPort`，后者随 Motrix 发现，无需手填。
3. 在 DSH 或 MCP 调用 `download_list`，指定 `downloader=motrix`。若要复测发送，可运行文末的本机小文件验收。完成后用 `motrix:<应用任务ID>` 跨进程查询。旧记录请从列表取新 ID，旧版内核 GID 无法直接转换。桥接器最多返回当前列表的前 1000 条。

Windows 安装版只读检查 `%APPDATA%\Motrix\settings.json` 的 `engine.rpcPort`、`engine.rpcSecret` 和 `app.defaultSaveDir`。同时核对 `bridge\endpoint.json` 的 PID、监听端口及引擎父进程。只在内存读取 Motrix 自动轮换的本机令牌，随请求发送至经核实的 `127.0.0.1` 上的 `/mdxp`，不保存到桥接器。测试仅调用版本查询与 `engine/status`。下载目录按任务、桥接器默认、Motrix 默认的顺序选取。旧版仍检查 `system.json`、`user.json` 和 `aria2.conf`。

Motrix 2 会在完成后清除引擎 GID，应用保留自己的任务记录。0.1.1 若报 `MISSING`，先检查 Motrix 已完成列表和目录，避免重复下载。0.1.2 的 `MOTRIX_API` 表示未找到可信的本机应用接口，请检查集成开关、引擎端口、进程权限和配置目录。接口不可用时停止提交。`REMOTE_MISSING` 表示下载器已无该记录，`MISSING` 用于桥接器本地会话。Motrix 2 的自动适配依赖 Windows 进程核验及可读的标准配置目录。应用可能为读取元数据额外请求源站。其 MDXP 请求体上限 4 MiB，Base64 编码后较大的种子会被拒绝。

### Rayburst 路径核对

[Rayburst v4.1.4 的启动代码](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/lib.rs)和[偏好存储代码](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src/stores/preference.ts)使用应用数据目录中的 `config.json`。Windows 候选包括 `%APPDATA%\dev.aninsomniacy.rayburst\config.json`。[引擎配置代码](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/engine/config.rs)另写入 `%LOCALAPPDATA%\dev.aninsomniacy.rayburst\engine\aria2.conf`，桥接器先读此文件。[29100 来自上游默认值](https://github.com/AnInsomniacy/rayburst/blob/v4.1.4/src-tauri/src/engine/lifecycle.rs)。实际监听端口优先，不再固定回退到 16800。旧版 [Motrix Next](https://github.com/AnInsomniacy/rayburst/blob/v3.9.6/src-tauri/tauri.conf.json) 单独使用 `com.motrix.next` 配置。以上路径和端口通过源码与模拟样本核对，尚未在运行的 Rayburst 中实测。

第二、三档只预留适配器扩展点。qBittorrent、IDM、FDM、AB Download Manager、迅雷、BitComet、JDownloader、Neat Download Manager、EagleGet 和 Persepolis 均未接入。本版不接受 `thunder://`。

## 工具和模式

| 各入口共用工具 | 参数和用途 |
| --- | --- |
| `downloader_detect`、`downloader_test` | 前者可选 `downloader`，后者必填。仅探测连接。 |
| `downloader_settings` | 无参数。返回脱敏偏好，DSH 提供设置位置，支持表单的 MCP 宿主会请求编辑。 |
| `download_add` | `url`、`torrentPath`、`inputRef` 三选一，可附 `directory`、`filename`、`downloader`、`userAgent`、`referer`、`headers` 对象和 `connections`（1–16）。 |
| `download_pending`、`download_cancel` | 查看本会话的待确认任务，或按 `id` 取消。没有让模型自行批准的工具。 |
| `download_list`、`download_status` | 按可选 `downloader` 列表，按 `id` 查单项。大小和已完成量为字节，速度为字节/秒，进度为百分比，剩余时间为秒。未知时进度与 ETA 可为空。 |
| `download_pause`、`download_resume`、`download_remove` | 按 `id` 控制任务。`deleteFiles` 默认关闭，只有 Gopeed 支持经第二次人工确认的文件删除。aria2 系列从不通过文件系统删除文件。 |
| `download_retry` | 在原进程、原会话使用失败任务的 `db-` ID，可替换 `userAgent`、`referer` 和 `headers`，无需重贴链接。重发遵循当前模式。 |
| `download_wait` | `id` 和可选 `timeoutSeconds`（1–300，默认 30）。若仍在下载可再次调用。 |

- **手动**。任务在内存等候。确认界面仅展示域名和末尾文件名等安全预览，省略中间路径和查询值。磁力链可读 `xl`，部分本地种子可读长度。HTTP 不向源站预发请求，大小可显示未知。更改目标端口会使旧确认失效。无表单的 MCP 客户端只会排队，无法在另一进程中批准该任务。先取消，再从 DSH 或交互终端发起。
- **自动**。直接提交给默认或指定下载器。在原进程运行时，对已明确失败的 HTTP 403 或网络错误，最多补充两次缺失的通用 UA 或 `Accept`，不伪造身份、授权或来源，也不反复提交结果未知的请求。401、404、429 不自动重发。不支持从网页解析文件或绕过访问限制。
- **通知**。DSH 按发起会话建立后台任务。MCP 在当前 stdio 连接发出脱敏的标准终态消息，部分宿主不展示消息，推荐用 `download_wait` 持续收取结果。MCP 的隔离单位是连接，宿主复用连接时无法区分宿主内部聊天。连接或进程关闭后，下载器可继续运行，桥接器无法继续重试、确认或推送。
- 活动任务用 `db-…` 跟踪，自动重试后仍用同一 ID。成功或移除后释放敏感输入。失败后在内存最多留十分钟供修正，超时、进程退出或清理后失效。跨进程可用 `aria2:<GID>` 等 ID 查询下载器自身保留的任务。一次性 CLI 直接返回这种 ID。

## CLI 速查

下列示例按需选用，`example.invalid` 不会提供真实文件，需替换为有权下载的直链。`config secret` 在交互终端隐藏输入。`remove` 会操作真实任务，请先替换占位符并核对。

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

- `add` 还支持 `--torrent <绝对路径>`、`--directory`、`--user-agent`、`--referer`、可重复的 `--header` 和 `--stdin`。在交互终端使用 `--stdin` 时可隐藏输入一行 JSON。敏感输入优先用 DSH 私密输入，或让调用程序用匿名管道传入 `download_add` JSON。避免在命令行、脚本和历史中写密钥、带签名的 URL 或 Cookie。
- 自动模式的 `add` 默认保持前台直至结束，`--detach` 在提交后返回并结束跟踪。手动模式在交互终端输入 `y` 后提交，用 `--wait` 持续跟踪。非交互单次调用不能人工确认，返回非零状态并清空内存。`remove <id> --delete-files` 要求单独确认。
- `downloader-bridge session` 持续读取一行一个 JSON 对象，在同一进程中保留队列，发出 `settled` 事件。将下面的 ID 替换成上次返回的值，人工确认仅限交互终端。使用 `cancel` 取消、`exit`（单独一行）退出。仅在失败且仍在时限内时使用 `retry`。

```jsonl
{"command":"add","args":{"url":"https://example.invalid/file.zip","downloader":"aria2"}}
{"command":"pending"}
{"command":"confirm","args":{"id":"<db-id>"}}
{"command":"wait","args":{"id":"<db-id>","timeoutSeconds":15}}
{"command":"retry","args":{"id":"<failed-db-id>","userAgent":"<AUTHORIZED_UA>"}}
```

## 隐私与清理

- 只接收明确的 HTTP/HTTPS 直链、合法磁力链或本机绝对路径的 `.torrent` 文件（上限 8 MiB）。拒绝含登录信息的 HTTP 地址、网络共享路径、多种已知网盘域名和危险请求头。无法通过字符串可靠判断任意 HTTP 地址是不是直链，调用者须自行确认。没有网盘解析器。
- 桥接器不持久化原始地址、UA、Referer、请求头、种子内容或队列。统一脱敏输出，不记录原始异常。自定义请求头会交给下载器按你的请求发往目标，不能把 RPC 密钥放入下载请求头。Agent 聊天、终端历史、浏览器、操作系统和下载器本身的会话或日志由各自管理。请检查下载器自己的历史和会话保存策略。
- `%LOCALAPPDATA%/downloader-bridge/settings.json` 仅含普通偏好、用户选择保存的目录和凭据引用。密钥按目录、下载器和端口隔离到 Windows 凭据管理器。更改保存端口会移除旧引用。系统库不可用时给出警告，仅本进程使用，单次 CLI 退出即失效。可以使用下载器已有的本机配置或在 DSH 每次重新输入。绝不明文回退。
- `config set history true` 只记录文件名、大小、时间和结果到 `history.jsonl`。关闭不删除既有记录。运行 `downloader-bridge purge` 或使用设置里的「清理本地数据」，查看 `pending`、`contexts`、`inputs`、`history`、`credentials`、`references`、`logs`、`cache` 和 `failed`。没有桥接器日志、缓存文件时对应计数为零。若系统凭据删除失败，保留引用供重试。普通偏好、下载器配置、下载任务和文件保留。其他进程的内存要在该进程中清理或退出。
- 可选环境覆盖为 `DB_MODE`、`DB_DOWNLOADER`、`DB_DIRECTORY`、`DB_ARIA2_PORT`、`DB_RAYBURST_PORT`、`DB_MOTRIX_PORT`、`DB_GOPEED_PORT`。要使用设置页即时切换，请不要给对应字段设置环境覆盖。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 连接失败或 RPC 鉴权失败 | 检查下载器是否运行、RPC 是否开启、是否监听 IPv4 回环。确认实际端口，使用原始密钥。Gopeed 重启可能换端口。 |
| 端口占用或协议不符 | 在下载器内更改端口，再在桥接器测试并保存。不要向身份不明的端口发送密钥。 |
| 403 或其他失败 | 检查授权、过期时间、UA、Referer 和合法请求头。403 可用 `download_retry`。401 先解决授权，404 检查地址，429 等待限流解除。提交超时先查列表，避免重复。 |
| 无待确认项或收不到通知 | 回到发起任务的同一进程，检查表单策略、任务控制器或 `download_wait`。重启后只能查下载器的任务。 |
| DSH 未显示栏目 | 核对当前实例与安装命令的 profile 是否一致，特别是 `app`、`web` 和 `desktop`。检查 `--dump-config`，完全退出并从原入口重启。 |

## 源码与验证

源码包解压后进入项目根目录。可选的 `node` 验证脚本需要指定版本的 DSH、Windows 凭据管理器及本机已有的 `aria2c`。`check-ownership.mjs` 在 Windows 启动独立 aria2c 验证端口归属，优先使用空闲的 16800，占用时选用临时端口，不提交任务。凭据测试在随机作用域写入模拟值并清理。下载测试只使用临时本机文件和回环源站。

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

**可选实机验收。** 保持 Motrix 2.7.2 已运行并开启本机集成。在源码根目录运行下面的脚本。它使用独立桥接配置和 `127.0.0.1` 的随机 64 KiB 文件，调用 DSH 工具、核对活动和完成列表、检查一次完成回报、逐字节比较文件，再仅移除本次测试任务。确认文件保留后，脚本清理自己的临时目录。失败时可能保留测试任务和文件。省略 `$dshRoot` 可跳过 DSH 任务注册器检查。执行独立端口冲突测试时建议先退出 Motrix，方便复现只有独立 aria2 占用 16800 的场景。

```powershell
node scripts/check-motrix.mjs --real $dshRoot
```

| 目录或文件 | 职责 |
| --- | --- |
| `src/core`、`src/config` | 共享参数校验、任务、会话事件、重试、设置和可选历史。 |
| `src/adapters`、`src/protocols`、`src/discovery` | 每个下载器一个适配器，共用协议和只读配置探测。新增适配器文件默认导出 `Adapter`，`scripts/build.mjs` 自动生成注册表。 |
| `src/security` | 输入边界、凭据、二次确认、脱敏、清理。 |
| `src/mcp`、`src/cli`、`src/runtime` | MCP 官方 SDK 服务、CLI 与持续会话。 |
| `src/dsh`、`client.js`、`cordis.patch.yml`、`locale` | DSH 工具、任务回报、受鉴权设置路由、原生界面与 bundle。 |
| `integrations`、`.agents/plugins` | Codex 清单、技能、本地市场和其他 Agent 配置。 |
| `tests`、`scripts` | 模拟器、单元测试、协议与本机验收。 |

## 接口参考

[MCP](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation) · [DSH 0.2.3-alpha.4](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.2.3-alpha.4) · [dsh-aria2-rpc](https://github.com/Rosmeowtis/dsh-aria2-rpc) · [dsh-gopeed-downloader](https://github.com/Keridium/dsh-gopeed-downloader) · [Codex MCP](https://developers.openai.com/codex/mcp/) · [Codex plugins](https://developers.openai.com/codex/plugins/) · [Codex App Server](https://developers.openai.com/codex/app-server/) · [Claude Code](https://code.claude.com/docs/en/mcp) · [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) · [Cursor](https://cursor.com/docs/context/mcp) · [Pi](https://pi.dev/docs/latest/mcp) · [aria2](https://aria2.github.io/manual/en/html/aria2c.html#rpc-interface) · [Rayburst](https://github.com/AnInsomniacy/rayburst) · [Motrix](https://github.com/agalwood/Motrix) · [Gopeed](https://github.com/GopeedLab/gopeed) · [Motrix 2.7.2 MDXP](https://github.com/agalwood/Motrix/blob/v2.7.2/e2e/bridge/cli-pair-and-download.spec.ts) · [MDXP](https://github.com/motrixapp/mdxp) · [Motrix 2.7.2 完成记录清理](https://github.com/agalwood/Motrix/blob/v2.7.2/src/core/task/completed-engine-task-cleanup.ts)
