export type Locale = 'zh' | 'en'
export type LanguagePreference = 'system' | Locale

// Browser preview only. The native desktop uses its SQLite preferences.
const languageKey = 'rustgit.uiLanguage'

export function readLanguagePreference(storage?: Pick<Storage, 'getItem'>): LanguagePreference {
  try {
    const value = (storage ?? window.localStorage).getItem(languageKey)
    return value === 'zh' || value === 'en' ? value : 'system'
  } catch {
    // Some browsers block even the localStorage getter for local files.
    return 'system'
  }
}

export function saveLanguagePreference(
  preference: LanguagePreference,
  storage?: Pick<Storage, 'setItem'>,
): boolean {
  try {
    const target = storage ?? window.localStorage
    target.setItem(languageKey, preference)
    return true
  } catch {
    return false
  }
}

// Browsers expose preferred languages in priority order. All Chinese variants
// share the Simplified Chinese UI until another translation is available.
export function resolveLocale(preference: LanguagePreference, languages: readonly string[]): Locale {
  if (preference !== 'system') return preference
  for (const language of languages) {
    const code = language.trim().toLowerCase().split(/[-_]/, 1)[0]
    if (code === 'zh' || code === 'en') return code
  }
  return 'zh'
}

export type Text = ((zh: string, en: string) => string) & { readonly locale: Locale }

const translations: Record<Locale, Text> = {
  zh: Object.assign((zh: string, _en: string) => zh, { locale: 'zh' as const }),
  en: Object.assign((_zh: string, en: string) => en, { locale: 'en' as const }),
}

export function getText(locale: Locale): Text {
  return translations[locale]
}
