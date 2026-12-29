import type { Adapter } from '../core/adapter.js'
import type { Endpoint } from '../core/types.js'
import { api, createBody, normalizeTask } from '../protocols/gopeed-api.js'
import { remoteId } from '../protocols/local-http.js'
const test = async (e: Endpoint) => typeof (await api(e, 'info'))?.version === 'string'
const task = (id: string) => 'tasks/' + remoteId(id)
const gopeed: Adapter = {
  id: 'gopeed',
  applications: [{ name: 'Gopeed', files: ['Gopeed/Gopeed.exe'], optionalProduct: true }],
  label: 'Gopeed',
  ports: [9999],
  locations: [
    'roaming:gopeed/config.json',
    'roaming:Gopeed/gopeed.json',
    'config:gopeed/config.json',
    'home:.gopeed/config.json',
  ],
  capabilities: [
    'http',
    'https',
    'magnet',
    'torrent',
    'headers',
    'connections',
    'pause',
    'resume',
    'remove',
    'deleteFiles',
  ],
  detect: test,
  testConnection: test,
  async add(e, a) {
    return remoteId(await api(e, 'tasks', 'POST', await createBody(a)))
  },
  async list(e) {
    return (await api(e, 'tasks')).map(normalizeTask)
  },
  async status(e, id) {
    return normalizeTask(await api(e, task(id)))
  },
  async pause(e, id) {
    await api(e, task(id) + '/pause', 'PUT')
  },
  async resume(e, id) {
    await api(e, task(id) + '/continue', 'PUT')
  },
  async remove(e, id, files = false) {
    await api(e, task(id) + '?force=' + String(files), 'DELETE')
  },
}
export default gopeed
