import { getText, type Locale } from './locale.ts'

export type ProxySettingsValue = {
  mode: 'direct' | 'system' | 'manual'
  protocol: 'HTTP' | 'SOCKS5'
  host: string
  port: string
  bypass: string
}

export const defaultProxy: ProxySettingsValue = {
  mode: 'direct',
  protocol: 'HTTP',
  host: '',
  port: '',
  bypass: '',
}

function validHost(host: string): boolean {
  if (!host || host.length > 253) return false
  if (host.includes(':')) {
    const ip = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
    // Only parse an IPv6 literal. No DNS lookup or connection is made.
    return /^[\da-f:.]+$/i.test(ip) && URL.canParse('http://[' + ip + ']')
  }
  const parts = host.split('.')
  if (/^[\d.]+$/.test(host)) {
    return (
      parts.length === 4 && parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256)
    )
  }
  return parts.every((part) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(part))
}

function validRule(entry: string) {
  const rule = entry.trim()
  if (!rule.startsWith('*.')) return validHost(rule)
  const suffix = rule.slice(2)
  return !suffix.includes(':') && !/^[\d.]+$/.test(suffix) && validHost(suffix)
}

export function proxyIssue(value: ProxySettingsValue, locale: Locale = 'zh') {
  const t = getText(locale)
  if (value.mode !== 'manual') return
  if (!validHost(value.host.trim())) {
    return {
      field: 'host',
      message: t(
        '请填写主机名或 IP 地址，不含协议、端口或凭据。',
        'Enter a host name or IP address without a protocol, port, or credentials.',
      ),
    }
  }
  const port = value.port.trim()
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    return {
      field: 'port',
      message: t('端口必须是 1 至 65535 的整数。', 'Enter a whole number from 1 to 65535.'),
    }
  }
  const bypass = value.bypass.trim()
  if (bypass && !bypass.split(/[,，]/).every(validRule)) {
    return {
      field: 'bypass',
      message: t(
        '请用逗号分隔主机名、IP 地址或 *.example.com 格式的域名。',
        'Separate host names, IP addresses or wildcard domains such as *.example.com with commas.',
      ),
    }
  }
}

export function proxyError(value: ProxySettingsValue): string {
  return proxyIssue(value)?.message ?? ''
}

export function proxySummary(
  value: ProxySettingsValue,
  destination?: string,
  locale: Locale = 'zh',
): string {
  const t = getText(locale)
  if (value.mode === 'direct') return t('直连，不使用代理', 'Direct connection without a proxy')
  if (value.mode === 'system') return t('跟随操作系统的代理配置', 'Use the system proxy settings')
  if (proxyIssue(value)) return t('待填写有效的代理参数', 'Enter valid proxy settings')
  if (destination) {
    const normalize = (host: string) => {
      const name = host
        .trim()
        .toLowerCase()
        .replace(/^\[|\]$/g, '')
      return name.includes(':') && validHost(name) ? new URL('http://[' + name + ']').hostname : name
    }
    const host = normalize(destination)
    const excluded = value.bypass.split(/[,，]/).some((entry) => {
      const rule = normalize(entry)
      return rule.startsWith('*.') ? host.endsWith(rule.slice(1)) : host === rule
    })
    if (excluded) return t('直连，目标在排除列表中', 'Direct connection for an excluded host')
  }
  const host = value.host.trim()
  const address = host.includes(':') && !host.startsWith('[') ? '[' + host + ']' : host
  const count = value.bypass.trim() ? value.bypass.split(/[,，]/).length : 0
  return (
    value.protocol +
    ' · ' +
    address +
    ':' +
    value.port.trim() +
    (count
      ? t(' · 排除 ' + count + ' 项', ' · ' + count + (count === 1 ? ' exclusion' : ' exclusions'))
      : '')
  )
}
