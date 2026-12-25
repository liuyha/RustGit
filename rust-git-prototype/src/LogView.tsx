import { memo, useMemo, useState, useRef, useEffect, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  CaseSensitive,
  ChevronDown,
  Copy,
  Crosshair,
  Ellipsis,
  GitBranch,
  ListFilter,
  PanelBottom,
  RefreshCw,
  Regex,
  Search,
  Tag,
  X,
} from 'lucide-react'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { FileIcon } from './FileIcon'
import { Graph as CommitGraph } from './Graph'
import { Menu, Option, Tool, copy } from './ui'
import { useText } from './localeContext'
import {
  directory,
  filename,
  historyFrom,
  refsOf,
  shortDate,
  type Change,
  type Commit,
  type Repo,
} from './model'

type LogProps = {
  repo: Repo
  filter: string
  onFilter: (v: string) => void
  onDiff: (file: Change, revision: string) => void
  compact: boolean
  minRowHeight: number
  refresh: () => void
  tabs: ReactNode
  visible: boolean
  onBranch: (hash: string) => void
  showDetails: boolean
  setDetails: (v: boolean) => void
  showHash: boolean
  setShowHash: (v: boolean) => void
  showLabels: boolean
  setShowLabels: (v: boolean) => void
}
const yesterday = '2026-12-23'
const initialFilters = { query: '', user: '', date: '', path: '', regex: false, exact: false }
const tags = ['1.0.10', '0.2.0']

function Filter({
  name,
  all,
  value,
  values,
  label = (item) => item,
  change,
}: {
  name: string
  all: string
  value: string
  values: string[]
  label?: (item: string) => string
  change: (value: string) => void
}) {
  const t = useText()
  const title = value ? label(value) : name
  return (
    <Menu
      align="start"
      trigger={
        <button
          className="filter"
          aria-label={t(`按${name}筛选`, 'Filter by ' + name)}
          aria-pressed={!!value}
          title={title}
        >
          <span className="truncate">{title}</span>
          <ChevronDown size={13} />
        </button>
      }
    >
      <Option chosen={!value} onClick={() => change('')}>
        {all}
      </Option>
      <DropdownMenuSeparator />
      {values.map((item) => (
        <Option key={item} chosen={item === value} onClick={() => change(item)}>
          {label(item)}
        </Option>
      ))}
    </Menu>
  )
}

const Graph = memo(CommitGraph)

function RefLabel({ repo, hash }: { repo: Repo; hash: string }) {
  const local = Object.keys(repo.heads).filter((n) => repo.heads[n] === hash)
  const remote = Object.keys(repo.remotes).filter((n) => repo.remotes[n] === hash)
  const tag = tags.find((n) => repo.tags[n] === hash)
  const label = local.includes(repo.branch)
    ? repo.branch
    : local[0] || (remote[0] ? 'origin/' + remote[0] : tag)
  if (!label) return null
  const tone =
    label === repo.branch
      ? 'current'
      : label === tag
        ? 'tag'
        : label.startsWith('fix')
          ? 'fix'
          : label.startsWith('feature')
            ? 'feature'
            : 'other'
  const Mark = tone === 'tag' ? Tag : GitBranch
  return (
    <span
      title={[...local, ...remote.map((n) => 'origin/' + n), tag].filter(Boolean).join(', ')}
      className={'ref-mark ' + tone}
    >
      <Mark size={12} />
      <span className="truncate">{label}</span>
    </span>
  )
}

