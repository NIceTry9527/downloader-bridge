import { serve } from './common.mjs'
export async function aria(t) {
  const tasks = new Map()
  const received = []
  const server = await serve(t, ({ body: b }) => {
    const method = b.method.slice(6),
      args = b.params.slice()
    if (String(args[0]).startsWith('token:')) args.shift()
    const result = (x) => ({ id: b.id, jsonrpc: '2.0', result: x })
    if (method === 'getVersion') return result({ version: '1.37', enabledFeatures: [] })
    if (['addUri', 'addTorrent'].includes(method)) {
      const gid = String(tasks.size + 1).padStart(16, '0')
      tasks.set(gid, {
        gid,
        status: 'active',
        totalLength: '1024',
        completedLength: '512',
        downloadSpeed: '64',
        files: [{ path: '/private/PLACEHOLDER/f.bin', uris: [{ uri: 'hidden' }] }],
      })
      received.push(b)
      return result(gid)
    }
    if (method === 'tellActive') return result([...tasks.values()])
    if (['tellWaiting', 'tellStopped'].includes(method)) return result([])
    const task = tasks.get(args[0])
    if (!task) return { jsonrpc: '2.0', id: b.id, error: { code: 1, message: 'GID not found' } }
    if (method === 'tellStatus') return result(task)
    if (method === 'pause') task.status = 'paused'
    if (method === 'unpause') task.status = 'active'
    if (method === 'remove' || method === 'removeDownloadResult') tasks.delete(task.gid)
    return result(task.gid)
  })
  return { ...server, tasks, received, last: () => [...tasks.values()].at(-1) }
}
