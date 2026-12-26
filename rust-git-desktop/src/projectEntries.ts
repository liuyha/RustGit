import type { Change } from './workspace'
import type { Text } from './locale'

export type ProjectEntry = { path: string; directory: boolean; ignored: boolean; link: boolean }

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
  children?: Map<string, Entry>
  status?: Status
  change?: Change
  link?: boolean
  unavailable?: boolean
}

function fileStatus({ status, reason }: Change): Status {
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
    for (const entry of entries) {
      // A matching child can bring a non-matching parent into search results.
      if (entry.directory && entry.ignored) folders.set(entry.path, 'ignored')
      add(entry.path, entry)
    }
    // Deleted paths can still open a Git diff, but never a source tab.
    for (const { change, status } of byPath.values()) {
      if (status === 'deleted' && change.fingerprint) add(change.path)
    }
  } else {
    // The comparison picker only offers files eligible for source reads.
    for (const file of files) add(file)
  }
  return root
}
