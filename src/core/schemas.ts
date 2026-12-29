import { z } from 'zod'
import { fail } from './errors.js'
import { name } from '../config/schema.js'
const short = z.string().min(1).max(2048)
const headers = {
  userAgent: short.optional(),
  referer: z.string().max(8192).optional(),
  headers: z.record(z.string(), z.string().max(8192)).optional(),
}
const select = { downloader: name.optional() }
const task = { id: z.string().regex(/^[a-zA-Z0-9:_-]{1,150}$/) }
export const addSchema = z.strictObject({
  ...select,
  url: z.string().min(1).max(16384).optional(),
  torrentPath: short.optional(),
  inputRef: short.optional(),
  directory: short.optional(),
  filename: z.string().min(1).max(240).optional(),
  connections: z.number().int().min(1).max(16).optional(),
  ...headers,
})
export const schemas = {
  downloader_detect: z.strictObject(select),
  downloader_test: z.strictObject({ downloader: name }),
  downloader_settings: z.strictObject({}),
  download_add: addSchema,
  download_list: z.strictObject(select),
  download_status: z.strictObject(task),
  download_pause: z.strictObject(task),
  download_resume: z.strictObject(task),
  download_remove: z.strictObject({ ...task, deleteFiles: z.boolean().optional() }),
  download_pending: z.strictObject({}),
  download_cancel: z.strictObject(task),
  download_retry: z.strictObject({ ...task, ...headers }),
  download_wait: z.strictObject({
    ...task,
    timeoutSeconds: z.number().int().min(1).max(300).optional(),
  }),
}
export type Tool = keyof typeof schemas
export const parse = (key: Tool, input: unknown) => {
  const parsed = schemas[key].safeParse(input)
  return parsed.success ? parsed.data : fail('INVALID')
}
export function jsonSchema(key: Tool) {
  const { $schema, ...data } = z.toJSONSchema(schemas[key], { target: 'draft-7', io: 'input' })
  return data
}
