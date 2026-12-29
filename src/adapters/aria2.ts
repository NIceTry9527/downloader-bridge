import { ariaAdapter } from '../protocols/aria2-rpc.js'
export default ariaAdapter(
  'aria2',
  'aria2',
  [6800],
  [
    'home:.aria2/aria2.conf',
    'config:aria2/aria2.conf',
    'roaming:aria2/aria2.conf',
    'local:aria2/aria2.conf',
  ],
  [
    {
      name: 'aria2',
      files: ['aria2c.exe', 'aria2/aria2c.exe'],
      searchPath: true,
      optionalProduct: true,
    },
  ],
)
