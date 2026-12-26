import { shortRef, shortId, type Base, type Change, type FileInfo, type Snapshot } from './workspace.ts'

export type ComparedFile = FileInfo & { original?: string | null }
export type Comparison = {
  left: string
  right: string
  ancestor: string | null
  leftOnly: number
  rightOnly: number
  files: ComparedFile[]
}
export type DiffOptions = { whitespace: 'exact' | 'end' | 'change' | 'all' | 'blank'; full: boolean }
export type DiffRequest = DiffOptions & {
  left: string
  right: string
  path: string
  original?: string | null
  untracked: boolean
}
export type DiffEdit = { base: Base; left: string; path: string; expected: string; hunk?: number }
export type MergeState = { heads: string[]; message: string; autostash: boolean; resolved: string[] }
export type StartMerge = {
  kind: 'start'
  base: Base
  source: string
  oid: string
  mode: 'auto' | 'noFf' | 'ffOnly' | 'squash'
  noCommit: boolean
  allowUnrelated: boolean
  autostash: boolean
  message: string
}
export type MergeRequest =
  | StartMerge
  | { kind: 'finish'; base: Base; heads: string[]; message: string }
  | { kind: 'abort'; base: Base; heads: string[] }
export type MergeApproval = {
  id: string
  revision: number
  token: string
  kind: 'merge'
  data: {
    request: MergeRequest
    effect: 'upToDate' | 'fastForward' | 'commit' | 'pending' | 'squash' | 'finish' | 'abort'
    tree: string
    files: ComparedFile[]
    conflicts: string[]
    obstructions: string[]
    local: Change[]
    autostash: boolean
  }
}
export type Stage = { oid: string; mode: string; text: string | null }
export type Conflict = {
  path: string
  base: Base
  version: string
  ancestor: Stage | null
  ours: Stage | null
  theirs: Stage | null
  working: string | null
  resolved: boolean
}
export type Resolution = {
  path: string
  version: string
  choice: { kind: 'ours' | 'theirs' | 'reopen' } | { kind: 'manual'; text: string }
}

export type IntegrationDialog =
  | { kind: 'compareFiles'; left?: string; right?: string }
  | { kind: 'compare'; left?: string; right?: string; path?: string; back?: StartMerge }
  | { kind: 'merge'; source?: string; request?: StartMerge }
  | {
      kind: 'conflicts'
      path?: string
      message?: string
      origin?: 'autostash' | 'squash'
      reopen?: boolean
    }
  | { kind: 'mergeReview'; approval: MergeApproval }

export type BranchAction = (dialog: IntegrationDialog) => void

export function conflictFiles(snapshot: Snapshot) {
  return snapshot.changes.filter((f) => f.reason === 'conflict')
}
export function incomingBranch(s: Snapshot, selected?: string) {
  const head = s.merge?.heads[0]
  if (!head) return
  const refs = s.references.filter((r) => r.oid === head && !r.name.startsWith('refs/tags/'))
  const source = refs.length === 1 ? refs[0].name : refs.find((r) => r.name === selected)?.name
  return { name: source ? shortRef(source) : shortId(head), ref: source, oid: head }
}
export function mergeSources(snapshot: Snapshot) {
  return snapshot.references.filter(
    (r) => !r.name.startsWith('refs/tags/') && r.name !== 'refs/heads/' + snapshot.base.branch,
  )
}
