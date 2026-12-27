import { historyFor } from './history.ts'
import type { CommitMode, CommitPlan } from './commitPlan.ts'
import { getText, type Locale } from './locale.ts'

export type Change = {
  path: string
  status: 'M' | 'A' | 'D' | '?'
  added: number
  removed: number
}

export type Commit = {
  hash: string
  message: string
  author: string
  date: string
  files: Change[]
  body?: string
  parents?: string[]
  lane?: number
}

export type Repo = {
  name: string
  fixture?: string
  path: string
  color: string
  initials: string
  branch: string
  heads: Record<string, string>
  remotes: Record<string, string>
  tags: Record<string, string>
  history: Commit[]
  changes: Change[]
  checked: string[]
  commitMode?: CommitMode
  plan?: CommitPlan
  message: string
  amend: boolean
  draft: string
  outgoing: Record<string, number>
}

export const basePath = 'D:\\Documents\\ChatGPT\\'
export const day = '2026-12-24'
export const filename = (path: string) => path.split('/').at(-1)!
export const directory = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const shortDate = (date: string, locale: Locale = 'zh') => {
  const t = getText(locale)
  const prefix = date.startsWith(day)
    ? t('今天', 'Today')
    : date.startsWith('2026-12-23')
      ? t('昨天', 'Yesterday')
      : date.slice(0, 10).replaceAll('-', '/')
  return prefix + ' ' + date.slice(11, 16)
}

const change = (
  path: string,
  added: number,
  removed: number,
  status: Change['status'] = 'M',
): Change => ({ path, added, removed, status })
// The extra lanes in the sample log split from and return to the main line.
// Indices refer only to the original fixture, never to the sorted or filtered view.
function connectHistory(history: Commit[]) {
  const lanes = [
    { merge: 2, nodes: [3, 5, 6], base: 7, lane: 1 },
    { merge: 9, nodes: [10, 11, 14], base: 15, lane: 2 },
    { merge: 12, nodes: [13, 16], base: 17, lane: 3 },
    { merge: 18, nodes: [19, 21, 22, 24], base: 25, lane: 4 },
    { merge: 27, nodes: [28, 29, 32], base: 34, lane: 2 },
  ]
  if (history.length === 15) lanes[1] = { merge: 9, nodes: [10, 11], base: 13, lane: 2 }
  for (const { nodes, base, lane } of lanes) {
    if (!history[base]) continue
    nodes.forEach((index, i) => {
      history[index].lane = lane
      history[index].parents = [history[nodes[i + 1] ?? base].hash]
    })
  }
  const trunk = history.filter((c) => !c.lane)
  trunk.forEach((c, i) => {
    c.parents = trunk[i + 1] ? [trunk[i + 1].hash] : []
  })
  for (const { merge, nodes, base } of lanes) {
    if (history[base]) history[merge].parents!.push(history[nodes[0]].hash)
  }
  return history
}

export function historyFrom(history: Commit[], tip?: string) {
  if (!tip) return history
  const reachable = new Set([tip])
  return history.filter((c) => {
    if (!reachable.has(c.hash)) return false
    for (const parent of c.parents ?? []) reachable.add(parent)
    return true
  })
}

