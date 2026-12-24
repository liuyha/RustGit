import { useText } from './localeContext'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Menubar } from 'radix-ui'
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranchPlus,
  GitCommitHorizontal,
  GitFork,
  History,
  Info,
  Keyboard,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { HelpTopic } from './HelpContent'
import type { Repo } from './model'
import { copy } from './ui'
import './main-menu.css'

type MainMenuProps = {
  expanded: boolean
  setExpanded: (expanded: boolean) => void
  repo: Repo
  recent: Repo[]
  onSelect: (repo: Repo) => void
  onOpen: (
    type: 'new-repo' | 'clone' | 'open-repo' | 'settings' | 'closed' | 'branch' | 'push' | HelpTopic,
  ) => void
  onCheckout: (branch: string) => void
  onCommit: () => void
  onSync: (action: 'fetch' | 'pull') => void
  syncing: boolean
  onLog: () => void
  onSearch: () => void
  views: { label: string; checked: boolean; toggle: () => void; shortcut?: string }[]
  onRestore: () => void
}

function FileSubmenu({
  label,
  icon: Icon,
  children,
}: {
  label: string
  icon: LucideIcon
  children: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  // The parent already re-renders on window resize.
  if (window.innerWidth < 600) {
    return (
      <>
        <Menubar.Item
          aria-expanded={expanded}
          onSelect={(event) => {
            event.preventDefault()
            setExpanded(!expanded)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || (expanded && event.key === 'ArrowLeft')) {
              event.stopPropagation()
              event.preventDefault()
              setExpanded(event.key === 'ArrowRight')
            }
          }}
        >
          <Icon size={16} />
          {label}
          <ChevronDown size={14} className={expanded ? 'ml-auto rotate-180' : 'ml-auto'} />
        </Menubar.Item>
        {expanded && <Menubar.Group className="file-inline-menu">{children}</Menubar.Group>}
      </>
    )
  }

  return (
    <Menubar.Sub>
      <Menubar.SubTrigger
        onPointerLeave={(event) => {
          // A direct jump to a submenu item should not refocus the parent menu.
          if (event.relatedTarget instanceof Node && content.current?.contains(event.relatedTarget))
            event.preventDefault()
        }}
      >
        <Icon size={16} />
        {label}
        <ChevronRight size={14} className="ml-auto" />
      </Menubar.SubTrigger>
      <Menubar.Portal>
        <Menubar.SubContent
          ref={content}
          className="main-dropdown file-submenu"
          sideOffset={2}
          alignOffset={-5}
          collisionPadding={6}
          loop
        >
          {children}
        </Menubar.SubContent>
      </Menubar.Portal>
    </Menubar.Sub>
  )
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menubar.Menu value={label}>
      <Menubar.Trigger className="top-button">{label}</Menubar.Trigger>
      <Menubar.Content className="main-dropdown" sideOffset={5} collisionPadding={6} loop>
        {children}
      </Menubar.Content>
    </Menubar.Menu>
  )
}

function Command({
  icon: Icon,
  label,
  hint,
  disabled,
  onSelect,
}: {
  icon: LucideIcon
  label: string
  hint?: string
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <Menubar.Item disabled={disabled} onSelect={onSelect}>
      <Icon size={16} />
      {label}
      {hint && <span className="menu-hint">{hint}</span>}
    </Menubar.Item>
  )
}

