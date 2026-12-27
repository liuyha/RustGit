import { createCommit, filename, type Repo } from './model.ts'
import { getText, type Locale } from './locale.ts'

export function modeLabels(locale: Locale = 'zh') {
  const t = getText(locale)
  return {
    normal: t('普通模式', 'Normal'),
    aggregate: t('聚合模式', 'Aggregate'),
    batch: t('智能分批模式', 'Smart batches'),
  }
}
export type CommitMode = keyof ReturnType<typeof modeLabels>
export type Batch = { id: string; message: string; paths: string[]; enabled: boolean }
export type CommitPlan = { snapshot: string; batches: Batch[] }

// The fixtures have known changes. Keep the demo deterministic, without reading files or calling a model.
const examples: Record<string, [group: string, detail: string]> = {
  'src/pages/review-rule/index.tsx': ['review', '在规则试跑页面接入样本列表'],
  'src/pages/review-rule/index.less': ['review', '调整样本列表的间距和换行'],
  'src/services/review.ts': ['review', '向试跑接口传递样本数据'],
  'src/components/SampleList.tsx': ['review', '新增可删除样本的列表组件'],
  '.env.test': ['env', '切换测试 API 地址并启用规则试跑'],
  'package.json': ['deps', '更新应用版本和 antd 依赖'],
  '.openidea/.gitignore': ['ide', '忽略本地 IDE 工作文件'],
  'src/agents/reviewer.py': ['contract', '并发审核多条合同条款'],
  'src/api/routes.py': ['contract', '支持批量审核并检查空请求'],
  'tests/test_review.py': ['tests', '覆盖空列表和审核结果顺序'],
  'src-tauri/src/lib.rs': ['history', '支持按作者查询提交并处理仓库打开失败'],
  'src/App.tsx': ['history', '在提交列表中添加作者筛选框'],
  'src/components/Commit.tsx': ['history', '新增提交记录组件'],
  'README.md': ['docs', '更新项目启动说明'],
}

const subjects: Record<string, [prefix: string, summary: string]> = {
  review: ['feat(review-rule)', '完善规则试跑的样本列表交互'],
  env: ['chore(env)', '调整测试环境配置'],
  deps: ['chore(deps)', '更新应用与依赖版本'],
  ide: ['chore(ide)', '更新忽略规则'],
  contract: ['feat(review)', '支持批量审核合同条款'],
  tests: ['test(review)', '补充批量审核测试'],
  history: ['feat(log)', '支持按作者筛选提交记录'],
  docs: ['docs(readme)', '更新项目说明'],
}

function groupPaths(paths: string[], linkRelated = true) {
  const groups = new Map<string, string[]>()
  for (const path of paths) {
    let key = examples[path]?.[0] ?? 'other'
    if (linkRelated && key === 'tests' && paths.some((p) => examples[p]?.[0] === 'contract')) {
      key = 'contract'
    }
    // The sample README describes startup, independent of the history feature.
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(path)
  }
  return groups
}

function describe(key: string, paths: string[]) {
  const [prefix, summary] = subjects[key] ?? ['chore', '更新相关文件']
  const detail = paths.map((path) => examples[path]?.[1] ?? '更新 ' + filename(path))
  return { prefix, summary, detail }
}

export function aggregateMessage(paths: string[]) {
  if (!paths.length) return ''
  const groups = Array.from(groupPaths(paths), ([key, files]) => describe(key, files))
  const first = groups[0]
  const title =
    groups.length === 1
      ? first.prefix + ': ' + first.summary
      : first.prefix.split('(')[0] + ': ' + groups.map((g) => g.summary).join('，')
  const lines =
    groups.length === 1 ? first.detail : groups.map((g) => g.prefix + ': ' + g.detail.join('，'))
  return title + '\n\n' + lines.map((line) => '- ' + line).join('\n')
}

export function batchMessage(paths: string[]) {
  if (!paths.length) return ''
  const groups = groupPaths(paths)
  if (groups.size > 1) return aggregateMessage(paths)
  const { prefix, summary, detail } = describe(groups.keys().next().value!, paths)
  return prefix + ': ' + (paths.length === 1 ? detail[0] : summary)
}

export function newBatch(paths: string[]): Batch {
  return { id: crypto.randomUUID(), paths, message: batchMessage(paths), enabled: true }
}

function selection(repo: Repo) {
  const checked = new Set(repo.checked)
  return repo.changes.filter((f) => checked.has(f.path))
}

function snapshot(repo: Repo) {
  return JSON.stringify([repo.path, repo.branch, repo.heads[repo.branch], selection(repo)])
}

export function batchGroups(repo: Repo, linkRelated = true): string[][] {
  const paths = selection(repo).map((f) => f.path)
  return Array.from(groupPaths(paths, linkRelated).values())
}

export function generatePlan(repo: Repo, linkRelated = true): CommitPlan {
  return {
    snapshot: snapshot(repo),
    batches: batchGroups(repo, linkRelated).map(newBatch),
  }
}

export function isCurrent(repo: Repo, plan: CommitPlan) {
  return plan.snapshot === snapshot(repo)
}

export function reorderBatch(batches: Batch[], from: number, to: number) {
  if (from === to || !batches[from] || !batches[to]) return batches
  const ordered = [...batches]
  ordered.splice(from, 1)
  ordered.splice(to, 0, batches[from])
  return ordered
}

