export type RevisionDialog = {
  kind: 'revision'
  action:
    | 'patch'
    | 'browse'
    | 'checkout'
    | 'tag'
    | 'reset'
    | 'cherryPick'
    | 'revert'
    | 'undo'
    | 'reword'
    | 'drop'
    | 'fixup'
    | 'squash'
    | 'rebase'
  oid: string
  title: string
  parent?: string
}

export type RevisionContext = {
  onBranch: boolean
  children: string[]
}

export type Revision = { oid: string; message: string; parents: string[] }
export type RebaseStep = {
  oid: string
  action: 'pick' | 'reword' | 'drop' | 'fixup' | 'squash'
  message?: string
}
export type ResetMode = 'soft' | 'mixed' | 'keep'
export type RevisionAction =
  | { kind: 'checkout' | 'cherryPick' | 'revert' | 'undo' }
  | { kind: 'tag'; name: string }
  | { kind: 'reset'; mode: ResetMode }
  | { kind: 'rebase'; steps: RebaseStep[] }

export type LogActions = {
  readOnly: boolean
  open: (dialog: RevisionDialog) => void
  push: (oid: string) => void
  jump: (oid: string) => void
}
