# Changelog / 更新日志

All notable changes to downloader-bridge are documented here. / 本文件记录 downloader-bridge 的重要变更。

## v0.1.2 — 2026-12-29

- EN: Motrix integration switched to the MDXP interface and verified on a real Motrix install (task submission tested end to end). Rayburst and Gopeed remain **not verified on real installs** — coverage is fixtures / mock RPC / mock REST only.
- 中文：Motrix 改用 MDXP 接口，并已在真实 Motrix 上实机验收（任务下发全链路通过）。Rayburst 与 Gopeed 仍**未实机验证**，仅有配置样本 / 模拟 RPC / 模拟 REST 覆盖。

## v0.1.1 — 2026-12-29

- EN: Fixed Motrix misdetection (a reachable aria2-family endpoint could be misidentified) and improved Rayburst endpoint probing.
- 中文：修复 Motrix 误判（aria2 系端点可达时可能被误认），改进 Rayburst 端点探测。

## v0.1.0 — 2026-12-29

- EN: Initial release. One package providing a standard MCP stdio server, a CLI, and a DeepSeek Harness (DSH) plugin with a native settings page. Manual approval by default, history off by default, no bundled download engine. Adapters for aria2, Rayburst / Motrix Next, legacy Motrix, and Gopeed; local loopback only; secrets kept in the OS credential store, never persisted in plaintext.
- 中文：首个版本。一个包同时提供标准 MCP stdio 服务、命令行与 DeepSeek Harness（DSH）插件（含原生设置页）。默认手动确认、历史默认关闭、无内置下载引擎。适配 aria2、Rayburst / Motrix Next、旧版 Motrix 与 Gopeed；仅连接本机回环；密钥存于系统凭据管理器，绝不明文落盘。
