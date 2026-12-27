import type { Repo } from './preview.ts'
import values from './builtins.json' with { type: 'json' }
import { getText, type Locale } from './locale.ts'

export type AiPrompt = { id: string; name: string; body: string }

export const initialPrompts: AiPrompt[] = values.settings.aiPrompts
const englishPrompts: AiPrompt[] = values.englishPrompts

// Translate each untouched field separately so renaming a template preserves its editable body.
export function localizedPrompt(prompt: AiPrompt, locale: Locale) {
  if (locale === 'zh') return prompt
  const index = initialPrompts.findIndex((item) => item.id === prompt.id)
  if (index < 0) return prompt
  const original = initialPrompts[index]
  const translated = englishPrompts[index]
  return {
    id: prompt.id,
    name: prompt.name === original.name ? translated.name : prompt.name,
    body: prompt.body === original.body ? translated.body : prompt.body,
  }
}

// Store only the user's edits. Saving one item must not pin other built-ins to the current locale.
export function savedPrompts(current: AiPrompt[], edited: AiPrompt[], locale: Locale) {
  if (locale === 'zh') return edited
  return edited.map((prompt) => {
    const previous = current.find((item) => item.id === prompt.id)
    if (!previous) return prompt
    const display = localizedPrompt(previous, locale)
    return {
      id: prompt.id,
      name: prompt.name === display.name ? previous.name : prompt.name,
      body: prompt.body === display.body ? previous.body : prompt.body,
    }
  })
}

export function promptVariables(locale: Locale = 'zh') {
  const t = getText(locale)
  return {
    repo: t('仓库名称', 'Repository name'),
    branch: t('当前分支', 'Current branch'),
    files: t('已勾选的文件', 'Selected files'),
    language: t('输出语言', 'Output language'),
    stats: t('变更统计', 'Change statistics'),
  }
}

const variable = /{{\s*([^{}\s]+)\s*}}/g

export function promptError(prompt: AiPrompt, prompts: AiPrompt[], locale: Locale = 'zh'): string {
  const t = getText(locale)
  const name = prompt.name.trim().toLowerCase()
  if (!name) return t('请输入提示词名称', 'Enter a prompt name.')
  if (prompts.some((item) => item.id !== prompt.id && item.name.trim().toLowerCase() === name)) {
    return t('已有同名提示词，请更换名称', 'This prompt name is taken. Choose another name.')
  }
  if (!prompt.body.trim()) return t('请输入提示词内容', 'Enter a prompt.')
  const variables = promptVariables(locale)
  for (const [, key] of prompt.body.matchAll(variable)) {
    if (!Object.hasOwn(variables, key))
      return t(`不支持变量 {{${key}}}`, `Unsupported variable {{${key}}}`)
  }
  return ''
}

export function languageName(language: string, locale: Locale = 'zh') {
  const t = getText(locale)
  const names: Record<string, string> = {
    简体中文: t('简体中文', 'Simplified Chinese'),
    繁體中文: t('繁体中文', 'Traditional Chinese'),
    English: t('英语', 'English'),
    日本語: t('日语', 'Japanese'),
  }
  return Object.hasOwn(names, language) ? names[language] : language
}

export function renderPrompt(
  prompt: AiPrompt,
  repo: Repo,
  language: string,
  locale: Locale = 'zh',
): string {
  const t = getText(locale)
  const checked = new Set(repo.checked)
  const files = repo.changes.filter((file) => checked.has(file.path))
  const added = files.reduce((total, file) => total + file.added, 0)
  const removed = files.reduce((total, file) => total + file.removed, 0)
  const values: ReturnType<typeof promptVariables> = {
    repo: repo.name,
    branch: repo.branch,
    language: languageName(language, locale),
    files:
      files.map((file) => `${file.status} ${file.path}`).join('\n') ||
      t('（未勾选文件）', '(No files selected)'),
    stats: t(
      `${files.length} 个文件，新增 ${added} 行，删除 ${removed} 行`,
      `${files.length} ${files.length === 1 ? 'file' : 'files'}, ${added} ${added === 1 ? 'insertion' : 'insertions'}, ${removed} ${removed === 1 ? 'deletion' : 'deletions'}`,
    ),
  }
  // Replace in one pass so names and paths containing braces stay literal.
  return localizedPrompt(prompt, locale).body.replace(variable, (token, key: keyof typeof values) =>
    Object.hasOwn(values, key) ? values[key] : token,
  )
}
