import values from './builtins.json' with { type: 'json' }
import { defaultProxy } from './proxySettings.ts'
import { defaultAi } from './aiSettings.ts'
import type { LanguagePreference } from './locale.ts'

export type Theme = 'light' | 'dark' | 'system'

export function resolveTheme(theme: Theme, systemDark: boolean) {
  if (theme === 'system') return systemDark ? 'dark' : 'light'
  return theme
}

export const fonts = {
  'JetBrains Mono': '"JetBrains Mono"',
  Consolas: 'Consolas',
  'Cascadia Mono': '"Cascadia Mono"',
  Menlo: 'Menlo',
  'Courier New': '"Courier New"',
  系统等宽字体: 'ui-monospace, monospace',
  系统界面字体: 'system-ui, sans-serif',
}

export function fontStack(name: keyof typeof fonts) {
  return [fonts[name], '"Microsoft YaHei UI"', '"PingFang SC"', 'monospace'].join(', ')
}

export const defaultPreferences = {
  ...defaultAi,
  uiLanguage: 'system' as LanguagePreference,
  showIconLabels: values.settings.showIconLabels,
  theme: 'light' as Theme,
  fontFamily: 'JetBrains Mono' as keyof typeof fonts,
  fontSize: 13,
  lineHeight: 1.2,
  proxy: defaultProxy,
  directory: values.settings.directory,
  initialBranch: 'main',
  showLabels: true,
  showHash: true,
  showPaths: true,
  subjectLimit: 72,
  // Zero keeps these views in sync with the global font size.
  codeSize: 0,
  lineNumbers: true,
  defaultSplit: false,
  autoMergeEdits: values.settings.autoMergeEdits,
  terminalSize: 0,
}

export function defaultLayout(width: number) {
  return {
    compact: false,
    left: width >= 600,
    right: width >= 600,
    details: width < 600 || width >= 970,
  }
}

export type SettingsValue = typeof defaultPreferences & ReturnType<typeof defaultLayout>

export function settingsChanged(
  value: SettingsValue,
  draft: SettingsValue,
  keys = Object.keys(value) as (keyof SettingsValue)[],
) {
  return keys.some((key) => {
    if (key === 'aiClients' || key === 'aiPrompts' || key === 'aiProfiles') {
      return value[key] !== draft[key] && JSON.stringify(value[key]) !== JSON.stringify(draft[key])
    }
    if (key !== 'proxy') return value[key] !== draft[key]
    const fields = Object.keys(value.proxy) as (keyof SettingsValue['proxy'])[]
    return fields.some((field) => value.proxy[field] !== draft.proxy[field])
  })
}
