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
  Plus,
  Search,
  Tag,
  Cloud,
  ChevronsDownUp,
} from 'lucide-react'
import { useText } from './localeContext'
import { filename, shortRef, type Session, type View } from './workspace'
import { ProjectTree } from './ProjectTree'
import { Tool, SearchField } from './ui'
import { mac, listRowHeight } from './platform'

export function SidebarTools({
  active,
  onSelect,
}: {
  active?: View['sidebar']
  onSelect: (tab: View['sidebar']) => void
}) {
  const t = useText()
  return (
    <>
      <Tool
        icon={GitBranch}
        label={t('分支', 'Branches')}
        aria-pressed={active === 'branches'}
        onClick={() => onSelect('branches')}
      />
      <Tool
        icon={Folder}
        label={t('项目', 'Project')}
        aria-pressed={active === 'project'}
        onClick={() => onSelect('project')}
      />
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
  stripes,
}: {
  s: Session
  view: View
  update: (change: Partial<View>) => void
  filter: string | null
  onFilter: (name: string | null) => void
  onFile: (path: string) => void
  onBranch: (branch?: string) => void
  stripes: boolean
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
      aria-label={t('分支与项目侧栏', 'Branches and project sidebar')}
      className="sidebar flex min-h-0 flex-col border-r"
    >
      <div className="panel-title sidebar-tabs border-b">
        {stripes ? (
          <h2>{tree ? t('项目', 'Project') : t('分支', 'Branches')}</h2>
        ) : (
          <SidebarTools active={view.sidebar} onSelect={(sidebar) => update({ sidebar })} />
        )}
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
            caption={
              (tree ? view.expanded.length : !closed.length) ? t('折叠', 'Fold') : t('展开', 'Expand')
            }
            icon={ChevronsDownUp}
            onClick={() =>
              tree ? toggleTree() : setClosed(closed.length ? [] : groups.map((g) => g[0]))
            }
          />
          {!tree && (
            <Tool
              label={t('新建分支', 'New branch')}
              caption={t('新建', 'New')}
              icon={Plus}
              onClick={() => onBranch()}
            />
          )}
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
            rowHeight={listRowHeight(s.catalog.settings) + (mac && !s.catalog.settings.compact ? 4 : 0)}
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
