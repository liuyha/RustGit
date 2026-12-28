import type { Revision, RevisionAction, RevisionContext } from './revisions'
import type { ChangeAction } from './changeLists'
import type { GitQuery } from './terminalCommands'
import type { ProjectEntry } from './projectEntries'
import type {
  Comparison,
  Conflict,
  DiffEdit,
  DiffRequest,
  MergeApproval,
  MergeRequest,
  Resolution,
} from './integration'
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import type {
  Approval,
  Commit,
  Selected,
  Batch,
  Preparation,
  Base,
  Bootstrap,
  Catalog,
  CheckResult,
  Decision,
  BlameRange,
  FileCommit,
  FileInfo,
  HistoryPage,
  Observation,
  PanelEdits,
  Plan,
  PushReview,
  Grouping,
  Suggestion,
  Relocation,
  RepositoryGroup,
  Saved,
  Session,
  Settings,
} from './workspace'

import type { HistoryFilter, Facets } from './logFilter'
export type ProjectHit = {
  kind: 'class' | 'symbol' | 'text'
  name: string
  path: string
  line: number
  column: number
  length: number
}
export const native = isTauri()
export const api = {
  saveWindow: () => invoke<void>('save_window'),
  setLanguage: (language: Settings['uiLanguage']) => invoke<void>('set_ui_language', { language }),
  watch: (id?: string, paths?: string[]) => invoke<void>('watch_workspace', { id, paths }),
  observe: (id: string, tabs: string[]) => invoke<Observation>('observe', { id, tabs }),
  changeAction: (id: string, revision: number, base: Base, selection: Selected[], action: ChangeAction) =>
    invoke<void>('change_action', { id, revision, base, selection, action }),
  changePatch: (
    id: string,
    source: { kind: 'selection'; base: Base; selection: Selected[] } | { kind: 'revision'; oid: string },
    target: 'preview' | 'clipboard' | 'file',
  ) => invoke<string | null>('change_patch', { id, source, target }),
  revisionContext: (id: string, oid: string) => invoke<RevisionContext>('revision_context', { id, oid }),
  revisionFiles: (id: string, oid: string) => invoke<string[]>('revision_files', { id, oid }),
  revisionSource: (id: string, oid: string, path: string) =>
    invoke<string>('revision_source', { id, oid, path }),
  revisionRange: (id: string, base: Base, oid: string) =>
    invoke<Revision[]>('revision_range', { id, base, oid }),
  revisionAction: (id: string, revision: number, base: Base, oid: string, action: RevisionAction) =>
    invoke<void>('revision_action', { id, revision, base, oid, action }),
  pathHistory: (id: string, path: string) => invoke<Commit[]>('path_history', { id, path }),
  projectEntries: (id: string, expanded: string[] | null, compact: boolean) =>
    invoke<ProjectEntry[]>('project_entries', { id, expanded, compact }),
  searchProject: (
    id: string,
    query: string,
    mode: 'all' | 'classes' | 'symbols' | 'text',
    matchCase: boolean,
    wholeWord: boolean,
    regex: boolean,
  ) =>
    invoke<{ hits: ProjectHit[]; more: boolean }>('search_project', {
      id,
      request: { query, mode, matchCase, wholeWord, regex },
    }),
  cancelProjectSearch: () => invoke<void>('cancel_project_search'),
  openProjectDirectory: (id: string, path: string) =>
    invoke<void>('open_project_directory', { id, path }),
  createProjectEntry: (id: string, revision: number, path: string, name: string, directory: boolean) =>
    invoke<string>('create_project_entry', { id, revision, path, name, directory }),
  renameProjectEntry: (id: string, revision: number, path: string, name: string) =>
    invoke<string>('rename_project_entry', { id, revision, path, name }),
  trashProjectEntry: (id: string, revision: number, path: string) =>
    invoke<void>('trash_project_entry', { id, revision, path }),
  bootstrap: () => invoke<Bootstrap>('bootstrap'),
  retryStorage: () => invoke<Bootstrap>('retry_storage'),
  temporaryDrafts: () => invoke<[string, Preparation][]>('temporary_drafts'),
  pick: () => open({ directory: true, multiple: false }),
  repositoryGroups: (id: string, active: string, paths?: string[]) =>
    invoke<RepositoryGroup[]>('repository_groups', { id, active, paths }),
  session: (id?: string, path?: string, activate = true) =>
    invoke<Session>('open_workspace', { id, path, activate }),
  trayPushPreview: (id: string) => invoke<PushReview>('tray_push_preview', { id }),
  copyRepositoryPath: (id: string) => invoke<void>('copy_repository_path', { id }),
  openLocation: (id: string, remote: string | null, url: string) =>
    invoke<void>('open_repository_location', { id, remote, url }),
  init: (parent: string, name: string, branch: string) =>
    invoke<Session>('create_workspace', { parent, name, branch }),
  clone: (parent: string, name: string, url: string) =>
    invoke<Session>('clone_workspace', { parent, name, url }),
  locate: (id: string, path: string) => invoke<Relocation>('check_location', { id, path }),
  relocate: (location: Relocation) => invoke<Session>('relocate_workspace', { location }),
  remove: (id: string, abandon?: string) => invoke<Catalog>('remove_workspace', { id, abandon }),
  save: (id: string, saved: Saved) => invoke<number>('save_workspace', { id, ...saved }),
  settings: (settings: Settings, reset = false, panels?: PanelEdits & { id: string; revision: number }) =>
    invoke<void>('apply_settings', { settings, reset, panels }),
  resetRecords: () => invoke<Catalog>('reset_records'),
  history: (id: string, reference: string | null, offset = 0, filter?: HistoryFilter) =>
    invoke<HistoryPage>('history', { id, reference, offset, filter }),
  searchCommits: (id: string, query: string) => invoke<HistoryPage>('search_commits', { id, query }),
  cancelCommitSearch: () => invoke<void>('cancel_commit_search'),
  historyOptions: (id: string, reference: string | null) =>
    invoke<Facets>('history_options', { id, reference }),
  detail: (id: string, oid: string) => invoke<{ files: FileInfo[] }>('detail', { id, oid }),
  compare: (id: string, left: string, right: string, common: boolean) =>
    invoke<Comparison>('compare', { id, request: { left, right, common } }),
  uniqueCommits: (id: string, from: string, to: string, offset = 0) =>
    invoke<HistoryPage>('unique_commits', { id, from, to, offset }),
  comparePatch: (id: string, request: DiffRequest) => invoke<string>('compare_patch', { id, request }),
  applyDiff: (id: string, revision: number, edit: DiffEdit) =>
    invoke<void>('apply_diff', { id, revision, edit }),
  reviewMerge: (id: string, revision: number, request: MergeRequest) =>
    invoke<MergeApproval>('review_merge', { id, revision, request }),
  conflict: (id: string, path: string) => invoke<Conflict>('conflict', { id, path }),
  resolveConflict: (id: string, revision: number, request: Resolution[]) =>
    invoke<void>('resolve_conflict', { id, revision, request }),
  source: (id: string, path: string) => invoke<string>('source', { id, path }),
  markdownImage: (id: string, path: string) => invoke<string>('markdown_image', { id, path }),
  headCommit: (id: string) => invoke<FileCommit | null>('head_commit', { id }),
  fileCommit: (id: string, path: string) => invoke<FileCommit | null>('file_commit', { id, path }),
  fileBlame: (id: string, path: string, source: string) =>
    invoke<BlameRange[]>('file_blame', { id, path, source }),
  patch: (id: string, path: string, oid?: string, full = false) =>
    invoke<string>('patch', { id, path, oid, full }),
  dependencies: (id: string, paths: string[]) =>
    invoke<[string, string][]>('dependencies', { id, paths }),
  inspect: (id: string, query: GitQuery) => invoke<string>('inspect', { id, query }),
  branch: (
    id: string,
    request: {
      revision: number
      base: Base
      branch: string
      create: boolean
      start?: string
      remote?: string
    },
  ) => invoke<void>('switch_branch', { id, request }),
  review: (
    id: string,
    revision: number,
    kind: Approval['kind'] | 'amend' | 'amend_push' | 'commit_push',
    options: {
      tray?: boolean
      batchId?: string
      english?: boolean
      grouping?: Plan
      rollbackSelection?: Selected[]
      through?: string
    } = {},
  ) => invoke<Approval>('review', { id, revision, kind, options }),
  discard: (token: string) => invoke<void>('discard_review', { token }),
  confirm: (id: string, token: string) => invoke<string | null>('confirm', { id, token }),
  metadata: (id: string, base: Base, kind: 'amend' | 'signoff') =>
    invoke<string>('commit_metadata', { id, base, kind }),
  undo: (id: string, token: string) => invoke<void>('undo_rollback', { id, token }),
  forgetUndo: (token: string) => invoke<void>('forget_undo', { token }),
  reconcile: (id: string, decision?: Decision) => invoke<CheckResult>('reconcile', { id, decision }),
  generate: (id: string, token: string, completed: (batch: Batch) => void) =>
    invoke<Grouping | Suggestion>('generate', { id, token, onBatch: new Channel<Batch>(completed) }),
  cancel: (token: string) => invoke<void>('cancel_generation', { token }),
}
