window.__ModuleLoader__.load({
  id: 'downloader-bridge',
  factory(require) {
    const React = require('react'),
      h = React.createElement,
      { useState, useEffect } = React
    const css =
      '.db-root{color:inherit;font-size:14px;line-height:1.55;width:100%;min-width:0;max-height:100%;overflow:auto;box-sizing:border-box;padding:8px 20px 32px}.db-wrap{max-width:820px;margin:auto}.db-root *{box-sizing:border-box}.db-root h2{font-size:21px;letter-spacing:-.03em;margin:8px 0 4px}.db-root h3{font-size:15px;margin:0}.db-root p{margin:6px 0}.db-root .db-muted{opacity:.72;font-size:12px}.db-root .db-card{border-radius:14px;border:1px solid color-mix(in srgb,currentColor 15%,transparent);margin:12px 0;padding:16px;background:color-mix(in srgb,currentColor 2%,transparent);min-width:0}.db-root .db-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between}.db-root .db-fields{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));margin:12px 0}.db-root label{display:grid;gap:4px;min-width:0;font-size:12px}.db-root :is(input,select,textarea,button){color:inherit;background:transparent;font:inherit;border:1px solid color-mix(in srgb,currentColor 22%,transparent);border-radius:8px;padding:7px 10px;min-width:0}.db-root :is(input,select,textarea){width:100%;font-size:13px}.db-root select option{background:Canvas;color:CanvasText}.db-root button{cursor:pointer;font-size:13px}.db-root button:disabled{cursor:default;opacity:.5}.db-root button:hover{background:color-mix(in srgb,currentColor 7%,transparent)}.db-root .db-primary,.db-root .db-primary:hover{color:white;background:#126e63;border-color:#126e63}.db-root .db-risk{color:#d75846}.db-root .db-tag{border-radius:8px;font-size:12px;background:color-mix(in srgb,currentColor 8%,transparent);padding:3px 9px;overflow-wrap:anywhere}.db-root .db-ok{color:light-dark(#006658,#77dbc3);background:rgba(30,160,130,.12)}.db-root .db-note{position:sticky;top:0;z-index:1;background:Canvas;color:CanvasText;padding:9px 12px;border-inline-start:3px solid #159481;box-shadow:0 2px 8px #0001;overflow-wrap:anywhere}.db-root .db-list{overflow-wrap:anywhere}.db-root details>summary{cursor:pointer;font-weight:550}.db-root code{user-select:all}.db-root :focus-visible{outline:2px solid #169a89;outline-offset:2px}.db-root .db-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.db-root .db-block{margin:10px 0}.db-root .db-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}'
    const box = (cls, ...children) => h('div', { className: 'db-' + cls }, ...children)
    const opt = (key, text) => h('option', { key, value: key }, text)
    const field = (label, value, onChange, props = {}) =>
      h(
        'label',
        null,
        label,
        h('input', {
          value: value ?? '',
          autoComplete: 'off',
          spellCheck: false,
          onChange: (e) => onChange(e.target.value),
          ...props,
        }),
      )
    const select = (label, value, set, items) =>
      h(
        'label',
        null,
        label,
        h(
          'select',
          { value, onChange: (e) => set(e.target.value) },
          items.map(([v, t]) => opt(v, t)),
        ),
      )
    async function request(action, data) {
      const response = await fetch('./api/downloader-bridge.settings', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Downloader-Bridge': 'settings' },
        body: JSON.stringify({ action, data }),
      })
      const x = await response.json()
      if (!response.ok || !x.ok) throw Object.assign(new Error(), { safe: x.error })
      return x.result
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const zh = () =>
          !(ctx.locale.getSnapshot?.()?.locale ?? navigator.language ?? 'zh')
            .toLowerCase()
            .startsWith('en')
        function Page() {
          const t = (a, b) => (zh() ? a : b)
          const [s, set] = useState(null),
            [busy, lock] = useState(false),
            [note, tell] = useState(''),
            [checks, check] = useState({}),
            [tasks, queue] = useState({ items: [], deletions: [] }),
            [draft, stage] = useState(''),
            [ref, setRef] = useState(''),
            [purging, ask] = useState(false)
          const refresh = async () => queue(await request('queue'))
          useEffect(() => {
            let live = true
            const sync = async () => {
              try {
                const q = await request('queue')
                if (live) queue(q)
              } catch {
                if (live) tell(t('无法读取，请检查 DSH 会话。', 'Check the current DSH session.'))
              }
            }
            request('settings')
              .then((x) => {
                if (live) set(x)
              })
              .catch(() => tell(t('设置加载失败', 'Unable to load settings')))
            sync()
            const clock = setInterval(sync, 4000)
            return () => {
              live = false
              clearInterval(clock)
            }
          }, [])
          const act = async (fn) => {
            if (busy) return
            lock(true)
            tell('')
            try {
              const v = await fn()
              if (v?.error) tell(v.error)
              else if (v?.warning) tell(v.warning)
              else if (v?.saved) tell(t('已保存，即时生效。', 'Saved. Changes are active.'))
              await refresh()
            } catch (e) {
              tell(
                e.safe ||
                  t('请求未完成，请检查本机配置。', 'Request failed. Check local settings.'),
              )
            } finally {
              lock(false)
            }
          }
          const btn = (label, fn, kind = '') =>
            h(
              'button',
              {
                type: 'button',
                className: kind ? 'db-' + kind : '',
                disabled: busy,
                onClick: () => act(fn),
              },
              label,
            )
          const modes = [
            ['manual', t('手动确认', 'Manual')],
            ['auto', t('自动下载', 'Automatic')],
          ]
          if (!s) return h('p', { role: 'status' }, note || t('正在加载设置…', 'Loading…'))
          const row = (d, patch) =>
            set((current) => ({
              ...current,
              downloaders: current.downloaders.map((x) => (x.id === d.id ? { ...x, ...patch } : x)),
            }))
          const settings = (d) => ({
            id: d.id,
            port: d.port ? Number(d.port) : undefined,
            mode: d.mode,
            secret: d.secret || undefined,
            clear: !!d.clear,
          })
          const badge = (state) => {
            if (!state) return t('未测试', 'Untested')
            const app = state.installed
              ? t('已安装', 'Installed')
              : t('安装未核实', 'Install unverified')
            if (state.code === 'AUTH') return app + ' · ' + t('鉴权失败', 'Authentication failed')
            if (state.identity === 'manual')
              return (
                t('手动端口', 'Manual port') +
                ' · ' +
                (state.connected ? t('协议已连接', 'API connected') : t('未连接', 'Offline'))
              )
            if (state.code === 'UNVERIFIED') return app + ' · ' + t('端口未核实', 'Port unverified')
            if (!state.connected) return app + ' · ' + t('未连接', 'Offline')
            if (state.identity === 'verified')
              return state.protected
                ? t('已核实 · 带密钥连接', 'Verified · Connected with key')
                : t('已核实 · 已连接', 'Verified · Connected')
            return t('仅协议已连接', 'API connected only')
          }
          const sources = {
            manual: t('手动指定', 'Manual'),
            adopted: t('已确认的端口', 'Adopted port'),
            config: t('本机配置', 'Local configuration'),
            process: t('运行进程', 'Running process'),
            default: t('参考端口', 'Reference port'),
          }
          const records = s.downloaders.map((d) => {
            const state = checks[d.id]
            const connected = state?.connected
            const change = (patch) => {
              row(d, patch)
              check((v) => ({ ...v, [d.id]: undefined }))
            }
            return h(
              'section',
              { className: 'db-card', key: d.id },
              box(
                'bar',
                h('h3', null, d.label),
                box('tag' + (connected ? ' db-ok' : ''), badge(state)),
              ),
              box(
                'fields',
                field(t('主机', 'Host'), '127.0.0.1', () => {}, { readOnly: true }),
                field(t('端口', 'Port'), d.port, (v) => change({ port: v }), {
                  placeholder: t('自动 · 参考 ', 'Auto · e.g. ') + d.placeholder,
                  type: 'number',
                  min: 1,
                  max: 65535,
                }),
                select(t('模式', 'Mode'), d.mode, (v) => row(d, { mode: v }), [
                  ['inherit', t('继承全局设置', 'Inherit')],
                  ...modes,
                ]),
              ),
              box(
                'block',
                field(
                  d.id === 'gopeed' ? 'API Token' : t('RPC 密钥', 'RPC secret'),
                  d.secret,
                  (v) => change({ secret: v, clear: false }),
                  {
                    type: 'password',
                    autoComplete: 'new-password',
                    placeholder: d.clear
                      ? t('保存后清除', 'Clears on save')
                      : d.hasKey
                        ? t('已保存 · 留空不修改', 'Stored · leave blank to keep')
                        : t('自动读取或手动填写', 'Discover or enter manually'),
                  },
                ),
              ),
              state &&
                box(
                  'muted',
                  [
                    sources[state.source],
                    state.port,
                    state.protocol === 'mdxp' && 'MDXP · ' + state.apiPort,
                    state.error ||
                      (state.identity === 'manual'
                        ? t(
                            '仅测试指定的接口，未核实程序归属。',
                            'Only the selected API was tested. The application owner is unverified.',
                          )
                        : undefined),
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
              box(
                'bar',
                box(
                  'actions',
                  btn(t('测试连接', 'Test connection'), async () => {
                    const v = await request('test', settings(d))
                    check((c) => ({ ...c, [d.id]: v }))
                    return v
                  }),
                  d.hasKey &&
                    btn(t('清除密钥', 'Clear key'), () => change({ secret: '', clear: true })),
                  connected &&
                    state.source &&
                    !['manual', 'adopted'].includes(state.source) &&
                    btn(t('确认使用探测结果', 'Use detected settings'), async () => {
                      const v = await request('adopt', { id: d.id, expectedPort: state.port })
                      row(d, { port: state.port, hasKey: v.hasKey, secret: '', clear: false })
                      check((c) => ({ ...c, [d.id]: { ...state, source: 'adopted' } }))
                      return v
                    }),
                ),
                btn(
                  t('保存', 'Save'),
                  async () => {
                    const v = await request('save', settings(d))
                    row(d, { secret: '', clear: false, hasKey: v.hasKey, port: v.port })
                    return v
                  },
                  'primary',
                ),
              ),
            )
          })
          const pending = tasks.items.map((j) =>
            h(
              'div',
              { className: 'db-card db-list', key: j.id },
              h('strong', null, j.filename),
              box(
                'muted',
                [
                  j.domain,
                  j.target,
                  j.port,
                  j.size ? j.size + ' B' : t('大小未知', 'Unknown size'),
                ].join(' · '),
              ),
              h('p', null, j.sourcePreview),
              h('p', null, t('保存到 ', 'Save to '), j.saveTo),
              box(
                'actions',
                btn(t('取消', 'Cancel'), () => request('cancel', j.id)),
                btn(t('确认下载', 'Confirm download'), () => request('approve', j.id), 'primary'),
              ),
            ),
          )
          const deletes = tasks.deletions.map((j) =>
            h(
              'div',
              { key: j.ticket, className: 'db-card' },
              h(
                'strong',
                null,
                t('同时永久删除文件？', 'Permanently delete files too?') + ' ' + j.filename,
              ),
              box(
                'actions',
                btn(t('取消', 'Cancel'), () =>
                  request('delete', { ticket: j.ticket, approved: false }),
                ),
                btn(
                  t('确认删除文件', 'Confirm file deletion'),
                  () => request('delete', { ticket: j.ticket, approved: true }),
                  'risk',
                ),
              ),
            ),
          )
          return box(
            'root',
            h('style', null, css),
            box(
              'wrap',
              box('bar', h('h2', null, 'Downloader Bridge'), box('tag', 'v0.1.2')),
              box(
                'muted',
                t(
                  '仅连接本机。端口留空可自动探测。手填密钥前，请先填写下载器的实际端口。',
                  'Local only. Leave the port empty for detection. Enter the actual port before supplying a key.',
                ),
              ),
              note && h('div', { role: 'status', className: 'db-note' }, note),
              box(
                'card',
                h('h3', null, t('全局设置', 'General')),
                box(
                  'fields',
                  select(t('工作模式', 'Mode'), s.mode, (mode) => set({ ...s, mode }), modes),
                  select(
                    t('默认下载器', 'Default downloader'),
                    s.defaultDownloader,
                    (defaultDownloader) => set({ ...s, defaultDownloader }),
                    [
                      ['first', t('自动选择', 'First available')],
                      ...s.downloaders.map((d) => [d.id, d.label]),
                    ],
                  ),
                  select(
                    t('最小化历史', 'Minimal history'),
                    String(s.history),
                    (v) => set({ ...s, history: v === 'true' }),
                    [
                      ['false', t('关闭', 'Off')],
                      ['true', t('开启', 'On')],
                    ],
                  ),
                ),
                box(
                  'block',
                  field(
                    t('默认保存目录', 'Default directory'),
                    s.directory,
                    (directory) => set({ ...s, directory }),
                    { placeholder: t('留空使用下载器默认目录', 'Use downloader default') },
                  ),
                ),
                box(
                  'bar',
                  btn(t('自动探测', 'Detect'), async () => {
                    const { items } = await request('detect')
                    check(Object.fromEntries(items.map((x) => [x.downloader, x])))
                  }),
                  btn(
                    t('保存全局设置', 'Save preferences'),
                    () =>
                      request('globals', {
                        mode: s.mode,
                        history: s.history,
                        directory: s.directory,
                        defaultDownloader: s.defaultDownloader,
                      }),
                    'primary',
                  ),
                ),
              ),
              box(
                'bar',
                h('h3', null, t('待确认', 'Pending') + ' · ' + (pending.length + deletes.length)),
                btn(t('刷新', 'Refresh'), refresh),
              ),
              ...pending,
              ...deletes,
              h(
                'details',
                { className: 'db-card' },
                h('summary', null, t('私密输入 · 仅内存', 'Private input · memory only')),
                h(
                  'p',
                  { className: 'db-muted' },
                  t(
                    '粘贴直链或包含 url、headers 等字段的 JSON。将一次性 inputRef 交给当前 DSH 会话，十分钟有效。',
                    'Paste a direct link or JSON with url and headers. Share the one-time inputRef with this DSH session within ten minutes.',
                  ),
                ),
                box(
                  'block',
                  h('textarea', {
                    value: draft,
                    autoComplete: 'off',
                    spellCheck: false,
                    rows: 3,
                    onChange: (e) => stage(e.target.value),
                  }),
                ),
                btn(t('生成临时引用', 'Create reference'), async () => {
                  const v = draft.trim()
                  const r = await request('stage', v.startsWith('{') ? JSON.parse(v) : { url: v })
                  stage('')
                  setRef(r.inputRef)
                }),
                ref && h('p', null, 'inputRef ', h('code', null, ref)),
              ),
              ...records,
              box(
                'card',
                h('h3', null, t('隐私与存储', 'Privacy')),
                h(
                  'p',
                  { className: 'db-muted' },
                  t(
                    '清理内存任务、历史与桥接器凭据，保留下载文件和普通设置。',
                    'Clear pending jobs, history and bridge credentials. Keep downloaded files and preferences.',
                  ),
                ),
                purging
                  ? box(
                      'actions',
                      btn(t('取消', 'Cancel'), () => ask(false)),
                      btn(
                        t('确认清理', 'Confirm purge'),
                        async () => {
                          const r = await request('purge')
                          ask(false)
                          setRef('')
                          stage('')
                          check({})
                          set(await request('settings'))
                          tell(JSON.stringify(r))
                        },
                        'risk',
                      ),
                    )
                  : btn(t('清理本地数据', 'Clear local data'), () => ask(true), 'risk'),
              ),
            ),
          )
        }
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'downloader-bridge',
              order: 75,
              label: () => 'Downloader Bridge',
            },
            Page,
          ),
        )
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register({ name: 'plugins.bundle.config', key: 'downloader-bridge' }, Page),
        )
      },
    }
  },
})
