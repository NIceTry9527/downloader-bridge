import { ariaAdapter } from '../protocols/aria2-rpc.js'
const current = 'dev.aninsomniacy.rayburst'
const legacy = 'com.motrix.next'
export default ariaAdapter(
  'rayburst',
  'Rayburst / Motrix Next',
  [29100],
  [current, legacy].flatMap((id) => [
    'local:' + id + '/engine/aria2.conf',
    'roaming:' + id + '/config.json',
    'local:' + id + '/config.json',
    'data:' + id + '/config.json',
  ]),
  [
    {
      name: 'Rayburst',
      configId: current,
      files: ['Rayburst/Rayburst.exe'],
      engines: ['aria2-next.exe'],
    },
    {
      name: 'MotrixNext',
      configId: legacy,
      files: [
        'MotrixNext/motrix-next.exe',
        'MotrixNext/MotrixNext.exe',
        'Motrix Next/Motrix Next.exe',
        'Motrix Next/motrix-next.exe',
      ],
      engines: ['motrix-next-engine.exe', 'aria2c.exe', 'aria2-next.exe'],
    },
  ],
)
