import { parent, type Change, type Selected } from './workspace.ts'

export type ChangeList = { name: string; paths: string[] }
export type ChangeAction =
  { kind: 'stage' | 'shelve' | 'trash' } | { kind: 'ignore'; local: boolean; directory?: string }

export type ChangeDialog =
  | { kind: 'changeList'; mode: 'move' | 'new' | 'edit'; index: number; paths: string[] }
  | { kind: 'changeConfirm'; action: ChangeAction; selection: Selected[] }
  | { kind: 'pathHistory'; path: string; local: boolean }

export const defaultLists: ChangeList[] = [{ name: '', paths: [] }]

export function moveChanges(lists: ChangeList[], paths: string[], destination: number) {
  const moving = new Set(paths)
  return lists.map((list, index) => {
    if (!index) return list
    const kept = list.paths.filter((path) => !moving.has(path))
    return { ...list, paths: index === destination ? kept.concat(paths) : kept }
  })
}

export function groupChanges(changes: Change[], lists: ChangeList[]) {
  const membership = new Map<string, number>()
  lists.forEach((list, i) => list.paths.forEach((path) => membership.set(path, i)))
  const groups = lists.map(() => [] as Change[])
  const conflicts: Change[] = []
  const untracked: Change[] = []
  for (const file of changes) {
    if (file.reason === 'conflict') conflicts.push(file)
    else {
      const index = membership.get(file.path)
      const group = index === undefined && file.status === '??' ? untracked : groups[index ?? 0]
      group.push(file)
    }
  }
  return { groups, conflicts, untracked }
}

export type ChangeRow =
  | { path: string; depth: number; file: Change; position: number }
  | { path: string; label: string; depth: number; files: Change[] }

// A directory belongs to one group. Its actions include folded descendants, never filtered-out files.
export function changeRows(files: Change[], closed: Set<string>) {
  const rows: ChangeRow[] = []
  let position = 0
  function visit(items: Change[], depth: number, start: number) {
    const entries = new Map<string, Change | Change[]>()
    for (const file of items) {
      const slash = file.path.indexOf('/', start)
      if (slash < 0) entries.set(file.path, file)
      else {
        const path = file.path.slice(0, slash + 1)
        const children = entries.get(path)
        if (Array.isArray(children)) children.push(file)
        else entries.set(path, [file])
      }
    }
    for (const entry of entries.values()) {
      if (Array.isArray(entry)) {
        // Collapse the shared directory chain, stopping at the first branch or direct file.
        let path = parent(entry[0].path)
        for (const file of entry) {
          while (!file.path.startsWith(path + '/')) path = parent(path)
        }
        rows.push({ path, label: path.slice(start), depth, files: entry })
        if (!closed.has(path)) visit(entry, depth + 1, path.length + 1)
        else position += entry.length
      } else rows.push({ path: entry.path, depth, file: entry, position: ++position })
    }
  }
  visit(files, 0, 0)
  return rows
}
