import { useEffect, useRef, useState } from 'react'
import { Menu as NativeMenu, Submenu } from '@tauri-apps/api/menu'
import { TrayIcon } from '@tauri-apps/api/tray'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  Menu as Hamburger,
  Minus,
  Square,
  Copy,
  X,
  FolderOpen,
  FolderPlus,
  History,
  GitBranch,
  GitBranchPlus,
  GitCompare,
  GitMerge,
  ChevronDown,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  CloudDownload,
  Download,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
  SquareTerminal,
  LogOut,
  Keyboard,
  BookOpen,
  Bell,
  BookMarked,
  PanelBottom,
  Rows3,
  GitCommitHorizontal,
  Info,
  PanelsTopLeft,
} from 'lucide-react'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { api, native } from './api'
import { explain } from './errors'
import { trayMenu, type TrayAction, type TrayCommit, type TrayTarget } from './trayMenu'
import { mac, macHost, modifier, revealWindow } from './platform'
import { useEventCallback } from './useEventCallback'
import { Menu, Option, RepoIcon, Tool, copy } from './ui'
import { RepositoryList, type RepositoryListProps } from './RepositoryList'
import { useText } from './localeContext'
import {
  filename,
  sessionRepository,
  syncBlock,
  type PushReview,
  type RepositoryGroup,
  type View,
  type Workspace,
} from './workspace'
import { BranchPicker } from './BranchList'
import { conflictFiles, mergeSources, type IntegrationDialog } from './integration'

