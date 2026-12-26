import { parent, type Change, type View } from './workspace.ts'
import type { TerminalState } from './terminalCommands'
import type { Text } from './locale'

export type ProjectEntry = { path: string; directory: boolean; ignored: boolean; link: boolean }
export type ProjectEdit =
  | { kind: 'createEntry'; path: string; directory: boolean; onCreated: (path: string) => void }
  | { kind: 'renameEntry' | 'trashEntry'; path: string; directory: boolean }
export type ProjectAction = ProjectEdit | { kind: 'openDirectory' | 'terminal'; path: string }

export function projectAncestors(path: string) {
  const ancestors = ['']
  for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) ancestors.push(path.slice(0, i))
  return ancestors
}

export function updateProjectPaths(
  view: View,
  terminal: TerminalState | undefined,
  from: string,
  to: string | null,
) {
  function update(path: string) {
    if (path !== from && !path.startsWith(from + '/')) return path
    return to === null ? null : to + path.slice(from.length)
  }
  const tabs = view.tabs.map(update).filter((p) => p !== null)
  const activeFile = view.activeFile && update(view.activeFile)
  const expanded = [...new Set(view.expanded.map(update).filter((p) => p !== null))]
  const sessions = terminal && {
    ...terminal,
    tabs: terminal.tabs.map((tab) => {
      const cwd = update(tab.cwd) ?? parent(from)
      return tab.cwd === cwd ? tab : { ...tab, cwd, matches: [] }
    }),
  }
  return { view: { tabs, activeFile, expanded }, terminal: sessions }
}

const labels = {
  modified: ['已修改', 'Modified'],
  staged: ['已暂存修改', 'Staged modification'],
  mixed: ['暂存后又有修改', 'Staged and modified'],
  added: ['已新增', 'Added'],
  renamed: ['已重命名', 'Renamed'],
  copied: ['已复制', 'Copied'],
  deleted: ['已删除', 'Deleted'],
  conflict: ['存在冲突', 'Conflict'],
  untracked: ['未跟踪', 'Untracked'],
  ignored: ['已忽略', 'Ignored'],
} as const
type Status = keyof typeof labels

export type Entry = {
  name: string
  path: string
  chain?: string[]
  children?: Map<string, Entry>
  status?: Status
  change?: Change
  link?: boolean
  unavailable?: boolean
  missing?: boolean
}

export function fileStatus({ status, reason }: Change): Status {
  if (reason === 'conflict') return 'conflict'
  if (status === '??') return 'untracked'
  if (status.includes('D')) return 'deleted'
  if (status.includes('R')) return 'renamed'
  if (status.includes('C')) return 'copied'
  if (!status.includes('.')) return 'mixed'
  if (status.includes('A')) return 'added'
  return status[0] === '.' ? 'modified' : 'staged'
}

export function describeEntry(t: Text, entry: Entry) {
  const { status, change, children } = entry
  const details: string[] = []
  if (status) {
    const [zh, en] = labels[status]
    if (children && status !== 'ignored') details.push(t('目录内有变更', 'Contains changes'))
    details.push(t(zh, en))
  }
  if (change) {
    details.push(change.status)
    if (change.original) details.push(t('原路径 ', 'From ') + change.original)
  }
  if (entry.link) details.push(t('符号链接', 'Symbolic link'))
  if (entry.unavailable) details.push(t('仅显示名称', 'Name only'))
  return details.join(' · ')
}

export function buildProjectTree(
  repo: string,
  files: string[],
  changes: Change[],
  query: string,
  entries?: ProjectEntry[],
  compact = false,
) {
  const byPath = new Map(changes.map((change) => [change.path, { change, status: fileStatus(change) }]))
  const folders = new Map<string, Status>()
  // Summarize the whole worktree, including changes hidden by a collapsed
  // folder or a search. Conflicts stay visible even in a mixed directory.
  for (const { change, status } of byPath.values()) {
    let path = change.path
    while (path) {
      path = path.substring(0, path.lastIndexOf('/'))
      const previous = folders.get(path)
      if (previous !== 'conflict')
        folders.set(path, status === 'conflict' || !previous || previous === status ? status : 'modified')
    }
  }
  const root: Entry = { name: repo, path: '', children: new Map(), status: folders.get('') }
  const readable = new Set(files)
  const diskFolders = new Set<string>()
  function add(path: string, disk?: ProjectEntry) {
    if (query && !path.toLowerCase().includes(query)) return
    let parent = root
    for (const name of path.split('/')) {
      if (!parent.children) return
      const full = parent.path ? parent.path + '/' + name : name
      let entry = parent.children.get(name)
      if (!entry) {
        const directory = full !== path || disk?.directory
        const file = byPath.get(full)
        const status = directory
          ? (folders.get(full) ?? file?.status)
          : disk?.ignored
            ? 'ignored'
            : file?.status
        entry = { name, path: full, status, change: file?.change }
        // Git can supply a deleted file and its missing parent folders.
        if (entries && !disk && !diskFolders.has(full)) entry.missing = true
        if (directory) entry.children = new Map()
        else if (disk) {
          entry.link = disk.link
          entry.unavailable = disk.link || disk.ignored || !readable.has(full)
        }
        parent.children.set(name, entry)
      }
      parent = entry
    }
  }
  if (entries) {
    // Filtering out siblings must not turn a branching folder into a single-child chain.
    const counts = compact && query ? new Map<string, number>() : null
    for (const entry of entries) {
      if (counts) {
        const dir = parent(entry.path)
        counts.set(dir, (counts.get(dir) ?? 0) + 1)
      }
      // A matching child can bring a non-matching parent into search results.
      if (entry.directory) {
        diskFolders.add(entry.path)
        if (entry.ignored) folders.set(entry.path, 'ignored')
      }
      add(entry.path, entry)
    }
    // Deleted paths can still open a Git diff, but never a source tab.
    for (const { change, status } of byPath.values()) {
      if (status === 'deleted' && change.fingerprint) add(change.path)
    }
    if (compact) {
      // Keep the repository root separate. Actions use the last real directory,
      // while expansion and selection still refer to the original paths.
      const pending = [root.children!]
      while (pending.length) {
        const children = pending.pop()!
        for (const [name, first] of children) {
          if (!first.children || first.missing) continue
          let last = first
          const chain = [first.path]
          while (last.children?.size === 1 && (!counts || counts.get(last.path) === 1)) {
            const [child] = last.children.values()
            if (!child.children || child.missing) break
            chain.push(child.path)
            last = child
          }
          if (last !== first)
            children.set(name, { ...last, name: name + last.path.slice(first.path.length), chain })
          pending.push(last.children!)
        }
      }
    }
  } else {
    // The comparison picker only offers files eligible for source reads.
    for (const file of files) add(file)
  }
  return root
}
