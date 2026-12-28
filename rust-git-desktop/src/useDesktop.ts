import { useEffect, useMemo, useRef, useState } from 'react'
import { showCommitNotice } from './CommitNotice'
import { useEventCallback } from './useEventCallback'
import type { RevisionDialog, RevisionAction } from './revisions'
import type { ChangeAction, ChangeDialog } from './changeLists'
import { useWorkingTree } from './useWorkingTree'
import { projectAncestors, updateProjectPaths, type ProjectEdit } from './projectEntries'
import type { TerminalState } from './terminalCommands'
import type { TrayCommit } from './trayMenu'
import { revealWindow } from './platform'
import { missingProfile } from './aiSettings'
import { useGeneration, type GenerationRequest } from './useGeneration'
import { useAppearance } from './useAppearance'
import type { Theme } from './settings'
import type { SettingsPage } from './settingsTree'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { toast } from 'sonner'
import { api, native } from './api'
import type { Draft } from './mergeDocument'
import {
  conflictFiles,
  type DiffEdit,
  type IntegrationDialog,
  type MergeApproval,
  type MergeRequest,
  type Resolution,
} from './integration'
import {
  getText,
  readLanguagePreference,
  saveLanguagePreference,
  type LanguagePreference,
} from './locale'
import { browserLocale, liveText, useInterfaceText } from './localeContext'
import { explain } from './errors'
import {
  defaults,
  filename,
  type CheckResult,
  type Decision,
  manualPlan,
  mergeObservation,
  repositoryGroups,
  sessionRepository,
  signPreparation,
  validDraftEdit,
  WorkspaceSaver,
  type Approval,
  type Bootstrap,
  type DiffTarget,
  type Grouping,
  type Observation,
  type PanelEdits,
  type Preparation,
  type Relocation,
  type RepositoryGroup,
  type Session,
  type Selected,
  type Settings,
  type View,
  type Workspace,
} from './workspace'

type ModalState =
  | IntegrationDialog
  | RevisionDialog
  | { kind: 'search' }
  | ProjectEdit
  | ChangeDialog
  | { kind: 'settings'; page?: SettingsPage }
  | { kind: 'open' | 'new' | 'clone' | 'exit' | 'reload' | 'reconcile' }
  | { kind: 'batches'; proposal?: Grouping; partialError?: string | null }
  | { kind: 'decision'; result: CheckResult }
  | { kind: 'resolveResult'; decision: Decision }
  | { kind: 'help'; page: 'guide' | 'keys' | 'about' }
  | { kind: 'remove'; workspace: Workspace }
  | { kind: 'abandon'; workspace: Workspace; operation: string }
  | { kind: 'locate'; workspace: Workspace }
  | { kind: 'relocate'; location: Relocation }
  | { kind: 'branch'; name?: string; preset?: string; remote?: string; oid?: string }
  | { kind: 'review'; approval: Approval }
  | { kind: 'input' | 'changes' }
  | { kind: 'storage'; drafts: [string, Preparation][]; exiting: boolean }

