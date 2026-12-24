import type { Repo } from './model.ts'
import { getText, type Locale } from './locale.ts'

export type AiPrompt = { id: string; name: string; body: string }

function builtInPrompts(locale: Locale): AiPrompt[] {
  const t = getText(locale)
  return [
    {
      id: 'conventional',
      name: t('约定式提交', 'Conventional commits'),
      body: t(
        `根据 {{repo}} 仓库 {{branch}} 分支的变更，用{{language}}写一条 Git 提交说明。
首行采用 type(scope): 摘要 格式，类型使用 feat、fix、docs 等英文标识。范围不明确时省略括号和范围。
只描述有依据的变更，不要添加解释或代码块。

{{stats}}
{{files}}`,
        `Write a Git commit message in {{language}} for the changes on branch {{branch}} in {{repo}}.
Use type(scope): summary on the first line, with a type such as feat, fix or docs. Omit the scope and parentheses if the scope is unclear.
Describe only the supplied changes. Omit explanations and code blocks.

{{stats}}
{{files}}`,
      ),
    },
    {
      id: 'summary',
      name: t('精简摘要', 'Short summary'),
      body: t(
        `请用{{language}}概括以下变更。只输出一行 Git 提交标题，以动词开头，不超过 50 个字符，末尾不加句号。

{{files}}`,
        `Summarize these changes in {{language}}. Output one Git commit subject starting with a verb. Limit it to 50 characters and omit the final period.

{{files}}`,
      ),
    },
    {
      id: 'changelog',
      name: t('变更清单', 'Change list'),
      body: t(
        `为 {{repo}} 编写一条{{language}}提交说明。首行概括这次提交的主要目的，空一行后用短横线列出各模块的改动。
相关文件合并为一项，避免推测未提供的实现细节。

分支：{{branch}}
{{stats}}
{{files}}`,
        `Write one commit message in {{language}} for {{repo}}. Summarize its purpose in the subject, leave a blank line, then list the changes by module with hyphen bullets.
Group related files into one bullet and avoid guessing implementation details.

Branch: {{branch}}
{{stats}}
{{files}}`,
      ),
    },
    {
      id: 'batch',
      name: t('智能分批规划', 'Smart batch planning'),
      body: t(
        `为 {{repo}} 仓库的 {{branch}} 分支规划提交。按改动目的分组，参考模块范围和依赖关系确定先后顺序。
仅使用下方勾选的文件，每个文件整份分配且只出现一次。属于同一功能的改动可以跨目录，只有一个目的时只安排一批。
按建议顺序列出每批的文件路径，用{{language}}说明分组理由并标记需要人工确认的改动。只输出分批计划，不生成提交消息，不执行提交。

{{stats}}
{{files}}`,
        `Plan commits for branch {{branch}} in {{repo}}. Group changes by intent and order them by module scope and dependencies.
Assign each selected file below to exactly one batch as a whole. A feature can span directories. Use one batch for a single intent.
List the paths in each batch in the proposed order. Explain the grouping in {{language}} and flag changes that need review. Output only the plan. Do not write commit messages or run commits.

{{stats}}
{{files}}`,
      ),
    },
  ]
}

export const initialPrompts = builtInPrompts('zh')
const englishPrompts = builtInPrompts('en')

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
  const files = repo.changes.filter((file) => repo.checked.includes(file.path))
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
