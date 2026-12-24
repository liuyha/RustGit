import { providerName, type AiClient } from './aiClients.ts'
import { initialPrompts, type AiPrompt } from './aiPrompts.ts'
import { getText, type Locale } from './locale.ts'

export type LibraryItem = { id: string; name: string }
export type EntryInfo = { group: string; badge: string; summary: string; keywords?: string }

export function clientInfo(client: AiClient, locale: Locale = 'zh'): EntryInfo {
  const t = getText(locale)
  const provider = providerName(client, locale)
  return {
    group: client.provider === 'cli' ? t('本地命令行', 'Local CLI') : t('HTTP 服务', 'HTTP services'),
    badge: client.name === provider ? (client.provider === 'cli' ? 'CLI' : 'HTTP') : provider,
    summary: client.model,
    keywords: client.endpoint,
  }
}

export function promptInfo(prompt: AiPrompt, locale: Locale = 'zh'): EntryInfo {
  const t = getText(locale)
  const builtIn = initialPrompts.some((item) => item.id === prompt.id)
  return {
    group: builtIn ? t('内置提示词', 'Built-in prompts') : t('自定义提示词', 'Custom prompts'),
    badge: builtIn ? t('内置', 'Built-in') : t('自定义', 'Custom'),
    summary: prompt.body,
  }
}

export function libraryView<T extends LibraryItem>(
  items: T[],
  describe: (item: T) => EntryInfo,
  query: string,
  filter: string,
  focusedId: string,
) {
  const entries = items.map((item) => ({ item, ...describe(item) }))
  const categories = [...new Set(entries.map((entry) => entry.group))]
  const category = categories.includes(filter) ? filter : ''
  const term = query.trim().toLowerCase()
  const matches = entries.filter(
    ({ item, group, badge, summary, keywords }) =>
      (!category || category === group) &&
      [item.name, group, badge, summary, keywords].join(' ').toLowerCase().includes(term),
  )
  const groups = categories
    .map((name) => ({
      name,
      rows: matches.filter((entry) => entry.group === name),
    }))
    .filter((group) => group.rows.length > 0)
  const focused = matches.find(({ item }) => item.id === focusedId) ?? groups[0]?.rows[0]
  return { categories, category, groups, focused }
}