const win = native ? getCurrentWindow() : null
function WindowControls() {
  const t = useText()
  const [max, setMax] = useState(false)
  useEffect(() => {
    const check = () => {
      if (win) void (mac ? win.isFullscreen() : win.isMaximized()).then(setMax)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  if (mac && win && macHost) {
    return max ? null : <div className="traffic-light-space" data-tauri-drag-region />
  }
  const zoomLabel = mac
    ? max
      ? t('退出全屏', 'Exit fullscreen')
      : t('全屏', 'Fullscreen')
    : max
      ? t('还原', 'Restore')
      : t('最大化', 'Maximize')
  const minimize = (
    <button
      className="window-minimize"
      title={t('最小化', 'Minimize')}
      onClick={() => win?.minimize()}
      aria-label={t('最小化', 'Minimize')}
    >
      <span>
        <Minus size={14} />
      </span>
      {!mac && <span className="icon-label">{t('最小化', 'Min')}</span>}
    </button>
  )
  const zoom = (
    <button
      className="window-zoom"
      onClick={() =>
        mac
          ? void win?.setFullscreen(!max).catch(() => win?.toggleMaximize())
          : void win?.toggleMaximize()
      }
      title={zoomLabel}
      aria-label={zoomLabel}
    >
      <span>{max ? <Copy size={12} /> : <Square size={12} />}</span>
      {!mac && <span className="icon-label">{max ? zoomLabel : t('最大化', 'Max')}</span>}
    </button>
  )
  const close = (
    <button
      className="window-close"
      title={t('关闭窗口', 'Close window')}
      onClick={() => win?.close()}
      aria-label={t('关闭窗口', 'Close window')}
    >
      <span>
        <X size={15} />
      </span>
      {!mac && <span className="icon-label">{t('关闭', 'Close')}</span>}
    </button>
  )
  return (
    <div className="window-controls">
      {mac && close}
      {minimize}
      {zoom}
      {!mac && close}
    </div>
  )
}

export type ToolbarProps = RepositoryListProps & {
  stripes: boolean
  dialogOpen: boolean
  diffOpen: boolean
  storageError: boolean
  detailsVisible: boolean
  open: () => void
  create: () => void
  clone: () => void
  refresh: () => void
  groups: RepositoryGroup[]
  branch: (name?: string, repo?: RepositoryGroup) => void
  integrate: (dialog: IntegrationDialog, repo?: RepositoryGroup) => void
  push: () => void
  sync: (kind: 'fetch' | 'pull') => void
  settings: () => void
  help: (page: 'guide' | 'keys' | 'about') => void
  goLog: () => void
  focusCommit: () => void
  details: () => void
  compact: () => void
  searchEverywhere: () => void
  focusLog: () => void
  openTrayTarget: (id: string, target: TrayTarget) => void
  trayCommit: (workspace: Workspace, request: TrayCommit) => void
  trayStatus: string
  trayPlanId?: string
  canCancelTray: boolean
  cancelGeneration: () => void
  quit: () => void
  toggle: (which: 'left' | View['rightPanel'] | 'terminal') => void
  resetLayout: () => void
}
export function Toolbar(props: ToolbarProps) {
  const {
    s,
    stripes,
    catalog,
    busy,
    open,
    create,
    clone,
    select,
    refresh,
    branch,
    push,
    sync,
    settings,
    help,
    goLog,
    focusCommit,
    details,
    compact,
    searchEverywhere,
    focusLog,
    toggle,
    resetLayout,
  } = props
  const t = useText()
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState<number | null>(null)
  const lastFocused = useRef<HTMLElement | null>(null)
  function menuProps(index: number, label: string) {
    return {
      active: menu === index,
      onOpenChange: (open: boolean) => setMenu((prev) => (open ? index : prev === index ? null : prev)),
      trigger: (
        <button
          className="top-button"
          data-menu={index}
          onPointerEnter={() => {
            if (menu !== null) setMenu(index)
          }}
        >
          {label}
        </button>
      ),
    }
  }
  useEffect(() => {
    setMenu(null)
    if (expanded) {
      lastFocused.current = document.activeElement as HTMLElement | null
      top.current?.querySelector<HTMLElement>('[data-menu]')?.focus()
    }
  }, [expanded])
  const top = useRef<HTMLElement>(null)
  const view = s?.saved.view
  const { workspaces } = catalog
  const recent = catalog.recency.slice(0, 10).flatMap((id) => workspaces.filter((w) => w.id === id))
  const snapshot = s?.snapshot
  const current = snapshot?.base.branch
  const currentRepo = s && sessionRepository(s).name
  const conflicts = !!snapshot && !!conflictFiles(snapshot).length
  const hasChanges = !!snapshot?.ahead
  const copyBranch = () => {
    if (current) void copy(current, t('分支名', 'Branch'), t)
  }
  const quit = useEventCallback(props.quit)
  const runNative = useEventCallback((command: (toolbar: ToolbarProps) => void) => {
    if (!busy && !props.dialogOpen) command(props)
  })
  const runTray = useEventCallback(async (action: TrayAction) => {
    const workspace = 'id' in action && workspaces.find((w) => w.id === action.id)
    const { kind } = action
    if (kind === 'quit') return quit()
    if (kind === 'cancel') return props.cancelGeneration()
    if (kind === 'commit') {
      if (workspace) runNative((toolbar) => toolbar.trayCommit(workspace, action.request))
      return
    }
    if (kind === 'copy' || kind === 'folder') {
      if (!workspace) return
      try {
        if (kind === 'folder') await api.openLocation(workspace.id, null, workspace.root)
        else {
          await api.copyRepositoryPath(workspace.id)
          if (document.hasFocus()) toast.success(t('已复制仓库路径', 'Repository path copied'))
        }
      } catch (error) {
        await revealWindow()
        toast.error(explain(t, error))
      }
      return
    }
    await revealWindow()
    if (kind === 'show') return
    if (kind === 'settings') return runNative((toolbar) => toolbar.settings())
    if (!workspace) return
    runNative((toolbar) => {
      if (kind === 'locate') toolbar.locate(workspace)
      else if (kind === 'open') {
        if (workspace.id !== toolbar.s?.workspace.id || toolbar.unavailable.includes(workspace.id))
          toolbar.select(workspace.id)
      } else toolbar.openTrayTarget(workspace.id, kind)
    })
  })
  const ready = !busy && !props.dialogOpen
  const [previews, setPreviews] = useState<Record<string, PushReview>>({})
  const trayMenus = useRef<NativeMenu[]>([])
  useEffect(() => {
    const menus = trayMenus.current
    return () => {
      for (const menu of menus) void menu.close()
    }
  }, [])
  useEffect(() => {
    if (!win) return
    let active = true
    const available = recent.slice(0, 5).filter(({ id }) => !props.unavailable.includes(id))
    void Promise.all(
      available.map(async ({ id }) => {
        const preview = await api.trayPushPreview(id).catch(() => null)
        return preview ? [[id, preview] as const] : []
      }),
    ).then((entries) => {
      if (active) setPreviews(Object.fromEntries(entries.flat()))
    })
    return () => {
      active = false
    }
  }, [
    catalog.recency,
    props.unavailable,
    current,
    snapshot?.base.oid,
    snapshot?.upstream,
    snapshot?.ahead,
    JSON.stringify(snapshot?.remotes),
  ])
  useEffect(() => {
    if (!win) return
    let active = true
    async function install() {
      const tray = await TrayIcon.getById('rustgit')
      if (!tray || !active) return
      const menu = trayMenu(t, recent, props, macHost, runTray, previews)
      // Tauri treats inline items with icons as leaf commands. Build the submenus explicitly.
      const items = await Promise.all(
        menu.items.map((item) => ('items' in item ? Submenu.new(item) : item)),
      )
      const next = await NativeMenu.new({ items })
      for (const item of items) if (item instanceof Submenu) void item.close()
      if (!active) return next.close()
      await tray.setMenu(next)
      // AppKit can deliver a click from the open menu after a push preview replaces it.
      // Closing that menu immediately unregisters its Tauri action handlers.
      trayMenus.current.push(next)
      if (trayMenus.current.length > 2) void trayMenus.current.shift()?.close()
    }
    void install().catch((error) => console.error('RustGit tray menu', error))
    return () => {
      active = false
    }
  }, [
    t,
    catalog.recency,
    catalog.unbound,
    catalog.pendingOperations,
    workspaces,
    props.unavailable,
    props.storageError,
    props.trayStatus,
    props.trayPlanId,
    props.canCancelTray,
    previews,
    busy,
    ready,
    s?.workspace.id,
    !!s?.pending,
    s?.saved.commit.hunks,
    current,
    snapshot?.changes.length,
    snapshot?.blocked,
    snapshot?.remotes.length,
    runTray,
  ])
  useEffect(() => {
    if (!win || !macHost || !mac) return
    let active = true
    async function install() {
      const { macMenu } = await import('./macMenu')
      if (!active) return
      const next = await NativeMenu.new(macMenu(t, props, recent, runNative, copyBranch, quit))
      try {
        if (!active) return
        const previous = await next.setAsAppMenu()
        await previous?.close()
      } finally {
        // Tauri retains the installed menu after the webview releases its handle.
        await next.close()
      }
    }
    void install().catch((error) => console.error('macOS menu', error))
    return () => {
      active = false
    }
  }, [
    t,
    catalog,
    busy || props.dialogOpen,
    props.diffOpen,
    props.storageError,
    props.detailsVisible,
    s?.workspace.id,
    !!s?.pending,
    current,
    conflicts,
    snapshot?.remotes.length,
    snapshot?.base.oid,
    snapshot?.blocked,
    !!snapshot?.merge,
    snapshot?.references,
    view?.showLeft,
    view?.showRight,
    view?.rightPanel,
    view?.terminal,
    !!view?.activeFile,
  ])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!macHost && e.ctrlKey && e.key.toLowerCase() === 'q') {
        e.preventDefault()
        quit()
        return
      }
      if (mac || document.querySelector('[role=dialog]')) return
      if (e.key === 'F10') {
        e.preventDefault()
        setExpanded((v) => !v)
      }
      if (!expanded) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setExpanded(false)
        lastFocused.current?.focus()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (e.target instanceof Element && e.target.closest('.branch-picker')) return
        e.preventDefault()
        e.stopPropagation()
        const active = menu ?? Number((document.activeElement as HTMLElement)?.dataset.menu ?? '0')
        const n = (active + (e.key === 'ArrowLeft' ? 3 : 1)) % 4
        top.current?.querySelector<HTMLElement>('[data-menu="' + n + '"]')?.focus()
        if (menu !== null) setMenu(n)
      }
    }
    const outside = (e: MouseEvent) => {
      if (!top.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[role=menu]'))
        setExpanded(false)
    }
    window.addEventListener('keydown', keys, true)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', keys, true)
      window.removeEventListener('pointerdown', outside)
    }
  }, [expanded, menu])
  const run = (fn: () => void) => () => {
    setExpanded(false)
    fn()
  }
  const fileItems = (
    <>
      <Option disabled={busy} icon={FolderPlus} onClick={run(create)}>
        {t('新建仓库…', 'New repository…')}
      </Option>
      <Option disabled={busy} icon={CloudDownload} onClick={run(clone)}>
        {t('从 Git 服务器克隆…', 'Clone repository…')}
      </Option>
      <Option disabled={busy} icon={FolderOpen} onClick={run(open)}>
        {t('打开…', 'Open…')} <kbd>Ctrl+O</kbd>
      </Option>
      {!!recent.length && (
        <>
          <DropdownMenuSeparator />
          <span className="menu-heading">{t('最近的仓库', 'Recent repositories')}</span>
          {recent.map((w) => (
            <Option
              key={w.id}
              icon={History}
              onClick={run(() => select(w.id))}
              chosen={s?.workspace.id === w.id}
            >
              <span className="block max-w-60 truncate" title={w.root}>
                {filename(w.root)}
              </span>
              <span className="block max-w-60 truncate text-xs text-muted-foreground" title={w.root}>
                {w.root}
              </span>
            </Option>
          ))}
        </>
      )}
      <DropdownMenuSeparator />
      <Option icon={Settings} onClick={run(settings)}>
        {t('设置…', 'Settings…')} <kbd>Ctrl+,</kbd>
      </Option>
      <Option icon={LogOut} onClick={run(quit)}>
        {t('退出', 'Exit')} <kbd>Ctrl+Q</kbd>
      </Option>
    </>
  )
  const branchItems = (
    <>
      {s && props.groups.length > 1 && (
        <span className="menu-heading truncate" title={s.workspace.root}>
          {t('当前仓库', 'Current repository')} · {currentRepo}
        </span>
      )}
      <Option disabled={!s || busy} icon={GitBranchPlus} onClick={run(() => branch())}>
        {t('新建分支…', 'New branch…')}
      </Option>
      <Option
        icon={GitCompare}
        disabled={!snapshot?.base.oid || busy}
        onClick={run(() => props.integrate({ kind: 'compare' }))}
      >
        {t('比较分支…', 'Compare branches…')}
      </Option>
      <Option
        icon={GitCompare}
        disabled={!s || busy}
        onClick={run(() =>
          props.integrate({ kind: 'compareFiles', left: view?.activeFile ?? undefined }),
        )}
      >
        {t('比较文件和文本…', 'Compare files and text…')}
      </Option>
      {snapshot?.merge || conflicts ? (
        <Option
          icon={GitMerge}
          disabled={busy || !!s?.pending}
          onClick={run(() => props.integrate({ kind: 'conflicts' }))}
        >
          {conflicts
            ? t('解决冲突…', 'Resolve conflicts…')
            : t('继续或中止合并…', 'Continue or abort merge…')}
        </Option>
      ) : (
        <Option
          icon={GitMerge}
          disabled={
            busy ||
            !!s?.pending ||
            !!props.storageError ||
            !!snapshot?.blocked ||
            !snapshot?.base.oid ||
            !mergeSources(snapshot).length
          }
          onClick={run(() => props.integrate({ kind: 'merge' }))}
        >
          {t('合并分支…', 'Merge branches…')}
        </Option>
      )}
      {current && (
        <Option icon={Copy} onClick={run(copyBranch)}>
          {t('复制分支名', 'Copy branch name')}
        </Option>
      )}
      {s &&
        (props.groups.length > 1 ||
          s.snapshot.references.some(({ name }) => !name.startsWith('refs/tags/'))) && (
          <>
            <DropdownMenuSeparator />
            <BranchPicker
              s={s}
              repositories={props.groups.length > 1 ? props.groups : undefined}
              busy={busy}
              autoFocus={!expanded}
              integrate={(dialog, repo) => {
                setExpanded(false)
                props.integrate(dialog, repo)
              }}
              onBranch={(name, repo) => {
                setExpanded(false)
                branch(name, repo)
              }}
            />
          </>
        )}
    </>
  )
  const repo = t('打开仓库', 'Open repository')
  const searchLabel = t('随处搜索', 'Search Everywhere')
  const searchShortcut = t('连按两次 Shift', 'Double Shift')
  const pushLabel = t('推送', 'Push')
  const fetchLabel = t('抓取', 'Fetch')
  const pullLabel = t('拉取', 'Pull')
  const syncIssue = snapshot && syncBlock(snapshot)
  const syncDisabled = !s || busy || !!s.pending || !!syncIssue
  const syncHint = syncIssue ? explain(t, syncIssue) : undefined
  return (
    <header className="topbar" data-platform={mac ? 'macos' : 'windows'} data-tauri-drag-region ref={top}>
      {mac ? (
        <WindowControls />
      ) : (
        <Tool
          icon={Hamburger}
          label={t('主菜单', 'Main menu') + ' (F10)'}
          caption={t('菜单', 'Menu')}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        />
      )}
      {expanded ? (
        <nav className="project-tools main-menu" data-tauri-drag-region>
          <Menu align="start" {...menuProps(0, t('文件', 'File'))}>
            {fileItems}
          </Menu>
          <Menu align="start" {...menuProps(1, t('视图', 'View'))}>
            <Option icon={Search} disabled={!ready} onClick={run(searchEverywhere)}>
              {searchLabel} <kbd>{searchShortcut}</kbd>
            </Option>
            <DropdownMenuSeparator />
            <Option icon={History} disabled={!s} onClick={run(goLog)}>
              {t('打开日志', 'Show log')}
            </Option>
            <Option icon={Search} disabled={!s} onClick={run(focusLog)}>
              {t('搜索日志', 'Search log')} <kbd>Ctrl+F</kbd>
            </Option>
            <Option
              icon={PanelLeft}
              chosen={view?.showLeft}
              disabled={!s}
              onClick={run(() => toggle('left'))}
            >
              {t('分支与项目侧栏', 'Sidebar')}
            </Option>
            <Option
              icon={PanelRight}
              chosen={view?.showRight && view.rightPanel === 'commit'}
              disabled={!s}
              onClick={run(() => toggle('commit'))}
            >
              {t('提交面板', 'Commit panel')}
            </Option>
            <Option
              icon={BookMarked}
              chosen={view?.showRight && view.rightPanel === 'repository'}
              disabled={!s}
              onClick={run(() => toggle('repository'))}
            >
              {t('仓库信息', 'Repository info')}
            </Option>
            <Option
              icon={Bell}
              chosen={view?.showRight && view.rightPanel === 'notifications'}
              disabled={!s}
              onClick={run(() => toggle('notifications'))}
            >
              {t('通知', 'Notifications')}
            </Option>
            <Option
              icon={SquareTerminal}
              chosen={!!view && view.terminal !== 'hidden'}
              disabled={!s}
              onClick={run(() => toggle('terminal'))}
            >
              {t('终端', 'Terminal')}
            </Option>
            <Option icon={PanelBottom} disabled={!s} chosen={props.detailsVisible} onClick={run(details)}>
              {t('提交详情', 'Commit details')}
            </Option>
            <Option icon={Rows3} disabled={busy} chosen={catalog.settings.compact} onClick={run(compact)}>
              {t('紧凑模式', 'Compact mode')}
            </Option>
            <Option icon={PanelsTopLeft} disabled={!s} onClick={run(resetLayout)}>
              {t('恢复默认布局', 'Reset layout')}
            </Option>
          </Menu>
          <Menu align="start" {...menuProps(2, 'Git')}>
            <Option icon={GitCommitHorizontal} disabled={!s || busy} onClick={run(focusCommit)}>
              {t('定位提交区', 'Focus Commit panel')} <kbd>Ctrl+K</kbd>
            </Option>
            <Option icon={RefreshCw} disabled={!s || busy} onClick={run(refresh)}>
              {t('刷新仓库', 'Refresh repository')}
            </Option>
            <Option icon={Download} disabled={syncDisabled} onClick={run(() => sync('fetch'))}>
              {fetchLabel}…
            </Option>
            <Option icon={ArrowDown} disabled={syncDisabled} onClick={run(() => sync('pull'))}>
              {pullLabel}…
            </Option>
            <Option icon={ArrowUp} disabled={syncDisabled} onClick={run(push)}>
              {pushLabel}…
            </Option>
            <DropdownMenuSeparator />
            {branchItems}
          </Menu>
          <Menu align="start" {...menuProps(3, t('帮助', 'Help'))}>
            <Option icon={BookOpen} onClick={run(() => help('guide'))}>
              {t('快速上手', 'Quick start')}
            </Option>
            <Option icon={Keyboard} onClick={run(() => help('keys'))}>
              {t('键盘快捷键', 'Keyboard shortcuts')}
            </Option>
            <Option icon={Info} onClick={run(() => help('about'))}>
              {t('关于 RustGit', 'About RustGit')}
            </Option>
          </Menu>
        </nav>
      ) : (
        <div className="project-tools" data-tauri-drag-region>
          <Menu
            align="start"
            trigger={
              <button className="top-button repo-switch" title={s?.workspace.root ?? repo}>
                {mac && s ? <RepoIcon name={filename(s.workspace.root)} /> : <FolderOpen size={17} />}
                {s ? (
                  <span className="truncate">{currentRepo}</span>
                ) : (
                  <span className="icon-label">{t('仓库', 'Repositories')}</span>
                )}
                <ChevronDown size={13} />
              </button>
            }
          >
            {!!workspaces.length && (
              <>
                <RepositoryList {...props} />
                <DropdownMenuSeparator />
              </>
            )}
            {s && (
              <>
                <Option icon={RefreshCw} disabled={busy} onClick={run(refresh)}>
                  {t('刷新仓库', 'Refresh repository')}
                </Option>
                <Option
                  icon={Copy}
                  onClick={run(() => void copy(s.workspace.root, t('仓库路径', 'Path'), t))}
                >
                  {t('复制仓库路径', 'Copy repository path')}
                </Option>
              </>
            )}
            <Option disabled={busy} icon={FolderOpen} onClick={run(open)}>
              {t('打开…', 'Open…')}
            </Option>
            <Option disabled={busy} icon={FolderPlus} onClick={run(create)}>
              {t('新建仓库…', 'New repository…')}
            </Option>
            <Option disabled={busy} icon={CloudDownload} onClick={run(clone)}>
              {t('从 Git 服务器克隆…', 'Clone repository…')}
            </Option>
          </Menu>
          {s && (
            <>
              <Menu
                align="start"
                trigger={
                  <button className="top-button branch-switch" title={current ?? 'HEAD'}>
                    <GitBranch size={16} />
                    <span className="truncate">{current ?? 'HEAD'}</span>
                    <ChevronDown size={13} />
                  </button>
                }
              >
                {branchItems}
              </Menu>
              <div className="separator after-branch" />
              <div className="git-actions flex">
                <button
                  className="top-button"
                  aria-label={t('刷新', 'Refresh')}
                  title={t('刷新仓库 (F5)', 'Refresh repository (F5)')}
                  disabled={busy}
                  onClick={refresh}
                >
                  <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
                  <span className="icon-label">{t('刷新', 'Refresh')}</span>
                </button>
                <button
                  className="top-button"
                  aria-label={fetchLabel}
                  title={syncHint ?? fetchLabel}
                  disabled={syncDisabled}
                  onClick={() => sync('fetch')}
                >
                  <Download size={16} />
                  <span className="icon-label">{fetchLabel}</span>
                </button>
                <button
                  className="top-button pull"
                  aria-label={pullLabel}
                  title={syncHint ?? pullLabel}
                  disabled={syncDisabled}
                  onClick={() => sync('pull')}
                >
                  <ArrowDown size={17} />
                  <span className="icon-label">{pullLabel}</span>
                  {!!snapshot?.behind && <b className="push-count">{snapshot.behind}</b>}
                </button>
                <button
                  className="top-button push"
                  aria-label={pushLabel}
                  title={
                    syncHint ??
                    (props.groups.length > 1
                      ? pushLabel + ' · ' + currentRepo + ' / ' + (current ?? 'HEAD')
                      : pushLabel)
                  }
                  onClick={push}
                  disabled={syncDisabled}
                >
                  <ArrowUp size={17} />
                  <span className="icon-label">{pushLabel}</span>
                  {hasChanges && <b className="push-count">{snapshot?.ahead}</b>}
                </button>
              </div>
            </>
          )}
          <div className="min-w-1 flex-1 self-stretch" data-tauri-drag-region />
          <div className="window-actions flex items-center gap-1">
            {view && !stripes && (
              <>
                <button
                  className="top-button terminal-toggle"
                  aria-label={t('终端', 'Terminal')}
                  title={t('终端', 'Terminal') + (mac ? ' (⌥F12)' : ' (Alt+F12)')}
                  aria-pressed={view.terminal !== 'hidden'}
                  onClick={() => toggle('terminal')}
                >
                  <SquareTerminal size={17} />
                  <span className="icon-label">{t('终端', 'Terminal')}</span>
                </button>
                <div className="separator terminal-separator" />
              </>
            )}
            <Tool
              icon={Search}
              label={searchLabel + ' (' + searchShortcut + ')'}
              aria-label={searchLabel}
              caption={t('搜索', 'Search')}
              className={view ? 'top-search' : undefined}
              disabled={!ready}
              onClick={searchEverywhere}
            />
            {view && !stripes && (
              <>
                <Tool
                  data-panel="left"
                  icon={PanelLeft}
                  label={t('分支与项目侧栏', 'Branches and project sidebar')}
                  caption={t('侧栏', 'Sidebar')}
                  aria-pressed={view.showLeft}
                  onClick={() => toggle('left')}
                />
                <Tool
                  data-panel="commit"
                  icon={PanelRight}
                  label={t('提交面板', 'Commit panel')}
                  caption={t('提交', 'Commit')}
                  aria-pressed={view.showRight && view.rightPanel === 'commit'}
                  onClick={() => toggle('commit')}
                />
                <Tool
                  data-panel="repository"
                  icon={BookMarked}
                  label={t('仓库信息', 'Repository info')}
                  caption={t('仓库', 'Repo')}
                  aria-pressed={view.showRight && view.rightPanel === 'repository'}
                  onClick={() => toggle('repository')}
                />
              </>
            )}
            <Tool
              icon={Settings}
              label={t('设置', 'Settings') + ' (' + modifier + ',)'}
              caption={t('设置', 'Settings')}
              onClick={settings}
            />
          </div>
        </div>
      )}
      {!mac && <WindowControls />}
    </header>
  )
}
