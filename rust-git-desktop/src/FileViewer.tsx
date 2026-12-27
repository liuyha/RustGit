import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns2,
  Copy,
  Eye,
  FileDiff,
  ListTree,
  Search,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from './api'
import type { SourceJump } from './search'
import { explain } from './errors'
import { expandDetails, renderMarkdown } from './markdown'
import { MarkdownPreview } from './MarkdownPreview'
import { highlight } from './syntax'
import { fileLanguage, type Change, type FileCommit, type BlameRange } from './workspace'
import { BlameGutter, FileCommitBar, SourceMenu } from './SourceHistory'
import { Tool, copy } from './ui'
import { useText } from './localeContext'
import { modifier } from './platform'
import './file-viewer.css'

// A one-character query in a 2 MiB file must not produce millions of DOM ranges.
const matchLimit = 5000

// Map literal matches onto the rendered text, even when a match crosses syntax spans.
function findRanges(code: HTMLElement, query: string | SourceJump) {
  const text = code.textContent
  if (!text) return []
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text
  let start = 0
  function position(index: number): [Text, number] {
    while (index > start + node.length) {
      start += node.length
      node = walker.nextNode() as Text
    }
    return [node, index - start]
  }
  function span(from: number, to: number) {
    const range = document.createRange()
    range.setStart(...position(from))
    range.setEnd(...position(to))
    return range
  }
  if (typeof query !== 'string') {
    // Use the rendered text: highlighted HTML normalizes CRLF to LF.
    let row = 0
    for (let line = 1; line < query.line; line++) {
      const newline = text.indexOf('\n', row)
      if (newline < 0) break
      row = newline + 1
    }
    const newline = text.indexOf('\n', row)
    const end = newline < 0 ? text.length : newline
    const from = Math.min(row + query.column - 1, end)
    return [span(from, query.length ? Math.min(from + query.length, end) : end)]
  }
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  const ranges: Range[] = []
  for (const match of text.matchAll(pattern)) {
    ranges.push(span(match.index, match.index + match[0].length))
    if (ranges.length === matchLimit) break
  }
  return ranges
}

type ViewerProps = {
  repo: { id: string; name: string; changes: Change[]; project: string[] }
  jump?: SourceJump
  onJumped: () => void
  onFile: (path: string) => void
  annotated: boolean
  setAnnotated: (enabled: boolean) => void
  source: string
  path: string
  fontSize: number
  lineNumbers: boolean
  onDiff: (change: Change) => void
  compare: () => void
}

