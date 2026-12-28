import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ContextMenu } from 'radix-ui'
import { toast } from 'sonner'
import { LogMenu } from './LogMenu'
import type { LogActions } from './revisions'
import { useEventCallback } from './useEventCallback'
import { rowDestination, useRowWindow } from './useRowWindow'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  CalendarDays,
  CaseSensitive,
  Regex,
  Ellipsis,
  RotateCcw,
  Check,
  ChevronDown,
  Copy,
  Folder,
  GitBranch,
  GitBranchPlus,
  GitCompare,
  GitCommitHorizontal,
  LocateFixed,
  PanelBottom,
  Search,
  Tag,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { bounds, type Facets } from './logFilter'
import { api } from './api'
import type { HistoryJump } from './search'
import { explain } from './errors'
import { useText } from './localeContext'
import { FileIcon } from './FileIcon'
import { BranchPicker } from './BranchList'
import { copy, Menu, Option, Tool } from './ui'
import {
  filename,
  graphLanes,
  shortId,
  shortRef,
  type Commit,
  type FileInfo,
  type Session,
  type View,
} from './workspace'

const palette = ['#55ac47', '#4189ed', '#9661d6', '#e6a039', '#28aeaa']
const Graph = memo(function Graph({
  indices,
  rows,
  head,
  height,
}: {
  indices: number[]
  rows: ReturnType<typeof graphLanes>
  head: string | null
  height: number
}) {
  // Keep the connectors stable while scrolling, drawing one path per lane colour.
  const { positions, connectors } = useMemo(() => {
    const positions = new Map(
      rows.map((c, i) => [c.oid, { x: 14 + Math.min(4, c.lane) * 9, y: (i + 0.5) * height }]),
    )
    const paths = palette.map(() => '')
    for (const c of rows) {
      const { x, y } = positions.get(c.oid)!
      for (const oid of c.parents) {
        const p = positions.get(oid)
        if (!p) continue
        const d = Math.sign(p.y - y) * height
        const start = c.lane ? p.y - d : y
        const bend = start + d / 2
        paths[c.lane % palette.length] +=
          x === p.x
            ? `M${x} ${y}V${p.y}`
            : `M${x} ${y}V${start}C${x} ${bend} ${p.x} ${bend} ${p.x} ${start + d}V${p.y}`
      }
    }
    const connectors = paths.map(
      (path, i) => path && <path key={i} d={path} fill="none" strokeWidth="1.6" stroke={palette[i]} />,
    )
    return { positions, connectors }
  }, [rows, height])
  return (
    <svg
      width="54"
      height={rows.length * height}
      className="pointer-events-none absolute top-0 left-0 z-1"
      aria-hidden
    >
      {connectors}
      {indices.map((index) => {
        const c = rows[index]
        const { x, y } = positions.get(c.oid)!
        return (
          <circle
            key={c.oid}
            cx={x}
            cy={y}
            r={c.oid === head ? 5 : 3.2}
            fill={c.oid === head ? 'var(--color-background)' : palette[c.lane % palette.length]}
            stroke={palette[c.lane % palette.length]}
            strokeWidth="2"
          />
        )
      })}
    </svg>
  )
})

