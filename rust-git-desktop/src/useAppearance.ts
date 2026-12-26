import { useLayoutEffect } from 'react'
import { fontStack, resolveTheme, type SettingsValue } from './settings'

type Appearance = Pick<
  SettingsValue,
  'theme' | 'fontFamily' | 'fontSize' | 'lineHeight' | 'showIconLabels'
>

// Dialogs, tooltips and menus render in portals outside the main application.
export function useAppearance({ theme, fontFamily, fontSize, lineHeight, showIconLabels }: Appearance) {
  useLayoutEffect(() => {
    document.documentElement.dataset.iconLabels = String(showIconLabels)
  }, [showIconLabels])

  useLayoutEffect(() => {
    const root = document.documentElement
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    function update() {
      root.dataset.theme = resolveTheme(theme, system.matches)
    }
    update()
    if (theme === 'system') {
      system.addEventListener('change', update)
      return () => system.removeEventListener('change', update)
    }
  }, [theme])

  useLayoutEffect(() => {
    const style = document.documentElement.style
    style.setProperty('--app-font-family', fontStack(fontFamily))
    style.setProperty('--app-font-size', fontSize + 'px')
    style.setProperty('--app-line-height', String(lineHeight))
  }, [fontFamily, fontSize, lineHeight])
}
