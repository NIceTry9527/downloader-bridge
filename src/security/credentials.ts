import { MemoryVault } from './memory-vault.js'
import { entry } from './windows-vault.js'
import { fail } from '../core/errors.js'
export class Vault {
  readonly memory = new MemoryVault()
  constructor(readonly root: string) {}
  async get(ref: string, stored: boolean) {
    const v = this.memory.get(ref)
    if (v || !stored) return v
    try {
      return (await (await entry(this.root, ref)).getPassword()) ?? fail('SECRET')
    } catch {
      return fail('SECRET')
    }
  }
  async put(ref: string, value: string) {
    try {
      const record = await entry(this.root, ref)
      await record.setPassword(value)
      this.memory.delete(ref)
      return ref
    } catch {
      this.memory.set(ref, value)
      return undefined
    }
  }
  async remove(ref: string, stored: boolean) {
    const held = this.memory.delete(ref)
    if (!stored) return held
    try {
      return (await (await entry(this.root, ref)).deleteCredential()) || held
    } catch {
      return fail('SECRET')
    }
  }
}
