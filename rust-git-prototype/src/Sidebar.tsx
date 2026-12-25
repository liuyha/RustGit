import { useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  GitBranch,
  Plus,
  Search,
  Star,
  Tag,
} from 'lucide-react'
import { ProjectTree } from './ProjectTree'
import { projectPaths } from './projectFiles'
import { Tool, SearchField } from './ui'
import type { Repo } from './model'
import { useText } from './localeContext'

type SideProps = {
  repos: Repo[]
  repo: Repo
  onSelect: (r: Repo) => void
  onAdd: () => void
  onNewBranch: () => void
  onCheckout: (name: string) => void
  filter: string
  onFilter: (value: string) => void
  onOpen: (path: string) => void
  activeFile: string
}

function Branches({
  repo,
  query,
  expanded,
  toggle,
  filter,
  onFilter,
  onCheckout,
}: Pick<SideProps, 'repo' | 'filter' | 'onFilter' | 'onCheckout'> & {
  query: string
  expanded: string[]
  toggle: (key: string) => void
}) {
  const t = useText()
  const match = (name: string) => name.toLowerCase().includes(query.toLowerCase())
  const open = (key: string) => query !== '' || expanded.includes(key)
  const group = (name: string, label: string, nested = false) => {
    const Arrow = open(name) ? ChevronDown : ChevronRight
    return (
      <button
        key={name}
        className={'tree-row group-row ' + (nested ? 'pl-[22px]' : 'pl-[5px]')}
        aria-expanded={open(name)}
        onClick={() => toggle(name)}
      >
        <Arrow size={14} className="text-muted-foreground" />
        {nested && <Folder size={15} className="fill-[#eaedf2] text-[#697485]" />}
        {label}
      </button>
    )
  }
  const row = (name: string, type: 'local' | 'remote' | 'tag') => {
    const ref = type === 'remote' ? 'origin/' + name : name
    const current = type === 'local' && repo.branch === name
    const selected = filter ? filter === ref : current
    const favorite = ['master', 'main'].includes(name)
    const checkout = () => {
      if (type !== 'tag') onCheckout(ref)
    }
    const title =
      type === 'tag'
        ? t(`查看标签 ${name}`, `Show tag ${name}`)
        : t(`按 ${ref} 筛选，双击切换分支`, `Filter by ${ref} · Double-click to check out`)
    return (
      <button
        key={ref}
        title={title}
        aria-pressed={selected}
        className={'tree-row ' + (type === 'remote' ? 'remote-leaf' : 'local-leaf')}
        onClick={() => onFilter(filter === ref ? '' : ref)}
        onDoubleClick={checkout}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && type !== 'tag') {
            e.preventDefault()
            checkout()
          }
        }}
      >
        {current ? (
          <Tag size={15} className="text-[#e49513] fill-[#ffe1a0] -scale-x-100" />
        ) : favorite ? (
          <Star size={15} className="fill-[#ffb421] text-[#f3a10e]" />
        ) : type === 'tag' ? (
          <Tag size={14} className="text-muted-foreground" />
        ) : (
          <GitBranch size={15} className="text-[#667386]" />
        )}
        <span className={'truncate ' + (current ? 'font-semibold' : '')}>{name}</span>
        {current && <Check size={15} strokeWidth={2.3} className="ml-auto text-primary" />}
      </button>
    )
  }
  const local = Object.keys(repo.heads).filter(match)
  const remote = Object.keys(repo.remotes).filter((name) => match('origin/' + name))
  const tags = Object.keys(repo.tags).filter(match)
  return (
    <div className="tree px-1.5 py-1">
      {!query && (
        <button
          className="tree-row head-row pl-[25px]"
          title={t('HEAD（当前分支）', 'HEAD (Current branch)')}
          aria-pressed={filter === 'HEAD'}
          onClick={() => onFilter(filter === 'HEAD' ? '' : 'HEAD')}
        >
          HEAD{' '}
          <span className="truncate text-muted-foreground">{t('（当前分支）', '(Current branch)')}</span>
        </button>
      )}
      {!!local.length && group('Local', t('本地', 'Local'))}
      {open('Local') && local.map((n) => row(n, 'local'))}
      {!!remote.length && group('Remote', t('远端', 'Remote'))}
      {!!remote.length && open('Remote') && group('origin', 'origin', true)}
      {open('Remote') && open('origin') && remote.map((n) => row(n, 'remote'))}
      {!!tags.length && group('Tags', t('标签', 'Tags'))}
      {open('Tags') && tags.map((n) => row(n, 'tag'))}
      {!local.length && !remote.length && !tags.length && (
        <div className="empty">{t('未找到匹配的分支或标签', 'No matching branches or tags')}</div>
      )}
    </div>
  )
}

