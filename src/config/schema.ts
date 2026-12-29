import { z } from 'zod'
import { registry } from '../core/registry.js'
import { localPath } from '../security/validation.js'
export const mode = z.enum(['manual', 'auto'])
export const port = z.number().int().min(1).max(65535)
export const name = z.string().refine((x) => registry.has(x))
export const secret = z
  .string()
  .min(1)
  .max(1024)
  .regex(/^[^\r\n\0]+$/)
export const directory = z
  .string()
  .max(1500)
  .refine((v) => !v || !!localPath(v))
export const connection = z.strictObject({
  requireOwner: z.boolean().optional(),
  port: port.optional(),
  mode: z.enum(['manual', 'auto', 'inherit']).optional(),
  credentialRef: z
    .string()
    .regex(/^rpc-[a-z0-9-]+$/)
    .optional(),
})
export const schema = z.strictObject({
  mode: mode.default('manual'),
  defaultDownloader: z.union([name, z.literal('first')]).default('first'),
  directory: directory.default(''),
  history: z.boolean().default(false),
  downloaders: z.record(name, connection).default({}),
})
export type Settings = z.infer<typeof schema>