export function FileViewer({
  repo,
  jump,
  onJumped,
  source,
  path,
  fontSize,
  lineNumbers,
  onFile,
  onDiff,
  compare,
  annotated,
  setAnnotated,
}: ViewerProps) {
  const t = useText()
  const find = t('在文件中查找', 'Find in file')
  const [commit, setCommit] = useState<FileCommit | null>()
  const [error, setError] = useState('')
  const [ranges, setRanges] = useState<BlameRange[]>()
  useEffect(() => {
    let active = true
    api
      .fileCommit(repo.id, path)
      .then((result) => {
        if (active) setCommit(result)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [repo.id, path])

  useEffect(() => {
    if (!annotated || ranges) return
    let active = true
    api
      .fileBlame(repo.id, path, source)
      .then((result) => {
        if (active) setRanges(result)
      })
      .catch((e) => {
        if (!active) return
        toast.error(explain(t, e))
        setAnnotated(false)
      })
    return () => {
      active = false
    }
  }, [repo.id, path, source, annotated, setAnnotated, t, ranges])

  const language = fileLanguage(path)
  const markdown = useMemo(
    () => (language === 'markdown' ? renderMarkdown(path, source) : null),
    [language, path, source],
  )
  const [split, setSplit] = useState(annotated || !!jump)
  const [outline, setOutline] = useState(true)
  const showSource = !markdown || split
  const hasOutline = !split && !!markdown?.headings.length
  const markup = useMemo(
    () => (showSource ? highlight(language, source) : undefined),
    [showSource, language, source],
  )
  const numbers = useMemo(() => {
    if (!showSource || !lineNumbers) return ''
    const lines = source.split('\n', 100_001)
    return lines.length > 100_000 ? '' : lines.map((_, i) => i + 1).join('\n')
  }, [source, lineNumbers, showSource])
  const change = repo.changes.find((file) => file.path === path)
  const raw = useRef<HTMLElement>(null)
  const rendered = useRef<HTMLElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const sourceView = useRef<HTMLDivElement>(null)
  const previewView = useRef<HTMLDivElement>(null)
  const code = showSource ? raw : rendered
  const viewport = showSource ? sourceView : previewView
  const input = useRef<HTMLInputElement>(null)
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Range[]>([])
  const [destination, setDestination] = useState<Range>()
  const [index, setIndex] = useState(0)
  const menu = {
    source,
    compare,
    annotated,
    toggle: () => {
      if (markdown) setSplit(true)
      setAnnotated(!annotated)
    },
  }

  useLayoutEffect(() => {
    if (!markdown || !raw.current) return
    // The Markdown grammar treats a whole fence as one token. Keep its delimiters verbatim.
    for (const block of raw.current.querySelectorAll('.hljs-code')) {
      const lines = block.textContent.split('\n')
      const lang = lines[0].match(/^(?:`{3,}|~{3,})\s*(\S+)/)?.[1]
      if (!lang || lines.length < 3) continue
      const tokens = highlight(lang, lines.slice(1, -1).join('\n'))
      if (!tokens) continue
      const body = document.createElement('span')
      body.innerHTML = tokens.__html
      block.replaceChildren(lines[0] + '\n', body, '\n' + lines.at(-1))
    }
  }, [markdown, markup])

  useLayoutEffect(() => {
    const left = sourceView.current
    const right = previewView.current
    if (!left || !right) return
    // Ignore only scroll events caused by moving the opposite pane.
    let follower: HTMLElement | undefined
    let syncedTop = 0
    function sync(from: HTMLElement, to: HTMLElement) {
      if (from === follower && from.scrollTop === syncedTop) return
      const extent = from.scrollHeight - from.clientHeight
      if (extent > 0) {
        follower = to
        to.scrollTop = (from.scrollTop / extent) * (to.scrollHeight - to.clientHeight)
        syncedTop = to.scrollTop
      }
    }
    const fromSource = () => sync(left, right)
    const fromPreview = () => sync(right, left)
    fromPreview()
    left.addEventListener('scroll', fromSource)
    right.addEventListener('scroll', fromPreview)
    return () => {
      left.removeEventListener('scroll', fromSource)
      right.removeEventListener('scroll', fromPreview)
    }
  }, [split])

  useLayoutEffect(() => {
    if (!jump) return
    if (!showSource) {
      setSplit(true)
      return
    }
    setFinding(false)
    setDestination(findRanges(raw.current!, jump)[0])
    sourceView.current?.focus({ preventScroll: true })
    onJumped()
  }, [jump, showSource, onJumped])

  function openFind() {
    setDestination(undefined)
    const selection = window.getSelection()
    if (selection?.anchorNode && code.current?.contains(selection.anchorNode)) {
      const selected = selection.toString()
      if (selected && !selected.includes('\n')) setQuery(selected)
    }
    setFinding(true)
    input.current?.select()
  }

  function closeFind() {
    setFinding(false)
    viewport.current?.focus()
  }

  function next(delta: number) {
    if (matches.length) setIndex((i) => (i + matches.length + delta) % matches.length)
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !viewport.current?.getClientRects().length ||
        viewport.current.closest('[inert]') ||
        document.querySelector('[role="dialog"], .source-menu')
      )
        return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openFind()
      } else if (e.key === 'Escape' && finding) {
        e.preventDefault()
        closeFind()
      }
    }
    document.addEventListener('keydown', shortcut, true)
    return () => document.removeEventListener('keydown', shortcut, true)
  }, [finding, viewport, code])

  useEffect(() => {
    setIndex(0)
    setMatches(finding && query && code.current ? findRanges(code.current, query) : [])
  }, [finding, query, source, code])

  useEffect(() => {
    if (!matches.length || !CSS.highlights) return
    CSS.highlights.set('source-matches', new Highlight(...matches))
    return () => {
      CSS.highlights.delete('source-matches')
    }
  }, [matches])

  useEffect(() => {
    const active = destination ?? matches[index]
    const view = viewport.current
    if (!active || !view?.contains(active.endContainer)) return
    const element = active.endContainer.parentElement
    expandDetails(element)
    const horizontal = element?.closest<HTMLElement>('pre, table') ?? view
    if (CSS.highlights) CSS.highlights.set('source-current', new Highlight(active))
    const reveal = () => {
      const box = view.getBoundingClientRect()
      const hit = active.getBoundingClientRect()
      if (hit.top < box.top || hit.bottom > box.top + view.clientHeight)
        view.scrollTop += hit.top - box.top - view.clientHeight / 2
      const edge = horizontal.getBoundingClientRect().left
      const left = edge + (gutter.current?.offsetWidth ?? 0)
      if (hit.left < left + 8 || hit.right > edge + horizontal.clientWidth)
        horizontal.scrollLeft += hit.left - left - 28
    }
    reveal()
    // Font and line height can change through inherited CSS while a search is active.
    const observer = new ResizeObserver(reveal)
    observer.observe(view)
    if (gutter.current) observer.observe(gutter.current)
    if (code.current) observer.observe(code.current)
    return () => {
      observer.disconnect()
      CSS.highlights?.delete('source-current')
    }
  }, [destination, index, matches, fontSize, lineNumbers, viewport, code])

  return (
    <section
      className="file-viewer flex min-h-0 min-w-0 flex-1 flex-col bg-white"
      style={{ '--viewer-code-size': fontSize + 'px' } as CSSProperties}
      aria-label={t('文件内容：', 'File contents: ') + path}
    >
      <div className="source-toolbar flex h-[33px] shrink-0 items-center gap-1 border-b bg-[#f9fafb] px-2 text-xs text-muted-foreground">
        {hasOutline && (
          <Tool
            label={
              outline ? t('隐藏目录', 'Hide table of contents') : t('显示目录', 'Show table of contents')
            }
            caption={t('目录', 'Contents')}
            icon={ListTree}
            aria-expanded={outline}
            aria-pressed={outline}
            onClick={() => setOutline(!outline)}
          />
        )}
        <div className="source-breadcrumbs" title={repo.name + '/' + path}>
          {[repo.name, ...path.split('/')].map((part, i) => (
            <span key={i}>
              {i > 0 && <ChevronRight size={12} />}
              <span className="truncate">{part}</span>
            </span>
          ))}
        </div>
        {markdown && (
          <div
            className="diff-modes flex"
            role="group"
            aria-label={t('Markdown 显示模式', 'Markdown display mode')}
          >
            <button
              title={t('查看模式', 'Preview')}
              aria-label={t('查看模式', 'Preview')}
              aria-pressed={!split}
              onClick={() => {
                setSplit(false)
                setAnnotated(false)
              }}
            >
              <Eye size={14} />
              <span className="icon-label">{t('查看', 'Preview')}</span>
            </button>
            <button
              title={t('源码 + 查看', 'Source + Preview')}
              aria-label={t('源码 + 查看', 'Source + Preview')}
              aria-pressed={split}
              onClick={() => setSplit(true)}
            >
              <Columns2 size={14} />
              <span className="icon-label">{t('源码 + 查看', 'Source + Preview')}</span>
            </button>
          </div>
        )}
        {change && (
          <Tool
            label={t('查看差异', 'Show diff')}
            caption={t('差异', 'Diff')}
            icon={FileDiff}
            onClick={() => onDiff(change)}
          />
        )}
        <Tool
          label={t('复制文件内容', 'Copy file contents')}
          caption={t('复制', 'Copy')}
          icon={Copy}
          onClick={() => copy(source, t('文件内容', 'File contents'), t)}
        />
        <Tool
          label={find + ' (' + modifier + 'F)'}
          caption={t('查找', 'Find')}
          icon={Search}
          aria-pressed={finding}
          onClick={finding ? closeFind : openFind}
        />
      </div>
      <FileCommitBar
        commit={commit}
        status={
          error
            ? explain(t, error)
            : commit === undefined
              ? t('正在读取提交记录…', 'Loading commit…')
              : undefined
        }
      />
      {finding && (
        <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1">
          <div className="panel-search flex min-w-0 flex-1 items-center gap-2 px-2">
            <Search size={14} className="text-muted-foreground" />
            <input
              ref={input}
              autoFocus
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 outline-none"
              aria-label={find}
              placeholder={find}
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) next(e.shiftKey ? -1 : 1)
              }}
            />
            <span
              aria-live="polite"
              className={
                'shrink-0 text-xs ' + (matches.length ? 'text-muted-foreground' : 'text-destructive')
              }
            >
              {query &&
                (matches.length
                  ? index + 1 + ' / ' + matches.length + (matches.length === matchLimit ? '+' : '')
                  : t('未找到结果', 'No results'))}
            </span>
          </div>
          <Tool
            label={t('上一个匹配项', 'Previous match') + ' (Shift+Enter)'}
            caption={t('上一个', 'Prev')}
            icon={ChevronUp}
            disabled={!matches.length}
            onClick={() => next(-1)}
          />
          <Tool
            label={t('下一个匹配项', 'Next match') + ' (Enter)'}
            caption={t('下一个', 'Next')}
            icon={ChevronDown}
            disabled={!matches.length}
            onClick={() => next(1)}
          />
          <Tool
            label={t('关闭查找', 'Close find') + ' (Esc)'}
            caption={t('关闭', 'Close')}
            icon={X}
            onClick={closeFind}
          />
        </div>
      )}
      <div className="file-panes" data-split={!!markdown && split}>
        {showSource && (
          <SourceMenu {...menu} code={raw}>
            <div className="source-viewport" ref={sourceView} tabIndex={0} aria-label={path}>
              <div className="source-gutter" ref={gutter}>
                {annotated &&
                  (ranges ? (
                    <BlameGutter ranges={ranges} />
                  ) : (
                    <div className="source-blame" role="status">
                      {t('正在追溯…', 'Annotating…')}
                    </div>
                  ))}
                {numbers && (
                  <pre className="source-numbers" aria-hidden>
                    {numbers}
                  </pre>
                )}
              </div>
              <code className="source-text syntax" ref={raw} dangerouslySetInnerHTML={markup}>
                {markup ? undefined : source}
              </code>
            </div>
          </SourceMenu>
        )}
        {markdown && (
          <MarkdownPreview
            id={repo.id}
            doc={markdown}
            outline={hasOutline && outline}
            viewport={previewView}
            content={rendered}
            menu={menu}
            onFile={(file) => {
              if (repo.project.includes(file)) onFile(file)
              else toast.info(t('仓库中未找到文件', 'File not found in repository') + ' · ' + file)
            }}
          />
        )}
      </div>
    </section>
  )
}
