import { getText, readLanguagePreference, saveLanguagePreference } from './locale'
import { browserLocale, TextContext, useInterfaceText } from './localeContext'
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  FolderOpen,
  GitBranch,
  GitBranchPlus,
  PanelLeft,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SquareTerminal,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { toast, Toaster } from 'sonner'
import { MainMenu } from './MainMenu'
import { LanguageMenu } from './LanguageMenu'
import { RepositoryDialog, type RepositoryAction } from './RepositoryDialog'
import { isValidBranchName } from './repositoryActions'
import { defaultPreferences, type SettingsValue, type Theme } from './settings'
import { useAppearance } from './useAppearance'
import { detectPlatform } from './platform'
import { WindowControls, WindowPlaceholder, type HiddenWindow } from './WindowControls'
import { HelpContent, type HelpTopic } from './HelpContent'
import { copy, Menu, Option, Tool } from './ui'
import { CommitPanel } from './CommitPanel'
import { executePlan } from './commitPlan'
import { resolveProfile } from './aiSettings'
import { LogView } from './LogView'
import { FileTabs, useEditor } from './FileTabs'
import { Terminal } from './Terminal'
import {
  terminalModeFor,
  updateTerminalPanel,
  type TerminalAction,
  type TerminalPanels,
} from './terminalPanel'
import { Sidebar } from './Sidebar'
import { DiffView } from './DiffView'
import {
  createCommit,
  headOf,
  historyFrom,
  initialRepos,
  recentPaths,
  type Change,
  type Repo,
} from './model'

const FileViewer = lazy(() => import('./FileViewer').then(({ FileViewer }) => ({ default: FileViewer })))
const SettingsDialog = lazy(() =>
  import('./SettingsDialog').then(({ SettingsDialog }) => ({ default: SettingsDialog })),
)

type Modal =
  | 'branch'
  | 'settings'
  | 'ai-settings'
  | 'push'
  | 'commit-push'
  | 'batch-push'
  | 'diff'
  | RepositoryAction
  | HelpTopic
  | HiddenWindow
  | null
const platform = detectPlatform(window.location.search, navigator)
const mac = platform === 'macos'
const time = () => new Date().toLocaleTimeString('en-GB', { hour12: false })
const viewportWidth = () => window.innerWidth