const groups = ['Local', 'Remote', 'origin', 'Tags']
export function Sidebar({
  repo,
  repos,
  onSelect,
  onAdd,
  onNewBranch,
  onOpen,
  activeFile,
  ...branchProps
}: SideProps) {
  const t = useText()
  const searchRepositories = t('搜索仓库', 'Search repositories')
  const findFile = t('查找文件', 'Find file')
  const [project, setProject] = useState(false)
  const [repoSearch, setRepoSearch] = useState(false)
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const [repoQuery, setRepoQuery] = useState('')
  const [expanded, setExpanded] = useState(groups)
  const [collapsed, setCollapsed] = useState(false)
  const collapse = project ? !collapsed : expanded.length > 0
  const results = repos.filter((r) => r.name.toLowerCase().includes(repoQuery.toLowerCase()))
  function closeSearch() {
    setSearch(false)
    setQuery('')
  }
  function closeRepoSearch() {
    setRepoSearch(false)
    setRepoQuery('')
  }
  return (
    <aside
      tabIndex={-1}
      aria-label={t('仓库侧栏', 'Repository sidebar')}
      className="sidebar flex min-h-0 min-w-0 flex-col border-r"
    >
      <div className="panel-title">
        <h2>{t('仓库', 'Repositories')}</h2>
        <div className="ml-auto flex">
          <Tool
            icon={Search}
            label={searchRepositories}
            aria-pressed={repoSearch}
            onClick={() => (repoSearch ? closeRepoSearch() : setRepoSearch(true))}
          />
          <Tool icon={Plus} label={t('添加仓库', 'Add repository')} onClick={onAdd} />
        </div>
      </div>
      {repoSearch && (
        <SearchField
          placeholder={searchRepositories}
          onClose={closeRepoSearch}
          value={repoQuery}
          setValue={setRepoQuery}
        />
      )}
      <div className="repo-list overflow-y-auto px-2 pb-2">
        {results.map((r) => (
          <button
            key={r.path}
            className="repo"
            title={r.path}
            aria-pressed={r.path === repo.path}
            onClick={() => onSelect(r)}
          >
            <span className="repo-icon" style={{ backgroundColor: r.color }}>
              {r.initials}
            </span>
            <span className="flex min-w-0 flex-col gap-[1px]">
              <span className="truncate font-semibold">{r.name}</span>
              <span className="repo-path text-xs text-muted-foreground" aria-label={r.path}>
                <span className="full-path">{r.path}</span>
                <span className="short-path">
                  {r.path.slice(0, r.path.includes('\\') ? 3 : 1)}…
                  {r.path.endsWith('ChatGPT\\' + r.name) && (
                    <span className="parent-path">\\ChatGPT</span>
                  )}
                  {r.path.slice(-r.name.length - 1)}
                </span>
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <GitBranch size={13} />
                {r.branch}
              </span>
            </span>
          </button>
        ))}
        {results.length === 0 && <div className="empty">{t('未找到仓库', 'No repositories found')}</div>}
      </div>
      <div className="panel-title sidebar-tabs border-y">
        <button
          className="tab"
          title={t('分支', 'Branches')}
          aria-pressed={!project}
          onClick={() => {
            setProject(false)
            closeSearch()
          }}
        >
          <GitBranch size={15} aria-hidden />
          <span>{t('分支', 'Branches')}</span>
        </button>
        <button
          className="tab"
          title={t('项目', 'Project')}
          aria-pressed={project}
          onClick={() => {
            setProject(true)
            closeSearch()
          }}
        >
          <Folder size={15} aria-hidden />
          <span>{t('项目', 'Project')}</span>
        </button>
        <div className="ml-auto flex">
          <Tool
            icon={Search}
            label={project ? findFile : t('搜索分支', 'Search branches')}
            aria-pressed={search}
            onClick={() => (search ? closeSearch() : setSearch(true))}
          />
          {!project && <Tool icon={Plus} label={t('新建分支', 'New branch')} onClick={onNewBranch} />}
          <Tool
            className="toggle-tree"
            icon={collapse ? ChevronsDownUp : ChevronsUpDown}
            label={collapse ? t('全部折叠', 'Collapse all') : t('全部展开', 'Expand all')}
            onClick={() => {
              closeSearch()
              if (project) setCollapsed((c) => !c)
              else setExpanded(collapse ? [] : groups)
            }}
          />
        </div>
      </div>
      {search && (
        <SearchField
          value={query}
          setValue={setQuery}
          onClose={closeSearch}
          placeholder={project ? findFile : t('查找分支或标签', 'Find branch or tag')}
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto" key={repo.path}>
        {project ? (
          <ProjectTree
            location={repo.path}
            repo={repo.name}
            files={projectPaths(repo)}
            activeFile={activeFile}
            query={query}
            collapsed={collapsed}
            onOpen={onOpen}
          />
        ) : (
          <Branches
            {...branchProps}
            repo={repo}
            query={query}
            expanded={expanded}
            toggle={(s) =>
              setExpanded((old) => (old.includes(s) ? old.filter((x) => x !== s) : old.concat(s)))
            }
          />
        )}
      </div>
    </aside>
  )
}
