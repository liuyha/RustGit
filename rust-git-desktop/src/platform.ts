import { show as showApp } from '@tauri-apps/api/app'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { SettingsValue } from './settings'

const platform = new URLSearchParams(location.search).get('platform')
export const macHost = /Mac OS X/.test(navigator.userAgent)
export const mac = platform === 'macos' || (platform !== 'windows' && macHost)
export const modifier = mac ? '⌘' : 'Ctrl+'

export async function revealWindow() {
  const win = getCurrentWindow()
  if (macHost) await showApp()
  if (await win.isMinimized()) await win.unminimize()
  await win.show()
  await win.setFocus()
}

export function listRowHeight({ compact, fontSize, lineHeight }: SettingsValue) {
  const base = mac ? (compact ? 22 : 24) : compact ? 24 : 28
  return Math.max(base, Math.ceil(fontSize * lineHeight) + 2)
}
