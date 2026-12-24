import { indexOnly, type Session, type Change } from './workspace.ts'
import type { CommitMode } from './commitPlan.ts'

export type Repo = {
  id: string
  name: string
  path: string
  branch: string
  checked: string[]
  changes: { path: string; status: string; added: number; removed: number }[]
  commitMode: CommitMode
}

export function selectedStats(session: Session, file: Change): [number, number] {
  if (Object.hasOwn(session.saved.commit.hunks, file.path)) return session.hunkStats[file.path] ?? [0, 0]
  return [file.added ?? 0, file.removed ?? 0]
}

export function previewRepo(session: Session | null): Repo {
  const path = session?.workspace.root ?? ''
  return {
    id: session?.workspace.id ?? '',
    name: path.split(/[\\/]/).at(-1) || '—',
    path,
    branch: session?.snapshot.base.branch ?? (session ? 'HEAD' : '—'),
    checked: session?.saved.commit.selection.map((f) => f.path) ?? [],
    commitMode: session?.saved.commit.lastMode ?? 'normal',
    changes:
      session?.snapshot.changes.map((f) => {
        const [added, removed] = selectedStats(session, f)
        return {
          path: f.path,
          status: indexOnly(f)
            ? f.status[0] + ' (index)'
            : f.status === '??'
              ? '?'
              : f.status.replaceAll('.', ''),
          added,
          removed,
        }
      }) ?? [],
  }
}
