const messages: Record<string, string> = {
  INVALID: '参数无效，请检查链接类型、目录、文件名、请求头或端口。',
  ADAPTER: '未找到对应的下载器。',
  OFFLINE: '本机服务未连接，请检查下载器、RPC 开关、端口及端口占用。',
  TIMEOUT: '本机接口超时。请先检查任务列表，避免重复提交。',
  AUTH: '本机接口鉴权失败，请检查 RPC 密钥或 API 令牌。',
  UNVERIFIED: '无法核实端口归属，已停止自动连接。请检查下载器进程及实际 RPC 端口。',
  PROTOCOL: '本机接口响应不匹配，请检查端口是否被其他程序占用。',
  MOTRIX_API:
    '无法核实 Motrix 2 的本机接口。请在 Motrix 的「设置 → 集成」中允许客户端连接，核对引擎端口后重新探测。',
  REQUEST_SIZE: '请求超过 Motrix 桌面接口的 4 MiB 上限，请缩小种子文件或在 Motrix 内打开。',
  MOTRIX_DIR: '未找到可用的 Motrix 默认目录，请指定本地保存目录。',
  REMOTE_MISSING: '下载器中已无这条任务记录。请检查下载器列表和保存目录，避免重复提交。',
  MISSING: '任务不存在、已过期或不属于当前会话。',
  UNAVAILABLE: '操作不可用，请检查下载器版本或任务状态。',
  CONFIRM: '请在宿主设置或可信交互界面中确认。',
  EXPIRED: '重试窗口已过期，原链接已经释放。',
  LOCKED: '正在执行该操作，请稍后查询状态。',
  SECRET: '无法读取凭据管理器，请重新配置或使用仅内存凭据。',
  STORAGE: '本地设置不可用，请检查权限和格式。',
  FILE: '请选择现有的本地 .torrent 文件，大小不超过 8 MiB。',
  LIMIT: '内存队列已满，请先取消或处理现有任务。',
  CHANGED: '连接配置已更改，请重新确认下载目标。',
  CONFIG: '此项设置不允许写入或格式不正确。',
  DENIED: '用户未确认操作。',
  '403': 'HTTP 403，来源拒绝访问。请核对已获授权的 UA、Referer 和请求头，或检查链接是否过期。',
  '401': 'HTTP 401，来源要求有效授权。',
  '404': 'HTTP 404，文件不存在或链接已失效。',
  '429': 'HTTP 429，来源限流，请稍后再试。',
  DISK: '目标磁盘空间不足。',
  PERMISSION: '无法写入，请检查目录权限和文件名。',
  NETWORK: '下载连接失败，请检查网络或来源地址。',
  FAILED: '下载失败，请在下载器中检查任务详情。',
  UNKNOWN: '操作失败，请检查本机设置。',
}
export class BridgeError extends Error {
  constructor(public code: string) {
    super(messages[code] ?? messages.UNKNOWN)
  }
}
export function fail(code: string): never {
  throw new BridgeError(code)
}
export function problem(e: unknown) {
  const a = e instanceof BridgeError ? e : new BridgeError('UNKNOWN')
  return { code: a.code, error: a.message }
}
export function translate(raw: unknown, ariaCode = '') {
  const hint = String(raw ?? '').match(/\b(401|403|404|429)\b/)?.[1]
  const network = /timed?\s*out|connection (?:refused|reset)|network (?:error|unreachable)/i.test(
    String(raw ?? ''),
  )
  const code =
    hint ??
    (network ? 'NETWORK' : undefined) ??
    (
      {
        '2': 'NETWORK',
        '3': '404',
        '6': 'NETWORK',
        '9': 'DISK',
        '15': 'PERMISSION',
        '16': 'PERMISSION',
        '18': 'PERMISSION',
        '24': '401',
      } as Record<string, string>
    )[ariaCode] ??
    'FAILED'
  return problem(new BridgeError(code))
}