export function moveFile(batches: Batch[], path: string, targetId: string) {
  const source = batches.find((b) => b.paths.includes(path))
  const target = batches.find((b) => b.id === targetId)
  if (!source || !target || source === target) return batches
  if (source.paths.length === 1 && source.message !== batchMessage(source.paths)) {
    return mergeBatch(batches, source.id, targetId)
  }
  return batches
    .map((b) => {
      if (b !== source && b !== target) return b
      const paths = b === source ? b.paths.filter((p) => p !== path) : [...b.paths, path]
      const message = b.message === batchMessage(b.paths) ? batchMessage(paths) : b.message
      return { ...b, paths, message }
    })
    .filter((b) => b.id !== source.id || b.paths.length)
}

export function mergeBatch(batches: Batch[], sourceId: string, targetId: string) {
  const source = batches.find((b) => b.id === sourceId)
  if (!source || sourceId === targetId || !batches.some((b) => b.id === targetId)) return batches
  return batches
    .filter((b) => b !== source)
    .map((b) =>
      b.id === targetId
        ? {
            ...b,
            paths: [...b.paths, ...source.paths],
            message: [b.message.trim(), source.message.trim()].filter(Boolean).join('\n\n'),
          }
        : b,
    )
}

export function planError(repo: Repo, plan: CommitPlan, locale: Locale = 'zh') {
  const t = getText(locale)
  if (repo.amend)
    return t('请先取消勾选“修改上次提交”，再进行分批提交。', 'Turn off Amend before committing batches.')
  if (!isCurrent(repo, plan))
    return t('分支或变更已更新，请重新分析。', 'The branch or changes have been updated. Analyze again.')
  const { batches } = plan
  const paths = batches.flatMap((b) => b.paths)
  const assigned = new Set(paths)
  if (
    assigned.size !== paths.length ||
    paths.length !== repo.checked.length ||
    selection(repo).length !== paths.length ||
    repo.checked.some((p) => !assigned.has(p))
  ) {
    return t(
      '每个勾选的文件都应且仅能分配到一个批次，请重新分析。',
      'Each selected file must be in exactly one batch. Analyze again.',
    )
  }
  if (!batches.some((b) => b.enabled)) return t('请至少勾选一个批次。', 'Select at least one batch.')
  if (batches.some((b) => !b.paths.length))
    return t('请为每个批次分配文件。', 'Assign at least one file to each batch.')
  if (batches.some((b) => b.enabled && !b.message.trim()))
    return t('请填写已勾选批次的提交说明。', 'Enter a commit message for each selected batch.')
  return ''
}

const dependencies = [
  ['src/pages/review-rule/index.tsx', 'src/components/SampleList.tsx'],
  ['src/pages/review-rule/index.tsx', 'src/services/review.ts'],
  ['src/App.tsx', 'src/components/Commit.tsx'],
  ['src/App.tsx', 'src-tauri/src/lib.rs'],
  ['src/api/routes.py', 'src/agents/reviewer.py'],
  ['tests/test_review.py', 'src/agents/reviewer.py'],
]

export function planWarnings(
  repo: Repo,
  plan: CommitPlan,
  checkDependencies = true,
  locale: Locale = 'zh',
) {
  const t = getText(locale)
  const enabled = plan.batches.filter((b) => b.enabled)
  const position = (path: string) => enabled.findIndex((b) => b.paths.includes(path))
  const warnings: string[] = []
  if (checkDependencies) {
    for (const [path, dependency] of dependencies) {
      const index = position(path)
      if (index < 0 || !repo.changes.some((f) => f.path === dependency)) continue
      const required = position(dependency)
      if (required < 0 || required > index) {
        const file = filename(path)
        const needed = filename(dependency)
        warnings.push(
          required < 0
            ? t(
                `${file} 依赖的 ${needed} 未纳入本次提交。`,
                `${file} depends on ${needed}, which is missing from the selected batches.`,
              )
            : t(
                `${file} 依赖的 ${needed} 位于后续批次，建议提前或合并。`,
                `${file} depends on ${needed} in a later batch. Move it earlier or merge the batches.`,
              ),
        )
      }
    }
  }
  const mixed = ['.env.test', 'package.json'].filter((path) => position(path) >= 0)
  if (mixed.length) {
    warnings.push(
      t(
        `${mixed.join('、')} 包含多项改动，将整文件提交，请核对差异。`,
        `Review all changes in ${mixed.join(' and ')}. Each file will be committed in full.`,
      ),
    )
  }
  return warnings
}

// Validate the complete assignment before the first write. Each demo commit advances the
// parent for the next one. Only the last commit can advance the simulated remote.
export function executePlan(
  repo: Repo,
  plan: CommitPlan,
  push: boolean,
  commit = createCommit,
  locale: Locale = 'zh',
) {
  const error = planError(repo, plan, locale)
  if (error) return { repo, error, completed: 0 }
  const enabled = plan.batches.filter((b) => b.enabled)
  let current = repo
  for (const [index, batch] of enabled.entries()) {
    try {
      current = commit(
        { ...current, checked: batch.paths, message: batch.message },
        push && index === enabled.length - 1,
      )
    } catch {
      const completed = new Set(enabled.slice(0, index))
      const remaining = plan.batches.filter((b) => !completed.has(b))
      const rest = { ...current, checked: remaining.flatMap((b) => b.paths), message: repo.message }
      rest.plan = { snapshot: snapshot(rest), batches: remaining }
      const number = plan.batches.indexOf(batch) + 1
      const t = getText(locale)
      return {
        repo: rest,
        error: t(
          `第 ${number} 批提交失败，已保留剩余计划。`,
          `Batch ${number} failed to commit. The remaining plan has been saved.`,
        ),
        completed: index,
      }
    }
  }
  return { repo: { ...current, message: repo.message }, error: '', completed: enabled.length }
}
