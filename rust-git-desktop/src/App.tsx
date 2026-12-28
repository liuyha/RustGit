import { useEffect, useState, useLayoutEffect, useRef } from 'react'
import { version } from '../package.json' with { type: 'json' }
import appIcon from '../src-tauri/icons/source.svg'
import { PanelSplitter } from './PanelSplitter'
import {
  Check,
  Bell,
  BookMarked,
  ChevronRight,
  Cloud,
  CloudDownload,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Folders,
  GitBranch,
  GitCommitHorizontal,
  HardDrive,
  History,
  Info,
  LoaderCircle,
  Palette,
  PanelRightClose,
  RefreshCw,
  Sparkles,
  SquareTerminal,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Toaster, toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tool, RepoIcon } from './ui'
import { TextContext } from './localeContext'
import { AppDialogs } from './AppDialogs'
import { api, native } from './api'
import { mac, modifier } from './platform'
import { explain } from './errors'
import { conflictFiles } from './integration'
import { Toolbar, type ToolbarProps } from './Toolbar'
import { SearchEverywhere } from './SearchEverywhere'
import { useDoubleShift } from './useDoubleShift'
import type { TrayTarget } from './trayMenu'
import { Editor } from './Editor'
import type { SearchJump, SourcePosition } from './search'
import { CommitPanel } from './CommitPanel'
import { RepositoryPanel } from './RepositoryPanel'
import { StatusLocations } from './RepositoryLocations'
import { Sidebar, SidebarTools } from './Sidebar'
import { useDesktop, type Workbench } from './useDesktop'
import { filename, shortId, syncBlock, type View } from './workspace'
import { newTerminal } from './terminalCommands'
import './workspace.css'
import './window-controls.css'

