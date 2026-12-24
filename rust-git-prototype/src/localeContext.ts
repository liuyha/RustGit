import { createContext, useContext, useLayoutEffect, useSyncExternalStore } from 'react'
import { getText, resolveLocale, type LanguagePreference } from './locale.ts'

export const TextContext = createContext(getText('zh'))
export const useText = () => useContext(TextContext)

function subscribe(onChange: () => void) {
  window.addEventListener('languagechange', onChange)
  return () => window.removeEventListener('languagechange', onChange)
}

const noSubscription = () => () => {}

export function browserLocale(preference: LanguagePreference) {
  if (preference !== 'system') return preference
  return resolveLocale(
    preference,
    navigator.languages?.length ? navigator.languages : [navigator.language || ''],
  )
}

export function useInterfaceText(preference: LanguagePreference) {
  const locale = useSyncExternalStore(preference === 'system' ? subscribe : noSubscription, () =>
    browserLocale(preference),
  )
  useLayoutEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  }, [locale])
  return getText(locale)
}