function Details({
  commit,
  onDiff,
  onBranch,
}: Pick<LogProps, 'onDiff' | 'onBranch'> & { commit: Commit }) {
  const t = useText()
  const copyHash = () => copy(commit.hash, t('提交哈希', 'Commit hash'), t)
  const hashLabel = t('复制提交哈希', 'Copy Commit Hash')
  const total = (field: 'added' | 'removed') => commit.files.reduce((v, f) => v + f[field], 0)
  return (
    <div className="details border-t">
      <section className="summary min-w-0 overflow-auto">
        <div className="mb-2.5 flex items-center gap-2 text-muted-foreground">
          <span className="author-mark">{commit.author.slice(0, 1).toUpperCase()}</span>
          <strong className="font-semibold text-foreground">{commit.author}</strong>
          <span className="truncate text-xs">
            {commit.date.slice(0, 16).replace('T', ' ').replaceAll('-', '/')}
          </span>
          <Menu
            trigger={
              <button className="tool ml-auto" aria-label={t('提交操作', 'Commit actions')}>
                <Ellipsis size={16} />
              </button>
            }
          >
            <Option icon={Copy} onClick={copyHash}>
              {hashLabel}
            </Option>
            <Option icon={Copy} onClick={() => copy(commit.message, t('提交说明', 'Commit message'), t)}>
              {t('复制提交说明', 'Copy Commit Message')}
            </Option>
            <Option icon={GitBranch} onClick={() => onBranch(commit.hash)}>
              {t('从此处新建分支…', 'New Branch from Here…')}
            </Option>
          </Menu>
        </div>
        <div className="select-text font-medium leading-[1.6] break-words">{commit.message}</div>
        {commit.body && (
          <div className="mt-1 select-text whitespace-pre-line text-muted-foreground">{commit.body}</div>
        )}
        <button
          className="copy-hash mt-2 inline-flex items-center gap-1.5"
          title={hashLabel}
          onClick={copyHash}
        >
          {commit.hash} <Copy size={13} />
        </button>
      </section>
      <section className="changed min-w-0 overflow-auto border-l">
        <div className="mb-1.5 flex h-6 items-center gap-2.5 px-2">
          <strong className="font-semibold">{t('变更文件', 'Changed Files')}</strong>
          <span className="mr-auto text-muted-foreground">{commit.files.length}</span>
          <span className="text-[#22834c]">+{total('added')}</span>
          <span className="text-[#c0413f]">−{total('removed')}</span>
        </div>
        {commit.files.map((file) => (
          <button
            key={file.path}
            title={t(`查看 ${file.path} 的差异`, 'Show diff for ' + file.path)}
            className="changed-file"
            onClick={() => onDiff(file, commit.hash)}
          >
            <FileIcon path={file.path} />
            <span className="truncate">{filename(file.path)}</span>
            <span className="truncate text-xs text-muted-foreground">{directory(file.path)}</span>
          </button>
        ))}
      </section>
    </div>
  )
}

