import { serve } from './common.mjs'
export async function go(t) {
  const task = {
    id: 'go_1',
    status: 'running',
    meta: { opts: { name: 'file.bin' }, res: { size: 42 } },
    progress: { downloaded: 21, speed: 3 },
  }
  return serve(t, ({ url, method }) => {
    if (url.endsWith('pause')) task.status = 'pause'
    if (url.endsWith('continue')) task.status = 'running'
    return {
      code: 0,
      data: url.endsWith('/info')
        ? { version: '1.9.3' }
        : method === 'POST'
          ? task.id
          : url.endsWith('tasks')
            ? [task]
            : task,
    }
  })
}
