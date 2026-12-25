import { useState } from 'react'
import { useEventCallback } from './useEventCallback'
import {
  Check,
  Star,
  ChevronDown,
  ChevronRight,
  CircleDot,
  GitBranch,
  Folder,
  GitFork,
  Plus,
  Search,
  Tag,
  Cloud,
  MoreHorizontal,
  FolderOpen,
  FolderSearch,
  Copy,
  Trash2,
  ChevronsDownUp,
} from 'lucide-react'
import { useText } from './localeContext'
import { filename, shortRef, type Session, type View, type Workspace } from './workspace'
import { ProjectTree } from './ProjectTree'
import { Tool, Menu, Option, SearchField, copy } from './ui'

export function RepositoryList({
  workspaces,
  active,
  select,
  open,
  remove,
  locate,
  unavailable,
  unbound,
  branch,
}: {
  workspaces: Workspace[]
  active?: string
  select: (id: string) => void
  open: () => void
  remove: (space: Workspace) => void
  locate: (space: Workspace) => void
  unavailable: string[]
  unbound: string[]
  branch?: string | null
}) {
  const t = useText()
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const results = workspaces.filter((w) =>
    filename(w.root).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <div className="panel-title">
        <h2 className="flex-1">{t('仓库', 'Repositories')}</h2>
        <div className="flex">
          <Tool
            icon={Search}
            label={t('搜索仓库', 'Find repository')}
            aria-pressed={search}
            onClick={() => {
              setQuery('')
              setSearch(!search)
            }}
          />
          <Tool icon={Plus} label={t('打开仓库', 'Open repository')} onClick={open} />
        </div>
      </div>
      {search && (
        <SearchField
          value={query}
          setValue={setQuery}
          placeholder={t('搜索仓库', 'Find repository')}
          onClose={() => {
            setQuery('')
            setSearch(false)
          }}
        />
      )}
      <div className="repo-list overflow-auto px-2 pb-2">
        {results.map((space) => {
          const name = filename(space.root)
          const short = name
            .split(/[-_ .]/)
            .map((n) => n[0])
            .join('')
            .slice(0, 2)
          const selected = space.id === active
          const label = selected ? (branch ?? 'HEAD') : space.lastBranch
          return (
            <div key={space.id} className="repo-row group relative">
              <button
                className="repo"
                title={space.root}
                aria-pressed={selected}
                onClick={() => select(space.id)}
              >
                <span
                  className="repo-icon"
                  style={{
                    background: ['#4f7ecc', '#597d70', '#8666ba', '#a36d41', '#287997'][
                      name.charCodeAt(0) % 5
                    ],
                  }}
                >
                  {(short.length > 1 ? short : name.slice(0, 2)).toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate pr-5 font-medium">{name}</span>
                  {unavailable.includes(space.id) && (
                    <span className="text-xs text-destructive">
                      {unbound.includes(space.id)
                        ? t('原仓库 · 重新定位', 'Original · Locate')
                        : t('不可用 · 点击重试', 'Unavailable · click to retry')}
                    </span>
                  )}
                  <span className="repo-path text-xs text-muted-foreground">
                    <span dir="rtl" className="text-left">
                      <bdi>{space.root}</bdi>
                    </span>
                  </span>
                  {label && !unavailable.includes(space.id) && (
                    <span
                      className="repo-branch flex items-center gap-1 text-xs text-muted-foreground"
                      title={selected ? label : t('上次查看的分支 · ', 'Last viewed branch · ') + label}
                    >
                      <GitBranch size={12} />
                      <span className="truncate">{label}</span>
                    </span>
                  )}
                </span>
              </button>
              <Menu
                trigger={
                  <button
                    className="repo-more tool"
                    aria-label={t('仓库操作', 'Repository actions') + ' ' + name}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                }
              >
                <Option icon={FolderOpen} onClick={() => select(space.id)}>
                  {t('打开', 'Open')}
                </Option>
                <Option icon={Copy} onClick={() => copy(space.root, t('仓库路径', 'Path'), t)}>
                  {t('复制路径', 'Copy path')}
                </Option>
                <Option icon={FolderSearch} onClick={() => locate(space)}>
                  {t('重新定位…', 'Locate workspace…')}
                </Option>
                <Option icon={Trash2} onClick={() => remove(space)}>
                  {t('移除记录…', 'Remove from list…')}
                </Option>
              </Menu>
            </div>
          )
        })}
        {!results.length && <p className="empty">{t('未找到仓库', 'No repositories found')}</p>}
      </div>
    </>
  )
}

export function Sidebar({
  s,
  view,
  update,
  filter,
  onFilter,
  onFile,
  onBranch,
  select,
  open,
  remove,
  locate,
  unavailable,
}: {
  s: Session
  view: View
  update: (change: Partial<View>) => void
  filter: string | null
  onFilter: (name: string | null) => void
  onFile: (path: string) => void
  onBranch: (branch?: string) => void
  select: (id: string) => void
  open: () => void
  remove: (space: Workspace) => void
  locate: (space: Workspace) => void
  unavailable: string[]
}) {
  const t = useText()
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState<string[]>([])
  const setExpanded = useEventCallback((expanded: string[]) => update({ expanded }))
  const openFile = useEventCallback(onFile)
  const toggleTree = () => {
    if (view.expanded.length) {
      update({ expanded: [] })
      return
    }
    const dirs = new Set([''])
    for (const p of s.project) {
      for (let n = p.indexOf('/'); n >= 0; n = p.indexOf('/', n + 1)) {
        if (dirs.size < 100000) dirs.add(p.slice(0, n))
      }
    }
    update({ expanded: [...dirs] })
  }
  const { references, base } = s.snapshot
  const tree = view.sidebar === 'project'
  const groups = [
    ['refs/heads/', t('本地', 'Local'), GitBranch],
    ['refs/remotes/', t('远端', 'Remotes'), Cloud],
    ['refs/tags/', t('标签', 'Tags'), Tag],
  ] as const
  const filtered = references.filter((r) => shortRef(r.name).toLowerCase().includes(query.toLowerCase()))
  return (
    <aside
      tabIndex={-1}
      aria-label={t('仓库侧栏', 'Repository sidebar')}
      className="sidebar flex min-h-0 flex-col border-r"
    >
      <RepositoryList
        active={s.workspace.id}
        branch={base.branch}
        workspaces={s.catalog.workspaces}
        unbound={s.catalog.unbound}
        select={select}
        open={open}
        remove={remove}
        locate={locate}
        unavailable={unavailable}
      />
      <div className="panel-title sidebar-tabs border-y">
        {(['branches', 'project'] as const).map((tab, i) => (
          <button
            key={tab}
            className="tab"
            title={i ? t('项目', 'Project') : t('分支', 'Branches')}
            aria-pressed={view.sidebar === tab}
            onClick={() => {
              setQuery('')
              setSearch(false)
              update({ sidebar: tab })
            }}
          >
            {i ? <Folder size={15} /> : <GitFork size={15} />}
            <span>{i ? t('项目', 'Project') : t('分支', 'Branches')}</span>
          </button>
        ))}
        <div className="ml-auto flex">
          <Tool
            label={t('搜索', 'Search')}
            icon={Search}
            aria-pressed={search}
            onClick={() => {
              setQuery('')
              setSearch(!search)
            }}
          />
          <Tool
            className="toggle-tree"
            label={t('折叠或展开', 'Collapse or expand')}
            icon={ChevronsDownUp}
            onClick={() =>
              tree ? toggleTree() : setClosed(closed.length ? [] : groups.map((g) => g[0]))
            }
          />
          {!tree && <Tool label={t('新建分支', 'New branch')} icon={Plus} onClick={() => onBranch()} />}
        </div>
      </div>
      {search && (
        <SearchField
          value={query}
          setValue={setQuery}
          onClose={() => {
            setSearch(false)
            setQuery('')
          }}
          placeholder={tree ? t('搜索文件', 'Find file') : t('搜索分支或标签', 'Find branch or tag')}
        />
      )}
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {tree ? (
          <ProjectTree
            repo={filename(s.workspace.root)}
            location={s.workspace.root}
            activeFile={view.activeFile ?? ''}
            files={s.project}
            query={query}
            expanded={view.expanded}
            setExpanded={setExpanded}
            onOpen={openFile}
          />
        ) : (
          <div className="tree px-2">
            {!query && (
              <button
                className="tree-row head-row pl-2"
                aria-pressed={filter === 'HEAD'}
                onClick={() => onFilter(filter === 'HEAD' ? null : 'HEAD')}
              >
                <CircleDot size={15} className="text-green-600" /> HEAD{' '}
                <span className="truncate text-muted-foreground">{base.branch}</span>
              </button>
            )}
            {groups.map(([prefix, title, Icon]) => {
              const refs = filtered.filter((r) => r.name.startsWith(prefix))
              if (!refs.length) return null
              const local = prefix === 'refs/heads/'
              const switchable = local || prefix === 'refs/remotes/'
              const expanded = !!query || !closed.includes(prefix)
              return (
                <section key={prefix}>
                  <button
                    className="tree-row group-row pl-1"
                    aria-expanded={expanded}
                    onClick={() =>
                      setClosed(expanded ? [...closed, prefix] : closed.filter((p) => p !== prefix))
                    }
                  >
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <Icon size={15} className="text-muted-foreground" />
                    {title}
                    <span className="text-xs text-muted-foreground">{refs.length}</span>
                  </button>
                  {expanded &&
                    refs.map((r) => {
                      const current = local && shortRef(r.name) === base.branch
                      const switchTo = () => {
                        if (switchable && !current) onBranch(r.name)
                      }
                      return (
                        <button
                          className="tree-row local-leaf"
                          key={r.name}
                          title={
                            shortRef(r.name) +
                            (switchable ? t(' · 双击切换', ' · Double-click to switch') : '')
                          }
                          aria-pressed={filter ? filter === r.name : current}
                          onClick={() => onFilter(filter === r.name ? null : r.name)}
                          onDoubleClick={switchTo}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && switchable) {
                              e.preventDefault()
                              switchTo()
                            }
                          }}
                        >
                          {current ? (
                            <Check size={15} className="text-green-600" />
                          ) : (
                            <Icon size={14} className="text-muted-foreground" />
                          )}
                          <span className="truncate">{shortRef(r.name)}</span>
                          {local && ['main', 'master'].includes(shortRef(r.name)) && (
                            <Star size={12} className="ml-auto mr-1 fill-amber-400 text-amber-500" />
                          )}
                        </button>
                      )
                    })}
                </section>
              )
            })}
            {query && !filtered.length && (
              <p className="empty">{t('没有匹配的引用', 'No matching references')}</p>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
