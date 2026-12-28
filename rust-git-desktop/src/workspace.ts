import type { ChangeList } from './changeLists.ts'
import type { AiClient } from './aiClients.ts'
import type { MergeState } from './integration.ts'
import { defaultPreferences, defaultLayout, type SettingsValue } from './settings.ts'
export type Settings = SettingsValue
export const defaults: Settings = { ...defaultPreferences, ...defaultLayout(1440) }
export type Workspace = { id: string; root: string; lastBranch: string | null }
export type Relocation = { id: string; oldRoot: string; newRoot: string; existingId: string | null }
export type Catalog = {
  recency: string[]
  unbound: string[]
  pendingOperations: Record<string, string>
  activeId: string | null
  projectId: string | null
  settings: Settings
  workspaces: Workspace[]
}
export type Bootstrap = {
  catalog: Catalog
  storageError: string | null
  agents: string[]
  defaultDirectory: string
}
export type Base = { branch: string | null; oid: string | null }
export type Reference = { name: string; oid: string; upstream?: string }
export type FileInfo = { path: string; status: string; added: number | null; removed: number | null }
export type Change = FileInfo & {
  original: string | null
  fingerprint: string | null
  reason: string | null
}
/** Mixed files commit the index version. Other mixed statuses stay read-only. */
export function indexOnly(file?: Change) {
  return !!file?.fingerprint && (file.status === 'MM' || file.status === 'AM')
}
export type RemoteAddress = { name: string; url: string | null; webUrl: string | null }
export type Snapshot = {
  base: Base
  upstream: string | null
  remotes: RemoteAddress[]
  ahead: number | null
  behind: number | null
  changes: Change[]
  references: Reference[]
  blocked: string | null
  operation: string | null
  merge: MergeState | null
}
/** The empty path is the enclosing repository. Only the active group has a live draft. */
export type RepositoryGroup = {
  path: string
  root: string
  snapshot: Snapshot
  changeLists?: ChangeList[]
  pending: boolean
}
// A nested name includes its relative path, so modules with the same basename
// remain distinguishable in checkout and push confirmations.
export function sessionRepository({ workspace, catalog }: Session) {
  const parent = catalog.workspaces.find((w) => w.id === catalog.projectId)
  if (parent) {
    const root = workspace.root.replaceAll('\\', '/')
    const prefix = parent.root.replaceAll('\\', '/') + '/'
    if (root.startsWith(prefix)) {
      const path = root.slice(prefix.length)
      return { id: parent.id, path, name: path }
    }
  }
  return { id: workspace.id, path: '', name: filename(workspace.root) }
}

export function repositoryGroups(s: Session, path: string, others: RepositoryGroup[]) {
  const current: RepositoryGroup = {
    path,
    root: s.workspace.root,
    snapshot: s.snapshot,
    changeLists: s.saved.view.changeLists,
    pending: !!s.pending,
  }
  return [current, ...others].sort((a, b) => a.path.localeCompare(b.path))
}