const Details = memo(function Details({
  id,
  commit,
  open,
  branch,
  compare,
}: {
  id: string
  commit: Commit
  open: (path: string, oid: string) => void
  branch: () => void
  compare: Props['compare']
}) {
  const t = useText()
  const time = new Date(commit.timestamp * 1000)
  const stamp = [time.getMonth() + 1, time.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
  const date = time.toLocaleString(t.locale === 'zh' ? 'zh-CN' : 'en-GB', {
    hour12: false,
  })
  const [files, setFiles] = useState<FileInfo[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api
      .detail(id, commit.oid)
      .then((d) => {
        if (active) setFiles(d.files)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [id, commit.oid])
  return (
    <div className="details border-t">
      <section className="summary min-h-0 overflow-auto select-text">
        <div className="mb-2 flex items-center gap-2">
          <span className="author-mark">{commit.author.slice(0, 1).toUpperCase()}</span>
          <span className="truncate font-medium" title={commit.author}>
            {commit.author}
          </span>
          <span className="commit-time truncate text-xs text-muted-foreground" title={date}>
            <span className="long-stamp">{date}</span>
            <span className="short-stamp">{stamp}</span>
          </span>
          <Menu
            trigger={
              <Tool
                className="ml-auto"
                icon={Ellipsis}
                label={t('详情选项', 'Detail options')}
                caption={t('更多', 'More')}
              />
            }
          >
            <Option icon={Copy} onClick={() => void copy(commit.title, t('标题', 'Title'), t)}>
              {t('复制标题', 'Copy title')}
            </Option>
            <Option icon={Copy} onClick={() => void copy(commit.oid, t('提交号', 'Commit hash'), t)}>
              {t('复制提交号', 'Copy commit hash')}
            </Option>
            <Option icon={GitBranchPlus} onClick={branch}>
              {t('从此处新建分支', 'New branch from here')}
            </Option>
            <Option icon={GitCompare} onClick={() => compare('HEAD', commit.oid)}>
              {t('与当前分支比较', 'Compare with current')}
            </Option>
            <Option icon={GitCompare} onClick={() => compare(commit.oid, ':worktree')}>
              {t('与工作区比较', 'Show diff with working tree')}
            </Option>
            {commit.parents.map((parent) => (
              <Option key={parent} icon={GitCompare} onClick={() => compare(parent, commit.oid)}>
                {t('与父提交比较 ', 'Compare with parent ')}
                {shortId(parent)}
              </Option>
            ))}
          </Menu>
          <Tool
            icon={GitBranchPlus}
            label={t('从此处新建分支', 'New branch from here')}
            caption={t('新建', 'Branch')}
            onClick={branch}
          />
        </div>
        <div className="whitespace-pre-wrap break-words leading-normal">
          <strong>{commit.title}</strong>
          {commit.body && <p className="mt-1">{commit.body}</p>}
        </div>
        <button
          className="copy-hash mt-2 flex items-center gap-1"
          title={t('复制提交号', 'Copy commit hash') + ' · ' + commit.oid}
          onClick={() => copy(commit.oid, t('提交号', 'Commit hash'), t)}
        >
          <Copy size={13} />
          <span className="icon-label">{t('复制', 'Copy')}</span>
          {shortId(commit.oid)}
        </button>
      </section>
      <section className="changed min-h-0 overflow-auto border-l">
        <div className="changed-heading mb-2 flex items-center gap-2 px-2 font-medium">
          {t('变更文件', 'Changed files')}
          <span className="text-xs text-muted-foreground">{files?.length}</span>
          {commit.parents.length > 1 && (
            <span title={t('与第一父提交比较', 'First parent')} className="text-xs text-muted-foreground">
              {t('与第一父提交比较', 'First parent')}
            </span>
          )}
        </div>
        {error ? (
          <div className="empty">{explain(t, error)}</div>
        ) : !files ? (
          <p className="empty">{t('正在读取…', 'Loading…')}</p>
        ) : (
          files.map((f) => (
            <button
              key={f.path}
              className="changed-file"
              title={f.path}
              onClick={() => open(f.path, commit.oid)}
            >
              <FileIcon path={f.path} />
              <span className="truncate">{filename(f.path)}</span>
              <span className="ml-auto text-xs text-green-600">
                {f.added === null ? '' : '+' + f.added}
              </span>
              <span className="text-xs text-red-600">{f.removed === null ? '' : '−' + f.removed}</span>
            </button>
          ))
        )}
      </section>
    </div>
  )
})

type Props = {
  actions: LogActions
  jump?: HistoryJump
  onJumped: () => void
  rowHeight: number
  hidden: boolean
  children: ReactNode
  toggleLog: (option: 'showHash' | 'showLabels') => void
  s: Session
  filter: string | null
  setFilter: (v: string | null) => void
  update: (v: Partial<View>) => void
  open: (path: string, oid: string) => void
  onBranch: (oid: string) => void
  compare: (left: string, right: string) => void
}
export function LogView({
  actions,
  jump,
  onJumped,
  rowHeight,
  s,
  toggleLog,
  filter,
  setFilter,
  update,
  open,
  onBranch,
  compare,
  children,
  hidden,
}: Props) {
  const t = useText()
  const { id } = s.workspace
  const { base, references } = s.snapshot
  const { details, terminal } = s.saved.view
  const [page, setPage] = useState<Commit[]>([])
  const [more, setMore] = useState(false)
  const [previous, setPrevious] = useState<number | null>(null)
  const [start, setStart] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [author, setAuthor] = useState('')
  const [days, setDays] = useState(0)
  const [ascending, setAscending] = useState(false)
  const [selected, setSelected] = useState('')
  const [context, setContext] = useState<Commit>()
  const [locateRequest, setLocateRequest] = useState(0)
  const request = useRef(0)
  const reveal = useRef<'focus' | 'scroll' | null>(null)
  const showSelected = useEventCallback(() => update({ details: true, terminal: 'hidden' }))
  const openFile = useEventCallback(open)
  const [matchCase, setMatchCase] = useState(false)
  const [regex, setRegex] = useState(false)
  const [directory, setDirectory] = useState('')
  const [facets, setFacets] = useState<Facets>()
  const [facetsError, setFacetsError] = useState('')
  const facetRequest = useRef(0)
  const loadingFacets = useRef(false)
  const { showLabels, showHash, showIconLabels } = s.catalog.settings
  function filterButton(Icon: LucideIcon, label: string, value?: string) {
    return (
      <button className="filter" aria-label={label} title={value || label} aria-pressed={!!value}>
        {value || showIconLabels ? (
          <span className="truncate">{value || label}</span>
        ) : (
          <Icon size={15} />
        )}
        <ChevronDown size={12} />
      </button>
    )
  }
  const filtered = !!(query || author || directory || days || filter)
  const dateOptions = new Map([
    [0, t('全部日期', 'All dates')],
    [1, t('今天', 'Today')],
    [-1, t('昨天', 'Yesterday')],
    [7, t('近 7 天', 'Last 7 days')],
    [30, t('近 30 天', 'Last 30 days')],
    [90, t('近 3 个月', 'Last 3 months')],
  ])
  // Changes to draft text or a worktree file do not invalidate the commit list.
  const historyKey = useMemo(() => JSON.stringify([id, base, references]), [id, base, references])
  useEffect(() => {
    setContext(undefined)
    setFacets(undefined)
    setFacetsError('')
    return () => {
      facetRequest.current++
      loadingFacets.current = false
    }
  }, [historyKey])
  function loadFacets(open: boolean) {
    if (!open || facets || loadingFacets.current) return
    loadingFacets.current = true
    const token = ++facetRequest.current
    setFacetsError('')
    void api
      .historyOptions(id, null)
      .then((options) => {
        if (token === facetRequest.current) setFacets(options)
      })
      .catch((e) => {
        if (token === facetRequest.current) setFacetsError(String(e))
      })
      .finally(() => {
        if (token === facetRequest.current) loadingFacets.current = false
      })
  }
  const waiting = (
    <Option disabled onClick={() => {}}>
      {facetsError ? explain(t, facetsError) : t('正在读取…', 'Loading…')}
    </Option>
  )
  async function load(offset: number, direction: 'initial' | 'older' | 'newer' = 'initial') {
    const token = ++request.current
    setLoading(true)
    setError('')
    const destination = jump?.kind === 'commit' ? jump.oid : base.oid
    const anchor =
      direction === 'initial' && !filtered && !ascending ? (destination ?? undefined) : undefined
    try {
      const next = await api.history(id, filter, offset, {
        anchor,
        text: query,
        author,
        matchCase,
        regex,
        directory,
        ascending,
        ...bounds(days),
      })
      if (token !== request.current) return
      reveal.current = jump ? 'focus' : anchor ? 'scroll' : null
      setPage((p) =>
        direction === 'initial'
          ? next.commits
          : direction === 'newer'
            ? [...next.commits, ...p]
            : [...p, ...next.commits],
      )
      if (direction !== 'newer') setMore(next.more)
      if (direction !== 'older') {
        setStart(next.offset)
        setPrevious(next.previous)
        setSelected(next.commits.find((c) => c.oid === anchor)?.oid ?? next.commits[0]?.oid ?? '')
        if (list.current) list.current.scrollTop = 0
      }
    } catch (e) {
      if (token === request.current) setError(String(e))
    } finally {
      if (token === request.current) {
        setLoading(false)
        if (jump) onJumped()
      }
    }
  }
  // A new jump must reload even when the ref and filters haven't changed.
  // Consuming it must leave the requested history page in place.
  useLayoutEffect(() => {
    if (!jump) return
    resetConditions()
    setLocateRequest((n) => n + 1)
  }, [jump])
  useEffect(() => {
    setPage([])
    setPrevious(null)
    setStart(0)
    setMore(false)
    setLoading(true)
    setError('')
    const timeout = setTimeout(() => void load(0), query ? 180 : 0)
    return () => {
      clearTimeout(timeout)
      request.current++
    }
  }, [historyKey, filter, query, author, directory, days, matchCase, regex, ascending, locateRequest])
  useEffect(() => {
    resetConditions()
  }, [id, base.branch, base.oid])
  const rows = useMemo(
    () => (ascending ? graphLanes([...page].reverse()).reverse() : graphLanes(page)),
    [page, ascending],
  )
  const activeIndex = useMemo(
    () =>
      Math.max(
        0,
        rows.findIndex((c) => c.oid === selected),
      ),
    [rows, selected],
  )
  const active = rows[activeIndex]
  const go = useEventCallback((oid: string) => {
    if (!page.some((entry) => entry.oid === oid)) return actions.jump(oid)
    reveal.current = 'focus'
    setSelected(oid)
  })
  const shortcut = useEventCallback((c: Commit, key: string) => {
    if (key === 'ArrowRight') {
      if (c.parents.length) go(c.parents[0])
    } else if (key === 'ArrowLeft') {
      void api.revisionContext(id, c.oid).then(
        ({ children }) => {
          if (children.length) go(children[0])
        },
        (e) => toast.error(explain(t, e)),
      )
    } else if (!actions.readOnly && !s.pending && !s.snapshot.operation) {
      if (key === 'F2' && !s.snapshot.blocked)
        actions.open({ kind: 'revision', action: 'reword', oid: c.oid, title: c.title })
      else if (key === 'branch') onBranch(c.oid)
    }
  })
  const branchFromActive = useEventCallback(() => onBranch(active.oid))
  const compareCommits = useEventCallback(compare)
  const { viewport: list, indices } = useRowWindow(rows.length, rowHeight, activeIndex)
  useLayoutEffect(() => {
    if (!reveal.current) return
    const row = list.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')
    if (reveal.current === 'focus') row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
    reveal.current = null
  }, [activeIndex, list, rows])
  const refs = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const r of references) {
      const names = map.get(r.oid) ?? []
      if (r.name === 'refs/heads/' + base.branch) names.unshift(r.name)
      else names.push(r.name)
      map.set(r.oid, names)
    }
    return map
  }, [references, base.branch])
  function resetConditions() {
    setQuery('')
    setDays(0)
    setAuthor('')
    setAscending(false)
    setMatchCase(false)
    setRegex(false)
    setDirectory('')
  }
  function locate() {
    resetConditions()
    setFilter(null)
    if (base.oid && !page.some((c) => c.oid === base.oid)) setLocateRequest((n) => n + 1)
    setSelected(base.oid ?? '')
    requestAnimationFrame(() =>
      list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(t.locale === 'zh' ? 'zh-CN' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        hour12: false,
      }),
    [t.locale],
  )
  const shortDate = useMemo(
    () =>
      new Intl.DateTimeFormat('sv-SE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [],
  )
  const toggleDetails = () => update({ details: !details || terminal !== 'hidden', terminal: 'hidden' })
  const showDetails = details && terminal === 'hidden'
  const year = new Date().getFullYear()
  const entries = useMemo(
    () =>
      indices.map((index) => {
        const c = rows[index]
        const labels = refs.get(c.oid) ?? []
        const name = labels[0]
        const current = name === 'refs/heads/' + base.branch
        const tag = name?.startsWith('refs/tags/')
        const date = new Date(c.timestamp * 1000)
        const stamp = shortDate.format(date)
        return (
          <button
            key={c.oid}
            role="option"
            className={'log-row entry' + (c.parents.length > 1 ? ' merge' : '')}
            aria-posinset={index + 1}
            aria-setsize={rows.length}
            style={{ height: rowHeight, position: 'absolute', top: rowHeight * index }}
            aria-selected={active === c}
            title={c.title + '\n' + c.oid}
            tabIndex={active === c ? 0 : -1}
            onClick={(e) =>
              (e.ctrlKey || e.metaKey) && active !== c
                ? compareCommits(active.oid, c.oid)
                : setSelected(c.oid)
            }
            onDoubleClick={showSelected}
            onContextMenu={(e) => {
              e.currentTarget.focus({ preventScroll: true })
              setSelected(c.oid)
              setContext(c)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              const next = rowDestination(
                e.key,
                index,
                rows.length,
                list.current?.clientHeight ?? 0,
                rowHeight,
              )
              if (next !== undefined) {
                e.preventDefault()
                if (index !== next) {
                  reveal.current = 'focus'
                  setSelected(rows[next].oid)
                }
              } else if (e.key === 'Enter') {
                e.preventDefault()
                showSelected()
              } else if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
                e.preventDefault()
                compareCommits(c.oid, ':worktree')
              } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'c' || e.code === 'KeyC')) {
                e.preventDefault()
                void copy(c.oid, t('修订号', 'Revision number'), t)
              } else if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyN') {
                e.preventDefault()
                shortcut(c, 'branch')
              } else if (['ArrowRight', 'ArrowLeft', 'F2'].includes(e.key)) {
                e.preventDefault()
                shortcut(c, e.key)
              } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                e.preventDefault()
                e.stopPropagation()
                const { left, bottom } = e.currentTarget.getBoundingClientRect()
                e.currentTarget.dispatchEvent(
                  new MouseEvent('contextmenu', {
                    bubbles: true,
                    cancelable: true,
                    clientX: left + 60,
                    clientY: bottom,
                  }),
                )
              }
            }}
          >
            <span />
            <span className="flex min-w-0 items-center gap-2 pr-2">
              <span className="truncate">{c.title}</span>
              {name && showLabels && (
                <span
                  title={labels.join('\n')}
                  className={'ref-mark ' + (current ? 'current' : tag ? 'tag' : 'feature')}
                >
                  {current ? <Check size={12} /> : tag ? <Tag size={12} /> : <GitBranch size={12} />}
                  <span className="truncate">{shortRef(name)}</span>
                  {labels.length > 1 ? '+' + (labels.length - 1) : ''}
                </span>
              )}
            </span>
            <span className="truncate pr-1" title={c.author}>
              {c.author}
            </span>
            <span className="date truncate" title={dateFormat.format(date)}>
              <span className="full-date">{stamp.slice(date.getFullYear() === year ? 5 : 0)}</span>
              <span className="short-date">{stamp.slice(5, 10)}</span>
            </span>
            <span className="hash">{shortId(c.oid)}</span>
          </button>
        )
      }),
    [
      indices,
      rows,
      active,
      refs,
      base.branch,
      rowHeight,
      showSelected,
      shortcut,
      compareCommits,
      showLabels,
      dateFormat,
      shortDate,
      t,
      year,
      list,
    ],
  )
  return (
    <>
      <div className="panel-title workspace-title border-b">
        {children}
        {!hidden && (
          <div className="log-actions flex items-center gap-1">
            <Tool
              label={t('定位到 HEAD', 'Go to HEAD')}
              caption={t('定位', 'HEAD')}
              icon={LocateFixed}
              onClick={locate}
            />
            <Tool
              label={t('切换提交顺序', 'Toggle order')}
              caption={t('排序', 'Sort')}
              icon={ascending ? ArrowUpWideNarrow : ArrowDownWideNarrow}
              onClick={() => setAscending(!ascending)}
            />
            <Tool
              label={t('提交详情', 'Commit details')}
              caption={t('详情', 'Details')}
              icon={PanelBottom}
              aria-pressed={showDetails}
              onClick={toggleDetails}
            />
            <Menu
              trigger={
                <Tool icon={Ellipsis} label={t('日志选项', 'Log options')} caption={t('更多', 'More')} />
              }
            >
              <Option chosen={showLabels} onClick={() => toggleLog('showLabels')}>
                {t('显示引用标签', 'Show ref labels')}
              </Option>
              <Option chosen={showHash} onClick={() => toggleLog('showHash')}>
                {t('显示哈希列', 'Show hash column')}
              </Option>
              <Option chosen={showDetails} onClick={toggleDetails}>
                {t('显示提交详情', 'Show commit details')}
              </Option>
              <Option chosen={matchCase} onClick={() => setMatchCase(!matchCase)}>
                {t('区分大小写', 'Match case')}
              </Option>
              <Option chosen={regex} onClick={() => setRegex(!regex)}>
                {t('正则表达式', 'Regular expression')}
              </Option>
            </Menu>
          </div>
        )}
      </div>
      <div
        className="log-history min-h-0 min-w-0 flex-1 flex-col"
        style={{ display: hidden ? 'none' : 'flex' }}
      >
        <div className="filters">
          <label className={'log-search' + (error === 'invalid_regex' ? ' error' : '')}>
            <Search size={15} />
            <input
              aria-invalid={error === 'invalid_regex'}
              maxLength={4096}
              id="log-search"
              aria-label={t('文本或哈希', 'Text or hash')}
              placeholder={t('文本或哈希', 'Text or hash')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) setQuery('')
              }}
            />
            {query && (
              <Tool
                label={t('清空搜索', 'Clear')}
                caption={t('清空', 'Clear')}
                icon={X}
                onClick={() => setQuery('')}
              />
            )}
            <Tool
              className="mode"
              icon={CaseSensitive}
              label={t('区分大小写', 'Match case')}
              caption={t('大小写', 'Case')}
              aria-pressed={matchCase}
              onClick={() => setMatchCase(!matchCase)}
            />
            <Tool
              className="mode"
              icon={Regex}
              label={t('正则表达式', 'Regular expression')}
              caption={t('正则', 'Regex')}
              aria-pressed={regex}
              onClick={() => setRegex(!regex)}
            />
          </label>
          <Menu
            trigger={filterButton(GitBranch, t('分支', 'Branch'), filter ? shortRef(filter) : undefined)}
          >
            <Option onClick={() => setFilter(null)} chosen={!filter}>
              {t('全部引用', 'All refs')}
            </Option>
            <Option chosen={filter === 'HEAD'} onClick={() => setFilter('HEAD')}>
              HEAD
            </Option>
            {!!references.length && <BranchPicker s={s} filter={filter} onBranch={setFilter} autoFocus />}
          </Menu>
          <Menu onOpenChange={loadFacets} trigger={filterButton(UserRound, t('作者', 'Author'), author)}>
            <Option onClick={() => setAuthor('')} chosen={!author}>
              {t('所有作者', 'All authors')}
            </Option>
            {!facets
              ? waiting
              : facets.authors.map((a) => (
                  <Option key={a} chosen={a === author} onClick={() => setAuthor(a)}>
                    {a}
                  </Option>
                ))}
          </Menu>
          <Menu
            trigger={filterButton(
              CalendarDays,
              t('日期', 'Date'),
              days ? dateOptions.get(days) : undefined,
            )}
          >
            {[...dateOptions].map(([n, label]) => (
              <Option key={n} chosen={days === n} onClick={() => setDays(n)}>
                {label}
              </Option>
            ))}
          </Menu>
          <Menu onOpenChange={loadFacets} trigger={filterButton(Folder, t('路径', 'Path'), directory)}>
            <Option chosen={!directory} onClick={() => setDirectory('')}>
              {t('所有路径', 'All paths')}
            </Option>
            {!facets
              ? waiting
              : facets.directories.map((path) => (
                  <Option key={path} chosen={path === directory} onClick={() => setDirectory(path)}>
                    {path}
                  </Option>
                ))}
          </Menu>
          <Tool
            icon={RotateCcw}
            label={t('重置筛选', 'Reset filters')}
            caption={t('重置', 'Reset')}
            disabled={!filtered && !ascending && !matchCase && !regex}
            onClick={locate}
          />
        </div>
        <div className="log-row column-labels">
          <GitCommitHorizontal className="ml-3" size={16} />
          <span>{t('提交消息', 'Message')}</span>
          <span>{t('作者', 'Author')}</span>
          <span className="date">{t('日期', 'Date')}</span>
          <span className="hash">{t('哈希', 'Hash')}</span>
        </div>
        <div
          ref={list}
          aria-busy={loading}
          className="log-scroll min-h-0 flex-1 overflow-auto"
          role="listbox"
          aria-label={t('提交日志', 'Commit history')}
        >
          {previous !== null && (
            <button disabled={loading} className="load-more" onClick={() => void load(previous, 'newer')}>
              {t('还有 ' + start + ' 条更新的记录 · 向前加载', start + ' newer commits · Load previous')}
            </button>
          )}
          <ContextMenu.Root
            key={historyKey}
            onOpenChange={(open) => {
              if (!open) setContext(undefined)
            }}
          >
            <ContextMenu.Trigger asChild>
              <div className="relative" style={{ height: rows.length * rowHeight }}>
                <Graph indices={indices} rows={rows} head={base.oid} height={rowHeight} />
                {entries}
              </div>
            </ContextMenu.Trigger>
            {context && (
              <LogMenu
                key={context.oid}
                s={s}
                commit={context}
                actions={actions}
                branch={() => onBranch(context.oid)}
                compare={() => compare(context.oid, ':worktree')}
                go={go}
              />
            )}
          </ContextMenu.Root>
          {loading ? (
            <p className="empty">{t('正在读取日志…', 'Reading history…')}</p>
          ) : error ? (
            <p className="empty">{explain(t, error)}</p>
          ) : !rows.length ? (
            <p className="empty">
              {filtered
                ? t('未找到符合筛选条件的提交', 'No matching commits')
                : t('暂无提交', 'No commits yet')}
            </p>
          ) : null}
          {more && !loading && !error && (
            <button className="load-more" onClick={() => void load(start + page.length, 'older')}>
              {t('已载入 ' + page.length + ' 条 · 加载更多', 'Loaded ' + page.length + ' · Load more')}
            </button>
          )}
        </div>
        {showDetails && active && (
          <Details
            key={active.oid}
            id={id}
            commit={active}
            open={openFile}
            branch={branchFromActive}
            compare={compareCommits}
          />
        )}
      </div>
    </>
  )
}