export function useDesktop() {
  const [boot, setBoot] = useState<Bootstrap>(() => ({
    catalog: {
      workspaces: [],
      recency: [],
      unbound: [],
      pendingOperations: {},
      activeId: null,
      projectId: null,
      settings: native ? defaults : { ...defaults, uiLanguage: readLanguagePreference() },
    },
    storageError: null,
    defaultDirectory: defaults.directory,
    agents: [],
  }))
  const [session, setSession] = useState<Session | null>(null)
  const [project, setProject] = useState<{
    id: string
    path: string
    others: RepositoryGroup[]
  }>()
  const groups = useMemo(
    () => (session ? repositoryGroups(session, project?.path ?? '', project?.others ?? []) : []),
    [project, session?.snapshot, session?.saved.view.changeLists, session?.pending],
  )
  const [projectRevision, setProjectRevision] = useState(0)
  const [trayJob, setTrayJob] = useState<{ workspace: Workspace; request: TrayCommit }>()
  const [notifications, setNotifications] = useState<
    {
      id: string
      time: number
      repo: string
      tray?: string
      proposal?: Grouping
      message: [string, string] | string
    }[]
  >([])
  function note(message: [string, string] | string, background?: Workspace, proposal?: Grouping) {
    const workspace = background ?? active.current?.workspace
    const repo = workspace ? filename(workspace.root) : 'RustGit'
    const event = {
      id: crypto.randomUUID(),
      time: Date.now(),
      repo,
      message,
      tray: background?.id,
      proposal,
    }
    setNotifications((list) => [event, ...list].slice(0, 8))
  }
  // Give each notification its own lifetime. Reusing an ID also reuses
  // the previous toast's expiry timer when two requests fail in a row.
  const agentError = useRef<string | number | null>(null)
  function dismissAgentError() {
    if (agentError.current !== null) toast.dismiss(agentError.current)
    agentError.current = null
  }
  const [amend, setAmend] = useState(false)
  const [signoff, setSignoff] = useState(false)
  // Amend and sign-off are session-only controls. A restarted app must never
  // resume an armed amend or apply it to a different tip.
  const controls = useRef(
    new Map<string, { branch: string | null; oid: string | null; amend: boolean; signoff: boolean }>(),
  )
  const [busy, setBusy] = useState(native)
  const { generation, filled, runGeneration, cancelGeneration } = useGeneration()
  const [saveError, setSaveError] = useState('')
  const [modal, setModal] = useState<ModalState | null>(null)
  const [formError, setFormError] = useState('')
  // Source text stays in this window. A draft is only reused for the same
  // worktree, path and exact Git stages and working file.
  const conflictDrafts = useRef(new Map<string, Draft>()).current
  const localHistory = useRef<{ id: string; path: string; time: number; patch: string }[]>([])
  const mergeSource = useRef<string | undefined>(undefined)
  const [filter, setFilter] = useState<string | null>(null)
  const [target, setTarget] = useState<DiffTarget | null>(null)
  const [unavailable, setUnavailable] = useState<string[]>([])
  const active = useRef<Session | null>(null)
  const saver = useRef<WorkspaceSaver | null>(null)
  const running = useRef(native)
  const initial = useRef(false)
  const settings = boot.catalog.settings
  const [previewTheme, setPreviewTheme] = useState<Theme>()
  const [terminals, setTerminals] = useState<Record<string, TerminalState>>({})
  useAppearance({ ...settings, theme: previewTheme ?? settings.theme })
  const t = useInterfaceText(settings.uiLanguage)
  const lang = useRef(t)
  lang.current = t

  // Discover worktrees in the background when opening or refreshing a project.
  // File-system events only refresh the worktrees we already know about.
  const [rescan, setRescan] = useState(0)
  function groupError(error: unknown) {
    const current = active.current
    if (
      current &&
      project?.path &&
      ['workspace_unavailable', 'workspace_changed', 'not_repository'].includes(String(error))
    ) {
      setProject((prev) => (prev === project ? { id: current.workspace.id, path: '', others: [] } : prev))
    } else toast.error(explain(lang.current, error))
  }
  useEffect(() => {
    if (!project) return
    let cancelled = false
    void api.repositoryGroups(project.id, project.path).then(
      (others) => {
        if (!cancelled) setProject((prev) => (prev?.path === project.path ? { ...prev, others } : prev))
      },
      (error) => {
        if (!cancelled) groupError(error)
      },
    )
    return () => {
      cancelled = true
    }
  }, [project?.id, rescan])

  useWorkingTree({
    id: session?.workspace.id,
    projectId: project?.id,
    paths: groups.map((group) => group.path).filter(Boolean),
    read: () => active.current,
    paused: () => running.current || !!modal || !!saveError,
    update: async (current, observation) => {
      applyObservation(current, observation)
      if (!project?.others.length) return
      const paths = project.others.map((group) => group.path)
      await api.repositoryGroups(project.id, project.path, paths).then((others) => {
        setProject((prev) =>
          prev === project && JSON.stringify(others) !== JSON.stringify(prev.others)
            ? { ...prev, others }
            : prev,
        )
      }, groupError)
    },
    unavailable: (id) => setUnavailable((ids) => (ids.includes(id) ? ids : [...ids, id])),
  })

  function applyObservation(current: Session, observation: Observation) {
    const next = mergeObservation(current, observation)
    setUnavailable((ids) =>
      ids.includes(current.workspace.id) ? ids.filter((id) => id !== current.workspace.id) : ids,
    )
    if (next === current) {
      // Empty folders and ignored paths can change without a Git change.
      if (current.saved.view.sidebar === 'project') setProjectRevision((value) => value + 1)
      return
    }
    if (
      next.snapshot.base.oid !== current.snapshot.base.oid ||
      next.snapshot.base.branch !== current.snapshot.base.branch
    ) {
      setAmend(false)
      setSignoff(false)
      setFilter(null)
      setTarget(null)
    } else {
      if (filter && filter !== 'HEAD' && !next.snapshot.references.some((r) => r.name === filter))
        setFilter(null)
      if (target && !target.oid && !next.snapshot.changes.some((c) => c.path === target.path))
        setTarget(null)
    }
    active.current = next
    setSession(next)
    if (next.saved !== current.saved) saver.current?.edit(next.saved)
  }

  function show(dialog: ModalState | null) {
    setFormError('')
    setModal(dialog)
  }
  function close() {
    if (running.current) return
    if (modal?.kind === 'review' || modal?.kind === 'mergeReview') void api.discard(modal.approval.token)
    show(null)
    if (modal?.kind === 'review' && modal.approval.kind === 'commit') {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('#commit-message:enabled,#edit-plan:enabled')?.focus(),
      )
    }
  }
  function install(s: Session | null, reset = true, group?: RepositoryGroup) {
    const previous = active.current
    if (!s?.snapshot.merge || previous?.workspace.id !== s.workspace.id) mergeSource.current = undefined
    if (s) {
      const prefix = s.workspace.id + '\0'
      const paths = new Set(conflictFiles(s.snapshot).map((file) => prefix + file.path))
      for (const key of conflictDrafts.keys()) {
        if (key.startsWith(prefix) && !paths.has(key)) conflictDrafts.delete(key)
      }
    }
    const switching = previous?.workspace.id !== s?.workspace.id
    if (!s) {
      setProject(undefined)
    } else if (group && project) {
      setProject({ ...project, path: group.path, others: groups.filter((g) => g.path !== group.path) })
    } else if (switching || s.workspace.root !== previous?.workspace.root) {
      const { id, path } = sessionRepository(s)
      setProject({ id, path, others: [] })
    }
    if (previous && switching && s)
      controls.current.set(previous.workspace.id, { ...previous.snapshot.base, amend, signoff })
    if (!s) controls.current.clear()
    const restoreControls = s && switching ? controls.current.get(s.workspace.id) : undefined
    saver.current?.discard()
    saver.current = null
    active.current = s
    setSession(s)
    setSaveError('')
    if (reset || s?.recovery.previous) {
      const match =
        !!s &&
        !!restoreControls &&
        !s.pending &&
        !s.recovery.previous &&
        restoreControls.branch === s.snapshot.base.branch &&
        restoreControls.oid === s.snapshot.base.oid
      setAmend(
        !!(
          match &&
          restoreControls.amend &&
          s.saved.commit.lastMode !== 'batch' &&
          s.saved.commit.amendDraft !== null
        ),
      )
      setSignoff(!!(match && restoreControls.signoff))
      setTarget(null)
      setFilter(null)
    }
    if (!s) return
    setBoot((v) => ({ ...v, catalog: s.catalog }))
    setUnavailable((ids) => ids.filter((id) => id !== s.workspace.id))
    const id = s.workspace.id
    saver.current = new WorkspaceSaver(
      s.saved.revision,
      async (saved) => {
        const revision = await api.save(id, saved)
        if (active.current?.workspace.id === id) setSaveError('')
        return revision
      },
      (reason) => {
        if (active.current?.workspace.id === id) setSaveError(String(reason))
      },
    )
  }
  async function flush() {
    try {
      return (await saver.current?.flush()) ?? 0
    } catch (e) {
      setSaveError(String(e))
      throw e
    }
  }
  function edit(
    change: {
      view?: Partial<View>
      commit?: Partial<Preparation>
      hunk?: { path: string; stats: [number, number] }
    },
    internal = false,
  ) {
    const s = active.current
    if (!s || (running.current && !internal)) return false
    if (change.commit && !validDraftEdit(change.commit)) {
      toast.error(
        t(
          '每条提交消息最多 64 KiB，且不能包含空字符。已保留原草稿。',
          'Each message must be within 64 KiB and contain no NUL characters. Your draft is unchanged.',
        ),
        { id: 'draft-limit' },
      )
      return false
    }
    const saved = {
      ...s.saved,
      view: change.view ? { ...s.saved.view, ...change.view } : s.saved.view,
      commit: change.commit ? { ...s.saved.commit, ...change.commit } : s.saved.commit,
    }
    if (change.commit?.selection && Object.keys(saved.commit.hunks).length) {
      const paths = new Set(change.commit.selection.map((item) => item.path))
      saved.commit.hunks = Object.fromEntries(
        Object.entries(saved.commit.hunks).filter(([path]) => paths.has(path)),
      )
    }
    const hunkStats = change.hunk
      ? { ...s.hunkStats, [change.hunk.path]: change.hunk.stats }
      : s.hunkStats
    active.current = { ...s, saved, hunkStats }
    setSession(active.current)
    if (!s.pending) saver.current?.edit(saved)
    return true
  }
  const view = (part: Partial<View>) => edit({ view: part })
  const commit = (part: Partial<Preparation>, hunk?: { path: string; stats: [number, number] }) =>
    edit({ commit: part, hunk })

  async function task<T>(action: () => Promise<T>, form = false, background?: Workspace) {
    if (running.current || !native) return
    running.current = true
    setBusy(true)
    setFormError('')
    try {
      return await action()
    } catch (error) {
      note(String(error), background)
      if (background) return
      if (form) setFormError(String(error))
      else if (String(error).startsWith('agent_')) {
        dismissAgentError()
        agentError.current = toast.error(explain(lang.current, error), { duration: 5500 })
      } else toast.error(explain(lang.current, error), { duration: 5500 })
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  async function restore(data: Bootstrap) {
    setBoot(data)
    const { activeId, recency, unbound } = data.catalog
    setUnavailable(unbound)
    const order = [...new Set([activeId, ...recency])].filter(
      (id): id is string => !!id && !unbound.includes(id),
    )
    for (const id of order) {
      try {
        install(await api.session(id))
        return
      } catch (e) {
        setUnavailable((ids) => [...ids, id])
        if (String(e) === 'gitUnavailable') throw e
      }
    }
  }

  useEffect(() => {
    if (!native || initial.current) return
    initial.current = true
    void api
      .bootstrap()
      .then(restore)
      .catch((e) => {
        toast.error(explain(lang.current, e))
      })
      .finally(() => {
        running.current = false
        setBusy(false)
      })
  }, [])

  function storageDialog() {
    void task(async () => {
      await flush()
      show({ kind: 'storage', drafts: await api.temporaryDrafts(), exiting: false })
    })
  }

  function retryStorage() {
    void task(async () => {
      const data = await api.retryStorage()
      install(null)
      show(null)
      setTerminals({})
      setNotifications([])
      localHistory.current = []
      toast.dismiss()
      await restore(data)
      toast.success(lang.current('已恢复工作空间存储', 'Workspace storage restored'))
    }, true)
  }

  useEffect(() => {
    if (!native) return
    const win = getCurrentWindow()
    let pending: number | undefined
    function saveGeometry() {
      clearTimeout(pending)
      pending = window.setTimeout(() => void api.saveWindow().catch(() => {}), 400)
    }
    const moved = win.onMoved(saveGeometry)
    window.addEventListener('resize', saveGeometry)
    const unsubscribe = win.onCloseRequested(async (e) => {
      e.preventDefault()
      clearTimeout(pending)
      await win.hide()
      // A hidden window keeps the same webview, including any in-flight task.
      if (!running.current) void flush().catch((error) => note(String(error)))
      void api.saveWindow().catch(() => {})
    })
    return () => {
      clearTimeout(pending)
      window.removeEventListener('resize', saveGeometry)
      void moved.then((fn) => fn())
      void unsubscribe.then((fn) => fn())
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--code-size',
      (settings.codeSize || settings.fontSize) + 'px',
    )
    document.documentElement.style.setProperty(
      '--terminal-size',
      (settings.terminalSize || settings.fontSize) + 'px',
    )
  }, [settings])

  async function quit() {
    if (!native) return
    if (running.current) {
      toast(explain(t, 'state_busy'))
      return
    }
    running.current = true
    setBusy(true)
    try {
      await flush()
      if (boot.storageError) {
        const drafts = await api.temporaryDrafts()
        if (drafts.length) {
          show({ kind: 'storage', drafts, exiting: true })
          await revealWindow()
          return
        }
      }
      await api.saveWindow()
      await getCurrentWindow().destroy()
    } catch {
      show({ kind: 'exit' })
      await revealWindow()
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  function select(id: string, onOpened?: () => void) {
    const workspace = boot.catalog.workspaces.find((w) => w.id === id)
    if (workspace && boot.catalog.unbound.includes(id)) {
      show({ kind: 'locate', workspace })
      return
    }
    void task(async () => {
      await flush()
      try {
        const group = project?.others.find((repo) => repo.root === workspace?.root)
        const next = project && group ? await api.session(project.id, group.path) : await api.session(id)
        install(next, id !== active.current?.workspace.id, group)
      } catch (error) {
        if (['workspace_unavailable', 'workspace_changed', 'not_repository'].includes(String(error)))
          setUnavailable((ids) => [...new Set([...ids, id])])
        throw error
      }
      show(null)
      onOpened?.()
    })
  }
  function selectGroup(group: RepositoryGroup, onOpened?: (next: Session) => void) {
    if (!project || running.current) return
    if (group.path === project.path) {
      if (active.current) onOpened?.(active.current)
      return
    }
    void task(async () => {
      await flush()
      const next = await api.session(project.id, group.path)
      install(next, true, group)
      return next
    }).then((opened) => {
      if (opened) onOpened?.(opened)
    })
  }
  function repository(path: string, name: string, branch: string, url: string) {
    void task(async () => {
      await flush()
      if (modal?.kind === 'locate') {
        const location = await api.locate(modal.workspace.id, path)
        show({ kind: 'relocate', location })
        return
      }
      const next =
        modal?.kind === 'clone'
          ? await api.clone(path, name, url)
          : modal?.kind === 'new'
            ? await api.init(path, name, branch)
            : await api.session(undefined, path)
      install(next, next.workspace.id !== active.current?.workspace.id)
      show(null)
    }, true)
  }
  function relocate(location: Relocation) {
    void task(async () => {
      await flush()
      install(await api.relocate(location))
      show(null)
    }, true)
  }
  function remove(space: Workspace, abandon?: string) {
    const pending = boot.catalog.pendingOperations[space.id]
    if (!abandon && pending && unavailable.includes(space.id)) {
      show({ kind: 'abandon', workspace: space, operation: pending })
      return
    }
    void task(async () => {
      await flush()
      const catalog = await api.remove(space.id, abandon)
      controls.current.delete(space.id)
      if (space.id === active.current?.workspace.id) install(null)
      else if (active.current) {
        if (space.id === project?.id)
          setProject({ id: active.current.workspace.id, path: '', others: [] })
        active.current = { ...active.current, catalog }
        setSession(active.current)
      }
      setBoot((v) => ({ ...v, catalog }))
      setUnavailable((ids) => ids.filter((id) => id !== space.id))
      show(null)
    }, true)
  }
  function refresh(discard = false) {
    const s = active.current
    if (!s) return
    void task(async () => {
      if (!discard) await flush()
      const next = await api.session(s.workspace.id, undefined, false)
      install(next, discard || s.snapshot.base.branch !== next.snapshot.base.branch)
      setRescan((v) => v + 1)
      show(null)
    })
  }
  function applyPreview(next: Settings, finish: boolean) {
    if (next.uiLanguage !== settings.uiLanguage && !saveLanguagePreference(next.uiLanguage)) {
      const text = getText(browserLocale(next.uiLanguage))
      toast.warning(
        text(
          '无法保存语言选择，仅在当前页面生效。',
          'The browser could not save your language. It will apply only to this page.',
        ),
      )
    }
    setBoot((v) => ({ ...v, catalog: { ...v.catalog, settings: next } }))
    if (finish) show(null)
    return true
  }
  async function changeLanguage(uiLanguage: LanguagePreference, finish = false) {
    const next = { ...settings, uiLanguage }
    if (!native) return applyPreview(next, finish)
    let success = false
    await task(async () => {
      await api.setLanguage(uiLanguage)
      // Update both catalog readers without reopening Git or replacing pending edits.
      const catalog = { ...boot.catalog, settings: next }
      setBoot((v) => ({ ...v, catalog }))
      if (active.current) {
        active.current = { ...active.current, catalog }
        setSession(active.current)
      }
      if (finish) show(null)
      success = true
    }, modal?.kind === 'settings')
    return success
  }
  async function apply(settings: Settings, reset: boolean, finish: boolean, edits?: PanelEdits) {
    if (!native) return applyPreview(settings, finish)
    let success = false
    await task(async () => {
      const revision = await flush()
      const id = active.current?.workspace.id
      const panels = id && edits && Object.keys(edits).length ? { ...edits, id, revision } : undefined
      await api.settings(settings, reset, panels)
      if (edits?.details || edits?.stackedDetails) setTarget(null)
      setBoot((v) => ({ ...v, catalog: { ...v.catalog, settings } }))
      const s = active.current
      if (s) {
        const refreshed = await api.session(s.workspace.id, undefined, false)
        if (refreshed.saved.commit.lastMode === 'batch') setAmend(false)
        install(refreshed, false)
      }
      success = true
      if (finish) show(null)
    }, modal?.kind === 'settings')
    return success
  }
  function resetRecords() {
    void task(async () => {
      await flush()
      const catalog = await api.resetRecords()
      install(null)
      setBoot((v) => ({ ...v, catalog }))
      setUnavailable([])
      setNotifications([])
      localHistory.current = []
      setTerminals({})
      toast.dismiss()
      show(null)
    }, true)
  }
  function switchBranch(name: string) {
    const s = active.current
    if (!s || modal?.kind !== 'branch') return
    void task(async () => {
      const revision = await flush()
      await api.branch(s.workspace.id, {
        revision,
        base: s.snapshot.base,
        branch: name,
        create: !modal.name,
        start: modal.oid,
        remote: modal.remote,
      })
      show(null)
      install(await api.session(s.workspace.id, undefined, false))
      note(['已切换到 ' + name, 'Switched to ' + name])
    }, true)
  }
  function toggleAmend(restore = false) {
    const s = active.current
    if (!s || s.saved.commit.lastMode === 'batch') return
    if (amend) {
      setAmend(false)
      return
    }
    if (restore && s.saved.commit.amendDraft !== null) {
      setAmend(true)
      return
    }
    void task(async () => {
      const msg = await api.metadata(s.workspace.id, s.snapshot.base, 'amend')
      if (edit({ commit: { amendDraft: msg } }, true)) setAmend(true)
    })
  }
  function undo(id: string, token: string) {
    if (active.current?.workspace.id !== id) {
      toast.error(explain(t, 'expired'))
      return
    }
    void task(async () => {
      await flush()
      await api.undo(id, token)
      install(await api.session(id, undefined, false), false)
      note(['已恢复文件和原勾选', 'Files and selection restored'])
      toast.success(liveText('已恢复文件和原勾选', 'Files and selection restored'))
    })
  }
  function batches() {
    const prep = active.current?.saved.commit
    if (!prep) return
    if (!prep.plan) commit({ plan: manualPlan(prep) })
    show({ kind: 'batches' })
  }
  function trayCommit(workspace: Workspace, request: TrayCommit) {
    if (running.current || modal) return
    const { id } = workspace
    setTrayJob({ workspace, request })
    void task(
      async () => {
        const revision = await flush()
        const current = active.current
        const foreground = current?.workspace.id === id
        const s = foreground
          ? { ...current, saved: { ...current.saved, revision } }
          : await api.session(id, undefined, false)
        const savedControls = controls.current.get(id)
        const options = foreground
          ? { amend, signoff }
          : savedControls?.branch === s.snapshot.base.branch && savedControls.oid === s.snapshot.base.oid
            ? savedControls
            : undefined
        if (request.mode !== 'push' && options?.amend) throw 'tray_amend'
        if (request.mode !== 'push' && missingProfile(settings, id)) throw 'agent_missing'
        const { runTrayCommit } = await import('./trayCommit')
        try {
          const proposal = await runTrayCommit(
            api,
            runGeneration,
            s,
            request,
            t.locale === 'en',
            !!options?.signoff,
            (message) => note(message, workspace),
          )
          if (proposal) note(['已生成提交计划', 'Commit plan ready'], workspace, proposal)
        } finally {
          // Reload even on partial batch or network failure. Never replay a completed commit.
          const next = await api.session(id, undefined, false)
          if (foreground) {
            install(next, false)
            if (next.snapshot.base.oid !== s.snapshot.base.oid) {
              setAmend(false)
              setSignoff(false)
            }
          } else {
            setBoot((previous) => ({ ...previous, catalog: next.catalog }))
            if (project?.others.some((group) => group.root === workspace.root)) setRescan((v) => v + 1)
          }
        }
      },
      false,
      workspace,
    ).finally(() => setTrayJob(undefined))
  }
  function generate(request: GenerationRequest = {}) {
    const s = active.current
    if (!s) return
    if (!s.saved.commit.selection.length) {
      toast(explain(t, 'no_selection'))
      return
    }
    if (missingProfile(settings, s.workspace.id)) {
      show({ kind: 'settings', page: 'assistant' })
      return
    }
    void task(async () => {
      dismissAgentError()
      if (modal?.kind === 'batches') show({ ...modal, partialError: null })
      const result = await runGeneration(s.workspace.id, flush, t.locale === 'en', request, (plan) => {
        if (active.current?.workspace.id === s.workspace.id) edit({ commit: { plan } }, true)
      })
      if ('grouping' in result) {
        if (!edit({ commit: { plan: result.grouping } }, true)) return
        show({ kind: 'batches', proposal: result })
        note(['已生成提交计划', 'Commit plan ready'])
        return
      }
      if ('plan' in result) {
        if (result.partialError) {
          note(result.partialError)
          show({
            kind: 'batches',
            proposal: modal?.kind === 'batches' ? modal.proposal : undefined,
            partialError: result.partialError,
          })
          return
        }
        note(['已逐批生成提交消息', 'Batch messages ready'])
      } else {
        const plan = s.saved.commit.plan
        if (request.batchId && plan) {
          const batches = plan.batches.map((b) =>
            b.id === request.batchId ? { ...b, message: result.draft, automatic: true } : b,
          )
          if (!edit({ commit: { plan: { ...plan, batches } } }, true)) return
        } else {
          if (!edit({ commit: amend ? { amendDraft: result.draft } : { draft: result.draft } }, true))
            return
        }
        note(['已生成提交消息草稿', 'Commit draft ready'])
      }
    })
  }
  function review(
    kind: Approval['kind'],
    afterPush = false,
    options?: { rollbackSelection?: Selected[]; through?: string },
  ) {
    const s = active.current
    if (!s) return
    if (afterPush && !s.snapshot.remotes.length) {
      toast(explain(t, 'no_remote'))
      return
    }
    const prep = s.saved.commit
    if (kind === 'agent' && missingProfile(settings, s.workspace.id)) {
      show({ kind: 'settings', page: 'assistant' })
      return
    }
    if (
      kind === 'commit' &&
      prep.lastMode !== 'batch' &&
      !(amend ? prep.amendDraft : prep.draft)?.split('\n')[0].trim()
    ) {
      toast(t('请输入提交消息。', 'Enter a commit message.'))
      document.getElementById('commit-message')?.focus()
      return
    }
    void task(async () => {
      if (kind === 'commit') return prepareCommit(afterPush)
      const approval = await api.review(s.workspace.id, await flush(), kind, {
        english: t.locale === 'en',
        ...options,
      })
      show({ kind: 'review', approval })
    })
  }
  async function prepareCommit(afterPush: boolean) {
    const s = active.current!
    if (signoff) {
      const trailer = await api.metadata(s.workspace.id, s.snapshot.base, 'signoff')
      const c = s.saved.commit
      const part = signPreparation(c, trailer, amend)
      if (!edit({ commit: part }, true)) return
      setSignoff(false)
    }
    const kind = afterPush ? (amend ? 'amend_push' : 'commit_push') : amend ? 'amend' : 'commit'
    const approval = await api.review(s.workspace.id, await flush(), kind)
    if (!afterPush) return execute(approval)
    show({ kind: 'review', approval })
  }
  function revisionAction(oid: string, action: RevisionAction, message: [string, string]) {
    const s = active.current
    if (!s || modal?.kind !== 'revision') return
    void task(async () => {
      const { id } = s.workspace
      await api.revisionAction(id, await flush(), s.snapshot.base, oid, action)
      show(null)
      note(message)
      toast.success(liveText(...message), { className: 'revision-success' })
      install(await api.session(id, undefined, false), action.kind !== 'tag')
    }, true)
  }

  function changeAction(action: ChangeAction, selection: Selected[]) {
    const s = active.current
    if (!s) return
    const { id } = s.workspace
    void task(async () => {
      await api.changeAction(id, await flush(), s.snapshot.base, selection, action)
      show(null)
      const messages = {
        stage: t('已添加到 Git 暂存区', 'Added to the Git index'),
        trash: t('已将所列文件移入系统回收站', 'Moved the listed files to the trash'),
        ignore: t('已添加忽略规则', 'Ignore rules added'),
        shelve: t(
          '已搁置更改。可用 git stash list 查看。',
          'Changes shelved. Use git stash list to inspect them.',
        ),
      }
      toast.success(messages[action.kind])
      applyObservation(s, await api.observe(id, s.saved.view.tabs))
    }, modal?.kind === 'changeConfirm')
  }

  function changePatch(
    selection: Selected[] | string,
    target: 'preview' | 'clipboard' | 'file',
    path = '',
  ) {
    const s = active.current
    if (!s) return
    const { id } = s.workspace
    void task(async () => {
      const source =
        typeof selection === 'string'
          ? { kind: 'revision' as const, oid: selection }
          : { kind: 'selection' as const, base: s.snapshot.base, selection }
      const patch = await api.changePatch(id, source, target)
      if (patch === null) return
      if (target === 'preview') {
        localHistory.current.unshift({ id, path, time: Date.now(), patch })
        localHistory.current.splice(20)
        toast.success(t('已保存本次会话的本地快照', 'Snapshot saved for this session'))
      } else
        toast.success(
          target === 'clipboard' ? t('已复制补丁', 'Patch copied') : t('已保存补丁', 'Patch saved'),
        )
      if (source.kind === 'revision') show(null)
    }, modal?.kind === 'revision')
  }

  function editProjectEntry(action: ProjectEdit, name: string) {
    const s = active.current
    if (!s) return
    const { id } = s.workspace
    const { path, kind } = action
    void task(async () => {
      const revision = await flush()
      if (kind === 'createEntry') {
        const created = await api.createProjectEntry(id, revision, path, name, action.directory)
        const expanded = new Set([...projectAncestors(created), ...s.saved.view.expanded])
        edit({ view: { expanded: [...expanded].slice(0, 100000) } }, true)
        action.onCreated(created)
        toast.success(t('已创建 ', 'Created ') + created)
      } else {
        let destination = null
        if (kind === 'renameEntry') destination = await api.renameProjectEntry(id, revision, path, name)
        else await api.trashProjectEntry(id, revision, path)
        const next = updateProjectPaths(s.saved.view, terminals[id], path, destination)
        edit({ view: next.view }, true)
        if (next.terminal) setTerminals({ ...terminals, [id]: next.terminal })
        if (target && !target.oid && (target.path === path || target.path.startsWith(path + '/')))
          setTarget(null)
      }
      show(null)
      // Reconcile the current draft with Git after remapping the open tabs.
      await api.observe(id, active.current!.saved.view.tabs).then(
        (observation) => applyObservation(active.current!, observation),
        (error) => toast.error(explain(t, error)),
      )
    }, true)
  }
  function applyDiff(edit: DiffEdit, refreshComparison: () => void) {
    const s = active.current
    if (!s) return
    void task(async () => {
      const id = s.workspace.id
      await api.applyDiff(id, await flush(), edit)
      install(await api.session(id, undefined, false), false)
      refreshComparison()
      toast.success(
        liveText('已应用到工作区，暂存区未改变。', 'Applied to working tree. Index unchanged.'),
      )
    }, true)
  }
  function previewMerge(request: MergeRequest) {
    const s = active.current
    if (!s) return
    void task(async () => {
      const approval = await api.reviewMerge(s.workspace.id, await flush(), request)
      show({ kind: 'mergeReview', approval })
    }, true)
  }
  function resolveConflict(request: Resolution[]) {
    const s = active.current
    if (!s) return
    void task(async () => {
      const id = s.workspace.id
      await api.resolveConflict(id, await flush(), request)
      const next = await api.session(id, undefined, false)
      install(next, false)
      const files = conflictFiles(next.snapshot)
      const reopened = request[0].choice.kind === 'reopen'
      const path = reopened ? request[0].path : files[0]?.path
      if (path || next.snapshot.merge)
        show({
          kind: 'conflicts',
          path,
          message: modal?.kind === 'conflicts' ? modal.message : undefined,
          origin: modal?.kind === 'conflicts' ? modal.origin : undefined,
        })
      else {
        show(null)
        toast.success(liveText('冲突已解决，结果已暂存。', 'Conflicts resolved. Results are staged.'))
      }
    }, true)
  }
  const editCommittedMessage = useEventCallback((id: string, oid: string, title: string) => {
    if (modal || running.current) return
    const current = active.current
    if (current?.workspace.id !== id || current.snapshot.base.oid !== oid) {
      toast.error(explain(t, 'selection_changed'))
      return
    }
    show({ kind: 'revision', action: 'reword', oid, title })
  })
  function submit() {
    if ((modal?.kind !== 'review' && modal?.kind !== 'mergeReview') || modal.approval.kind === 'agent')
      return
    const { approval } = modal
    void task(() => execute(approval))
  }
  async function execute(approval: Approval | MergeApproval) {
    const { id, token, kind } = approval
    let error: unknown
    let committed: string | null = null
    try {
      committed = await api.confirm(id, token)
    } catch (e) {
      error = e
    }
    show(null)
    // Even after an error, reload the durable state. Earlier batches may
    // have succeeded or a remote outcome may need explicit reconciliation.
    const next = await api.session(id, undefined, false)
    install(next, kind === 'commit' || kind === 'pull' || kind === 'merge')
    if (kind === 'merge' && (next.snapshot.merge || conflictFiles(next.snapshot).length)) {
      if (next.snapshot.merge && approval.data.request.kind === 'start')
        mergeSource.current = approval.data.request.source
      const origin =
        next.snapshot.merge || error
          ? undefined
          : approval.data.autostash
            ? 'autostash'
            : approval.data.effect === 'squash'
              ? 'squash'
              : undefined
      show({ kind: 'conflicts', origin })
      if (error) setFormError(String(error))
      return
    }
    if (error) {
      if (kind === 'pull' && error === 'pull_diverged')
        show({ kind: 'compare', left: 'HEAD', right: approval.data.tracking })
      throw error
    }
    if (kind === 'merge') {
      const message: [string, string] =
        approval.data.effect === 'abort'
          ? ['已中止合并', 'Merge aborted']
          : approval.data.effect === 'squash'
            ? [
                '压缩合并完成，请核对暂存内容后提交。',
                'Squash staged. Review the changes before committing.',
              ]
            : approval.data.effect === 'fastForward'
              ? ['已快进到目标提交', 'Fast-forwarded to the selected commit']
              : ['合并完成', 'Merge complete']
      note(message)
      toast.success(liveText(...message))
      return
    }
    if (kind === 'rollback') {
      note(['已回滚所选变更', 'Rolled back selected changes'])
      setTarget(null)
      const expire = () => void api.forgetUndo(token)
      const count = approval.data.files.length
      toast.success(
        liveText(`已回滚 ${count} 个路径`, `Restored ${count} ${count === 1 ? 'path' : 'paths'}`),
        {
          duration: 15000,
          action: { label: liveText('撤销', 'Undo'), onClick: () => undo(id, token) },
          onAutoClose: expire,
          onDismiss: expire,
        },
      )
    } else if (kind === 'commit') {
      const { batches, amend } = approval.data
      const count = batches.reduce((sum, batch) => sum + batch.files.length, 0)
      const title = batches.at(-1)!.message.split('\n', 1)[0]
      const heading: [string, string] =
        amend && !count
          ? ['已修改提交消息', 'Commit message updated']
          : batches.length > 1
            ? [
                `${count} 个文件已分 ${batches.length} 批提交`,
                `${count} files in ${batches.length} commits`,
              ]
            : [`${count} 个文件已提交`, `${count} ${count === 1 ? 'file' : 'files'} committed`]
      note([`${heading[0]} · ${title}`, `${heading[1]} · ${title}`])
      showCommitNotice(heading, title, () => editCommittedMessage(id, committed!, title))
      if (approval.destination) {
        const push = await api.review(id, next.saved.revision, 'push')
        show({ kind: 'review', approval: push })
      }
    } else if (kind === 'fetch') {
      note(['已抓取上游分支', 'Fetched the upstream branch'])
      toast.success(liveText('已抓取上游分支', 'Fetched the upstream branch'))
    } else if (kind === 'pull') {
      note(['已拉取上游分支', 'Pulled the upstream branch'])
      toast.success(
        next.snapshot.base.oid === approval.data.base.oid
          ? liveText('已包含全部上游提交', 'Already up to date')
          : liveText('已快进到上游最新提交', 'Fast-forwarded to the upstream tip'),
      )
    } else {
      note(['推送成功', 'Pushed successfully'])
      toast.success(liveText('推送成功', 'Pushed successfully'))
    }
  }
  function reconcile(decision?: Decision) {
    const s = active.current
    if (!s) return
    void task(async () => {
      const result = await api.reconcile(s.workspace.id, decision)
      if (result.applied === null) {
        show({ kind: 'decision', result })
        return
      }
      install(await api.session(s.workspace.id, undefined, false))
      const message: [string, string] = result.applied
        ? ['上次操作已生效', 'Previous operation confirmed']
        : [
            '上次操作未生效，已保留草稿和本地提交。',
            'Previous operation did not take effect. Drafts and local commits were kept.',
          ]
      note(message)
      toast(t(...message))
      show(null)
    }, true)
  }
  const result = notifications.find((event) => event.tray)
  const trayPlan =
    !trayJob &&
    result?.proposal &&
    result.tray &&
    boot.catalog.recency.includes(result.tray) &&
    (result.tray !== session?.workspace.id || session?.saved.commit.plan)
      ? result
      : undefined
  let trayStatus = ''
  const job = trayJob?.request
  const autoCommit =
    trayJob?.workspace.id === session?.workspace.id &&
    job &&
    job.mode !== 'push' &&
    !(job.mode === 'batch' && job.planOnly)
      ? job
      : undefined
  if (trayJob) {
    const { request, workspace } = trayJob
    let progress: string
    if (request.mode === 'push') progress = t('正在推送…', 'Pushing…')
    else if (request.mode === 'batch')
      progress = request.planOnly
        ? t('正在生成提交计划…', 'Planning batches…')
        : t('正在分批提交…', 'Committing batches…')
    else
      progress = request.push
        ? t('正在提交并推送…', 'Committing and pushing…')
        : t('正在提交…', 'Committing…')
    trayStatus = filename(workspace.root) + ' · ' + progress
  } else if (result) {
    trayStatus =
      result.repo +
      ' · ' +
      (typeof result.message === 'string' ? explain(t, result.message) : t(...result.message))
  }
  return {
    setPreviewTheme,
    notifications,
    clearNotifications: () => setNotifications([]),
    syncing: busy && modal?.kind === 'review' && ['push', 'fetch', 'pull'].includes(modal.approval.kind),
    resetRecords,
    retryStorage,
    storageDialog,
    terminals,
    setTerminals,
    amend,
    toggleAmend,
    signoff,
    setSignoff,
    session,
    groups,
    projectId: project?.id,
    selectGroup,
    projectRevision,
    boot,
    settings,
    t,
    busy,
    saveError,
    modal,
    formError,
    filter,
    setFilter,
    target,
    setTarget,
    unavailable,
    show: (dialog: ModalState | null) => {
      // Keep the inline stop button reachable until generation finishes.
      if (!generation) show(dialog)
    },
    close,
    view,
    commit,
    select,
    repository,
    relocate,
    remove,
    refresh,
    changeLanguage,
    apply,
    switchBranch,
    previewMerge,
    applyDiff,
    editProjectEntry,
    changeAction,
    changePatch,
    revisionAction,
    localHistory,
    conflictDrafts,
    mergeSource: mergeSource.current,
    resolveConflict,
    batches,
    quit,
    trayCommit,
    trayStatus,
    trayPlan,
    canCancelTray: !!trayJob && !!generation && !generation.cancelling,
    autoCommit,
    review,
    generate,
    generation: trayJob && !autoCommit ? undefined : generation,
    filled,
    cancelGeneration,
    submit,
    reconcile,
    flush,
  }
}
export type Workbench = ReturnType<typeof useDesktop>
