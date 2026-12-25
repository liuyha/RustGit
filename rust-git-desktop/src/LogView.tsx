import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  CaseSensitive,
  Regex,
  Ellipsis,
  RotateCcw,
  Check,
  ChevronDown,
  Copy,
  GitBranch,
  GitBranchPlus,
  GitCommitHorizontal,
  LocateFixed,
  PanelBottom,
  Search,
  Tag,
  X,
} from 'lucide-react'
import { bounds, type Facets } from './logFilter'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { FileIcon } from './FileIcon'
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
function Graph({
  rows,
  head,
  height,
}: {
  rows: ReturnType<typeof graphLanes>
  head: string | null
  height: number
}) {
  const positions = new Map(
    rows.map((c, i) => [c.oid, { x: 14 + Math.min(4, c.lane) * 9, y: (i + 0.5) * height }]),
  )
  return (
    <svg
      width="54"
      height={rows.length * height}
      className="pointer-events-none absolute top-0 left-0"
      aria-hidden
    >
      {rows.map((c) => {
        const { x, y } = positions.get(c.oid)!
        return (
          <g key={c.oid}>
            {c.parents.map((oid) => {
              const p = positions.get(oid)
              if (!p) return null
              const d = Math.sign(p.y - y) * height
              const start = c.lane ? p.y - d : y
              const bend = start + d / 2
              const path =
                'M' +
                x +
                ' ' +
                y +
                'V' +
                start +
                'C' +
                [x, bend, p.x, bend, p.x, start + d].join(' ') +
                'V' +
                p.y
              return (
                <path key={oid} d={path} fill="none" strokeWidth="1.6" stroke={palette[c.lane % 5]} />
              )
            })}
          </g>
        )
      })}
      {rows.map((c) => {
        const { x, y } = positions.get(c.oid)!
        return (
          <circle
            key={c.oid}
            cx={x}
            cy={y}
            r={c.oid === head ? 5 : 3.2}
            fill={c.oid === head ? 'var(--color-background)' : palette[c.lane % 5]}
            stroke={palette[c.lane % 5]}
            strokeWidth="2"
          />
        )
      })}
    </svg>
  )
}

