export type Locale = 'zh' | 'en'
export type LanguagePreference = 'system' | Locale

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