export function App() {
  const [repos, setRepos] = useState(initialRepos)
  const [recent, setRecent] = useState(() => repos.map((r) => r.path))
  const [preferences, setPreferences] = useState(() => ({
    ...defaultPreferences,
    uiLanguage: readLanguagePreference(),
  }))
  const t = useInterfaceText(preferences.uiLanguage)
  const actionNames = { fetch: t('抓取', 'Fetch'), pull: t('拉取', 'Pull'), push: t('推送', 'Push') }
  const [previewTheme, setPreviewTheme] = useState<Theme>()
  useAppearance({ ...preferences, theme: previewTheme ?? preferences.theme })
  const codeSize = preferences.codeSize || preferences.fontSize
  const minRowHeight = Math.ceil(preferences.fontSize * preferences.lineHeight) + 3
  const reserve = 96 + 2 * Math.max(30, minRowHeight)
  const [active, setActive] = useState(repos[0].path)
  const repo = repos.find((r) => r.path === active)!
  const [filter, setFilter] = useState('')
  const [version, reload] = useState(0)
  const [compact, setCompact] = useState(false)
  const [details, setDetails] = useState(true)
  const [menuExpanded, setMenuExpanded] = useState(false)
  const [width, setWidth] = useState(viewportWidth)
  const [left, setLeft] = useState(true)
  const [right, setRight] = useState(true)
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null)
  const [sizes, setSizes] = useState<{ left?: number; right?: number }>({})
  const [dialog, setDialog] = useState<Modal>(null)
  const [diff, setDiff] = useState<Change & { revision?: string }>()
  const [value, setValue] = useState('')
  const [base, setBase] = useState('')
  const [syncing, setSyncing] = useState('')
  const [fetched, setFetched] = useState<Record<string, string>>({})
  const editor = useEditor(repo)
  const [terminalPanels, setTerminalPanels] = useState<TerminalPanels>({})
  const terminalMode = terminalModeFor(terminalPanels, repo.path)
  const terminalVisible = terminalMode !== 'hidden'
  const maximized = terminalMode === 'maximized'
  const [sessionKey, resetSessions] = useState(0)
  function changeTerminal(action: TerminalAction) {
    setTerminalPanels((panels) => updateTerminalPanel(panels, repo.path, action))
  }
  function toggleTerminal() {
    setDrawer(null)
    changeTerminal('toggle')
  }
  function openFile(path: string) {
    setDrawer(null)
    changeTerminal('restore')
    editor.open(path)
  }
  const [notifications, setNotifications] = useState<{ zh: string; en: string; repo: string }[]>([])
  const [branchError, setBranchError] = useState<[string, string]>()
  const ahead = repo.outgoing[repo.branch] ?? 0
  const stacked = width >= 600 && width < 970
  const [stackedDetails, setStackedDetails] = useState(false)
  const leftFloat = width < 600
  const rightFloat = width < 600
  const showLeft = leftFloat ? drawer === 'left' : left
  const showRight = rightFloat ? drawer === 'right' : right
  const toggleLeft = () => (leftFloat ? setDrawer(showLeft ? null : 'left') : setLeft(!left))
  const toggleRight = () => (rightFloat ? setDrawer(showRight ? null : 'right') : setRight(!right))

  function update(patch: Partial<Repo>) {
    setRepos((rs) => rs.map((r) => (r.path === repo.path ? { ...r, ...patch } : r)))
  }
  function note(zh: string, en: string) {
    setNotifications((old) => [{ zh, en, repo: repo.name }, ...old].slice(0, 8))
    toast.success(<TextContext.Consumer>{(text) => text(zh, en)}</TextContext.Consumer>)
  }
  function resetView() {
    setFilter('')
    setDrawer(null)
    reload((n) => n + 1)
  }
  function select(r: Repo) {
    if (r.path !== repo.path && !resolveProfile(preferences, repo.path).profile.rememberMode) {
      update({ commitMode: undefined })
    }
    setActive(r.path)
    setRecent((paths) => recentPaths(paths, r.path))
    resetView()
  }
  function chooseRepository(r: Repo) {
    if (!repos.some((item) => item.path === r.path)) setRepos((rs) => [r, ...rs])
    select(r)
    setDialog(null)
  }
  function resetData() {
    const next = initialRepos()
    setRepos(next)
    setActive(next[0].path)
    setRecent(next.map((r) => r.path))
    resetView()
    editor.reset()
    resetSessions((s) => s + 1)
    setTerminalPanels({})
    setNotifications([])
    setFetched({})
    setDialog(null)
  }
  function sync(action: 'fetch' | 'pull' | 'push') {
    if (syncing) return
    setSyncing(action)
    setDialog(null)
    window.setTimeout(() => {
      if (action === 'push') {
        update({
          remotes: { ...repo.remotes, [repo.branch]: headOf(repo).hash },
          outgoing: { ...repo.outgoing, [repo.branch]: 0 },
        })
        if (ahead) note('已推送到 origin/' + repo.branch, 'Pushed to origin/' + repo.branch)
        else note('已是最新状态', 'Everything up to date')
      } else {
        setFetched((old) => ({ ...old, [repo.path]: time().slice(0, 5) }))
        if (action === 'fetch')
          note('已从 origin 抓取，没有新变更', 'Fetched origin · No incoming changes')
        else note('已是最新状态', 'Already up to date')
      }
      setSyncing('')
    }, 480)
  }
  function refresh() {
    note('已刷新 ' + repo.name, 'Refreshed ' + repo.name)
  }
  function open(type: Modal, hash?: string) {
    setMenuExpanded(false)
    if (type === 'branch') {
      setValue('')
      setBase(hash || headOf(repo).hash)
      setBranchError(undefined)
    }
    setDialog(type)
  }
  function openDiff(file: Change, revision?: string) {
    setDiff({ ...file, revision })
    open('diff')
  }
  function checkout(name: string) {
    const remote = name.startsWith('origin/')
    const branch = remote ? name.slice(7) : name
    if (branch !== repo.branch) {
      const heads = { ...repo.heads, [branch]: repo.heads[branch] ?? repo.remotes[branch] }
      update({ branch, heads, amend: false, message: repo.amend ? repo.draft : repo.message })
      note('已切换到 ' + branch, 'Checked out ' + branch)
    }
    resetView()
  }
  function newBranch(name: string, baseHash: string) {
    update({
      heads: { ...repo.heads, [name]: baseHash },
      branch: name,
      amend: false,
      message: repo.amend ? repo.draft : repo.message,
    })
    note('已创建并切换到 ' + name, 'Created and checked out ' + name)
    resetView()
  }
  function createBranch() {
    const name = value.trim()
    if (!isValidBranchName(name))
      return setBranchError(['请输入有效的分支名。', 'Enter a valid branch name.'])
    if (name in repo.heads || name in repo.tags)
      return setBranchError([
        '已存在同名的本地分支或标签。',
        'A local branch or tag with this name already exists.',
      ])
    newBranch(name, base)
    setDialog(null)
  }
  function commit(push: boolean, batch = false) {
    if (syncing === 'push') {
      toast(t('请等待当前推送完成。', 'Wait for the current push to finish.'))
      return
    }
    if (batch && !repo.plan) return
    const result =
      batch && repo.plan ? executePlan(repo, repo.plan, push, undefined, t.locale) : undefined
    if (result?.error) {
      update(result.repo)
      setDialog(null)
      toast.error(result.error)
      return
    }
    const next = result?.repo ?? createCommit(repo, push)
    if (!resolveProfile(preferences, repo.path).profile.rememberMode) next.commitMode = undefined
    update(next)
    editor.open('')
    changeTerminal('restore')
    const hash = next.history[0].hash
    const zh = result
      ? '已创建 ' + result.completed + ' 条提交记录'
      : (repo.amend ? '已修改提交 ' : '已提交 ') + hash
    const en = result
      ? 'Created ' + result.completed + (result.completed === 1 ? ' commit' : ' commits')
      : (repo.amend ? 'Amended ' : 'Committed ') + hash
    note(
      zh + (push ? '，已推送到 origin/' + repo.branch : ''),
      en + (push ? ' and pushed to origin/' + repo.branch : ''),
    )
    setDialog(null)
    resetView()
  }
  function showLog() {
    setDrawer(null)
    changeTerminal('restore')
    editor.open('')
  }
  function search() {
    showLog()
    requestAnimationFrame(() => document.getElementById('log-input')?.focus())
  }
  function focusCommit() {
    if (rightFloat) setDrawer('right')
    else setRight(true)
    requestAnimationFrame(() => document.getElementById('message')?.focus())
  }
  const showDetails = !terminalVisible && (stacked ? stackedDetails : details)
  function changeDetails(visible: boolean) {
    if (visible) {
      showLog()
      changeTerminal('hide')
    }
    if (stacked) setStackedDetails(visible)
    else setDetails(visible)
  }
  function toggleDetails() {
    changeDetails(!!editor.active || !showDetails)
  }
  function restoreLayout() {
    setDrawer(null)
    setLeft(true)
    setRight(true)
    setStackedDetails(false)
    setDetails(true)
    setSizes({})
    setTerminalPanels({})
    setCompact(false)
  }
  function applyPreferences(options: typeof preferences) {
    if (options.uiLanguage !== preferences.uiLanguage && !saveLanguagePreference(options.uiLanguage)) {
      const nextText = getText(browserLocale(options.uiLanguage))
      toast.warning(
        nextText(
          '已切换界面语言，但浏览器无法保存本次选择。下次打开时可能需要重新设置。',
          'Language changed, but the browser could not save your choice. You may need to select it again next time.',
        ),
      )
    }
    setPreferences(options)
  }
  function applySettings(next: SettingsValue, resetLayout: boolean) {
    const { compact, left, right, details, ...options } = next
    setRepos((rs) =>
      rs.map((r) => {
        const before = resolveProfile(preferences, r.path).profile
        const after = resolveProfile(options, r.path).profile
        if (before.defaultMode === after.defaultMode && (r.path === repo.path || after.rememberMode))
          return r
        return { ...r, commitMode: undefined }
      }),
    )
    applyPreferences(options)
    if (resetLayout) restoreLayout()
    setCompact(compact)
    if (leftFloat) setDrawer(left ? 'left' : right ? 'right' : null)
    else {
      setLeft(left)
      setRight(right)
    }
    if (details !== showDetails || resetLayout) {
      if (details) changeTerminal('hide')
      if (stacked) setStackedDetails(details)
      else setDetails(details)
    }
  }
  useEffect(() => {
    document.title = repo.name + ' — RustGit'
  }, [repo.name])
  useEffect(() => {
    const resize = () => {
      const width = viewportWidth()
      setWidth(width)
      if (width >= 600) setDrawer(null)
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || e.isComposing || document.querySelector('[role="dialog"]')) return
      const inDrawer =
        drawer &&
        e.key === 'Escape' &&
        e.target instanceof Element &&
        e.target.closest('.sidebar, .commit-panel')
      if (e.defaultPrevented && !inDrawer) return
      if ((e.altKey && e.key === 'F12') || ((e.ctrlKey || e.metaKey) && e.code === 'Backquote')) {
        e.preventDefault()
        toggleTerminal()
        return
      }
      if (e.key === 'Escape') setDrawer(null)
      if (!e.ctrlKey && !e.metaKey) return
      if (!e.shiftKey && !e.altKey && (e.key === ',' || e.key.toLowerCase() === 'o')) {
        e.preventDefault()
        open(e.key === ',' ? 'settings' : 'open-repo')
        return
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault()
        search()
      }
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault()
        focusCommit()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const previousDrawer = useRef<typeof drawer>(null)
  useLayoutEffect(() => {
    const previous = previousDrawer.current
    previousDrawer.current = drawer
    if (drawer) {
      document
        .querySelector<HTMLElement>(drawer === 'left' ? '.sidebar' : '.commit-panel')
        ?.focus({ preventScroll: true })
    } else if (previous && width < 600) {
      document
        .querySelector<HTMLElement>('[data-panel="' + previous + '"]')
        ?.focus({ preventScroll: true })
    }
  }, [drawer])

  function resizePanel(e: PointerEvent, side: 'left' | 'right') {
    if (e.button !== 0) return
    e.preventDefault()
    const divider = e.currentTarget
    const start = e.clientX
    const initial = actualSize(side)
    divider.setPointerCapture(e.pointerId)
    const move = (ev: Event) => {
      const x = (ev as globalThis.PointerEvent).clientX
      resize(side, initial + (side === 'left' ? x - start : start - x))
    }
    divider.addEventListener('pointermove', move)
    divider.addEventListener(
      'lostpointercapture',
      () => divider.removeEventListener('pointermove', move),
      { once: true },
    )
  }
  type Side = 'left' | 'right'
  const minimum = (side: Side) => (side === 'left' ? 205 : 255)
  const maximum = (side: Side) => Math.round(width * (side === 'left' ? 0.26 : 0.32))
  const clamp = (side: Side, n: number) => Math.max(minimum(side), Math.min(maximum(side), Math.round(n)))
  function actualSize(side: Side) {
    const fallback =
      side === 'left'
        ? Math.max(208, Math.min(width * 0.185, 305))
        : Math.max(262, Math.min(width * 0.227, 384))
    return clamp(side, sizes[side] ?? fallback)
  }
  function resize(side: Side, value?: number) {
    setSizes((s) => ({ ...s, [side]: value === undefined ? undefined : clamp(side, value) }))
  }
  const splitter = (side: Side) => (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={
        side === 'left'
          ? t('调整仓库侧栏宽度', 'Resize repository sidebar')
          : t('调整提交面板宽度', 'Resize commit panel')
      }
      aria-valuenow={actualSize(side)}
      aria-valuemin={minimum(side)}
      aria-valuemax={maximum(side)}
      className="splitter"
      title={t(
        '拖动或按左右键调整宽度，双击或按回车复位',
        'Drag or use Left/Right to resize. Double-click or press Enter to reset.',
      )}
      onDoubleClick={() => resize(side)}
      onPointerDown={(e) => resizePanel(e, side)}
      onKeyDown={(e) => {
        const step = (side === 'left' ? 1 : -1) * (e.shiftKey ? 48 : 16)
        switch (e.key) {
          case 'ArrowLeft':
            resize(side, actualSize(side) - step)
            break
          case 'ArrowRight':
            resize(side, actualSize(side) + step)
            break
          case 'Home':
            resize(side, minimum(side))
            break
          case 'End':
            resize(side, maximum(side))
            break
          case 'Enter':
            resize(side)
            break
          default:
            return
        }
        e.preventDefault()
      }}
    />
  )
  const leftSize = stacked ? 'clamp(170px,27vw,220px)' : actualSize('left') + 'px'
  const rightSize = actualSize('right') + 'px'
  const push = dialog === 'push' || dialog === 'commit-push' || dialog === 'batch-push'
  const controls = <WindowControls platform={platform} onHide={setDialog} />

  return (
    <TextContext.Provider value={t}>
      <div className={'app ' + (compact ? 'compact' : '')}>
        <header className="topbar" data-platform={platform}>
          {mac ? (
            controls
          ) : (
            <MainMenu
              expanded={menuExpanded}
              setExpanded={setMenuExpanded}
              repo={repo}
              recent={recent.map((path) => repos.find((r) => r.path === path)!)}
              onSelect={select}
              onOpen={open}
              onCheckout={checkout}
              onCommit={focusCommit}
              onSync={sync}
              syncing={!!syncing}
              onLog={showLog}
              onSearch={search}
              views={[
                { label: t('仓库侧栏', 'Repository Sidebar'), checked: showLeft, toggle: toggleLeft },
                { label: t('提交面板', 'Commit Panel'), checked: showRight, toggle: toggleRight },
                {
                  label: t('提交详情', 'Commit Details'),
                  checked: !editor.active && showDetails,
                  toggle: toggleDetails,
                },
                {
                  label: t('终端', 'Terminal'),
                  checked: terminalVisible,
                  toggle: toggleTerminal,
                  shortcut: 'Alt+F12',
                },
                {
                  label: t('紧凑模式', 'Compact Mode'),
                  checked: compact,
                  toggle: () => setCompact(!compact),
                },
              ]}
              onRestore={restoreLayout}
            />
          )}
          {!menuExpanded && (
            <div className="project-tools" role="group" aria-label={t('项目工具', 'Project tools')}>
              {!mac && <span className="separator" />}
              <Menu
                align="start"
                trigger={
                  <button
                    className="top-button repo-switch"
                    aria-label={t('切换仓库', 'Switch repository')}
                  >
                    <FolderOpen size={17} />
                    <span className="truncate">{repo.name}</span>
                    <ChevronDown size={13} />
                  </button>
                }
              >
                {repos.map((r) => (
                  <Option key={r.path} chosen={r.path === active} onClick={() => select(r)}>
                    {r.name}
                  </Option>
                ))}
                <DropdownMenuSeparator />
                <Option icon={FolderOpen} onClick={() => open('open-repo')}>
                  {t('打开…', 'Open…')}
                </Option>
                <Option icon={Plus} onClick={() => open('new-repo')}>
                  {t('新建仓库…', 'New Repository…')}
                </Option>
                <Option icon={ArrowDownLeft} onClick={() => open('clone')}>
                  {t('从 Git 服务器克隆…', 'Clone from Git Server…')}
                </Option>
                <DropdownMenuSeparator />
                <Option icon={RefreshCw} onClick={refresh}>
                  {t('刷新仓库', 'Refresh Repository')}
                </Option>
                <Option icon={Copy} onClick={() => copy(repo.path, t('仓库路径', 'Repository path'), t)}>
                  {t('复制仓库路径', 'Copy Repository Path')}
                </Option>
              </Menu>
              <Menu
                align="start"
                trigger={
                  <button
                    className="top-button branch-switch"
                    aria-label={t('切换分支', 'Switch branch')}
                  >
                    <GitBranch size={16} />
                    <span className="truncate">{repo.branch}</span>
                    <ChevronDown size={13} />
                  </button>
                }
              >
                <Option icon={GitBranchPlus} onClick={() => open('branch')}>
                  {t('新建分支…', 'New Branch…')}
                </Option>
                <DropdownMenuSeparator />
                <span className="menu-heading">{t('切换分支', 'Switch Branch')}</span>
                {Object.keys(repo.heads).map((branch) => (
                  <Option
                    key={branch}
                    icon={GitBranch}
                    chosen={branch === repo.branch}
                    onClick={() => checkout(branch)}
                  >
                    {branch}
                  </Option>
                ))}
              </Menu>
              <span className="separator after-branch" />
              <div className="git-actions flex items-center">
                {(['fetch', 'pull', 'push'] as const).map((action) => {
                  const Icon =
                    syncing === action || action === 'fetch'
                      ? RefreshCw
                      : action === 'pull'
                        ? ArrowDownLeft
                        : ArrowUpRight
                  return (
                    <button
                      key={action}
                      disabled={!!syncing}
                      className={'top-button ' + action}
                      title={actionNames[action]}
                      aria-label={actionNames[action]}
                      onClick={() => (action === 'push' ? open('push') : sync(action))}
                    >
                      <Icon
                        className={syncing === action ? 'animate-spin' : ''}
                        size={action === 'fetch' ? 15 : 18}
                      />
                      <span>
                        {actionNames[action]}
                        {action === 'push' && ahead ? ' (' + ahead + ')' : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="window-actions ml-auto flex items-center gap-1">
                <button
                  type="button"
                  className="top-button terminal-toggle"
                  onClick={toggleTerminal}
                  aria-pressed={terminalVisible}
                  title={t('终端 (Alt+F12)', 'Terminal (Alt+F12)')}
                  aria-label={t('终端', 'Terminal')}
                >
                  <SquareTerminal size={17} />
                  <span>{t('终端', 'Terminal')}</span>
                </button>
                <span className="separator terminal-separator" />
                <Tool
                  className="top-search"
                  label={t('搜索日志 (Ctrl+F)', 'Search log (Ctrl+F)')}
                  icon={Search}
                  onClick={search}
                />
                <LanguageMenu
                  value={preferences.uiLanguage}
                  onChange={(uiLanguage) => applyPreferences({ ...preferences, uiLanguage })}
                />
                <button
                  className="tool"
                  aria-label={t('设置', 'Settings')}
                  title={t('设置', 'Settings') + (mac ? ' (⌘,)' : ' (Ctrl+,)')}
                  onClick={() => open('settings')}
                >
                  <Settings size={17} />
                </button>
                <span className="separator" />
                <Tool
                  label={t('显示或隐藏仓库侧栏', 'Toggle repository sidebar')}
                  onClick={toggleLeft}
                  data-panel="left"
                  icon={PanelLeft}
                  aria-pressed={showLeft}
                />
                <Tool
                  label={t('显示或隐藏提交面板 (Ctrl+K)', 'Toggle commit panel (Ctrl+K)')}
                  onClick={toggleRight}
                  data-panel="right"
                  icon={PanelRight}
                  aria-pressed={showRight}
                />
              </div>
            </div>
          )}
          {!mac && controls}
        </header>
        <div
          className={'workspace ' + (stacked ? 'stacked' : '')}
          style={{
            gridTemplateRows:
              stacked && showRight
                ? 'minmax(0,1fr) clamp(162px,min(38dvh,100% - 254px),315px)'
                : undefined,
            gridTemplateColumns:
              (showLeft && !leftFloat ? leftSize : '0px') +
              ' 0 minmax(0,1fr) 0 ' +
              (showRight && !rightFloat && !stacked ? rightSize : '0px'),
          }}
        >
          {drawer && (
            <button
              aria-label={t('关闭侧栏', 'Close sidebar')}
              className="absolute inset-0 z-10 bg-black/20"
              onClick={() => setDrawer(null)}
            />
          )}
          {showLeft && (
            <Sidebar
              repo={repo}
              repos={repos}
              filter={filter}
              onSelect={select}
              onAdd={() => open('open-repo')}
              onCheckout={checkout}
              onNewBranch={() => open('branch')}
              onFilter={(v) => {
                setFilter(v)
                showLog()
              }}
              onOpen={openFile}
              activeFile={editor.active}
            />
          )}
          {showLeft && !leftFloat && !stacked && splitter('left')}
          <main
            inert={!!drawer}
            style={{ '--history-min': reserve + 'px' } as CSSProperties}
            className={'log flex min-h-0 min-w-0 flex-col ' + (maximized ? 'terminal-maximized' : '')}
          >
            <LogView
              tabs={<FileTabs editor={editor} />}
              visible={!editor.active}
              key={'log-' + version}
              repo={repo}
              filter={filter}
              onFilter={setFilter}
              compact={compact}
              minRowHeight={minRowHeight}
              showHash={preferences.showHash}
              setShowHash={(showHash) => setPreferences({ ...preferences, showHash })}
              showLabels={preferences.showLabels}
              setShowLabels={(showLabels) => setPreferences({ ...preferences, showLabels })}
              showDetails={showDetails}
              setDetails={changeDetails}
              refresh={refresh}
              onBranch={(hash) => open('branch', hash)}
              onDiff={openDiff}
            />
            {editor.active && (
              <Suspense
                fallback={
                  <p className="empty m-auto" role="status">
                    {t('正在读取…', 'Loading…')}
                  </p>
                }
              >
                <FileViewer
                  key={repo.path + '|' + editor.active}
                  repo={repo}
                  path={editor.active}
                  lineNumbers={preferences.lineNumbers}
                  fontSize={codeSize}
                  onDiff={openDiff}
                />
              </Suspense>
            )}
            <Terminal
              key={'shell-' + sessionKey}
              reserve={reserve}
              visible={terminalVisible}
              fontSize={preferences.terminalSize || preferences.fontSize}
              repo={repo}
              onHide={() => changeTerminal('hide')}
              maximized={maximized}
              onMaximize={() => changeTerminal('toggleMaximize')}
              onCheckout={checkout}
              onCreate={(name) => newBranch(name, headOf(repo).hash)}
              onOpen={openFile}
            />
          </main>
          {showRight && !rightFloat && !stacked && splitter('right')}
          {showRight && (
            <CommitPanel
              key={repo.path}
              repo={repo}
              codeSize={codeSize}
              defaultSplit={preferences.defaultSplit}
              ai={preferences}
              onAiSettings={() => open('ai-settings')}
              showPaths={preferences.showPaths}
              onShowPaths={(showPaths) => setPreferences({ ...preferences, showPaths })}
              subjectLimit={preferences.subjectLimit}
              update={update}
              onOpen={openDiff}
              onCommit={(push, batch) =>
                push ? open(batch ? 'batch-push' : 'commit-push') : commit(false, batch)
              }
              onClose={toggleRight}
              refresh={refresh}
            />
          )}
        </div>
        <footer className="status">
          <CircleCheck size={14} className="text-[#348952]" />
          <span>
            {syncing
              ? t('正在同步…', 'Syncing…')
              : ahead
                ? t(ahead + ' 条待推送', ahead + ' outgoing')
                : t('已同步', 'Up to date')}
          </span>
          <span className="separator fetch-time" />
          <span className="fetch-time">
            {fetched[repo.path]
              ? t('上次抓取时间 ' + fetched[repo.path], 'Last fetched at ' + fetched[repo.path])
              : t('上次抓取于 2 分钟前', 'Last fetched 2 min ago')}
          </span>
          <div className="ml-auto flex min-w-0 items-center gap-1.5">
            <span className="truncate status-path">{repo.path}</span>
            <span className="separator" />
            <GitBranch size={13} />
            <span className="truncate">{repo.branch}</span>
            <Menu
              trigger={
                <button aria-label={t('通知', 'Notifications')} className="tool ml-1">
                  <Bell size={14} />
                </button>
              }
            >
              <span className="menu-heading">{t('通知', 'Notifications')}</span>
              {notifications.length ? (
                notifications.map((n, i) => (
                  <p className="px-2 py-1" key={i}>
                    {n[t.locale]} · {n.repo}
                  </p>
                ))
              ) : (
                <p className="p-2 text-muted-foreground">{t('暂无新通知', 'No new notifications')}</p>
              )}
            </Menu>
          </div>
        </footer>
        <Dialog open={dialog !== null} onOpenChange={(v) => !v && setDialog(null)}>
          {(dialog === 'settings' || dialog === 'ai-settings') && (
            <Suspense
              fallback={
                <DialogContent aria-describedby={undefined}>
                  <DialogTitle>{t('设置', 'Settings')}</DialogTitle>
                  <p role="status">{t('正在加载设置…', 'Loading settings…')}</p>
                </DialogContent>
              }
            >
              <SettingsDialog
                repo={repo}
                initialPage={dialog === 'ai-settings' ? 'assistant' : 'appearance'}
                width={width}
                value={{
                  ...preferences,
                  compact,
                  left: showLeft,
                  right: showRight,
                  details: showDetails,
                }}
                onApply={applySettings}
                onPreviewTheme={setPreviewTheme}
                onClose={() => setDialog(null)}
                onResetData={resetData}
                syncing={!!syncing}
              />
            </Suspense>
          )}
          {(dialog === 'new-repo' || dialog === 'clone' || dialog === 'open-repo') && (
            <RepositoryDialog
              action={dialog}
              repos={repos}
              directory={preferences.directory}
              initialBranch={preferences.initialBranch}
              proxy={preferences.proxy}
              onChoose={chooseRepository}
            />
          )}
          {(dialog === 'minimized' || dialog === 'closed') && <WindowPlaceholder state={dialog} />}
          {(dialog === 'guide' || dialog === 'shortcuts' || dialog === 'about') && (
            <HelpContent topic={dialog} />
          )}
          {dialog === 'diff' && diff && (
            <DialogContent
              className="block h-[82dvh] max-h-[640px] w-[92vw] gap-0 overflow-hidden p-0 sm:max-w-[920px]"
              aria-describedby={undefined}
              showCloseButton={false}
            >
              <DialogTitle className="sr-only">
                {t('文件差异 · ' + diff.path, 'Diff for ' + diff.path)}
              </DialogTitle>
              <DiffView
                {...diff}
                defaultSplit={preferences.defaultSplit}
                fontSize={codeSize}
                onClose={() => setDialog(null)}
              />
            </DialogContent>
          )}
          {(dialog === 'branch' || push) && (
            <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] overflow-auto sm:max-w-[480px]">
              <DialogTitle>
                {push ? t('推送提交', 'Push Commits') : t('新建分支', 'New Branch')}
              </DialogTitle>
              <DialogDescription>
                {push
                  ? repo.name + ' · ' + repo.branch + ' → origin/' + repo.branch
                  : t(
                      `在 ${repo.name} 中基于 ${base} 创建并切换到新分支。`,
                      `Create and check out a branch from ${base} in ${repo.name}.`,
                    )}
              </DialogDescription>
              {!push && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    createBranch()
                  }}
                  id="create"
                >
                  <input
                    className="modal-input"
                    autoFocus
                    aria-label={t('分支名', 'Branch name')}
                    placeholder={t('分支名', 'Branch name')}
                    onChange={(e) => {
                      setBranchError(undefined)
                      setValue(e.target.value)
                    }}
                    value={value}
                  />
                  {branchError && (
                    <p role="alert" className="mt-1 text-red-600">
                      {t(...branchError)}
                    </p>
                  )}
                </form>
              )}
              {push && (
                <div className="max-h-60 overflow-auto rounded border bg-muted p-3 break-words">
                  {dialog === 'batch-push' &&
                    repo.plan?.batches.map(
                      (b, i) =>
                        b.enabled && (
                          <div key={b.id} className="mb-2 flex items-baseline gap-2">
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {t(`第 ${i + 1} 批`, `Batch ${i + 1}`)}
                            </span>
                            <span className="min-w-0">{b.message.trim().split('\n')[0]}</span>
                          </div>
                        ),
                    )}
                  {dialog === 'batch-push' && !!ahead && (
                    <p className="mt-3 border-t pt-2 text-xs text-muted-foreground">
                      {t('已有待推送提交', 'Previously queued commits')}
                    </p>
                  )}
                  {dialog === 'commit-push' && (
                    <div className="mb-1 flex items-center gap-2">
                      <Check size={14} />
                      {repo.message.split('\n')[0]}
                    </div>
                  )}
                  {historyFrom(repo.history, headOf(repo).hash)
                    .slice(0, ahead)
                    .map((c) => (
                      <div key={c.hash} className="flex items-center gap-2 py-1">
                        <code>{c.hash}</code>
                        {c.message}
                      </div>
                    ))}
                  {!ahead && dialog === 'push' && <div>{t('已是最新状态', 'Everything up to date')}</div>}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t('仅供预览，不会连接远端。', 'Preview only. No remote will be contacted.')}
                  </p>
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialog(null)}>
                  {t('取消', 'Cancel')}
                </Button>
                {!push ? (
                  <Button type="submit" form="create">
                    {t('创建分支', 'Create Branch')}
                  </Button>
                ) : (
                  <Button
                    onClick={() =>
                      dialog === 'push' ? sync('push') : commit(true, dialog === 'batch-push')
                    }
                  >
                    {dialog === 'push' ? actionNames.push : t('提交并推送', 'Commit and Push')}
                  </Button>
                )}
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
      </div>
      <Toaster
        position="bottom-center"
        duration={2400}
        offset={38}
        containerAriaLabel={t('通知', 'Notifications')}
      />
    </TextContext.Provider>
  )
}
