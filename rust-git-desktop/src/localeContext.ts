import { createContext, createElement, useContext, useLayoutEffect, useSyncExternalStore } from 'react'
import { getText, resolveLocale, type LanguagePreference } from './locale.ts'

export const TextContext = createContext(getText('zh'))
export const useText = () => useContext(TextContext)

// Toasts can outlive the language that was active when the operation started.
export function liveText(zh: string, en: string) {
  return createElement(TextContext.Consumer, { children: (t) => t(zh, en) })
}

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