function Details({
  id,
  commit,
  open,
  branch,
}: {
  id: string
  commit: Commit
  open: (path: string, oid: string) => void
  branch: () => void
}) {
  const t = useText()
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
          <span className="truncate text-xs text-muted-foreground">
            {new Date(commit.timestamp * 1000).toLocaleString(t.locale === 'zh' ? 'zh-CN' : 'en-GB', {
              hour12: false,
            })}
          </span>
          <Menu
            trigger={
              <button className="tool ml-auto" aria-label={t('详情选项', 'Detail options')}>
                <Ellipsis size={16} />
              </button>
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
          </Menu>
          <Tool
            icon={GitBranchPlus}

            label={t('从此处新建分支', 'New branch from here')}
            onClick={branch}
          />
        </div>
        <div className="whitespace-pre-wrap break-words leading-normal">
          <strong>{commit.title}</strong>
          {commit.body && <p className="mt-1">{commit.body}</p>}
        </div>
        <button
          className="copy-hash mt-2 flex items-center gap-1"
          title={commit.oid}
          onClick={() => copy(commit.oid, t('提交号', 'Commit hash'), t)}
        >
          <Copy size={13} />
          {shortId(commit.oid)}
        </button>
      </section>
      <section className="changed min-h-0 overflow-auto border-l">
        <div className="mb-2 flex items-center gap-2 px-2 font-medium">
          {t('变更文件', 'Changed files')}
          <span className="text-xs text-muted-foreground">{files?.length}</span>
          {commit.parents.length > 1 && (
            <span className="text-xs text-muted-foreground">{t('与第一父提交比较', 'First parent')}</span>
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
}

type Props = {
  toggleLog: (option: 'showHash' | 'showLabels') => void
  s: Session
  filter: string | null
  setFilter: (v: string | null) => void
  update: (v: Partial<View>) => void
  open: (path: string, oid: string) => void
  onBranch: (oid: string) => void
}
export function LogView({ s, toggleLog, filter, setFilter, update, open, onBranch }: Props) {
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
  const request = useRef(0)
  const list = useRef<HTMLDivElement>(null)
  const [matchCase, setMatchCase] = useState(false)
  const [regex, setRegex] = useState(false)
  const [directory, setDirectory] = useState('')
  const [facets, setFacets] = useState<Facets>()
  const [facetsError, setFacetsError] = useState('')
  const facetRequest = useRef(0)
  const { showLabels, showHash, compact } = s.catalog.settings
  const rowHeight = compact ? 24 : 28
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
  const historyKey = JSON.stringify([id, base, references])
  useEffect(() => {
    setFacets(undefined)
    setFacetsError('')
    return () => {
      facetRequest.current++
    }
  }, [historyKey])
  function loadFacets(open: boolean) {
    if (!open || facets) return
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
    try {
      const next = await api.history(id, filter, offset, {
        anchor: direction === 'initial' && !filtered && !ascending ? (base.oid ?? undefined) : undefined,
        text: query,
        author,
        matchCase,
        regex,
        directory,
        ascending,
        ...bounds(days),
      })
      if (token !== request.current) return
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
        setSelected(
          direction === 'initial' &&
            !filtered &&
            !ascending &&
            next.commits.some((c) => c.oid === base.oid)
            ? base.oid!
            : (next.commits[0]?.oid ?? ''),
        )
        if (list.current) list.current.scrollTop = 0
      }
    } catch (e) {
      if (token === request.current) setError(String(e))
    } finally {
      if (token === request.current) setLoading(false)
    }
  }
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
  }, [historyKey, filter, query, author, directory, days, matchCase, regex, ascending])
  useEffect(() => {
    resetConditions()
  }, [id, base.branch, base.oid])
  const rows = useMemo(
    () => (ascending ? graphLanes([...page].reverse()).reverse() : graphLanes(page)),
    [page, ascending],
  )
  const active = rows.find((c) => c.oid === selected) ?? rows[0]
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
    setSelected(base.oid ?? '')
    requestAnimationFrame(() =>
      list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  useEffect(() => {
    if (rows.length && !loading && !filtered && !ascending && selected === base.oid)
      list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [loading, selected, base.oid, filtered, ascending, rows])
  const toggleDetails = () => update({ details: !details || terminal !== 'hidden', terminal: 'hidden' })
  const showDetails = details && terminal === 'hidden'
  return (
    <>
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
              if (e.key === 'Escape') setQuery('')
            }}
          />
          {query && <Tool label={t('清空搜索', 'Clear')} icon={X} onClick={() => setQuery('')} />}
          <Tool
            className="mode"
            icon={CaseSensitive}
            label={t('区分大小写', 'Match case')}
            aria-pressed={matchCase}
            onClick={() => setMatchCase(!matchCase)}
          />
          <Tool
            className="mode"
            icon={Regex}
            label={t('正则表达式', 'Regular expression')}
            aria-pressed={regex}
            onClick={() => setRegex(!regex)}
          />
        </label>
        <Menu
          trigger={
            <button className="filter" aria-pressed={!!filter}>
              <span className="truncate">{filter ? shortRef(filter) : t('分支', 'Branch')}</span>
              <ChevronDown size={12} />
            </button>
          }
        >
          <Option onClick={() => setFilter(null)} chosen={!filter}>
            {t('全部引用', 'All refs')}
          </Option>
          {['HEAD', ...references.map((r) => r.name)].map((r) => (
            <Option key={r} chosen={filter === r} onClick={() => setFilter(r)}>
              {shortRef(r)}
            </Option>
          ))}
        </Menu>
        <Menu
          onOpenChange={loadFacets}
          trigger={
            <button className="filter" aria-label={t('作者', 'Author')} aria-pressed={!!author}>
              <span className="truncate">{author || t('作者', 'Author')}</span>
              <ChevronDown size={12} />
            </button>
          }
        >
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
          trigger={
            <button className="filter" aria-pressed={!!days}>
              <span className="truncate">{days ? dateOptions.get(days) : t('日期', 'Date')}</span>
              <ChevronDown size={12} />
            </button>
          }
        >
          {[...dateOptions].map(([n, label]) => (
            <Option key={n} chosen={days === n} onClick={() => setDays(n)}>
              {label}
            </Option>
          ))}
        </Menu>
        <Menu
          onOpenChange={loadFacets}
          trigger={
            <button
              className="filter"
              aria-label={t('路径', 'Path')}
              aria-pressed={!!directory}
              title={directory || undefined}
            >
              <span className="truncate">{directory || t('路径', 'Path')}</span>
              <ChevronDown size={12} />
            </button>
          }
        >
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
          disabled={!filtered && !ascending && !matchCase && !regex}
          onClick={locate}
        />
        <Tool label={t('定位到 HEAD', 'Go to HEAD')} icon={LocateFixed} onClick={locate} />
        <Tool
          label={t('切换提交顺序', 'Toggle order')}
          icon={ascending ? ArrowUpWideNarrow : ArrowDownWideNarrow}
          onClick={() => setAscending(!ascending)}
        />
        <Tool
          label={t('提交详情', 'Commit details')}
          icon={PanelBottom}
          aria-pressed={showDetails}
          onClick={toggleDetails}
        />
        <Menu
          trigger={
            <button className="tool" aria-label={t('日志选项', 'Log options')}>
              <Ellipsis size={16} />
            </button>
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
      <div className="log-row column-labels">
        <GitCommitHorizontal className="ml-3" size={16} />
        <span>{t('提交说明', 'Message')}</span>
        <span>{t('作者', 'Author')}</span>
        <span className="date">{t('日期', 'Date')}</span>
        <span className="hash">{t('哈希', 'Hash')}</span>
      </div>
      <div
        ref={list}
        className="log-scroll min-h-0 flex-1 overflow-auto"
        role="listbox"
        aria-label={t('提交日志', 'Commit history')}
      >
        {previous !== null && (
          <button disabled={loading} className="load-more" onClick={() => void load(previous, 'newer')}>
            {t('还有 ' + start + ' 条更新的记录 · 向前加载', start + ' newer commits · Load previous')}
          </button>
        )}
        <div className="relative">
          <Graph rows={rows} head={base.oid} height={rowHeight} />
          {rows.map((c, index) => {
            const labels = refs.get(c.oid) ?? []
            const name = labels[0]
            const current = name === 'refs/heads/' + base.branch
            const tag = name?.startsWith('refs/tags/')
            const date = new Date(c.timestamp * 1000)
            return (
              <button
                key={c.oid}
                role="option"
                className={'log-row entry' + (c.parents.length > 1 ? ' merge' : '')}
                style={{ height: rowHeight }}
                aria-selected={active === c}
                title={c.title + '\n' + c.oid}
                tabIndex={active === c ? 0 : -1}
                onClick={() => setSelected(c.oid)}
                onDoubleClick={() => update({ details: true, terminal: 'hidden' })}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const n = e.key === 'ArrowDown' ? index + 1 : index - 1
                    if (rows[n]) {
                      setSelected(rows[n].oid)
                      list.current?.querySelectorAll<HTMLButtonElement>('[role=option]')[n]?.focus()
                    }
                  } else if (e.key === 'Enter') {
                    e.preventDefault()
                    update({ details: true, terminal: 'hidden' })
                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'c')
                    void copy(c.oid, t('提交号', 'Commit hash'), t)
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
                <span
                  className="date truncate"
                  title={date.toLocaleString(t.locale === 'zh' ? 'zh-CN' : 'en-GB')}
                >
                  {date
                    .toLocaleString('sv-SE')
                    .slice(0, 16)
                    .slice(date.getFullYear() === new Date().getFullYear() ? 5 : 0)}
                </span>
                <span className="hash">{shortId(c.oid)}</span>
              </button>
            )
          })}
        </div>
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
          open={open}
          branch={() => onBranch(active.oid)}
        />
      )}
    </>
  )
}
