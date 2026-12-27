import { initialClients, type AiClient } from './aiClients.ts'
import { initialPrompts, localizedPrompt, renderPrompt, type AiPrompt } from './aiPrompts.ts'
import { batchGroups, modeLabels, type CommitMode } from './commitPlan.ts'
import { filename, type Change, type Repo } from './model.ts'
import { getText, type Locale } from './locale.ts'

export { languageName } from './aiPrompts.ts'

export const languages = ['简体中文', '繁體中文', 'English', '日本語'] as const
export const promptFields = {
  normal: 'promptId',
  aggregate: 'aggregatePromptId',
  batch: 'batchPromptId',
  batchMessage: 'batchMessagePromptId',
} as const satisfies Record<CommitMode | 'batchMessage', string>
export type PromptTarget = keyof typeof promptFields
export function promptLabels(locale: Locale = 'zh'): Record<PromptTarget, string> {
  const t = getText(locale)
  return {
    ...modeLabels(locale),
    batch: t('分批规划', 'Batch planning'),
    batchMessage: t('分批提交消息', 'Batch commit message'),
  }
}

export type AiProfile = {
  clientId: string
  promptId: string
  aggregatePromptId: string
  batchPromptId: string
  batchMessagePromptId: string
  defaultMode: CommitMode
  rememberMode: boolean
  linkRelated: boolean
  checkDependencies: boolean
  language: (typeof languages)[number]
  review: boolean
}
export type AiProfiles = { global: AiProfile; overrides: Record<string, AiProfile> }
export type AiPreferences = {
  aiClients: AiClient[]
  aiPrompts: AiPrompt[]
  aiProfiles: AiProfiles
}

export const defaultAi: AiPreferences = {
  aiClients: initialClients,
  aiPrompts: initialPrompts,
  aiProfiles: {
    global: {
      clientId: initialClients[0].id,
      promptId: 'conventional',
      aggregatePromptId: 'changelog',
      batchPromptId: 'batch',
      batchMessagePromptId: 'conventional',
      defaultMode: 'normal',
      rememberMode: true,
      linkRelated: true,
      checkDependencies: true,
      language: languages[0],
      review: false,
    },
    overrides: {},
  },
}

export function setProfile(profiles: AiProfiles, path: string | undefined, patch: Partial<AiProfile>) {
  if (!path) return { ...profiles, global: { ...profiles.global, ...patch } }
  const profile = { ...(profiles.overrides[path] ?? profiles.global), ...patch }
  return { ...profiles, overrides: { ...profiles.overrides, [path]: profile } }
}

export function inheritProfile(profiles: AiProfiles, path: string) {
  const overrides = { ...profiles.overrides }
  delete overrides[path]
  return { ...profiles, overrides }
}

// Resolve removed references for preview, then persist the replacements only on Apply.
export function resolveProfile(
  prefs: AiPreferences,
  path?: string,
  mode?: CommitMode,
  locale: Locale = 'zh',
) {
  const { aiProfiles, aiClients, aiPrompts } = prefs
  const selected = (path && aiProfiles.overrides[path]) || aiProfiles.global
  const client = aiClients.find((c) => c.id === selected.clientId) ?? aiClients[0]
  const profile = { ...selected, clientId: client.id }
  for (const field of Object.values(promptFields)) {
    if (!aiPrompts.some((p) => p.id === profile[field])) profile[field] = aiPrompts[0].id
  }
  const activeMode = mode ?? profile.defaultMode
  const prompt = aiPrompts.find((p) => p.id === profile[promptFields[activeMode]])!
  const batchMessagePrompt = aiPrompts.find((p) => p.id === profile.batchMessagePromptId)!
  return {
    profile,
    client,
    prompt: localizedPrompt(prompt, locale),
    batchMessagePrompt: localizedPrompt(batchMessagePrompt, locale),
    mode: activeMode,
  }
}

export function appliedProfiles(prefs: AiPreferences): AiProfiles {
  const paths = Object.keys(prefs.aiProfiles.overrides)
  return {
    global: resolveProfile(prefs).profile,
    overrides: Object.fromEntries(paths.map((path) => [path, resolveProfile(prefs, path).profile])),
  }
}

export function previewBatchMessage(
  prompt: AiPrompt,
  repo: Repo,
  language: string,
  paths: string[],
  locale: Locale = 'zh',
) {
  const group = new Set(paths)
  const checked = repo.checked.filter((path) => group.has(path))
  return renderPrompt(prompt, { ...repo, checked }, language, locale)
}

export function previewInput(
  prefs: AiPreferences,
  repo: Repo,
  path?: string,
  mode?: CommitMode,
  locale: Locale = 'zh',
) {
  const active = resolveProfile(prefs, path, mode, locale)
  const { language, linkRelated } = active.profile
  const batchPreviews =
    active.mode === 'batch'
      ? batchGroups(repo, linkRelated).map((paths) => ({
          paths,
          text: previewBatchMessage(active.batchMessagePrompt, repo, language, paths, locale),
        }))
      : []
  return { ...active, text: renderPrompt(active.prompt, repo, language, locale), batchPreviews }
}

export function saveItem<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((old) => old.id === item.id)
    ? items.map((old) => (old.id === item.id ? item : old))
    : [...items, item]
}

export function copyName(items: { name: string }[], name: string, locale: Locale = 'zh') {
  const base = name + getText(locale)(' 副本', ' copy')
  let next = base
  let number = 2
  while (items.some((item) => item.name.toLowerCase() === next.toLowerCase())) {
    next = base + ' ' + number++
  }
  return next
}

// Keep the prototype's deterministic, path-based suggestion independent of model settings.
export function suggestMessage(selected: Change[]) {
  if (!selected.length) return ''
  return selected.some((f) => f.path.includes('review-rule') || f.path.includes('SampleList'))
    ? 'feat(review-rule): 完善样本列表展示与删除交互'
    : 'chore: 更新 ' +
        selected
          .slice(0, 2)
          .map((f) => filename(f.path))
          .join('、') +
        (selected.length > 2 ? ' 等文件' : '')
}
