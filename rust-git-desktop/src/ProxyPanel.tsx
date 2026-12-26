import { Select } from './ui'
import { useText } from './localeContext'
import { useState } from 'react'
import { CircleCheck, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { proxyIssue, proxySummary, type ProxySettingsValue } from './proxySettings'
import './proxy-settings.css'

export function ProxyPanel({
  value,
  onChange,
  invalid,
}: {
  value: ProxySettingsValue
  onChange: (next: ProxySettingsValue) => void
  invalid: boolean
}) {
  const t = useText()
  const modes = [
    ['direct', t('直连', 'Direct')],
    ['system', t('使用系统代理', 'System proxy')],
    ['manual', t('手动配置', 'Manual')],
  ] as const

  const [checked, setChecked] = useState<ProxySettingsValue>()
  const verified = checked === value
  const issue = invalid || verified ? proxyIssue(value, t.locale) : undefined
  function field(key: 'host' | 'port' | 'bypass', label: string, placeholder: string) {
    return (
      <label className={'settings-field proxy-' + key}>
        {label}
        <input
          className="modal-input"
          autoComplete="off"
          spellCheck={false}
          inputMode={key === 'port' ? 'numeric' : 'text'}
          placeholder={placeholder}
          value={value[key]}
          aria-invalid={issue?.field === key}
          aria-describedby={issue?.field === key ? 'proxy-error' : undefined}
          onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        />
      </label>
    )
  }

  return (
    <div className="proxy-settings">
      <div className="settings-row">
        <span>{t('连接方式', 'Connection')}</span>
        <div className="settings-choice" role="group" aria-label={t('连接方式', 'Connection')}>
          {modes.map(([mode, label]) => (
            <button
              type="button"
              key={mode}
              aria-pressed={value.mode === mode}
              onClick={() => onChange({ ...value, mode })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {value.mode === 'manual' && (
        <>
          <div className="proxy-fields">
            <label className="settings-field">
              {t('协议', 'Protocol')}
              <Select
                className="modal-input"
                value={value.protocol}
                onChange={(e) =>
                  onChange({ ...value, protocol: e.target.value === 'HTTP' ? 'HTTP' : 'SOCKS5' })
                }
              >
                <option>HTTP</option>
                <option>SOCKS5</option>
              </Select>
            </label>
            {field('host', t('主机', 'Host'), '127.0.0.1')}
            {field('port', t('端口', 'Port'), value.protocol === 'HTTP' ? '8080' : '1080')}
          </div>
          {field(
            'bypass',
            t('排除列表（可选）', 'Bypass list (optional)'),
            'localhost, 127.0.0.1, *.example.com',
          )}
          <p>
            {t(
              '多个地址用逗号分隔，支持通配符域名。',
              'Separate addresses with commas. Wildcard domains are supported.',
            )}
          </p>
        </>
      )}
      <h3>{t('配置预览', 'Configuration preview')}</h3>
      <div className="settings-row proxy-summary">
        <span>{proxySummary(value, undefined, t.locale)}</span>
        <Button variant="outline" size="sm" type="button" onClick={() => setChecked(value)}>
          {t('检查配置', 'Check settings')}
        </Button>
      </div>
      {issue && (
        <p id="proxy-error" role="alert">
          {issue.message}
        </p>
      )}
      {verified && !issue && (
        <p className="proxy-note" role="status">
          <CircleCheck size={14} />
          {t('配置格式正确，未测试网络连接。', 'Valid format. No network connection was tested.')}
        </p>
      )}
      <p className="proxy-note">
        <Info size={14} />
        {t(
          '仅影响应用的 HTTP(S) 连接，不修改系统代理。SSH 沿用本机配置。',
          'Applies to HTTP(S) connections in RustGit. System settings are unchanged. SSH uses its own configuration.',
        )}
      </p>
    </div>
  )
}
