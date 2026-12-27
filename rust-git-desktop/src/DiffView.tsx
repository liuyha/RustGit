import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Columns2, Copy, Ellipsis, Rows3, Search, X } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { FileIcon } from './FileIcon'
import {
  alignDiff,
  findDiffMatches,
  highlightPairs,
  maxDiffRows,
  parseDiff,
  selectedDiffStats,
  type DiffLine,
  type Highlight,
} from './diff'
import { useText } from './localeContext'
import { copy, Menu, Option, Select, Tool } from './ui'
import { useEventCallback } from './useEventCallback'
import './diff-view.css'

const noHunks: number[] = []

function Row({
  line,
  side,
  highlights,
  matches,
  start,
}: {
  line?: DiffLine
  side?: 'before' | 'after'
  highlights: ReturnType<typeof highlightPairs>
  matches: ReturnType<typeof findDiffMatches>
  start: boolean
}) {
  const t = useText()
  if (!line) return <div className="diff-line" data-mark="empty" />
  if (line.mark === 'meta' || line.mark === 'hunk')
    return <div className={'patch-info ' + line.mark}>{line.text}</div>
  return (
    <div className="diff-line" data-mark={line.mark} data-start={start || undefined}>
      {side !== 'after' && <span>{line.before}</span>}
      {side !== 'before' && <span>{line.after}</span>}
      <span className="diff-sign">{line.mark}</span>
      <code>
        {matches.get(line)?.map((text, i) =>
          i % 2 ? (
            <mark key={i} data-hit={line.mark === ' ' && side === 'after' ? undefined : ''}>
              {text}
            </mark>
          ) : (
            text
          ),
        ) ??
          highlights.get(line)?.map((p, i) => (p.changed ? <b key={i}>{p.text}</b> : p.text)) ??
          line.text}
        {line.noNewline && (
          <em className="ml-3 text-xs text-muted-foreground">
            {t('文件末尾无换行', 'No newline at end of file')}
          </em>
        )}
      </code>
    </div>
  )
}

