import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  CaseSensitive,
  ChevronRight,
  CircleChevronDown,
  CircleDot,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  LoaderCircle,
  Regex,
  Search,
  Settings,
  Tag,
  WholeWord,
  X,
} from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { native } from './api'
import { explain } from './errors'
import { FileIcon } from './FileIcon'
import { useText } from './localeContext'
import { fileQuery, findFiles, matchScore, type SourcePosition } from './search'
import { searchActions } from './searchActions'
import { filterSettingsTree, settingsPages, settingsPath, type SettingsPage } from './settingsTree'
import type { ToolbarProps } from './Toolbar'
import { RepoIcon } from './ui'
import { useDoubleShift } from './useDoubleShift'
import { useSearchResults, type SearchTab } from './useSearchResults'
import { filename, parent, shortId, shortRef } from './workspace'
import './search-everywhere.css'

type Props = {
  toolbar: ToolbarProps
  recent?: string[]
  close: () => void
  onFile: (path: string, position?: SourcePosition) => void
  onDiff: (path: string) => void
  onHistory: (ref: string | null, oid?: string) => void
  onSettings: (page: SettingsPage) => void
}

type Item = {
  name: string
  icon: ReactNode
  detail?: string
  shortcut?: string
  score: number
  run: () => void
  checkout?: () => void
  more?: boolean
}

function highlight(value: string, term: string) {
  if (!term) return value
  const positions: number[] = []
  if (!Number.isFinite(matchScore(value, term, positions))) return value
  const parts: ReactNode[] = []
  let start = 0
  for (let i = 0; i < positions.length; i++) {
    const from = positions[i]
    while (positions[i + 1] === positions[i] + 1) i++
    parts.push(value.slice(start, from), <mark key={from}>{value.slice(from, positions[i] + 1)}</mark>)
    start = positions[i] + 1
  }
  return [...parts, value.slice(start)]
}

