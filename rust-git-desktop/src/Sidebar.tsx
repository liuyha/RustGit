import { useState } from 'react'
import { useEventCallback } from './useEventCallback'
import { CircleDot, GitBranch, Folder, Plus, Search, ChevronsDownUp } from 'lucide-react'
import { useText } from './localeContext'
import { filename, type Session, type View } from './workspace'
import { BranchTree, useBranchSearch } from './BranchList'
import type { BranchAction } from './integration'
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
  integrate,
  stripes,
}: {
  s: Session
  view: View
  update: (change: Partial<View>) => void
  filter: string | null
  onFilter: (name: string | null) => void
  onFile: (path: string) => void
  onBranch: (branch?: string) => void
  integrate: BranchAction
  stripes: boolean
}) {
  const t = useText()
  const [search, setSearch] = useState(false)
  const folders = useBranchSearch()
  const { query, search: setQuery, closed } = folders
  const setExpanded = useEventCallback((expanded: string[]) => update({ expanded }))
  const openFile = useEventCallback(onFile)
  const compare = useEventCallback(integrate)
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
  const tree = view.sidebar === 'project'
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
              (tree ? view.expanded.length : !closed.size) ? t('折叠', 'Fold') : t('展开', 'Expand')
            }
            icon={ChevronsDownUp}
            onClick={() => (tree ? toggleTree() : folders.toggle())}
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
            compare={compare}
          />
        ) : (
          <div className="tree flex h-full flex-col px-2">
            {!query && (
              <button
                className="tree-row head-row shrink-0 pl-2"
                aria-pressed={filter === 'HEAD'}
                onClick={() => onFilter(filter === 'HEAD' ? null : 'HEAD')}
              >
                <CircleDot size={15} className="text-green-600" /> HEAD{' '}
                <span className="truncate text-muted-foreground">{s.snapshot.base.branch}</span>
              </button>
            )}
            <BranchTree
              s={s}
              folders={folders}
              filter={filter}
              onFilter={onFilter}
              onBranch={onBranch}
              integrate={integrate}
            />
          </div>
        )}
      </div>
    </aside>
  )
}
