import { useRef, useState } from 'react'
import { CircleCheck, Cpu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { clientIssue, providerDefaults, providers, type AiClient } from './aiClients'
import { useText } from './localeContext'
import './client-editor.css'

type Props = {
  client?: AiClient
  clients: AiClient[]
  onSave: (client: AiClient) => void
  onClose: () => void
}

export function ClientEditor({ client, clients, onSave, onClose }: Props) {
  const t = useText()
  const [draft, setDraft] = useState<AiClient>(
    () => client ?? { id: crypto.randomUUID(), name: '', ...providerDefaults('cli') },
  )
  const [checked, setChecked] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const issue = clientIssue(draft, clients, t.locale)
  const cli = draft.provider === 'cli'
  const azure = draft.provider === 'azure'

  function check(save: boolean) {
    setChecked(true)
    if (issue) {
      const input = form.current?.elements.namedItem(issue.field)
      if (input instanceof HTMLInputElement) input.focus()
    } else if (save) {
      onSave({
        ...draft,
        name: draft.name.trim(),
        endpoint: draft.endpoint.trim(),
        model: draft.model.trim(),
        apiKeyEnv: draft.apiKeyEnv.trim(),
      })
    }
  }

  function field(key: Exclude<keyof AiClient, 'provider' | 'id'>, label: string, placeholder?: string) {
    const range =
      key === 'timeout'
        ? { min: 1, max: 600, step: 1 }
        : key === 'temperature'
          ? { min: 0, max: draft.provider === 'anthropic' ? 1 : 2, step: 0.1 }
          : undefined
    const invalid = checked && issue?.field === key
    return (
      <label>
        {label}
        <input
          className="modal-input"
          name={key}
          placeholder={placeholder}
          spellCheck={false}
          type={range ? 'number' : 'text'}
          {...range}
          value={Number.isNaN(draft[key]) ? '' : draft[key]}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'client-error' : undefined}
          onChange={({ target }) =>
            setDraft({ ...draft, [key]: range ? target.valueAsNumber : target.value })
          }
        />
      </label>
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="client-editor gap-0 overflow-hidden p-0 sm:max-w-[510px]">
        <DialogTitle className="flex items-center gap-2 border-b px-5 py-4 text-[15px]">
          <Cpu size={17} className="text-muted-foreground" />
          {!client
            ? t('新建 LLM 客户端', 'New LLM client')
            : clients.some((item) => item.id === client.id)
              ? t('编辑 LLM 客户端', 'Edit LLM client')
              : t('复制 LLM 客户端', 'Copy LLM client')}
        </DialogTitle>
        <form
          ref={form}
          noValidate
          autoComplete="off"
          onChange={() => setChecked(false)}
          onSubmit={(event) => {
            event.preventDefault()
            check(true)
          }}
        >
          <div className="client-fields">
            <div className="client-pair">
              {field('name', t('客户端名称', 'Client name'), t('例如 团队助手', 'e.g. Team assistant'))}
              <label>
                {t('客户端类型', 'Client type')}
                <select
                  className="modal-input"
                  value={draft.provider}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      ...providerDefaults(event.target.value as AiClient['provider']),
                    })
                  }
                >
                  {Object.entries(providers(t.locale)).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {cli
              ? field(
                  'endpoint',
                  t('可执行文件', 'Executable'),
                  t('命令名或绝对路径，不含参数', 'Command name or absolute path without arguments'),
                )
              : field(
                  'endpoint',
                  t('服务地址', 'Endpoint'),
                  azure ? 'https://example.openai.azure.com' : 'https://example.com/v1',
                )}
            <div className="client-pair">
              {field(
                'model',
                azure ? t('部署名称', 'Deployment name') : t('模型名称', 'Model name'),
                azure ? 'my-deployment' : t('模型 ID', 'Model ID'),
              )}
              {cli
                ? field('timeout', t('超时时间（秒）', 'Timeout (seconds)'))
                : field(
                    'apiKeyEnv',
                    t('密钥环境变量名（可选）', 'API key variable (optional)'),
                    'LLM_API_KEY',
                  )}
            </div>
            {!cli && (
              <>
                <p className="-mt-2 text-xs text-muted-foreground">
                  {t(
                    '只填写环境变量名，请勿输入真实密钥。',
                    'Enter the environment variable name only. Never enter your API key.',
                  )}
                </p>
                <div className="client-pair">
                  {field('timeout', t('超时时间（秒）', 'Timeout (seconds)'))}
                  {field('temperature', t('温度', 'Temperature'))}
                </div>
              </>
            )}
            <DialogDescription className="text-xs">
              {t(
                '配置仅保留在当前页面。原型不会执行命令、读取环境变量或连接服务。',
                'Settings last until you reload this page. The prototype never runs commands, reads environment variables or connects to services.',
              )}
            </DialogDescription>
          </div>
          <div className="client-actions">
            {checked &&
              (issue ? (
                <p id="client-error" role="alert" className="text-destructive">
                  {issue.message}
                </p>
              ) : (
                <p role="status">
                  <CircleCheck size={14} />
                  {t('配置格式正确，未测试连接。', 'The settings are valid. No connection was tested.')}
                </p>
              ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mr-auto"
              onClick={() => check(false)}
            >
              {t('检查配置', 'Check settings')}
            </Button>
            <DialogClose asChild>
              <Button type="button" size="sm" variant="outline">
                {t('取消', 'Cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" size="sm">
              {t('保存', 'Save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
