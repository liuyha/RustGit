import { useEffect, useState } from 'react'
import { api } from './api'
import { explain } from './errors'
import type { ProjectAction, ProjectEntry } from './projectEntries'
import { useEventCallback } from './useEventCallback'
import { CircleDot, GitBranch, Folder, FolderTree, Plus, Search, ChevronsDownUp } from 'lucide-react'
import { useText } from './localeContext'
import { filename, type Session, type View } from './workspace'
import { BranchTree, useBranchSearch } from './BranchList'
import type { BranchAction } from './integration'
import { ProjectTree } from './ProjectTree'
import { Tool, SearchField } from './ui'
import { listRowHeight } from './platform'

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
  projectRevision,
  view,
  update,
  filter,
  onFilter,
  onFile,
  onDeleted,
  onProjectAction,
  onBranch,
  integrate,
  stripes,
}: {
  s: Session
  projectRevision: number
  view: View
  update: (change: Partial<View>) => void
  filter: string | null
  onFilter: (name: string | null) => void
  onFile: (path: string) => void
  onDeleted: (path: string) => void
  onProjectAction: (action: ProjectAction) => void
  onBranch: (branch?: string) => void
  integrate: BranchAction
  stripes: boolean
}) {
  const t = useText()
  const [search, setSearch] = useState(false)
  const folders = useBranchSearch()
  const { query, search: setQuery, closed } = folders
  const openFile = useEventCallback(onFile)
  const openDeleted = useEventCallback(onDeleted)
  const projectAction = useEventCallback(onProjectAction)
  const compare = useEventCallback(integrate)
  const tree = view.sidebar === 'project'
  const [entries, setEntries] = useState<ProjectEntry[]>()
  const [error, setError] = useState('')
  const [expandAll, setExpandAll] = useState(false)
  const searching = !!query.trim()
  const setExpanded = useEventCallback((expanded: string[]) => {
    setExpandAll(false)
    update({ expanded })
  })
  const directories = searching || expandAll ? null : view.expanded
  const loaded = useEventCallback((items: ProjectEntry[]) => {
    setEntries(items)
    setError('')
    if (expandAll && !view.expanded.length) {
      const paths = items.filter((entry) => entry.directory).map((entry) => entry.path)
      update({ expanded: ['', ...paths].slice(0, 100000) })
    }
  })
  useEffect(() => {
    if (!tree) return
    if (directories?.length === 0) return loaded([])
    let active = true
    api.projectEntries(s.workspace.id, directories, view.compactFolders).then(
      (items) => {
        if (active) loaded(items)
      },
      (reason) => {
        if (active) setError(String(reason))
      },
    )
    return () => {
      active = false
    }
  }, [tree, s.workspace.id, directories, view.compactFolders, s.snapshot, projectRevision, loaded])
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
          {tree && (
            <Tool
              label={t('合并仅含一个子目录的文件夹', 'Compact single-child folders')}
              caption={t('紧凑', 'Compact')}
              icon={FolderTree}
              aria-pressed={view.compactFolders}
              onClick={() => update({ compactFolders: !view.compactFolders })}
            />
          )}
          <Tool
            className="toggle-tree"
            label={t('折叠或展开', 'Collapse or expand')}
            caption={
              (tree && !searching ? view.expanded.length : !closed.size)
                ? t('折叠', 'Fold')
                : t('展开', 'Expand')
            }
            icon={ChevronsDownUp}
            onClick={() => {
              if (!tree) folders.toggle()
              else if (searching) folders.setSearchClosed(new Set(closed.size ? [] : ['']))
              else if (view.expanded.length || expandAll) setExpanded([])
              else setExpandAll(true)
            }}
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
        {tree && (error || !entries) ? (
          <p className="empty" role="status">
            {error ? explain(t, error) : t('正在读取…', 'Loading…')}
          </p>
        ) : tree ? (
          <ProjectTree
            rowHeight={listRowHeight(s.catalog.settings)}
            repo={filename(s.workspace.root)}
            location={s.workspace.root}
            activeFile={view.activeFile ?? ''}
            files={s.project}
            entries={entries}
            compactFolders={view.compactFolders}
            changes={s.snapshot.changes}
            onDeleted={openDeleted}
            onAction={projectAction}
            readOnly={!!s.pending}
            query={query}
            searchClosed={closed}
            setSearchClosed={folders.setSearchClosed}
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
