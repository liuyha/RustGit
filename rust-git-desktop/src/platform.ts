import type { SettingsValue } from './settings'

const platform = new URLSearchParams(location.search).get('platform')
export const macHost = /Mac OS X/.test(navigator.userAgent)
export const mac = platform === 'macos' || (platform !== 'windows' && macHost)
export const modifier = mac ? '⌘' : 'Ctrl+'

export function listRowHeight({ compact, fontSize, lineHeight }: SettingsValue) {
  const base = mac ? (compact ? 22 : 24) : compact ? 24 : 28
  return Math.max(base, Math.ceil(fontSize * lineHeight) + 2)
}