// Standalone sync requires a commit. Commit-and-push can create the first one.
export function syncBlock(snapshot: Snapshot) {
  if (!snapshot.remotes.length) return 'no_remote'
  if (!snapshot.base.branch) return 'detached'
  if (!snapshot.base.oid) return 'no_commits'
  return null
}
export type Selected = { path: string; fingerprint: string }
export type Batch = {
  id: string
  paths: string[]
  message: string
  enabled: boolean
  automatic?: boolean
}
export type Plan = { base: Base; selection: Selected[]; batches: Batch[] }
export function pendingMessages(plan: Plan) {
  return plan.batches.filter((b) => b.enabled && !b.message.split('\n', 1)[0].trim())
}
export type Grouping = { grouping: Plan; reasons: string[] }
export type Suggestion = { plan: Plan; partialError: string | null } | { draft: string }
export type Preparation = {
  lastMode: 'normal' | 'aggregate' | 'batch'
  draft: string
  amendDraft: string | null
  hunks: Record<string, number[]>
  selection: Selected[]
  base: Base
  plan: Plan | null
}
export type View = {
  changeLists?: ChangeList[]
  sidebar: 'branches' | 'project'
  rightPanel: 'commit' | 'repository' | 'notifications'
  tabs: string[]
  expanded: string[]
  compactFolders: boolean
  activeFile: string | null
  leftWidth: number
  rightWidth: number
  showLeft: boolean
  showRight: boolean
  details: boolean
  stackedDetails: boolean
  terminalHeight: number
  terminal: 'hidden' | 'docked' | 'maximized'
}
export type PanelEdits = Partial<Pick<View, 'showLeft' | 'showRight' | 'details' | 'stackedDetails'>>
export type Saved = { revision: number; view: View; commit: Preparation }
export type Observation = { snapshot: Snapshot; project: string[]; invalidTabs: string[] }
export type CheckResult = { operation: string; observed: string; applied: boolean | null }
export type Decision = CheckResult & { applied: boolean }
export type Session = {
  hunkStats: Record<string, [number, number]>
  lastFetch: number | null
  retryPush: boolean
  workspace: Workspace
  catalog: Catalog
  saved: Saved
  project: string[]
  snapshot: Snapshot
  recovery: { changed: string[]; previous: Base | null; stalePlan: boolean }
  pending: {
    id: string
    basis: (
      | { kind: 'commit'; expected: string }
      | { kind: 'push'; remote: string; target: string; previous: string }
    ) & {
      base: Base
    }
  } | null
}
export type Commit = {
  oid: string
  parents: string[]
  author: string
  timestamp: number
  title: string
  body: string
}
export type FileCommit = Pick<Commit, 'oid' | 'author' | 'timestamp' | 'title'>
export type BlameRange = { count: number; commit: FileCommit | null }
export type HistoryPage = { commits: Commit[]; more: boolean; offset: number; previous: number | null }
export type DiffTarget = { path: string; oid?: string; paths?: string[]; pinned?: boolean }
type Remote = {
  base: Base
  remote: string
  target: string
  tracking: string
  endpoint: string
  previous: string | null
}
export type PushReview = {
  base: Base
  through?: string
  remote: string
  target: string
  endpoint: string
  previous: string
  commits: Commit[]
  tracking: string
  setUpstream: boolean
}
export type Approval = { token: string; id: string; revision: number; destination?: PushReview } & (
  | { kind: 'rollback'; data: { base: Base; files: string[]; untracked: string[]; staged: string[] } }
  | { kind: 'fetch'; data: Remote }
  | { kind: 'pull'; data: Remote }
  | {
      kind: 'commit'
      data: {
        base: Base
        amend: boolean
        batches: { id: string | null; message: string; files: { path: string; patch: string }[] }[]
      }
    }
  | {
      kind: 'push'
      data: PushReview
    }
  | {
      kind: 'agent'
      data: {
        agent: string
        destination: string
        client: AiClient
        template: string
        batchId: string | null
        text: string
        requests: string[]
        timeout: number
      }
    }
)

export const filename = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) || path
export function fileLanguage(path: string) {
  const name = filename(path).toLowerCase()
  if (name.startsWith('.env.')) return 'ini'
  if (name.startsWith('dockerfile.')) return 'dockerfile'
  const extension = name.split('.').pop()!
  return /^(md|markdown|mdown|mkd|mkdn|mkdown)$/.test(extension) ? 'markdown' : extension
}

