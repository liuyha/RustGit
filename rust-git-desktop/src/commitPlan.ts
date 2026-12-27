import type { Repo } from './preview.ts'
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

// Local preview only. The submitted plan is always reviewed against Git.
export const manifest =
  /(?:^|\/)(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.(?:toml|lock)|go\.(?:mod|sum)|pom\.xml|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|build\.gradle(?:\.kts)?)$/i
export const configuration = /(?:^|\/)(?:\.env(?:\..*)?|.*\.config\.[^/]+|appsettings(?:\..*)?\.json)$/i
const tests = /(?:^|\/)(?:__tests__|tests?|specs?)(?:\/|$)|[._-](?:spec|test)\.|(?:^|\/)test_/i
const docs = /(?:^|\/)docs?\/|\.(?:md|rst|adoc)$/i
export function batchGroups(repo: Repo, linkRelated: boolean) {
  const groups = new Map<string, string[]>()
  const checked = new Set(repo.checked)
  for (const { path } of repo.changes) {
    if (!checked.has(path)) continue
    const module = path.match(/^(?:packages|apps|crates|modules)\/([^/]+)\//)?.[0] ?? 'source'
    const key = manifest.test(path)
      ? 'dependencies'
      : configuration.test(path)
        ? 'configuration'
        : !linkRelated && tests.test(path)
          ? 'tests'
          : docs.test(path) && (!linkRelated || /^readme\./i.test(path))
            ? 'docs'
            : module
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(path)
  }
  // Git lists dotfiles before source files. Keep the implementation first
  // in the local suggestion, then configuration and dependency changes.
  const rank = (key: string) => (key === 'configuration' ? 1 : key === 'dependencies' ? 2 : 0)
  return [...groups].sort(([a], [b]) => rank(a) - rank(b)).map(([, paths]) => paths)
}

export function checkPlan(
  groups: { paths: string[]; enabled: boolean }[],
  changed: string[],
  links: [string, string][],
  check: boolean,
) {
  const active = groups.filter((b) => b.enabled)
  const order = new Map<string, number>()
  active.forEach((b, i) => b.paths.forEach((p) => order.set(p, i)))
  const warnings = new Set<string>()
  const mixed = [...order.keys()].filter((p) => manifest.test(p) || configuration.test(p))
  if (check) {
    const firstSource = active.findIndex((b) =>
      b.paths.some((p) => !manifest.test(p) && !configuration.test(p) && !docs.test(p)),
    )
    for (const path of changed) {
      if (firstSource >= 0 && manifest.test(path) && (order.get(path) ?? Infinity) > firstSource)
        warnings.add(path)
    }
    for (const [source, target] of links) {
      if (order.has(source) && (order.get(target) ?? Infinity) > order.get(source)!) warnings.add(target)
    }
  }
  return { mixed, warnings: [...warnings] }
}
