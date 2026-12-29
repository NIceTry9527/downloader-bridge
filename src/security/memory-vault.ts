export class MemoryVault {
  private items = new Map<string, string>()
  get(ref: string) {
    return this.items.get(ref)
  }
  set(ref: string, value: string) {
    this.items.set(ref, value)
  }
  delete(ref: string) {
    return this.items.delete(ref)
  }
  clear() {
    this.items.clear()
  }
}
