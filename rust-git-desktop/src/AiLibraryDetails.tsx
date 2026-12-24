import { useState } from 'react'
import type { AiClient } from './aiClients'
import { promptVariables, renderPrompt, type AiPrompt } from './aiPrompts'
import type { AiProfile } from './aiSettings'
import type { Repo } from './preview'
import { useText } from './localeContext'
import { countText } from './ui'
import './ai-library-details.css'

export function ClientDetails({ client, agents }: { client: AiClient; agents: string[] }) {
  const t = useText()
  const cli = client.provider === 'cli'
  const command = client.endpoint.toLowerCase().replace(/\.exe$/, '')
  const known = agents.includes(command)
  return (
    <>
      <section className="ai-detail-section">
        <h4>{t('连接配置', 'Connection')}</h4>
        <dl>
          <dt>{cli ? t('可执行文件', 'Executable') : t('服务地址', 'Endpoint')}</dt>
          <dd>{client.endpoint}</dd>
          {cli && (
            <>
              <dt>{t('启动时检测', 'At startup')}</dt>
              <dd className={known ? 'text-green-600' : 'text-muted-foreground'}>
                {/[\\/]/.test(command)
                  ? t('使用前会核对路径', 'Path checked before use')
                  : known
                    ? t('已找到可执行文件', 'Executable found')
                    : t(
                        '未找到，可填写程序的绝对路径。仍可手动提交。',
                        'Not found. Enter an absolute path or commit manually.',
                      )}
              </dd>
            </>
          )}
          <dt>{client.provider === 'azure' ? t('部署名称', 'Deployment') : t('模型名称', 'Model')}</dt>
          <dd>{client.model}</dd>
          {!cli && (
            <>
              <dt>{t('密钥环境变量', 'API key variable')}</dt>
              <dd>
                {client.apiKeyEnv || (
                  <span className="text-muted-foreground">{t('未设置', 'Not set')}</span>
                )}
              </dd>
            </>
          )}
        </dl>
      </section>
      <section className="ai-detail-section">
        <h4>{t('运行参数', 'Runtime settings')}</h4>
        <dl>
          <dt>{t('超时时间', 'Timeout')}</dt>
          <dd>
            {client.timeout} {t('秒', 's')}
          </dd>
          {!cli && (
            <>
              <dt>{t('温度', 'Temperature')}</dt>
              <dd>{client.temperature}</dd>
            </>
          )}
        </dl>
      </section>
    </>
  )
}

function templateBody(body: string, labels: ReturnType<typeof promptVariables>) {
  return body.split(/({{\s*\w+\s*}})/g).map((part, index) => {
    if (index % 2 === 0) return part
    const key = part.slice(2, -2).trim() as keyof typeof labels
    return (
      <span key={index} title={labels[key]}>
        {part}
      </span>
    )
  })
}

type PromptProps = { prompt: AiPrompt; repo: Repo; language: AiProfile['language'] }

export function PromptDetails({ prompt, repo, language }: PromptProps) {
  const t = useText()
  const [preview, setPreview] = useState(false)
  const files = countText(repo.changes.filter((file) => repo.checked.includes(file.path)).length, t)
  return (
    <section className="ai-detail-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4>{t('提示词内容', 'Prompt')}</h4>
        <div className="settings-choice" role="group" aria-label={t('提示词显示模式', 'Prompt view')}>
          <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
            {t('模板', 'Template')}
          </button>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
            {t('预览', 'Preview')}
          </button>
        </div>
      </div>
      {preview && (
        <div className="text-xs text-muted-foreground">
          {repo.name} · {repo.branch} · {t(`已勾选 ${files}`, `${files} selected`)}
        </div>
      )}
      <pre aria-label={preview ? t('提示词预览', 'Prompt preview') : t('提示词模板', 'Prompt template')}>
        {preview
          ? renderPrompt(prompt, repo, language, t.locale)
          : templateBody(prompt.body, promptVariables(t.locale))}
      </pre>
    </section>
  )
}
