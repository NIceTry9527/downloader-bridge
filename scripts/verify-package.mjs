import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
const meta = JSON.parse(readFileSync('package.json'))
assert.equal(meta.version, '0.1.2')
assert.equal(meta.license, 'MIT')
assert.equal(meta.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(meta.engines.dsh, '>=0.2.3-alpha.4 <0.3.0-0')
for (const path of [
  meta.dsh.bundle.patch,
  meta.main,
  meta.bin[meta.name],
  meta.exports['./client'],
  'icon.svg',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'integrations/codex/plugin/mcp.json',
  '.agents/plugins/marketplace.json',
  'integrations/codex/plugin/plugin.json',
  'integrations/codex/plugin/.codex-plugin/plugin.json',
  'integrations/codex/plugin/skills/downloader-bridge/SKILL.md',
])
  assert.ok(existsSync(path), path)
const { names } = await import('../dist/core/tools.js')
assert.equal(names.length, 13)
const { registry } = await import('../dist/core/registry.js')
assert.ok(registry.size >= 4)
process.stdout.write('Package metadata and entry points OK\n')
