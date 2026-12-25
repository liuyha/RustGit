import type { GitQuery } from './terminalCommands'
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import type {
  Approval,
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
  Grouping,
  Suggestion,
  Relocation,
  Replacement,
  Saved,
  Session,
  Settings,
} from './workspace'

import type { HistoryFilter, Facets } from './logFilter'
export const native = isTauri()
export const api = {
  saveWindow: () => invoke<void>('save_window'),
  setLanguage: (language: Settings['uiLanguage']) => invoke<void>('set_ui_language', { language }),
  watch: (id?: string) => invoke<void>('watch_workspace', { id }),
  observe: (id: string, tabs: string[]) => invoke<Observation>('observe', { id, tabs }),
  bootstrap: () => invoke<Bootstrap>('bootstrap'),
  retryStorage: () => invoke<Bootstrap>('retry_storage'),
  temporaryDrafts: () => invoke<[string, Preparation][]>('temporary_drafts'),
  pick: () => open({ directory: true, multiple: false }),
  session: (id?: string, path?: string, activate = true) =>
    invoke<Session>('open_workspace', { id, path, activate }),
  init: (parent: string, name: string, branch: string) =>
    invoke<Session>('create_workspace', { parent, name, branch }),
  clone: (parent: string, name: string, url: string) =>
    invoke<Session>('clone_workspace', { parent, name, url }),
  locate: (id: string, path: string) => invoke<Relocation>('check_location', { id, path }),
  relocate: (location: Relocation) => invoke<Session>('relocate_workspace', { location }),
  replacement: (path: string) => invoke<Replacement>('check_replacement', { path }),
  replace: (expected: Replacement) => invoke<Session>('replace_workspace', { expected }),
  remove: (id: string, abandon?: string) => invoke<Catalog>('remove_workspace', { id, abandon }),
  save: (id: string, saved: Saved) => invoke<number>('save_workspace', { id, ...saved }),
  settings: (settings: Settings, reset = false, panels?: PanelEdits & { id: string; revision: number }) =>
    invoke<void>('apply_settings', { settings, reset, panels }),
  resetRecords: () => invoke<Catalog>('reset_records'),
  history: (id: string, reference: string | null, offset = 0, filter?: HistoryFilter) =>
    invoke<HistoryPage>('history', { id, reference, offset, filter }),
  historyOptions: (id: string, reference: string | null) =>
    invoke<Facets>('history_options', { id, reference }),
  detail: (id: string, oid: string) => invoke<{ files: FileInfo[] }>('detail', { id, oid }),
  source: (id: string, path: string) => invoke<string>('source', { id, path }),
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
    batchId?: string,
    english = false,
    grouping?: Plan,
  ) => invoke<Approval>('review', { id, revision, kind, batchId, english, grouping }),
  discard: (token: string) => invoke<void>('discard_review', { token }),
  confirm: (id: string, token: string) => invoke<void>('confirm', { id, token }),
  metadata: (id: string, base: Base, kind: 'amend' | 'signoff') =>
    invoke<string>('commit_metadata', { id, base, kind }),
  undo: (id: string, token: string) => invoke<void>('undo_rollback', { id, token }),
  forgetUndo: (token: string) => invoke<void>('forget_undo', { token }),
  reconcile: (id: string, decision?: Decision) => invoke<CheckResult>('reconcile', { id, decision }),
  generate: (id: string, token: string, completed: (batch: Batch) => void) =>
    invoke<Grouping | Suggestion>('generate', { id, token, onBatch: new Channel<Batch>(completed) }),
  cancel: (token: string) => invoke<void>('cancel_generation', { token }),
}
