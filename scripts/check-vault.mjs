// Explicit opt-in. The scope is a random temporary test directory, never an existing bridge profile.
import { Config, credentialName } from '../dist/config/store.js'
import { purge } from '../dist/security/purge.js'
import { entry } from '../dist/security/windows-vault.js'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
if (process.platform !== 'win32') throw Error('Requires Windows Credential Manager')
const dir = mkdtempSync(join(tmpdir(), 'db-vault-'))
const values = [
  ['aria2', 60312, randomUUID()],
  ['gopeed', 60313, randomUUID()],
]
try {
  const c = new Config(dir)
  for (const [name, port, value] of values) {
    const r = await c.update(name, port, 'inherit', value)
    assert.ok(r.hasKey && !r.warning)
  }
  for (const [name, port, value] of values) {
    assert.ok(!readFileSync(c.path, 'utf8').includes(value))
    assert.ok((await new Config(dir).credential(name, port)) === value)
    assert.ok((await c.credential(name, port + 1)) === undefined)
  }
  const r = await purge(new Config(dir))
  assert.equal(r.credentials, 2)
  assert.equal(r.references, 2)
  for (const [name, port] of values)
    assert.ok((await (await entry(dir, credentialName(name, port))).getPassword()) == null)
  process.stdout.write(
    'Windows Credential Manager OK · two isolated values written, read and removed\n',
  )
} finally {
  for (const [name, port] of values)
    await (await entry(dir, credentialName(name, port))).deleteCredential()
  rmSync(dir, { recursive: true, force: true })
}