function Welcome({ app: a }: { app: Workbench }) {
  const { t, busy, boot } = a
  const recent = boot.catalog.workspaces
  return (
    <main className="welcome">
      {mac && (
        <aside className="welcome-nav">
          <div className="mb-5 flex items-center gap-3 px-3">
            <img src={appIcon} alt="" width={40} height={40} />
            <div>
              <strong className="text-base">RustGit</strong>
              <p className="mt-1 text-xs text-muted-foreground">{version}</p>
            </div>
          </div>
          <span aria-current="page">
            <Folders size={17} />
            {t('仓库', 'Repositories')}
          </span>
          <button
            title={t('外观与布局', 'Appearance & Layout')}
            onClick={() => a.show({ kind: 'settings', page: 'appearance' })}
          >
            <Palette size={17} />
            <span className="icon-label">{t('外观与布局', 'Appearance & Layout')}</span>
          </button>
          <button
            title={t('提交助手', 'Commit Assistant')}
            onClick={() => a.show({ kind: 'settings', page: 'assistant' })}
          >
            <Sparkles size={17} />
            <span className="icon-label">{t('提交助手', 'Commit Assistant')}</span>
          </button>
          <button
            title={t('关于 RustGit', 'About RustGit')}
            onClick={() => a.show({ kind: 'help', page: 'about' })}
          >
            <Info size={17} />
            <span className="icon-label">{t('关于 RustGit', 'About RustGit')}</span>
          </button>
        </aside>
      )}
      <div className="welcome-inner">
        <div className="welcome-actions">
          {mac ? (
            <img className="welcome-symbol" src={appIcon} alt="" />
          ) : (
            <div className="welcome-symbol">
              <FolderOpen size={29} strokeWidth={1.7} />
            </div>
          )}
          <h1>{t('欢迎使用 RustGit', 'Welcome to RustGit')}</h1>
          {!native && (
            <p>
              {t(
                '请在 Tauri 桌面窗口中打开本地仓库。',
                'Open local repositories in the Tauri desktop window.',
              )}
            </p>
          )}
          <div className="welcome-buttons mt-6 flex flex-wrap items-center gap-3">
            <Button
              title={t('打开仓库…', 'Open repository…')}
              disabled={busy || !native}
              onClick={() => a.show({ kind: 'open' })}
            >
              <FolderOpen />
              <span className="icon-label">{t('打开仓库…', 'Open repository…')}</span>
              <kbd className="icon-label">{modifier}O</kbd>
            </Button>
            <Button
              title={t('新建仓库…', 'New repository…')}
              disabled={busy || !native || !!boot.storageError}
              variant="outline"
              onClick={() => a.show({ kind: 'new' })}
            >
              <FolderPlus />
              <span className="icon-label">{t('新建仓库…', 'New repository…')}</span>
            </Button>
            <Button
              title={t('克隆…', 'Clone…')}
              disabled={busy || !native || !!boot.storageError}
              variant="outline"
              onClick={() => a.show({ kind: 'clone' })}
            >
              <CloudDownload />
              <span className="icon-label">{t('克隆…', 'Clone…')}</span>
            </Button>
          </div>
          {busy && (
            <div className="mt-3 flex items-center gap-2 text-muted-foreground">
              <LoaderCircle size={16} className="animate-spin" />
              {t('正在恢复工作空间…', 'Restoring workspace…')}
            </div>
          )}
        </div>
        {recent.length > 0 && (
          <div className="recent">
            <h2 className="mb-2 flex items-center gap-2 text-muted-foreground">
              <History size={15} />
              {t('工作空间', 'Workspaces')}
            </h2>
            {recent.map((w) => (
              <div key={w.id} className="flex items-center gap-1 rounded hover:bg-muted">
                <button
                  disabled={busy}
                  title={w.root}
                  className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
                  onClick={() => a.select(w.id)}
                >
                  {mac ? <RepoIcon name={filename(w.root)} /> : <FolderOpen size={18} />}
                  <span className="grid min-w-0">
                    <b className="truncate">{filename(w.root)}</b>
                    {a.unavailable.includes(w.id) && (
                      <span className="text-xs text-destructive">
                        {boot.catalog.unbound.includes(w.id)
                          ? t('原仓库 · 重新定位', 'Original · Locate')
                          : t('不可用 · 点击重试', 'Unavailable · click to retry')}
                      </span>
                    )}
                    <span className="mt-1 truncate text-xs text-muted-foreground">{w.root}</span>
                  </span>
                  <ChevronRight className="ml-auto" size={16} />
                </button>
                <Tool
                  icon={FolderSearch}
                  label={t('重新定位', 'Locate workspace') + ' ' + filename(w.root)}
                  caption={t('定位', 'Locate')}
                  disabled={busy}
                  onClick={() => a.show({ kind: 'locate', workspace: w })}
                />
                <Tool
                  icon={X}
                  label={t('移除记录', 'Remove record')}
                  caption={t('移除', 'Remove')}
                  onClick={() => a.show({ kind: 'remove', workspace: w })}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}

function Status({ app: a, children }: { app: Workbench; children?: React.ReactNode }) {
  const { t, session: s, busy } = a
  const snap = s?.snapshot
  const syncIssue = snap && syncBlock(snap)
  let sync = t('同步状态未知', 'Sync status unknown')
  if (syncIssue) {
    sync = syncIssue === 'detached' ? t('分离 HEAD', 'Detached HEAD') : explain(t, syncIssue)
  } else if (snap && snap.ahead !== null && snap.behind !== null) {
    const counts = []
    if (snap.ahead) counts.push(t(snap.ahead + ' 条待推送', snap.ahead + ' outgoing'))
    if (snap.behind) counts.push(t('落后 ' + snap.behind + ' 条', snap.behind + ' behind'))
    sync = counts.join(' · ') || t('已同步', 'Up to date')
  }
  return (
    <footer className="status">
      {busy ? (
        <>
          <LoaderCircle size={14} className="animate-spin" />
          {a.syncing ? t('正在同步…', 'Syncing…') : t('正在处理…', 'Working…')}
        </>
      ) : s && snap ? (
        <button
          className="flex items-center gap-1.5"
          title={syncIssue ? explain(t, syncIssue) : (snap.upstream ?? t('未配置上游', 'No upstream'))}
          onClick={() => a.review('push')}
          disabled={!!s.pending || !!syncIssue}
        >
          {snap.ahead === 0 && snap.behind === 0 ? (
            <Check size={14} className="text-green-600" />
          ) : (
            <Cloud size={14} />
          )}
          {sync}
        </button>
      ) : (
        <>
          <HardDrive size={14} />
          {t('本地工作空间', 'Local workspace')}
        </>
      )}
      {s?.lastFetch != null && (
        <span
          className="fetch-time"
          title={new Date(s.lastFetch).toLocaleString(t.locale === 'zh' ? 'zh-CN' : 'en-GB')}
        >
          {t('最近抓取 ', 'Last fetch ')}
          {new Date(s.lastFetch).toLocaleTimeString(t.locale === 'zh' ? 'zh-CN' : 'en-GB', {
            hour12: false,
          })}
        </span>
      )}
      {s ? <StatusLocations key={s.workspace.id} s={s} /> : <div className="flex-1" />}
      {s && snap && (
        <>
          <span className="separator" />
          <GitBranch size={13} />
          <span className="status-branch truncate" title={snap.base.branch ?? 'HEAD'}>
            {snap.base.branch ?? 'HEAD'}
          </span>
          {snap.base.oid && (
            <span title={snap.base.oid} className="status-oid select-text">
              {shortId(snap.base.oid)}
            </span>
          )}
        </>
      )}
      {children}
    </footer>
  )
}

function Notifications({ app: a, close }: { app: Workbench; close: () => void }) {
  const { t } = a
  const title = t('通知', 'Notifications')
  return (
    <aside
      tabIndex={-1}
      aria-label={title}
      className="right-panel notification-panel flex min-h-0 min-w-0 flex-col border-l"
    >
      <div className="panel-title border-b">
        <h2 className="mr-auto">{title}</h2>
        <button
          className="text-xs text-(--link) disabled:text-muted-foreground"
          disabled={!a.notifications.length}
          onClick={a.clearNotifications}
        >
          {t('清空', 'Clear')}
        </button>
        <Tool
          icon={PanelRightClose}
          label={t('隐藏通知面板', 'Hide notifications')}
          caption={t('隐藏', 'Hide')}
          onClick={close}
        />
      </div>
      {!a.notifications.length ? (
        <div className="empty">{t('暂无通知', 'No notifications')}</div>
      ) : (
        <ol className="min-h-0 flex-1 overflow-auto select-text">
          {a.notifications.map((event) => (
            <li className="border-b px-4 py-3" key={event.id}>
              <div className="mb-1 flex gap-2 text-xs text-muted-foreground">
                <span className="truncate">{event.repo}</span>
                <time className="ml-auto">
                  {new Date(event.time).toLocaleTimeString(t.locale === 'zh' ? 'zh-CN' : 'en-GB', {
                    hour12: false,
                  })}
                </time>
              </div>
              <p className="break-words whitespace-normal">
                {typeof event.message === 'string' ? explain(t, event.message) : t(...event.message)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}

function Messages({ app: a }: { app: Workbench }) {
  const { session: s, t, saveError, unavailable, boot } = a
  const [hidden, setHidden] = useState(false)
  const conflicts = s ? conflictFiles(s.snapshot).length : 0
  useEffect(() => setHidden(false), [s?.snapshot])
  let text = '',
    action = '',
    click = () => setHidden(true)
  if (saveError) {
    text = explain(t, saveError)
    action = t('处理…', 'Resolve…')
    click = () => a.show({ kind: 'reload' })
  } else if (s?.pending) {
    text = explain(t, 'operation_pending')
    action = t('核对…', 'Review…')
    click = () => a.show({ kind: 'reconcile' })
  } else if (!hidden && (s?.snapshot.merge || conflicts)) {
    text = conflicts
      ? t('有 ' + conflicts + ' 个文件需要解决冲突。', conflicts + ' files need conflict resolution.')
      : t('合并进行中，可以核对并提交结果。', 'Merge in progress. Review and commit the result.')
    action = conflicts ? t('解决冲突…', 'Resolve conflicts…') : t('继续合并…', 'Continue merge…')
    click = () => a.show({ kind: 'conflicts' })
  } else if (s?.retryPush) {
    text = t('上次推送未生效，本地提交已保留。', 'Last push did not take effect. Local commits are safe.')
    action = t('重新推送…', 'Retry push…')
    click = () => a.review('push')
  } else if (boot.storageError) {
    text = explain(t, boot.storageError) + t(' 当前为临时只读会话。', ' Temporary read-only session.')
    action = t('重试存储…', 'Retry storage…')
    click = a.storageDialog
  } else if (!hidden && s && (s.recovery.previous || s.recovery.changed.length)) {
    const { previous, changed } = s.recovery
    text = previous
      ? t('原分支为 ', 'Previous branch ') +
        (previous.branch ?? 'HEAD') +
        t('，已保留提交消息，请重新勾选变更。', '. Draft preserved. Review your selection again.')
      : t(
          '已恢复 ' +
            s.saved.commit.selection.length +
            ' 项勾选，另有 ' +
            changed.length +
            ' 项需要重新核对。',
          'Restored ' +
            s.saved.commit.selection.length +
            ' selections. Review ' +
            changed.length +
            ' changed items.',
        )
    action = t('查看变化…', 'View changes…')
    click = () => a.show({ kind: 'changes' })
  } else if (!hidden && unavailable.length)
    text = t(
      '部分工作空间不可用，已保留原记录和草稿。',
      'Some workspaces are unavailable. Records and drafts were kept.',
    )
  if (!text) return null
  return (
    <div className="state-notice" role="status">
      <TriangleAlert size={15} />
      <span className="flex-1 truncate" title={text}>
        {text}
      </span>
      {action ? (
        <>
          <button disabled={a.busy} onClick={click}>
            {action}
          </button>
          {!boot.storageError && !saveError && !s?.pending && !s?.retryPush && (
            <Tool
              icon={X}
              label={t('关闭提示', 'Dismiss')}
              caption={t('关闭', 'Dismiss')}
              onClick={() => setHidden(true)}
            />
          )}
        </>
      ) : (
        !boot.storageError && (
          <Tool
            icon={X}
            label={t('关闭提示', 'Dismiss')}
            caption={t('关闭', 'Dismiss')}
            onClick={click}
          />
        )
      )}
    </div>
  )
}

export function App() {
  const a = useDesktop()
  const { session: s, t, busy, boot, view, show } = a
  const v = s?.saved.view
  const [width, setWidth] = useState(window.innerWidth)
  const [drawer, setDrawer] = useState<'left' | View['rightPanel'] | null>(null)
  const [welcomeNotifications, setWelcomeNotifications] = useState(false)
  const [jump, setJump] = useState<SearchJump>()
  const recentFiles = useRef(new Map<string, string[]>())
  const [tray, setTray] = useState<{ id: string; target: TrayTarget }>()
  const { terminals, setTerminals } = a
  const narrow = width < 600
  const stripes = width >= 1120 && !!s
  const left = narrow ? drawer === 'left' : v?.showLeft
  let right = v?.showRight ? v.rightPanel : null
  if (narrow) right = drawer === 'left' ? null : drawer
  if (a.generation && !a.modal && !a.autoCommit) right = 'commit'
  const stacked = width < 970 && (!narrow || right === 'notifications')
  const overlay = !!drawer && drawer !== 'notifications'
  const screen =
    s && v
      ? {
          ...s,
          saved: {
            ...s.saved,
            view: {
              ...v,
              showLeft: !!left,
              showRight: !!right,
              rightPanel: right ?? v.rightPanel,
              details: stacked ? v.stackedDetails : v.details,
            },
          },
        }
      : null
  const detailsVisible =
    !!screen?.saved.view.details && v?.terminal === 'hidden' && !v.activeFile && !a.target
  const updatePanel = ({ details, ...part }: Partial<View>) => {
    if (details === undefined) view(part)
    else view({ ...part, ...(stacked ? { stackedDetails: details } : { details }) })
  }
  function toggleDetails() {
    if (!v) return
    a.setTarget(null)
    setDrawer(null)
    updatePanel({ details: !detailsVisible, activeFile: null, terminal: 'hidden' })
  }
  const open = () => show({ kind: 'open' })
  const create = () => show({ kind: 'new' })
  const settings = () => show({ kind: 'settings' })
  const refresh = () => a.refresh()
  const toggle = (side: 'left' | View['rightPanel'] | 'terminal') => {
    if (!v || a.generation) return
    if (side === 'terminal') {
      if (s && v.terminal === 'hidden' && !terminals[s.workspace.id]) {
        const next = newTerminal()
        setTerminals((all) => ({ ...all, [s.workspace.id]: next }))
      }
      setDrawer(null)
      view({ terminal: v.terminal === 'hidden' ? 'docked' : 'hidden' })
    } else if (narrow) setDrawer(drawer === side ? null : side)
    else if (side === 'left') view({ showLeft: !left })
    else view({ showRight: right !== side, rightPanel: side })
  }
  const toggleNotifications = () =>
    s ? toggle('notifications') : setWelcomeNotifications(!welcomeNotifications)
  const bell = (
    <Tool
      className="relative"
      icon={Bell}
      label={t('通知', 'Notifications')}
      caption={t('通知', 'Alerts')}
      data-panel="notifications"
      aria-pressed={s ? right === 'notifications' : welcomeNotifications}
      onClick={toggleNotifications}
    >
      {!!a.notifications.length && (
        <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary" />
      )}
    </Tool>
  )
  function checkout(ref?: string, current = s) {
    if (!current || busy) return
    if (!ref) {
      show({ kind: 'branch' })
      return
    }
    const { references, base } = current.snapshot
    const remote = references.find(
      (r) => r.name.startsWith('refs/remotes/') && (r.name === ref || r.name === 'refs/remotes/' + ref),
    )
    const raw = remote ? remote.name.slice('refs/remotes/'.length) : ''
    const name =
      remote && !references.some((r) => r.name === 'refs/heads/' + ref)
        ? raw.slice(raw.indexOf('/') + 1)
        : ref.replace(/^refs\/heads\//, '')
    const local = references.find((r) => r.name === 'refs/heads/' + name)
    if (local && name === base.branch) {
      if (current.workspace.id === s?.workspace.id) file('')
      else view({ activeFile: null })
      a.setFilter(null)
      return
    }
    if (local) show({ kind: 'branch', name, oid: local.oid })
    else if (remote) show({ kind: 'branch', preset: name, oid: remote.oid, remote: remote.name })
    else toast.error(explain(t, 'invalid_ref'))
  }
  function file(path: string, position?: SourcePosition) {
    if (!v) return
    if (path && v.tabs.length >= 100 && !v.tabs.includes(path)) {
      toast(t('请先关闭部分文件标签。', 'Close some tabs first.'))
      return
    }
    setJump(position ? { kind: 'source', path, ...position } : undefined)
    a.setTarget(null)
    setDrawer(null)
    view({
      tabs: path && !v.tabs.includes(path) ? [...v.tabs, path] : v.tabs,
      activeFile: path || null,
      terminal: v.terminal === 'maximized' ? 'docked' : v.terminal,
    })
  }
  function openDiff(path: string, paths?: string[], pinned?: boolean) {
    setDrawer(null)
    a.setTarget({ path, paths, pinned })
    if (v?.terminal === 'maximized') view({ terminal: 'docked' })
  }
  function focusLog() {
    file('')
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#log-search')?.focus())
  }
  function focusCommit() {
    if (narrow) setDrawer('commit')
    else view({ showRight: true, rightPanel: 'commit' })
    requestAnimationFrame(() => {
      const editor = document.querySelector<HTMLElement>('#commit-message:enabled,#edit-plan:enabled')
      const panel = editor ?? document.querySelector<HTMLElement>('.commit-panel')
      panel?.focus()
    })
  }
  const previousDrawer = useRef<typeof drawer>(null)
  useLayoutEffect(() => {
    const previous = previousDrawer.current
    previousDrawer.current = drawer
    if (drawer) {
      const panel = document.querySelector<HTMLElement>(drawer === 'left' ? '.sidebar' : '.right-panel')
      panel?.focus({ preventScroll: true })
    } else if (previous && narrow) {
      document
        .querySelector<HTMLElement>('[data-panel="' + previous + '"]')
        ?.focus({ preventScroll: true })
    }
  }, [drawer, narrow])
  useEffect(() => {
    const resize = () => {
      setWidth(window.innerWidth)
      if (window.innerWidth >= 600) setDrawer(null)
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const id = s?.workspace.id
  useEffect(() => {
    setDrawer(null)
  }, [a.projectId])
  useEffect(() => {
    setJump(undefined)
  }, [id])
  useEffect(() => {
    if (!id || !v?.activeFile) return
    const paths = recentFiles.current.get(id) ?? []
    recentFiles.current.set(
      id,
      [v.activeFile, ...paths.filter((path) => path !== v.activeFile)].slice(0, 30),
    )
  }, [id, v?.activeFile])
  const searchEverywhere = () => show({ kind: 'search' })
  useDoubleShift(!a.modal && !busy, searchEverywhere)
  // Wait for the selected workspace to render so its own tabs and layout are used.
  useEffect(() => {
    if (!tray) return
    setTray(undefined)
    if (!s || tray.id !== id) return
    const { target } = tray
    if (target === 'log') file('')
    else if (target === 'outgoing') a.review('push')
    else if (target === 'project') {
      view({ sidebar: 'project', showLeft: true })
      if (narrow) setDrawer('left')
    } else {
      focusCommit()
      if (target === 'plan') {
        if (a.amend) toast(explain(t, 'tray_amend'))
        else if (Object.keys(s.saved.commit.hunks).length) toast(explain(t, 'whole_only'))
        else if (!s.saved.commit.plan) toast(explain(t, 'stale_plan'))
        else if (a.commit({ lastMode: 'batch' }))
          show({ kind: 'batches', proposal: a.trayPlan?.proposal })
      }
    }
  }, [tray])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || a.modal || busy) return
      // A transient tooltip can consume Escape while focus moves between
      // drawer controls. Inline searches stop propagation, menus use portals.
      const inDrawer =
        drawer &&
        e.key === 'Escape' &&
        e.target instanceof Element &&
        e.target.closest('.sidebar, .right-panel')
      if (e.defaultPrevented && !inDrawer) return
      const meta = e.ctrlKey || e.metaKey
      const name = e.key.toLowerCase()
      if (meta && name === ',') settings()
      else if (!native) return
      else if (meta && name === 'o') open()
      else if (name === 'escape' && drawer) setDrawer(null)
      else if (name === 'escape' && a.target) a.setTarget(null)
      else if (!s) return
      else if (meta && name === 'k') focusCommit()
      else if (
        meta &&
        name === 'd' &&
        !(e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))
      ) {
        const path = a.target?.path ?? v?.activeFile ?? undefined
        show({
          kind: 'compare',
          left: a.target?.oid ?? 'HEAD',
          right: !path && a.filter && a.filter !== 'HEAD' ? a.filter : ':worktree',
          path,
        })
      } else if (meta && name === 'f') focusLog()
      else if ((e.altKey && name === 'f12') || (meta && name === '`')) toggle('terminal')
      else if (name === 'f5') refresh()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const leftLimit = Math.min(600, Math.floor(width * (stacked ? 0.32 : 0.25)))
  const rightLimit = Math.min(720, Math.floor(width * 0.33))
  const leftSize = left && !narrow ? Math.min(v!.leftWidth, leftLimit) : 0
  const rightSize = right && !narrow && !stacked ? Math.min(v!.rightWidth, rightLimit) : 0
  const toolbar: ToolbarProps = {
    s: screen,
    stripes,
    busy,
    dialogOpen: !!a.modal,
    diffOpen: !!a.target,
    storageError: !!boot.storageError,
    detailsVisible,
    catalog: boot.catalog,
    open,
    create,
    clone: () => show({ kind: 'clone' }),
    select: a.select,
    quit: a.quit,
    trayCommit: a.trayCommit,
    trayStatus: a.trayStatus,
    trayPlanId: a.trayPlan?.tray,
    canCancelTray: a.canCancelTray,
    cancelGeneration: a.cancelGeneration,
    openTrayTarget: (id, target) => {
      if (id === s?.workspace.id) setTray({ id, target })
      else a.select(id, () => setTray({ id, target }))
    },
    remove: (workspace) => show({ kind: 'remove', workspace }),
    locate: (workspace) => show({ kind: 'locate', workspace }),
    unavailable: a.unavailable,
    refresh,
    groups: a.groups,
    branch: (ref, repo) => (repo ? a.selectGroup(repo, (next) => checkout(ref, next)) : checkout(ref)),
    integrate: (dialog, repo) => (repo ? a.selectGroup(repo, () => show(dialog)) : show(dialog)),
    push: () => a.review('push'),
    sync: (kind) => a.review(kind),
    settings,
    help: (page) => show({ kind: 'help', page }),
    focusCommit,
    compact: () => void a.apply({ ...a.settings, compact: !a.settings.compact }, false, false),
    goLog: () => file(''),
    details: toggleDetails,
    searchEverywhere,
    focusLog,
    toggle,
    resetLayout: () => {
      setDrawer(null)
      void a.apply({ ...a.settings, left: true, right: true, compact: false, details: true }, true, false)
    },
  }
  return (
    <TextContext.Provider value={t}>
      <div className={a.settings.compact ? 'app compact' : 'app'} data-stripes={stripes}>
        <Toolbar {...toolbar} />
        {stripes && v && (
          <div className="tool-stripe">
            <SidebarTools
              active={left ? v.sidebar : undefined}
              onSelect={(sidebar) => view({ sidebar, showLeft: !left || v.sidebar !== sidebar })}
            />
            <Tool
              className="mt-auto"
              data-panel="terminal"
              icon={SquareTerminal}
              label={t('终端', 'Terminal') + (mac ? ' (⌥F12)' : ' (Alt+F12)')}
              aria-label={t('终端', 'Terminal')}
              caption={t('终端', 'Terminal')}
              aria-pressed={v.terminal !== 'hidden'}
              onClick={() => toggle('terminal')}
            />
            <Tool
              icon={History}
              label={t('打开日志', 'Show log')}
              caption={t('日志', 'Log')}
              data-panel="log"
              aria-pressed={!v.activeFile && !a.target && v.terminal !== 'maximized'}
              onClick={() => file('')}
            />
          </div>
        )}
        <div className="surface">
          <Messages app={a} />
          {s && v && id ? (
            <div
              key={a.projectId}
              className={'workspace ' + (stacked ? 'stacked' : '')}
              aria-busy={busy}
              style={{
                gridTemplateColumns: `${leftSize}px var(--left-gap, 0px) minmax(0,1fr) var(--right-gap, 0px) ${rightSize}px`,
                gridTemplateRows:
                  stacked && right
                    ? 'minmax(0,1fr) clamp(162px,min(38dvh,100% - 254px),315px)'
                    : undefined,
              }}
            >
              {overlay && (
                <button
                  className="drawer-cover"
                  aria-label={t('关闭面板', 'Close panel')}
                  onClick={() => setDrawer(null)}
                />
              )}
              {left && (
                <Sidebar
                  s={s}
                  projectRevision={a.projectRevision}
                  view={v}
                  update={view}
                  filter={a.filter}
                  onFilter={(r) => {
                    file('')
                    a.setFilter(r)
                  }}
                  onFile={file}
                  onDeleted={openDiff}
                  onProjectAction={(action) => {
                    switch (action.kind) {
                      case 'openDirectory':
                        void api
                          .openProjectDirectory(id, action.path)
                          .catch((e) => toast.error(explain(t, e)))
                        break
                      case 'terminal':
                        setTerminals((all) => ({ ...all, [id]: newTerminal(all[id], action.path) }))
                        setDrawer(null)
                        if (v.terminal === 'hidden') view({ terminal: 'docked' })
                        break
                      default:
                        show(action)
                    }
                  }}
                  onBranch={checkout}
                  integrate={show}
                  stripes={stripes}
                  key={id + v.sidebar}
                />
              )}
              {left && !narrow && (
                <PanelSplitter
                  side="left"
                  size={leftSize}
                  limit={leftLimit}
                  resize={(leftWidth) => view({ leftWidth })}
                />
              )}
              <Editor
                key={id}
                jump={jump}
                onJumped={() => setJump(undefined)}
                inert={overlay}
                toggleLog={(option) =>
                  void a.apply({ ...a.settings, [option]: !a.settings[option] }, false, false)
                }
                commit={a.commit}
                s={screen!}
                update={updatePanel}
                target={a.target}
                setTarget={a.setTarget}
                onFile={file}
                filter={a.filter}
                setFilter={a.setFilter}
                refresh={refresh}
                logActions={{
                  readOnly: busy || !!boot.storageError,
                  open: show,
                  push: (through) => a.review('push', false, { through }),
                  jump: (oid) => {
                    a.setFilter(null)
                    setJump({ kind: 'commit', oid })
                  },
                }}
                onBranch={(oid) => show({ kind: 'branch', oid })}
                compare={(left, right, path) => show({ kind: 'compare', left, right, path })}
                resolve={(path) => show({ kind: 'conflicts', path })}
                terminal={terminals[id]}
                onSwitch={(name, create) =>
                  create ? show({ kind: 'branch', preset: name }) : checkout(name)
                }
                saveTerminal={(change) =>
                  setTerminals((all) => {
                    const next = change(all[id])
                    if (next) return { ...all, [id]: next }
                    const fresh = { ...all }
                    delete fresh[id]
                    return fresh
                  })
                }
              />
              {right && !narrow && !stacked && (
                <PanelSplitter
                  side={right}
                  size={rightSize}
                  limit={rightLimit}
                  resize={(rightWidth) => view({ rightWidth })}
                />
              )}
              {right === 'notifications' && <Notifications app={a} close={toggleNotifications} />}
              {right === 'repository' && (
                <RepositoryPanel
                  key={'info:' + id}
                  s={s}
                  refresh={refresh}
                  close={() => toggle('repository')}
                  focusCommit={focusCommit}
                />
              )}
              {right === 'commit' && (
                <CommitPanel
                  workbench={a}
                  s={s}
                  update={a.commit}
                  open={openDiff}
                  source={file}
                  refresh={refresh}
                  close={() => toggle('commit')}
                  review={a.review}
                  batches={a.batches}
                  locked={busy || !!s.pending}
                  readOnly={!!boot.storageError}
                />
              )}
              {busy && (
                <div className="busy-cover">
                  <RefreshCw className="animate-spin" size={15} />
                </div>
              )}
            </div>
          ) : (
            <div className="welcome-layout">
              <Welcome app={a} />
              {welcomeNotifications && <Notifications app={a} close={toggleNotifications} />}
            </div>
          )}
        </div>
        {stripes && (
          <div className="tool-stripe">
            <Tool
              icon={GitCommitHorizontal}
              label={t('提交面板', 'Commit panel')}
              caption={t('提交', 'Commit')}
              aria-pressed={right === 'commit'}
              data-panel="commit"
              onClick={() => toggle('commit')}
            />
            <Tool
              icon={BookMarked}
              label={t('仓库信息', 'Repository info')}
              caption={t('仓库', 'Repo')}
              aria-pressed={right === 'repository'}
              data-panel="repository"
              onClick={() => toggle('repository')}
            />
            {bell}
          </div>
        )}
        <Status app={a}>{!stripes && bell}</Status>
      </div>
      {a.modal?.kind === 'search' && (
        <SearchEverywhere
          toolbar={toolbar}
          recent={id ? recentFiles.current.get(id) : undefined}
          close={a.close}
          onFile={file}
          onDiff={openDiff}
          onHistory={(ref, oid) => {
            setDrawer(null)
            a.setTarget(null)
            updatePanel({ activeFile: null, terminal: 'hidden', details: true })
            a.setFilter(ref)
            setJump(oid ? { kind: 'commit', oid } : { kind: 'ref' })
          }}
          onSettings={(page) => show({ kind: 'settings', page })}
        />
      )}
      <AppDialogs
        app={a}
        width={width}
        setDrawer={(side) => setDrawer(side === 'right' ? (right ?? 'commit') : side)}
        panels={{
          left: screen || narrow ? !!left : a.settings.left,
          right: screen || narrow ? !!right : a.settings.right,
          details: screen ? detailsVisible : a.settings.details,
        }}
      />
      <Toaster
        position={mac ? 'bottom-right' : 'bottom-center'}
        offset={{
          right: rightSize + (stripes ? 78 : 18),
          bottom: stacked && right ? 'calc(38dvh + 40px)' : 40,
        }}
        mobileOffset={{ bottom: stacked && right ? 'calc(38dvh + 40px)' : right === 'commit' ? 90 : 40 }}
        closeButton
        icons={{
          close: (
            <>
              <X size={14} />
              <span className="icon-label">{t('关闭', 'Close')}</span>
            </>
          ),
        }}
        theme={a.settings.theme}
        containerAriaLabel={t('通知', 'Notifications')}
        toastOptions={{
          closeButtonAriaLabel: t('关闭通知', 'Close notification'),
          style: { fontFamily: 'var(--font-sans)' },
        }}
      />
    </TextContext.Provider>
  )
}
