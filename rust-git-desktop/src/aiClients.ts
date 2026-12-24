import { getText, type Locale } from './locale.ts'

export function providers(locale: Locale = 'zh') {
  const t = getText(locale)
  return {
    cli: t('本地 CLI', 'Local CLI'),
    openai: t('OpenAI 兼容', 'OpenAI compatible'),
    azure: 'Azure OpenAI',
    ollama: 'Ollama',
    anthropic: 'Anthropic',
  }
}

export type AiClient = {
  id: string
  name: string
  provider: keyof ReturnType<typeof providers>
  model: string
  endpoint: string
  apiKeyEnv: string
  timeout: number
  temperature: number
}

export function providerName(client: AiClient, locale: Locale = 'zh'): string {
  return providers(locale)[client.provider]
}

export function providerDefaults(provider: AiClient['provider']) {
  const defaults = {
    cli: { endpoint: 'codex', model: 'gpt-5-codex', apiKeyEnv: '' },
    openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKeyEnv: 'OPENAI_API_KEY' },
    azure: { endpoint: '', model: '', apiKeyEnv: 'AZURE_OPENAI_API_KEY' },
    ollama: { endpoint: 'http://localhost:11434', model: 'qwen2.5-coder:7b', apiKeyEnv: '' },
    anthropic: {
      endpoint: 'https://api.anthropic.com',
      model: 'claude-sonnet-4-5',
      apiKeyEnv: 'ANTHROPIC_API_KEY',
    },
  }
  return { provider, ...defaults[provider], timeout: 120, temperature: 0.2 }
}

export const initialClients: AiClient[] = [
  { id: 'codex', name: 'Codex CLI', ...providerDefaults('cli') },
  { id: 'claude', name: 'Claude Code', ...providerDefaults('cli'), endpoint: 'claude', model: 'sonnet' },
  { id: 'ollama', name: 'Ollama', ...providerDefaults('ollama') },
]

function validEndpoint(endpoint: string): boolean {
  if (!/^https?:\/\/[^/]/i.test(endpoint) || /[\s\\?#@]/.test(endpoint)) return false
  return URL.canParse(endpoint)
}

function validExecutable(path: string): boolean {
  if (/[&|;<>"'$`*?]|\s-/.test(path)) return false
  const filename = path.split(/[\\/]/).at(-1) ?? ''
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}_.+-]*$/u.test(filename)) return false
  return path === filename || /^(?:[a-z]:[\\/]|\/)/i.test(path)
}

export function clientIssue(client: AiClient, clients: AiClient[], locale: Locale = 'zh') {
  const t = getText(locale)
  const { id, name, provider, model, endpoint, apiKeyEnv, timeout, temperature } = client
  if (!name.trim()) return { field: 'name', message: t('请输入客户端名称。', 'Enter a client name.') }
  if (clients.some((c) => c.id !== id && c.name.trim().toLowerCase() === name.trim().toLowerCase())) {
    return {
      field: 'name',
      message: t('客户端名称已存在，请换一个名称。', 'This client name is taken. Choose another name.'),
    }
  }
  if (provider === 'cli') {
    if (!validExecutable(endpoint.trim())) {
      return {
        field: 'endpoint',
        message: t(
          '请填写可执行文件名或绝对路径，不含命令参数。',
          'Enter an executable name or absolute path without arguments.',
        ),
      }
    }
    const binary = endpoint.trim().split(/[\\/]/).at(-1) ?? ''
    if (!/^(codex|claude)(?:\.exe)?$/i.test(binary))
      return {
        field: 'endpoint',
        message: t(
          '目前支持 codex 和 claude，也可填写对应程序的绝对路径。',
          'Use codex or claude, or the absolute path to its executable.',
        ),
      }
  } else if (!validEndpoint(endpoint.trim())) {
    return {
      field: 'endpoint',
      message: t(
        '请填写 HTTP 或 HTTPS 地址，不含凭据、查询参数或片段。',
        'Enter an HTTP or HTTPS URL without credentials, query parameters or fragments.',
      ),
    }
  }
  if (/^-|[\u0000-\u001f]/.test(model.trim()))
    return { field: 'model', message: t('模型或部署名称无效。', 'Invalid model or deployment name.') }
  if (!model.trim()) {
    return {
      field: 'model',
      message:
        provider === 'azure'
          ? t('请输入部署名称。', 'Enter a deployment name.')
          : t('请输入模型名称。', 'Enter a model name.'),
    }
  }
  if (apiKeyEnv.trim() && !/^[a-z_]\w*$/i.test(apiKeyEnv.trim())) {
    return {
      field: 'apiKeyEnv',
      message: t(
        '仅填写环境变量名，例如 LLM_API_KEY。请勿输入密钥。',
        'Enter an environment variable name such as LLM_API_KEY. Never enter the key itself.',
      ),
    }
  }
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 600) {
    return {
      field: 'timeout',
      message: t('超时时间必须是 1 至 600 之间的整数。', 'Timeout must be a whole number from 1 to 600.'),
    }
  }
  const max = provider === 'anthropic' ? 1 : 2
  if (provider !== 'cli' && (!Number.isFinite(temperature) || temperature < 0 || temperature > max)) {
    return {
      field: 'temperature',
      message: t(`温度须在 0 至 ${max} 之间。`, `Temperature must be between 0 and ${max}.`),
    }
  }
}

export function clientError(client: AiClient, clients: AiClient[], locale: Locale = 'zh'): string {
  return clientIssue(client, clients, locale)?.message ?? ''
}