export function cloneName(url: string) {
  const value = url
    .trim()
    .split(/[?#]/, 1)[0]
    .replace(/[\\/]+$/, '')
  return (
    value
      .split(/[:\\/]/)
      .at(-1)
      ?.replace(/\.git$/i, '') ?? ''
  )
}
export const parent = (path: string) => path.split('/').slice(0, -1).join('/')
export const shortRef = (name: string) => name.replace(/^refs\/(heads|remotes|tags)\//, '')
export const shortId = (oid: string) => oid.slice(0, 8)
export function commitDate(timestamp: number, compact = false) {
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (compact) return [year, month, day].join('/')
  const pad = (n: number) => String(n).padStart(2, '0')
  return [year, pad(month), pad(day)].join('-') + ' ' + date.toTimeString().slice(0, 8)
}
export function togglePaths(changes: Change[], selection: Selected[], paths: string[], checked: boolean) {
  const chosen = new Set(selection.map((f) => f.path))
  for (const path of paths) {
    if (checked) chosen.add(path)
    else chosen.delete(path)
  }
  return changes.flatMap(({ path, fingerprint }) =>
    fingerprint && chosen.has(path) ? [{ path, fingerprint }] : [],
  )
}
// Match the workspace's UTF-8 byte limit before replacing a recoverable draft.
const utf8 = new TextEncoder()
export function validDraftEdit({ draft, amendDraft, plan }: Partial<Preparation>) {
  const valid = (text?: string | null) =>
    !text || (text.length <= 65536 && !text.includes('\0') && utf8.encode(text).length <= 65536)
  return valid(draft) && valid(amendDraft) && (!plan || plan.batches.every((b) => valid(b.message)))
}

export function signedMessage(text: string, trailer: string) {
  if (/^Signed-off-by:\s*\S/im.test(text) || !text.trim()) return text
  return text.trimEnd() + (/\n[\w-]+: [^\n]+$/.test(text.trimEnd()) ? '\n' : '\n\n') + trailer
}

export function signPreparation(c: Preparation, trailer: string, amend: boolean): Partial<Preparation> {
  if (c.lastMode === 'batch' && c.plan)
    return {
      plan: {
        ...c.plan,
        batches: c.plan.batches.map((b) =>
          b.enabled ? { ...b, message: signedMessage(b.message, trailer) } : b,
        ),
      },
    }
  return amend
    ? { amendDraft: signedMessage(c.amendDraft ?? '', trailer) }
    : { draft: signedMessage(c.draft, trailer) }
}

export function chooseHunks(
  changes: Change[],
  prep: Preparation,
  path: string,
  indices: number[],
  total: number,
): Partial<Preparation> {
  const selection = togglePaths(changes, prep.selection, [path], indices.length > 0)
  const hunks = { ...prep.hunks }
  if (indices.length && indices.length < total) hunks[path] = [...new Set(indices)].sort((a, b) => a - b)
  else delete hunks[path]
  return { selection, hunks }
}
export function planMatches(prep: Preparation) {
  const p = prep.plan
  return (
    !!p &&
    p.base.branch === prep.base.branch &&
    p.base.oid === prep.base.oid &&
    p.selection.length === prep.selection.length &&
    p.selection.every(
      (f, i) => f.path === prep.selection[i].path && f.fingerprint === prep.selection[i].fingerprint,
    )
  )
}
// Merge a new Git observation with the *current* in-memory edits. In
// particular, never replace a draft with a copy read before the scan.
export function mergeObservation(s: Session, observation: Observation): Session {
  const { snapshot, project, invalidTabs } = observation
  if (s.pending) return s
  const projectChanged = project.length !== s.project.length || project.some((p, i) => p !== s.project[i])
  if (!projectChanged && !invalidTabs.length && JSON.stringify(snapshot) === JSON.stringify(s.snapshot))
    return s
  const { view, commit } = s.saved
  const changes = new Map(snapshot.changes.map((c) => [c.path, c.fingerprint]))
  const moved = snapshot.base.branch !== commit.base.branch || snapshot.base.oid !== commit.base.oid
  const changed: string[] = []
  const selection = commit.selection.filter((file) => {
    if (!moved && changes.get(file.path) === file.fingerprint) return true
    changed.push(file.path)
    return false
  })
  const removed = new Set(changed)
  const hunks = Object.fromEntries(Object.entries(commit.hunks).filter(([path]) => !removed.has(path)))
  const nextCommit =
    moved || changed.length ? { ...commit, base: snapshot.base, selection, hunks } : commit
  const visible = new Set(project)
  const tabs = view.tabs.filter((p) => visible.has(p) && !invalidTabs.includes(p))
  const pruned = view.changeLists?.some((list) => list.paths.some((path) => !changes.has(path)))
  const nextView =
    !pruned && tabs.length === view.tabs.length
      ? view
      : {
          ...view,
          changeLists: pruned
            ? view.changeLists!.map((list) => ({
                ...list,
                paths: list.paths.filter((path) => changes.has(path)),
              }))
            : view.changeLists,
          tabs,
          activeFile: view.activeFile && tabs.includes(view.activeFile) ? view.activeFile : null,
        }
  const saved =
    nextView === view && nextCommit === commit
      ? s.saved
      : { ...s.saved, commit: nextCommit, view: nextView }
  const recovery =
    moved || changed.length
      ? {
          previous: moved ? commit.base : null,
          changed,
          stalePlan: !!nextCommit.plan && !planMatches(nextCommit),
        }
      : s.recovery
  return {
    ...s,
    snapshot,
    project: projectChanged ? project : s.project,
    recovery,
    saved,
    retryPush: s.retryPush && !moved && snapshot.ahead !== 0,
  }
}

export function manualPlan(prep: Preparation): Plan {
  return {
    base: prep.base,
    selection: prep.selection,
    batches: [
      {
        id: crypto.randomUUID(),
        enabled: true,
        paths: prep.selection.map((f) => f.path),
        message: '',
      },
    ],
  }
}
export function groupedSubject(paths: string[], language: string) {
  const names = paths
    .slice(0, 2)
    .map(filename)
    .join(language === 'English' ? ', ' : '、')
  const rest = paths.length > 2 ? ' +' + (paths.length - 2) : ''
  if (language === '日本語') return names + ' を更新' + rest
  return (language === 'English' ? 'Update ' : '更新 ') + names + rest
}
function refreshed(b: Batch, paths: string[], language: string): Batch {
  return { ...b, paths, message: b.automatic ? groupedSubject(paths, language) : b.message }
}
export function mergeGroups(plan: Plan, source: string, target: string): Plan {
  const from = plan.batches.find((b) => b.id === source)
  if (!from || source === target || !plan.batches.some((b) => b.id === target)) return plan
  return {
    ...plan,
    batches: plan.batches
      .filter((b) => b.id !== source)
      .map((b) =>
        b.id !== target
          ? b
          : {
              ...b,
              paths: [...b.paths, ...from.paths],
              automatic: false,
              message: [b.message, from.message].filter((s) => s.trim()).join('\n\n'),
            },
      ),
  }
}
export function splitGroup(plan: Plan, source: string, paths: string[], language = '简体中文'): Plan {
  const from = plan.batches.find((b) => b.id === source)
  if (!from || !paths.length || paths.length >= from.paths.length || plan.batches.length >= 100)
    return plan
  const selected = new Set(paths)
  const remaining = from.paths.filter((path) => !selected.has(path))
  if (remaining.length + paths.length !== from.paths.length) return plan
  const batches = plan.batches.flatMap((b) =>
    b.id !== source
      ? [b]
      : [
          refreshed(b, remaining, language),
          {
            id: crypto.randomUUID(),
            paths,
            enabled: b.enabled,
            message: '',
          },
        ],
  )
  return { ...plan, batches }
}
export function moveFile(plan: Plan, path: string, target: string, language = '简体中文'): Plan {
  const source = plan.batches.find((b) => b.paths.includes(path))
  if (!source || source.id === target || (target && !plan.batches.some((b) => b.id === target)))
    return plan
  if (!target) return splitGroup(plan, source.id, [path], language)
  if (source.paths.length === 1 && !source.automatic && source.message.trim())
    return mergeGroups(plan, source.id, target)
  const batches = plan.batches
    .map((b) =>
      b === source
        ? refreshed(
            b,
            b.paths.filter((p) => p !== path),
            language,
          )
        : b.id === target
          ? refreshed(b, [...b.paths, path], language)
          : b,
    )
    .filter((b) => b.paths.length)
  return { ...plan, batches }
}
export function validateGroups(plan: Plan) {
  const paths = new Set(plan.selection.map((f) => f.path))
  return (
    plan.selection.length === paths.size &&
    plan.batches.length > 0 &&
    plan.batches.length <= 100 &&
    new Set(plan.batches.map((b) => b.id)).size === plan.batches.length &&
    plan.batches.every((b) => b.paths.length > 0 && b.paths.every((p) => paths.delete(p))) &&
    !paths.size
  )
}
export function closeTab(view: View, path: string): Partial<View> {
  const idx = view.tabs.indexOf(path)
  const tabs = view.tabs.filter((p) => p !== path)
  const activeFile = path === view.activeFile ? (tabs[idx] ?? tabs[idx - 1] ?? null) : view.activeFile
  return { tabs, activeFile }
}

export function graphLanes(commits: Commit[]) {
  const pending = new Map<string, number>()
  const occupied = new Set<number>()
  let free = 0
  return commits.map((c) => {
    const lane = pending.get(c.oid) ?? free
    pending.delete(c.oid)
    occupied.delete(lane)
    free = Math.min(free, lane)
    for (const [index, parent] of c.parents.entries()) {
      if (pending.has(parent)) continue
      const next = index === 0 ? lane : free
      pending.set(parent, next)
      occupied.add(next)
      while (occupied.has(free)) free++
    }
    return { ...c, lane }
  })
}

// Only one revision can be in flight for this workspace. A failed save keeps
// the newest local edits so retry never replays an outdated draft.
export class WorkspaceSaver {
  revision: number
  private queued?: Saved
  private inFlight?: Promise<void>
  private idle?: ReturnType<typeof setTimeout>
  private deadline?: ReturnType<typeof setTimeout>
  private write: (s: Saved) => Promise<number>
  private error: (reason: unknown) => void
  constructor(revision: number, write: (s: Saved) => Promise<number>, error: (reason: unknown) => void) {
    this.revision = revision
    this.write = write
    this.error = error
  }
  edit(value: Saved) {
    this.queued = value
    clearTimeout(this.idle)
    const save = () => {
      void this.flush().catch(this.error)
    }
    this.idle = setTimeout(save, 300)
    this.deadline ??= setTimeout(save, 2000)
  }
  private clearTimers() {
    clearTimeout(this.idle)
    clearTimeout(this.deadline)
    this.deadline = undefined
  }
  async flush(): Promise<number> {
    this.clearTimers()
    while (this.queued || this.inFlight) {
      if (!this.inFlight && this.queued) {
        const value = this.queued
        this.queued = undefined
        this.inFlight = this.write({ ...value, revision: this.revision })
          .then((rev) => {
            this.revision = rev
          })
          .catch((e) => {
            this.queued ??= value
            throw e
          })
          .finally(() => {
            this.inFlight = undefined
          })
      }
      await this.inFlight
      this.clearTimers()
    }
    return this.revision
  }
  discard() {
    this.clearTimers()
    this.queued = undefined
  }
}
