import type { Endpoint, Input, Status } from './types.js'
export interface Application {
  name: string
  files: string[]
  engines?: string[]
  configId?: string
  searchPath?: boolean
  optionalProduct?: boolean
}
export interface EngineOwner {
  major?: number
  parent?: { pid: number; ports: number[] }
}
export interface Adapter {
  id: string
  label: string
  ports: number[]
  locations: string[]
  applications?: Application[]
  capabilities: readonly string[]
  bindDesktop?(endpoint: Endpoint, owner: EngineOwner, settingsFile?: string): Promise<void>
  detect(endpoint: Endpoint): Promise<boolean>
  testConnection(endpoint: Endpoint): Promise<boolean>
  add(endpoint: Endpoint, input: Input): Promise<string>
  status(endpoint: Endpoint, id: string): Promise<Status>
  list(endpoint: Endpoint): Promise<Status[]>
  pause(endpoint: Endpoint, id: string): Promise<void>
  resume(endpoint: Endpoint, id: string): Promise<void>
  remove(endpoint: Endpoint, id: string, deleteFiles?: boolean): Promise<void>
}