export function LogView({
  repo,
  filter,
  onFilter,
  compact,
  minRowHeight,
  refresh,
  tabs,
  visible,
  onDiff,
  onBranch,
  showDetails,
  setDetails,
  showHash,
  setShowHash,
  showLabels,
  setShowLabels,
}: LogProps) {
  const t = useText()
  const search = t('文本或哈希', 'Text or hash')
  const sortByDate = t('按日期排序', 'Sort by date')
  const resetFilters = t('重置筛选', 'Reset filters')
  // Keep the chosen date independent of the displayed language.
  const periods: Record<string, string> = {
    [yesterday]: t('昨天', 'Yesterday'),
    '2026-12-18': t('最近 7 天', 'Last 7 days'),
    '2026-11-25': t('最近 30 天', 'Last 30 days'),
    '2026-09-24': t('最近 3 个月', 'Last 3 months'),
  }
  const [filters, setFilters] = useState(initialFilters)
  const head = repo.heads[repo.branch]
  const [selected, setSelected] = useState(head)
  const [newestFirst, setNewestFirst] = useState(true)
  const viewport = useRef<HTMLDivElement>(null)
  const { query, user, date, path, regex, exact } = filters
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }))
  const reset = () => {
    setFilters(initialFilters)
    onFilter('')
    setNewestFirst(true)
  }
  const active = !!(filter || query || user || path || date)
  const { history } = repo
  const users = useMemo(() => [...new Set(history.map((c) => c.author))], [history])
  const paths = useMemo(
    () => [...new Set(history.flatMap((c) => c.files.map((f) => directory(f.path) || '/')))].sort(),
    [history],
  )
  const target = filter === 'HEAD' ? head : refsOf(repo)[filter]
  const { commits, error } = useMemo(() => {
    let test: (text: string) => boolean
    if (regex) {
      try {
        const pattern = new RegExp(query, exact ? '' : 'i')
        test = (text) => pattern.test(text)
      } catch {
        return { commits: [], error: true }
      }
    } else {
      test = (text) => (exact ? text.includes(query) : text.toLowerCase().includes(query.toLowerCase()))
    }
    const results = historyFrom(history, target).filter((c) => {
      if (user && c.author !== user) return false
      if (date && (c.date < date || (date === yesterday && !c.date.startsWith(yesterday)))) return false
      if (path && !c.files.some((f) => (directory(f.path) || '/') === path)) return false
      return !query || test([c.message, c.hash, c.body].join(' '))
    })
    return { commits: newestFirst ? results : results.reverse() }
  }, [history, target, user, date, path, query, regex, exact, newestFirst])
  const current = commits.find((c) => c.hash === selected) ?? commits[0]
  const [smallHeight, setSmallHeight] = useState(window.innerHeight <= 760)
  useEffect(() => {
    const onResize = () => setSmallHeight(window.innerHeight <= 760)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const rowHeight = Math.max(minRowHeight, compact ? 24 : smallHeight ? 27 : 30)
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0
    const activeHead = !active && newestFirst && commits.find((c) => c.hash === head)
    setSelected(activeHead ? head : (commits[0]?.hash ?? ''))
    if (activeHead)
      viewport.current?.querySelector('[data-head="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [commits, head, active, newestFirst])
  function locateHead() {
    reset()
    requestAnimationFrame(() => {
      setSelected(head)
      viewport.current?.querySelector('[data-head="true"]')?.scrollIntoView({ block: 'nearest' })
    })
  }
  function navigate(i: number) {
    if (!commits[i]) return
    setSelected(commits[i].hash)
    const row = viewport.current?.querySelectorAll<HTMLButtonElement>('.entry')[i]
    row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <>
      <div className="panel-title border-b workspace-title">
        {tabs}
        {visible && (
          <div className="ml-auto flex shrink-0 gap-0.5">
            <Tool label={t('刷新日志', 'Refresh log')} icon={RefreshCw} onClick={refresh} />
            <Tool label={t('定位到 HEAD', 'Go to HEAD')} icon={Crosshair} onClick={locateHead} />
            <Tool
              label={
                showDetails
                  ? t('隐藏提交详情', 'Hide commit details')
                  : t('显示提交详情', 'Show commit details')
              }
              icon={PanelBottom}
              onClick={() => setDetails(!showDetails)}
            />
            <Menu
              trigger={
                <button className="tool" aria-label={t('日志选项', 'Log options')}>
                  <Ellipsis size={17} />
                </button>
              }
            >
              <Option chosen={showLabels} onClick={() => setShowLabels(!showLabels)}>
                {t('显示分支和标签', 'Show Branches and Tags')}
              </Option>
              <Option chosen={showHash} onClick={() => setShowHash(!showHash)}>
                {t('显示提交哈希', 'Show Commit Hash')}
              </Option>
              <Option chosen={showDetails} onClick={() => setDetails(!showDetails)}>
                {t('显示提交详情', 'Show Commit Details')}
              </Option>
              <Option chosen={exact} onClick={() => set({ exact: !exact })}>
                {t('区分大小写', 'Match case')}
              </Option>
              <Option chosen={regex} onClick={() => set({ regex: !regex })}>
                {t('正则表达式', 'Regex')}
              </Option>
              <DropdownMenuSeparator />
              <Option icon={ListFilter} onClick={reset}>
                {resetFilters}
              </Option>
            </Menu>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 flex-col" style={{ display: visible ? 'flex' : 'none' }}>
        <div className="filters">
          <div className={'log-search ' + (error ? 'error' : '')}>
            <Search size={15} />
            <input
              id="log-input"
              aria-label={search}
              placeholder={search}
              value={query}
              spellCheck={false}
              onChange={(e) => set({ query: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) set({ query: '' })
              }}
            />
            {query && (
              <Tool icon={X} label={t('清空搜索', 'Clear search')} onClick={() => set({ query: '' })} />
            )}
            <Tool
              icon={Regex}
              label={t('正则表达式', 'Regex')}
              className="mode"
              aria-pressed={regex}
              onClick={() => set({ regex: !regex })}
            />
            <Tool
              icon={CaseSensitive}
              label={t('区分大小写', 'Match case')}
              className="mode"
              aria-pressed={exact}
              onClick={() => set({ exact: !exact })}
            />
          </div>
          <Filter
            name={t('分支', 'Branch')}
            all={t('所有分支', 'All branches')}
            value={filter}
            values={[
              'HEAD',
              ...Object.keys(repo.heads),
              ...Object.keys(repo.remotes).map((s) => 'origin/' + s),
              ...Object.keys(repo.tags),
            ]}
            change={onFilter}
          />
          <Filter
            name={t('作者', 'Author')}
            all={t('所有作者', 'All authors')}
            value={user}
            values={users}
            change={(user) => set({ user })}
          />
          <Filter
            name={t('日期', 'Date')}
            all={t('所有日期', 'All dates')}
            value={date}
            values={Object.keys(periods)}
            label={(date) => periods[date]}
            change={(date) => set({ date })}
          />
          <Filter
            name={t('路径', 'Paths')}
            all={t('所有路径', 'All paths')}
            value={path}
            values={paths}
            change={(path) => set({ path })}
          />
          <Menu
            trigger={
              <button aria-label={sortByDate} className="tool sort" title={sortByDate}>
                <ArrowDownWideNarrow size={16} />
              </button>
            }
          >
            <Option chosen={newestFirst} onClick={() => setNewestFirst(true)}>
              {t('从新到旧', 'Newest first')}
            </Option>
            <Option chosen={!newestFirst} onClick={() => setNewestFirst(false)}>
              {t('从旧到新', 'Oldest first')}
            </Option>
          </Menu>
          {active && <Tool label={resetFilters} icon={X} onClick={reset} />}
        </div>
        <div className={'log-table flex min-h-0 flex-1 flex-col ' + (showHash ? '' : 'hide-hash')}>
          <div className="log-row column-labels">
            <span className="text-center">{t('提交图', 'Graph')}</span>
            <span>{t('提交说明', 'Commit Message')}</span>
            <span>{t('作者', 'Author')}</span>
            <span className="date">{t('日期', 'Date')}</span>
            <span className="hash">{t('哈希', 'Hash')}</span>
          </div>
          <div
            ref={viewport}
            className="log-scroll min-h-0 flex-1 overflow-y-auto"
            role="listbox"
            aria-label={t('提交记录', 'Commits')}
          >
            {current ? (
              <div className="relative">
                <Graph commits={commits} height={rowHeight} head={head} />
                {commits.map((commit, i) => (
                  <button
                    key={commit.hash}
                    data-head={commit.hash === head}
                    role="option"
                    aria-selected={current.hash === commit.hash}
                    tabIndex={current.hash === commit.hash ? 0 : -1}
                    className={
                      'log-row entry ' + (commit.message.startsWith('Merge branch') ? 'merge' : '')
                    }
                    style={{ height: rowHeight }}
                    onClick={() => setSelected(commit.hash)}
                    onDoubleClick={() => setDetails(true)}
                    onKeyDown={(e) => {
                      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) {
                        e.preventDefault()
                        const page = Math.max(
                          1,
                          Math.floor((viewport.current?.clientHeight ?? 0) / rowHeight) - 1,
                        )
                        const steps: Record<string, number> = {
                          ArrowDown: i + 1,
                          ArrowUp: i - 1,
                          PageUp: i - page,
                          PageDown: i + page,
                          Home: 0,
                          End: commits.length - 1,
                        }
                        navigate(Math.max(0, Math.min(commits.length - 1, steps[e.key])))
                      }
                      if (e.key === 'Enter') setDetails(true)
                      if (e.ctrlKey && e.key === 'c') {
                        e.preventDefault()
                        copy(commit.hash, t('提交哈希', 'Commit hash'), t)
                      }
                    }}
                  >
                    <span aria-hidden />
                    <span className="flex min-w-0 items-center gap-2 pr-3">
                      <span className="truncate" title={commit.message}>
                        {commit.message}
                      </span>
                      {showLabels && <RefLabel repo={repo} hash={commit.hash} />}
                    </span>
                    <span className="truncate pr-1">{commit.author}</span>
                    <span className="date truncate" title={shortDate(commit.date, t.locale)}>
                      <span className="full-date">{shortDate(commit.date, t.locale)}</span>
                      <span className="short-date">{commit.date.slice(5, 10).replace('-', '/')}</span>
                    </span>
                    <span
                      className="hash"
                      onDoubleClick={() => copy(commit.hash, t('提交哈希', 'Commit hash'), t)}
                    >
                      {commit.hash}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty py-10">
                {error
                  ? t('正则表达式无效', 'Invalid regular expression')
                  : t('未找到符合筛选条件的提交', 'No commits match your filters')}
                <button className="ml-3 text-primary" onClick={reset}>
                  {resetFilters}
                </button>
              </div>
            )}
          </div>
        </div>
        {current && showDetails && <Details commit={current} onDiff={onDiff} onBranch={onBranch} />}
      </div>
    </>
  )
}
