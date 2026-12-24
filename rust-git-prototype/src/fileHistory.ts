import { day, historyFrom, type Change, type Commit, type Repo } from './model.ts'
import { readDiff } from './projectFiles.ts'

export type FileCommit = { oid: string; author: string; timestamp: number; title: string }
export type BlameRange = { count: number; commit: FileCommit | null; unknown?: true }

function summary({ hash, author, date, message }: Commit): FileCommit {
  return { oid: hash, author, timestamp: Date.parse(date) / 1000, title: message }
}

function fileHistory(repo: Repo, path: string) {
  const working = repo.changes.find((file) => file.path === path)
  const tip = repo.heads[repo.branch]
  // An untracked file can share a name with a file in the sample log.
  if (!tip || working?.status === '?' || working?.status === 'A') return { working, revisions: [] }
  const revisions = historyFrom(repo.history, tip).flatMap((commit) => {
    const file = commit.files.find((file) => file.path === path)
    return file ? [{ commit, file }] : []
  })
  return { working, revisions }
}

export function fileCommit(repo: Repo, path: string): FileCommit | null {
  const [last] = fileHistory(repo, path).revisions
  return last && last.file.status !== 'D' ? summary(last.commit) : null
}

export function fileBlame(repo: Repo, path: string, source: string): BlameRange[] {
  const { working, revisions } = fileHistory(repo, path)
  const rows = source.split('\n')
  if (rows.at(-1) === '') rows.pop()

  // The fixture log has file-level stats only. Use the last known file commit for
  // the base text, then replay the same demo-day edits as projectFiles.snapshot.
  // undefined means missing history, while null means a working-tree addition.
  const base = revisions.find(({ commit }) => !commit.date.startsWith(day))
  const original = base && base.file.status !== 'D' ? summary(base.commit) : undefined
  const owners: (FileCommit | null | undefined)[] = rows.map(() => original)
  function apply(file: Change, owner: FileCommit | null) {
    for (const line of readDiff(path, file.status).lines) {
      if (line.mark === '+' && line.after && rows[line.after - 1] === line.text) {
        owners[line.after - 1] = owner
      }
    }
  }
  for (const { file, commit } of revisions.reverse()) {
    if (commit.date.startsWith(day)) apply(file, summary(commit))
  }
  if (working) apply(working, null)

  const ranges: BlameRange[] = []
  for (const [i, owner] of owners.entries()) {
    const last = ranges.at(-1)
    if (last && owners[i - 1] === owner) last.count++
    else if (owner === undefined) ranges.push({ count: 1, commit: null, unknown: true })
    else ranges.push({ count: 1, commit: owner })
  }
  return ranges
}