export function MainMenu({
  expanded,
  setExpanded,
  repo,
  recent,
  onSelect,
  onOpen,
  onCheckout,
  onCommit,
  onSync,
  syncing,
  onLog,
  onSearch,
  views,
  onRestore,
}: MainMenuProps) {
  const t = useText()
  const bar = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const ahead = repo.outgoing[repo.branch] ?? 0

  useEffect(() => {
    function key(event: KeyboardEvent) {
      const f10 =
        event.key === 'F10' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey
      if (!f10 && !(expanded && event.key === 'Escape')) return
      if (event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"]')) return
      if (!expanded && document.querySelector('[role="menu"]')) return
      event.preventDefault()
      if (event.repeat) return
      setExpanded(!expanded)
      if (expanded) button.current?.focus()
    }
    function outside(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest('.file-submenu')) return
      if (!bar.current?.contains(event.target as Node)) setExpanded(false)
    }
    window.addEventListener('keydown', key, true)
    if (expanded) {
      bar.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
      window.addEventListener('click', outside, true)
    }
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('click', outside, true)
    }
  }, [expanded, setExpanded])

  return (
    <div className="main-menu" ref={bar}>
      <button
        type="button"
        className="top-button menu-toggle"
        ref={button}
        aria-label={t('主菜单', 'Main menu')}
        title={
          expanded
            ? t('收起主菜单 (Esc)', 'Hide main menu (Esc)')
            : t('显示主菜单 (F10)', 'Show main menu (F10)')
        }
        aria-expanded={expanded}
        aria-controls={expanded ? 'main-menubar' : undefined}
        aria-keyshortcuts="F10"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <X size={18} /> : <Menu size={19} />}
      </button>
      {expanded && (
        <Menubar.Root
          id="main-menubar"
          aria-label={t('主菜单', 'Main menu')}
          onValueChange={(value) => {
            if (!value) setExpanded(false)
          }}
        >
          <Section label={t('文件', 'File')}>
            <FileSubmenu label={t('新建', 'New')} icon={FolderPlus}>
              <Command
                icon={FolderGit2}
                label={t('新建仓库…', 'New Repository…')}
                onSelect={() => onOpen('new-repo')}
              />
              <Command
                icon={GitFork}
                label={t('从 Git 服务器克隆…', 'Clone from Git Server…')}
                onSelect={() => onOpen('clone')}
              />
            </FileSubmenu>
            <Command
              icon={FolderOpen}
              label={t('打开…', 'Open…')}
              hint="Ctrl+O"
              onSelect={() => onOpen('open-repo')}
            />
            <FileSubmenu label={t('最近的仓库', 'Recent Repositories')} icon={Clock3}>
              <Menubar.RadioGroup value={repo.path} className="recent-repos">
                {recent.map((r) => (
                  <Menubar.RadioItem
                    key={r.path}
                    value={r.path}
                    title={r.path}
                    onSelect={() => onSelect(r)}
                  >
                    <Menubar.ItemIndicator>
                      <Check size={16} />
                    </Menubar.ItemIndicator>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{r.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{r.path}</span>
                    </span>
                  </Menubar.RadioItem>
                ))}
              </Menubar.RadioGroup>
            </FileSubmenu>
            <Menubar.Separator />
            <Command
              icon={Settings}
              label={t('设置…', 'Settings…')}
              hint="Ctrl+,"
              onSelect={() => onOpen('settings')}
            />
            <Menubar.Separator />
            <Command icon={LogOut} label={t('退出', 'Exit')} onSelect={() => onOpen('closed')} />
          </Section>
          <Section label={t('视图', 'View')}>
            <Command icon={History} label={t('提交日志', 'Commit Log')} onSelect={onLog} />
            <Command icon={Search} label={t('搜索日志…', 'Search Log…')} onSelect={onSearch} />
            <Menubar.Separator />
            {views.map(({ label, checked, toggle, shortcut }) => (
              <Menubar.CheckboxItem key={label} checked={checked} onCheckedChange={toggle}>
                <Menubar.ItemIndicator>
                  <Check size={16} />
                </Menubar.ItemIndicator>
                {label}
                {shortcut && <span className="menu-hint">{shortcut}</span>}
              </Menubar.CheckboxItem>
            ))}
            <Menubar.Separator />
            <Command
              icon={RotateCcw}
              label={t('恢复默认布局', 'Restore Default Layout')}
              onSelect={onRestore}
            />
          </Section>
          <Section label="Git">
            <Command
              icon={GitCommitHorizontal}
              label={t('提交更改…', 'Commit Changes…')}
              hint="Ctrl+K"
              onSelect={onCommit}
            />
            <Command
              icon={ArrowUpRight}
              label={t('推送', 'Push') + (ahead ? ' (' + ahead + ')' : '') + '…'}
              disabled={syncing}
              onSelect={() => onOpen('push')}
            />
            <Menubar.Separator />
            <Command
              icon={RefreshCw}
              label={t('抓取', 'Fetch')}
              disabled={syncing}
              onSelect={() => onSync('fetch')}
            />
            <Command
              icon={ArrowDownLeft}
              label={t('拉取', 'Pull')}
              disabled={syncing}
              onSelect={() => onSync('pull')}
            />
            <Menubar.Separator />
            <Command
              icon={GitBranchPlus}
              label={t('新建分支…', 'New Branch…')}
              onSelect={() => onOpen('branch')}
            />
            <Command
              icon={Copy}
              label={t('复制当前分支名', 'Copy Current Branch Name')}
              onSelect={() => copy(repo.branch, t('分支名', 'Branch name'), t)}
            />
            <Menubar.Separator />
            <Menubar.Label className="menu-heading">{t('切换分支', 'Switch Branch')}</Menubar.Label>
            <Menubar.RadioGroup value={repo.branch} onValueChange={onCheckout}>
              {Object.keys(repo.heads).map((branch) => (
                <Menubar.RadioItem value={branch} key={branch} title={branch}>
                  <Menubar.ItemIndicator>
                    <Check size={16} />
                  </Menubar.ItemIndicator>
                  <span className="truncate">{branch}</span>
                </Menubar.RadioItem>
              ))}
            </Menubar.RadioGroup>
          </Section>
          <Section label={t('帮助', 'Help')}>
            <Command
              icon={BookOpen}
              label={t('快速上手', 'Quick Start')}
              onSelect={() => onOpen('guide')}
            />
            <Command
              icon={Keyboard}
              label={t('键盘快捷键', 'Keyboard Shortcuts')}
              onSelect={() => onOpen('shortcuts')}
            />
            <Menubar.Separator />
            <Command
              icon={Info}
              label={t('关于 RustGit', 'About RustGit')}
              onSelect={() => onOpen('about')}
            />
          </Section>
        </Menubar.Root>
      )}
    </div>
  )
}