const fixtures: Record<string, Change[]> = {
  'iccs-admin-web': [
    change('src/pages/review-rule/index.tsx', 8, 1),
    change('src/services/review.ts', 6, 2),
    change('src/pages/review-rule/index.less', 8, 1),
    change('.env.test', 2, 1),
    change('package.json', 2, 2),
    change('src/components/SampleList.tsx', 20, 0, '?'),
    change('.openidea/.gitignore', 4, 0, '?'),
  ],
  'contract-agent': [
    change('src/agents/reviewer.py', 10, 2),
    change('src/api/routes.py', 6, 3),
    change('tests/test_review.py', 18, 0, '?'),
  ],
  'rust-git': [
    change('src-tauri/src/lib.rs', 11, 2),
    change('src/App.tsx', 9, 2),
    change('src/components/Commit.tsx', 16, 0, '?'),
    change('README.md', 3, 0, '?'),
  ],
}
export function makeRepo(path: string, color: string, initials?: string, initialBranch?: string): Repo {
  const name = path.split(/[\\/]/).at(-1)!
  const known = !initialBranch && Object.hasOwn(fixtures, name)
  const history = known
    ? connectHistory(historyFor(name))
    : [
        {
          hash: '63f19dcb',
          message: 'Initial commit',
          files: [change('README.md', 2, 0, 'A')],
          author: 'liuyh',
          date: '2026-12-23T09:00:00',
          parents: [],
        },
      ]
  const hash = (index: number) => history[Math.min(index, history.length - 1)].hash
  const primary = name === 'iccs-admin-web',
    agent = name === 'contract-agent'
  const branch = initialBranch ?? (primary ? 'develop' : agent ? 'dev' : 'main')
  const heads: Record<string, string> = primary
    ? { develop: hash(0), master: hash(16), 'feature/review-rule': hash(3), 'fix/upload': hash(10) }
    : agent
      ? { dev: hash(0), main: hash(10), 'feature/risk-level': hash(3) }
      : { main: hash(0), 'feature/branches': hash(3), 'fix/windows-path': hash(10) }
  const remotes: Record<string, string> = primary
    ? { master: hash(16), develop: hash(0), 'develop1.0.0': hash(21), develop_tanjj: hash(28) }
    : { ...heads }
  const changes = known ? fixtures[name] : initialBranch ? [] : [change('README.md', 2, 1)]
  return {
    name,
    fixture: known ? name : undefined,
    path,
    color,
    initials: initials ?? name.slice(0, 2).toUpperCase(),
    branch,
    heads: known ? heads : { [branch]: hash(0) },
    remotes: known ? remotes : initialBranch ? {} : { main: hash(0) },
    tags: !known
      ? {}
      : primary
        ? Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['1.0.' + (i + 1), hash(35 - i * 2)]))
        : { '0.1.0': hash(13), '0.2.0': hash(8) },
    history,
    changes,
    checked: changes.filter((f) => f.status !== '?').map((f) => f.path),
    message: '',
    draft: '',
    amend: false,
    outgoing: {},
  }
}

// References use canonical paths, so a recent entry always shows the repository's live state.
export function recentPaths(paths: string[], opened: string) {
  return [opened, ...paths.filter((path) => path !== opened)].slice(0, 10)
}

export function initialRepos() {
  return [
    makeRepo(basePath + 'iccs-admin-web', '#159cb0', 'IW'),
    makeRepo(basePath + 'contract-agent', '#9757d6', 'CA'),
    makeRepo(basePath + 'rust-git', '#e98241', 'RG'),
  ]
}

export function refsOf(repo: Repo) {
  return {
    ...repo.heads,
    ...Object.fromEntries(Object.entries(repo.remotes).map(([name, hash]) => ['origin/' + name, hash])),
    ...repo.tags,
  }
}
export function headOf(repo: Repo) {
  return repo.history.find((c) => c.hash === repo.heads[repo.branch])!
}

export function createCommit(repo: Repo, push: boolean): Repo {
  const [message, ...lines] = repo.message.trim().split('\n')
  const checked = new Set(repo.checked)
  const files = repo.changes
    .filter((file) => checked.has(file.path))
    .map<Change>((file) => (file.status === '?' ? { ...file, status: 'A' } : file))
  const head = headOf(repo)
  if (repo.amend) files.push(...head.files.filter((f) => !checked.has(f.path)))
  const hash = crypto.randomUUID().slice(0, 8)
  const commit: Commit = {
    hash,
    message,
    lane: head.lane,
    parents: repo.amend ? head.parents : [head.hash],
    body: lines.join('\n').trim(),
    author: repo.amend ? head.author : 'liuyh',
    files,
    date: day + 'T' + new Date().toTimeString().slice(0, 8),
  }
  const branch = repo.branch
  const oldCount = repo.outgoing[branch] ?? 0
  const canReplace =
    repo.amend &&
    !repo.history.some((c) => c.parents?.includes(head.hash)) &&
    !(Object.values(repo.remotes).includes(head.hash) || Object.values(repo.tags).includes(head.hash)) &&
    !Object.keys(repo.heads).some((name) => name !== branch && repo.heads[name] === head.hash)
  return {
    ...repo,
    plan: undefined,
    message: '',
    draft: '',
    checked: [],
    amend: false,
    history: [commit, ...repo.history.filter((c) => !canReplace || c.hash !== head.hash)],
    heads: { ...repo.heads, [branch]: hash },
    remotes: push ? { ...repo.remotes, [branch]: hash } : repo.remotes,
    changes: repo.changes.filter((f) => !checked.has(f.path)),
    outgoing: {
      ...repo.outgoing,
      [branch]: push ? 0 : repo.amend ? Math.max(1, oldCount) : oldCount + 1,
    },
  }
}