export function SearchEverywhere({
  toolbar: a,
  recent,
  close,
  onFile,
  onDiff,
  onHistory,
  onSettings,
}: Props) {
  const t = useText()
  const { s, catalog } = a
  const title = t('随处搜索', 'Search Everywhere')
  const labels = {
    all: t('全部', 'All'),
    classes: t('类', 'Classes'),
    files: t('文件', 'Files'),
    symbols: t('符号', 'Symbols'),
    actions: t('操作', 'Actions'),
    git: 'Git',
    text: t('文本', 'Text'),
  }
  const tabs: SearchTab[] = s
    ? ['all', 'classes', 'files', 'symbols', 'actions', 'git', 'text']
    : ['all', 'actions', 'git']
  const [tab, setTab] = useState<SearchTab>('all')
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState({ matchCase: false, wholeWord: false, regex: false })
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(60)
  const [selection, setSelection] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const ime = useRef({ composing: false, endedAt: -Infinity })
  const list = useRef<HTMLDivElement>(null)
  const previous = useRef(document.activeElement)
  const executing = useRef(false)
  const all = tab === 'all'
  const value = tab === 'text' ? query : query.trim()
  const settingsOnly = (all || tab === 'actions') && value.startsWith('/')
  const term = (settingsOnly ? value.slice(1) : value).toLowerCase()
  const { path, position } = fileQuery(value)
  const filesOnly = (all || tab === 'files') && !!position
  const resultsFromRepo = useSearchResults(
    settingsOnly || filesOnly ? undefined : s?.workspace.id,
    tab,
    value,
    options,
  )
  const showFiles = !!s && !settingsOnly && (all || tab === 'files')
  const deleted = useMemo(
    () =>
      new Set(
        s?.snapshot.changes
          .filter((change) => change.status.includes('D') && change.fingerprint)
          .map((change) => change.path),
      ),
    [s?.snapshot.changes],
  )
  const files = useMemo(() => {
    if (!s || !showFiles) return []
    const paths = [...new Set([...(recent ?? []), ...s.saved.view.tabs.slice().reverse()])]
    if (all && !path && paths.length) {
      const project = new Set(s.project)
      return paths.filter((p) => project.has(p)).map((p) => ({ path: p, name: filename(p), score: 0 }))
    }
    return findFiles(s.project, paths, path)
  }, [s, showFiles, all, path, recent])

  function reset() {
    setSelection('')
    setLimit(60)
    if (list.current) list.current.scrollTop = 0
    input.current?.focus()
  }
  function changeTab(next: SearchTab) {
    setTab(next)
    reset()
  }
  useDoubleShift(true, () => {
    if (all) setExpanded(!expanded)
    else changeTab('all')
  })

  const groups: { title: string; items: Item[]; more: boolean }[] = []
  const count = all && !expanded ? 5 : limit
  function add(title: string, items: Item[], total?: number) {
    const ranked = items.filter((i) => Number.isFinite(i.score)).sort((a, b) => a.score - b.score)
    if (!ranked.length) return
    groups.push({ title, items: ranked.slice(0, count), more: (total ?? ranked.length) > count })
  }
  const recentList = all && !value && (recent?.length || s?.saved.view.tabs.length)
  add(
    recentList ? t('最近的文件', 'Recent Files') : labels.files,
    files.slice(0, count).map(({ name, path, score }) => ({
      name,
      icon: <FileIcon path={path} />,
      detail: deleted.has(path)
        ? [parent(path), t('已删除', 'Deleted')].filter(Boolean).join(' · ')
        : parent(path),
      score,
      run: () => (deleted.has(path) ? onDiff(path) : onFile(path, position)),
    })),
    files.length,
  )

  if (!settingsOnly && !filesOnly && (all || tab === 'git')) {
    const order = new Map(catalog.recency.map((id, i) => [id, i]))
    const repos = catalog.workspaces
      .filter((w) => w.id !== s?.workspace.id)
      .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
    add(
      t('仓库', 'Repositories'),
      repos.map((w) => {
        const name = filename(w.root)
        return {
          name,
          score: Math.min(matchScore(name, term), matchScore(w.root, term) + 2),
          icon: <RepoIcon name={name} />,
          detail: w.root,
          run: () => a.select(w.id),
        }
      }),
    )
    if (s && (value || !all)) {
      add(
        t('分支和标签', 'Branches & Tags'),
        s.snapshot.references.map((ref) => {
          const name = shortRef(ref.name)
          const tag = ref.name.startsWith('refs/tags/')
          const current = ref.name === 'refs/heads/' + s.snapshot.base.branch
          const Icon = tag ? Tag : ref.name.startsWith('refs/remotes/') ? Globe : GitBranch
          return {
            name,
            icon: <Icon size={16} />,
            detail: (current ? 'HEAD · ' : '') + shortId(ref.oid),
            score: matchScore(name, term),
            run: () => onHistory(ref.name),
            checkout: tag || current ? undefined : () => a.branch(ref.name),
          }
        }),
      )
    }
  }
  if (!filesOnly && (all || tab === 'actions')) {
    if (!settingsOnly)
      add(
        labels.actions,
        searchActions(a, t, native).map(([zh, en, Icon, run, shortcut]) => ({
          name: t(zh, en),
          detail: term && t(en, zh).toLowerCase().includes(term) ? t(en, zh) : undefined,
          icon: <Icon size={16} />,
          run,
          shortcut,
          score: Math.min(matchScore(zh, term), matchScore(en, term)),
        })),
      )
    if (value || !all)
      add(
        t('设置', 'Settings'),
        settingsPages(filterSettingsTree(term, t.locale)).map((page) => {
          const names = settingsPath(page, t.locale).map((n) => n.label)
          const name = names.pop()!
          return {
            name,
            icon: <Settings size={16} />,
            score: Math.min(matchScore(name, term), 3) + (settingsOnly ? 0 : 1),
            detail: names.join(' › '),
            run: () => onSettings(page),
          }
        }),
      )
  }
  for (const kind of ['class', 'symbol', 'text'] as const) {
    const heading =
      kind === 'class'
        ? t('类与类型', 'Classes & Types')
        : kind === 'symbol'
          ? labels.symbols
          : labels.text
    add(
      heading,
      resultsFromRepo.hits
        .filter((hit) => hit.kind === kind)
        .map(({ name, path, line, column, length }) => ({
          name,
          detail: path + ':' + line,
          score: kind === 'text' ? 8 : Math.min(matchScore(name, term), 3),
          icon: <span className={'search-type ' + kind}>{kind[0].toUpperCase()}</span>,
          run: () => onFile(path, { line, column, length }),
        })),
    )
  }
  add(
    t('提交', 'Commits'),
    resultsFromRepo.commits.map((c) => ({
      name: c.title || shortId(c.oid),
      icon: <GitCommitHorizontal size={16} />,
      score: c.oid.startsWith(term) ? 0 : Math.min(matchScore(c.title, term), 4),
      detail: c.author + ' · ' + shortId(c.oid),
      run: () => onHistory(null, c.oid),
    })),
  )
  groups.sort((a, b) => a.items[0].score - b.items[0].score)
  const results: (Item & { id: string; category?: string })[] = groups.flatMap((group) =>
    group.items.map((item, i) => ({
      ...item,
      id: group.title + '-' + i,
      category: group.title,
    })),
  )
  const more = groups.find((group) => group.more)
  if (more)
    results.push({
      id: 'more',
      name: t('显示更多…', 'Show more…'),
      score: 0,
      icon: <CircleChevronDown size={15} />,
      more: true,
      run: () => {
        setSelection(more.title + '-' + count)
        if (all && !expanded) setExpanded(true)
        else setLimit(limit + 60)
      },
    })
  const index = Math.max(
    0,
    results.findIndex((item) => item.id === selection),
  )
  const selected = results[index]
  useLayoutEffect(() => {
    input.current
      ?.closest('[role=dialog]')
      ?.querySelector('[role=tab][aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab])
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [index, selected?.id])

  function open(item: Item, shift: boolean) {
    if (item.more) {
      item.run()
      return
    }
    executing.current = true
    close()
    if (shift && item.checkout) item.checkout()
    else item.run()
  }

  function key(event: KeyboardEvent) {
    if (ime.current.composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
      return
    const size = results.length
    const direction = event.key === 'ArrowUp' || event.key === 'PageUp' ? -1 : 1
    if (event.key === 'Tab') {
      changeTab(tabs[(tabs.indexOf(tab) + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length])
    } else if (event.key === 'Enter') {
      // WebKit can dispatch compositionend before the Enter that committed the text.
      if (event.repeat || event.timeStamp - ime.current.endedAt < 50) return
      if (selected) open(selected, event.shiftKey)
    } else if (size && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const next =
        event.metaKey || event.ctrlKey
          ? direction < 0
            ? 0
            : size - 1
          : (index + direction + size) % size
      setSelection(results[next].id)
    } else if (size && (event.key === 'PageUp' || event.key === 'PageDown')) {
      const row = list.current!.querySelector('[role=option]')!
      const page = Math.floor(list.current!.clientHeight / row.clientHeight)
      setSelection(results[Math.max(0, Math.min(size - 1, index + page * direction))].id)
    } else return
    event.preventDefault()
  }

  const hint = !value && (tab === 'classes' || tab === 'symbols' || tab === 'text')
  const match = filesOnly ? path.toLowerCase() : tab === 'text' && options.regex ? '' : term
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="search-everywhere"
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          input.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!executing.current && previous.current instanceof HTMLElement)
            previous.current.focus({ preventScroll: true })
        }}
        onEscapeKeyDown={(event) => {
          if (event.isComposing) event.preventDefault()
        }}
        onKeyDown={key}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <div className="search-scope">
          <div role="tablist" aria-label={t('搜索类别', 'Search categories')}>
            {tabs.map((scope) => (
              <button
                key={scope}
                role="tab"
                aria-selected={tab === scope}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => changeTab(scope)}
              >
                {labels[scope]}
              </button>
            ))}
          </div>
          {all && (
            <label
              title={t('再连按两次 Shift 展开或收起结果', 'Double Shift to expand or collapse results')}
            >
              <input
                type="checkbox"
                checked={expanded}
                tabIndex={-1}
                onChange={() => {
                  setExpanded(!expanded)
                  reset()
                }}
              />
              {t('展开结果', 'Show more results')}
            </label>
          )}
        </div>
        <div className="search-query">
          <Search size={18} />
          <input
            ref={input}
            role="combobox"
            onCompositionStart={() => {
              ime.current.composing = true
            }}
            onCompositionEnd={(event) => {
              ime.current = { composing: false, endedAt: event.timeStamp }
            }}
            onKeyUp={() => {
              ime.current.endedAt = -Infinity
            }}
            autoComplete="off"
            spellCheck={false}
            aria-autocomplete="list"
            aria-label={title}
            aria-controls="search-results"
            aria-expanded
            aria-activedescendant={selected ? 'search-result-' + index : undefined}
            placeholder={title}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              reset()
            }}
          />
          {resultsFromRepo.loading && <LoaderCircle size={15} className="animate-spin" />}
          {query && (
            <button
              aria-label={t('清空搜索', 'Clear search')}
              tabIndex={-1}
              onClick={() => {
                setQuery('')
                reset()
              }}
            >
              <X size={15} />
            </button>
          )}
          {tab === 'text' &&
            (
              [
                ['matchCase', CaseSensitive, t('区分大小写', 'Match case')],
                ['wholeWord', WholeWord, t('全字匹配', 'Whole words')],
                ['regex', Regex, t('正则表达式', 'Regex')],
              ] as const
            ).map(([option, Icon, label]) => (
              <button
                key={option}
                tabIndex={-1}
                aria-label={label}
                title={label}
                aria-pressed={options[option]}
                onClick={() => {
                  setOptions({ ...options, [option]: !options[option] })
                  reset()
                }}
              >
                <Icon size={17} />
              </button>
            ))}
        </div>
        <div
          className="search-list"
          ref={list}
          role="listbox"
          id="search-results"
          aria-label={labels[tab]}
        >
          {results.map((item, i) => (
            <div
              role="option"
              key={item.id}
              id={'search-result-' + i}
              aria-selected={i === index}
              aria-description={item.category}
              title={[item.name, item.detail].filter(Boolean).join(' — ')}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setSelection(item.id)}
              onClick={(event) => open(item, event.shiftKey)}
              className={item.more ? 'search-more' : undefined}
            >
              <span className="search-icon" aria-hidden>
                {item.icon}
              </span>
              <span className="search-name">{item.more ? item.name : highlight(item.name, match)}</span>
              {item.detail && (
                <span className="search-detail" dir="rtl">
                  <bdi>
                    {item.detail.toLowerCase().includes(match)
                      ? highlight(item.detail, match)
                      : item.detail}
                  </bdi>
                </span>
              )}
              {item.shortcut && <kbd>{item.shortcut}</kbd>}
            </div>
          ))}
          {!results.length && !resultsFromRepo.error && (
            <div className="search-empty" role="status">
              {hint ? <CircleDot size={20} /> : <Search size={20} />}
              {hint
                ? t('输入关键词开始搜索', 'Type to start searching')
                : resultsFromRepo.loading
                  ? t('正在搜索…', 'Searching…')
                  : t('未找到匹配项', 'No matches found')}
            </div>
          )}
          {resultsFromRepo.error && (
            <p role="alert" className="empty text-destructive">
              {explain(t, resultsFromRepo.error)}
            </p>
          )}
          {resultsFromRepo.more && (
            <p className="empty">
              {t('仅显示部分结果，请缩小搜索范围。', 'Showing partial results. Refine your search.')}
            </p>
          )}
        </div>
        <div className="search-footer">
          <kbd>↑ ↓</kbd> {t('选择', 'Select')}
          <kbd>Tab</kbd> {t('切换类别', 'Switch tab')}
          <kbd>Enter</kbd> {selected?.more ? t('展开', 'Expand') : t('打开', 'Open')}
          {selected?.checkout ? (
            <>
              <kbd>Shift+Enter</kbd>
              {t('检出…', 'Check out…')}
            </>
          ) : (
            <>
              <kbd>Esc</kbd>
              {t('关闭', 'Close')}
            </>
          )}
          {s && (
            <span className="ml-auto flex min-w-0 items-center gap-1">
              <ChevronRight size={13} />
              <span className="truncate">{filename(s.workspace.root)}</span>
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