export function DiffView({
  path,
  patch,
  split,
  close,
  source,
  chunks,
  indexView,
  tools,
  labels,
  accept,
  loading,
}: {
  path: string
  patch: string
  split: boolean
  close?: () => void
  source?: string
  tools?: ReactNode
  labels?: [string, string]
  accept?: (hunk: number) => void
  loading?: boolean
  indexView?: { full: boolean; setFull: (full: boolean) => void }
  chunks?: {
    chosen: boolean
    selected?: number[]
    change: (indices: number[], total: number, stats: [number, number]) => void
  }
}) {
  const t = useText()
  const [paired, setPaired] = useState(split)
  const [wrap, setWrap] = useState(true)
  const [headers, setHeaders] = useState(false)
  const [highlight, setHighlight] = useState<Highlight>('words')
  const [query, setQuery] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const body = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => parseDiff(patch), [patch])
  const aligned = useMemo(() => alignDiff(parsed.lines), [parsed])
  const rows = paired ? aligned : parsed.lines
  const long = parsed.truncated || rows.length > maxDiffRows
  const highlights = useMemo(
    () => highlightPairs(aligned, long ? 'lines' : highlight),
    [aligned, highlight, long],
  )
  const starts = useMemo(
    () =>
      new Set(
        parsed.lines.filter(
          (l, i, lines) => (l.mark === '-' || l.mark === '+') && !['-', '+'].includes(lines[i - 1]?.mark),
        ),
      ),
    [parsed],
  )
  const plain = useMemo<DiffLine>(() => ({ mark: ' ', text: patch }), [patch])
  const matches = useMemo(
    () => findDiffMatches(long ? [plain] : parsed.lines, query),
    [long, plain, parsed, query],
  )
  const indices = useMemo(() => parsed.lines.filter((l) => l.mark === 'hunk').map((_, i) => i), [parsed])
  const picks = chunks?.chosen ? (chunks.selected ?? indices) : noHunks
  const selectable = !!chunks && indices.length > 1 && !long
  const choose = useEventCallback((selected: number[], total: number) =>
    chunks?.change(selected, total, selectedDiffStats(parsed.lines, selected)),
  )
  const content = useMemo(() => {
    if (long)
      return (
        <pre className="p-3">
          {matches.get(plain)?.map((text, i) =>
            i % 2 ? (
              <mark data-hit="" key={i}>
                {text}
              </mark>
            ) : (
              text
            ),
          ) ?? patch}
        </pre>
      )
    const included = new Set(picks)
    let hunk = 0
    const render = (line?: DiffLine, side?: 'before' | 'after', key?: number) => (
      <Row
        key={key}
        line={line}
        side={side}
        matches={matches}
        highlights={highlights}
        start={!!line && starts.has(line)}
      />
    )
    return rows.map((line, i) => {
      if (Array.isArray(line))
        return (
          <div key={i} className="diff-pair">
            {render(line[0], 'before')}
            {render(line[1], 'after')}
          </div>
        )
      if (!headers && line.mark === 'meta' && /^(diff --git |index |--- |[+]{3} |={8,}$)/.test(line.text))
        return null
      if (line.mark !== 'hunk' || (!selectable && !accept)) return render(line, undefined, i)
      const n = hunk++
      if (accept)
        return (
          <div key={i} className="patch-info hunk flex items-center gap-2">
            <span className="min-w-0 flex-1">{line.text}</span>
            <button
              className="shrink-0 font-sans font-medium"
              aria-label={t('应用左侧代码块 ', 'Apply left hunk ') + (n + 1)}
              onClick={() => accept(n)}
            >
              {t('应用左侧 →', 'Apply left →')}
            </button>
          </div>
        )
      return (
        <label
          key={i}
          className="flex items-center gap-2 bg-muted px-3 py-1 cursor-pointer font-mono text-primary"
        >
          <Checkbox
            aria-label={t('提交代码块 ', 'Include hunk ') + (n + 1)}
            checked={included.has(n)}
            onCheckedChange={(v) =>
              choose(v === true ? [...picks, n] : picks.filter((x) => x !== n), indices.length)
            }
          />
          {line.text}
        </label>
      )
    })
  }, [
    long,
    patch,
    rows,
    selectable,
    picks,
    indices,
    choose,
    t,
    matches,
    plain,
    headers,
    highlights,
    starts,
    accept,
  ])
  const [hits, setHits] = useState(0)
  useEffect(() => {
    setAt(0)
    body.current?.querySelector('[data-current]')?.removeAttribute('data-current')
    const marks = body.current?.querySelectorAll('[data-hit]')
    setHits(marks?.length ?? 0)
    if (query && marks?.length) {
      marks[0].scrollIntoView({ block: 'center' })
      marks[0].setAttribute('data-current', '')
      setAt(1)
    }
  }, [patch, query, paired, headers])
  const jump = useEventCallback((step: number) => {
    const list = body.current?.querySelectorAll<HTMLElement>(query ? '[data-hit]' : '[data-start]')
    if (!list?.length) return
    const n = !at && step < 0 ? list.length - 1 : (at - 1 + step + list.length) % list.length
    body.current?.querySelector('[data-current]')?.removeAttribute('data-current')
    list[n].setAttribute('data-current', '')
    list[n].scrollIntoView({ block: 'center' })
    setAt(n + 1)
  })
  const find = () => {
    setQuery((q) => q ?? '')
    requestAnimationFrame(() => search.current?.select())
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !body.current?.getClientRects().length ||
        body.current.closest('[inert]') ||
        body.current.closest('[role=dialog]') !==
          document.querySelector('[role=dialog]:not([aria-hidden=true])')
      )
        return
      if (e.key === 'F7') jump(e.shiftKey ? -1 : 1)
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') find()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('keydown', keys, true)
    return () => document.removeEventListener('keydown', keys, true)
  }, [jump])
  const count = query ? hits : long ? 0 : starts.size
  return (
    <section className="git-diff">
      <div className="diff-header flex min-w-0 shrink-0 items-center gap-2 border-b px-3 py-2">
        <FileIcon path={path} />
        <strong className="truncate text-left" dir="rtl" title={path}>
          <bdi>{path}</bdi>
        </strong>
        {source && (
          <span className="diff-directory truncate text-xs text-muted-foreground">{source}</span>
        )}
        <span className="ml-auto text-green-600">+{parsed.added}</span>
        <span className="text-red-600">−{parsed.removed}</span>
        {!parsed.truncated && aligned.length <= maxDiffRows && (
          <div className="diff-modes flex">
            <button
              title={t('统一', 'Unified')}
              aria-label={t('统一', 'Unified')}
              aria-pressed={!paired}
              onClick={() => setPaired(false)}
            >
              <Rows3 size={14} />
              <span className="icon-label">{t('统一', 'Unified')}</span>
            </button>
            <button
              title={t('左右对照', 'Side by side')}
              aria-label={t('左右对照', 'Side by side')}
              aria-pressed={paired}
              onClick={() => setPaired(true)}
            >
              <Columns2 size={14} />
              <span className="icon-label">{t('左右对照', 'Side by side')}</span>
            </button>
          </div>
        )}
        {close && (
          <Tool
            icon={X}
            label={t('关闭差异', 'Close diff')}
            caption={t('关闭', 'Close')}
            onClick={close}
          />
        )}
      </div>
      <div className="diff-controls">
        {(!long || !!query) && (
          <>
            <Tool
              icon={ArrowUp}
              label={t('上一处差异 (Shift+F7)', 'Previous difference (Shift+F7)')}
              caption={t('上一处', 'Prev')}
              onClick={() => jump(-1)}
              disabled={!count}
            />
            <span className="diff-count">
              {at}/{count}
              {query && hits === 5000 && '+'}
            </span>
            <Tool
              icon={ArrowDown}
              label={t('下一处差异 (F7)', 'Next difference (F7)')}
              caption={t('下一处', 'Next')}
              onClick={() => jump(1)}
              disabled={!count}
            />
          </>
        )}
        <Tool
          icon={Search}
          label={t('查找差异文本', 'Find in diff')}
          caption={t('查找', 'Find')}
          aria-pressed={query !== null}
          onClick={() => (query === null ? find() : setQuery(null))}
        />
        {long && (
          <span className="text-xs text-muted-foreground">
            {t(
              `超过 ${maxDiffRows} 行，已用纯文本显示完整补丁`,
              `Over ${maxDiffRows} rows. Showing the full patch as plain text.`,
            )}
          </span>
        )}
        {!long && (
          <Select
            aria-label={t('高亮方式', 'Highlight changes')}
            value={highlight}
            onChange={(e) => setHighlight(e.target.value as Highlight)}
          >
            <option value="words">{t('按词', 'Words')}</option>
            <option value="chars">{t('按字符', 'Characters')}</option>
            <option value="lines">{t('按行', 'Lines')}</option>
          </Select>
        )}
        {tools}
        <Menu
          trigger={
            <button
              title={t('差异选项', 'Diff options')}
              aria-label={t('差异选项', 'Diff options')}
              className="diff-more"
            >
              <Ellipsis size={15} />
            </button>
          }
        >
          <Option chosen={wrap} onClick={() => setWrap(!wrap)}>
            {t('自动换行', 'Soft wraps')}
          </Option>
          {!long && (
            <Option chosen={headers} onClick={() => setHeaders(!headers)}>
              {t('显示补丁文件头', 'Show patch headers')}
            </Option>
          )}
          <Option icon={Copy} disabled={!patch} onClick={() => void copy(patch, t('差异', 'Diff'), t)}>
            {t('复制当前差异', 'Copy current diff')}
          </Option>
        </Menu>
      </div>
      {query !== null && (
        <div className="diff-controls">
          <input
            autoFocus
            ref={search}
            className="panel-search"
            type="text"
            maxLength={512}
            value={query}
            placeholder={t('查找差异文本', 'Find in diff')}
            aria-label={t('查找差异文本', 'Find in diff')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jump(e.shiftKey ? -1 : 1)
              else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setQuery(null)
                body.current?.focus()
              }
            }}
          />
          <Tool icon={X} label={t('关闭查找', 'Close search')} onClick={() => setQuery(null)} />
        </div>
      )}
      {paired && !long && labels && (
        <div className="diff-columns">
          {labels.map((label, i) => (
            <span className="truncate" title={label} key={i}>
              {label}
            </span>
          ))}
        </div>
      )}
      {indexView && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/40 px-3 py-1.5 text-xs">
          <div className="diff-modes flex">
            <button aria-pressed={!indexView.full} onClick={() => indexView.setFull(false)}>
              {t('已暂存版本', 'Staged version')}
            </button>
            <button aria-pressed={indexView.full} onClick={() => indexView.setFull(true)}>
              {t('全部工作区改动', 'All working changes')}
            </button>
          </div>
          <span className="text-muted-foreground">
            {t(
              '仅提交已暂存版本，未暂存改动会保留。',
              'Only the staged version is committed. Unstaged edits stay local.',
            )}
          </span>
        </div>
      )}
      {selectable && (
        <div className="flex items-center gap-3 border-b bg-muted/40 px-3 py-1.5 text-xs">
          <strong>
            {t('本次提交', 'Include')} · {picks.length}/{indices.length} {t('个代码块', 'hunks')}
          </strong>
          <button className="text-primary" onClick={() => choose(indices, indices.length)}>
            {t('选择整个文件', 'Whole file')}
          </button>
          <button className="text-primary" onClick={() => choose([], indices.length)}>
            {t('清空', 'Clear')}
          </button>
        </div>
      )}
      <div
        ref={body}
        className="diff-body select-text"
        data-wrap={wrap}
        tabIndex={0}
        key={path + String(paired)}
      >
        {content}
        {!long && !rows.length && (
          <p className="empty">
            {loading
              ? t('正在读取…', 'Loading…')
              : t('与基准版本没有内容差异', 'No content changes from the base version')}
          </p>
        )}
      </div>
    </section>
  )
}
