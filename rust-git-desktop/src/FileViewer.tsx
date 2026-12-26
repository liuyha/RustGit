import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, ChevronUp, Copy, FileDiff, Search, X } from 'lucide-react'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import ini from 'highlight.js/lib/languages/ini'
import json from 'highlight.js/lib/languages/json'
import markdown from 'highlight.js/lib/languages/markdown'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import { toast } from 'sonner'
import { api } from './api'
import { explain } from './errors'
import { filename, type Change, type FileCommit, type BlameRange } from './workspace'
import { BlameGutter, FileCommitBar, SourceMenu } from './SourceHistory'
import { Tool, copy } from './ui'
import { useText } from './localeContext'
import { modifier } from './platform'
import './file-viewer.css'

const grammars = { bash, css, ini, json, markdown, python, rust, typescript, xml, yaml }
for (const [name, grammar] of Object.entries(grammars)) hljs.registerLanguage(name, grammar)
hljs.registerAliases(['tsx', 'js', 'jsx'], { languageName: 'typescript' })
hljs.registerAliases(['less'], { languageName: 'css' })
hljs.registerAliases(['editorconfig', 'npmrc'], { languageName: 'ini' })

function highlight(path: string, text: string) {
  const name = filename(path)
  const language = name.startsWith('.env')
    ? 'ini'
    : name === 'pre-commit'
      ? 'bash'
      : name.split('.').pop()!
  if (text.length > 200_000 || !hljs.getLanguage(language)) return undefined
  return { __html: hljs.highlight(text, { language }).value }
}

// A one-character query in a 2 MiB file must not produce millions of DOM ranges.
const matchLimit = 5000

// Map literal matches onto the rendered text, even when a match crosses syntax spans.
function findRanges(code: HTMLElement, query: string) {
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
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
  const ranges: Range[] = []
  for (const match of (code.textContent ?? '').matchAll(pattern)) {
    const range = document.createRange()
    range.setStart(...position(match.index))
    range.setEnd(...position(match.index + match[0].length))
    ranges.push(range)
    if (ranges.length === matchLimit) break
  }
  return ranges
}

type ViewerProps = {
  repo: { id: string; name: string; changes: Change[] }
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
  source,
  path,
  fontSize,
  lineNumbers,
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

  const markup = useMemo(() => highlight(path, source), [path, source])
  const numbers = useMemo(() => {
    if (!lineNumbers) return ''
    const lines = source.split('\n', 100_001)
    return lines.length > 100_000 ? '' : lines.map((_, i) => i + 1).join('\n')
  }, [source, lineNumbers])
  const change = repo.changes.find((file) => file.path === path)
  const code = useRef<HTMLElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Range[]>([])
  const [index, setIndex] = useState(0)

  function openFind() {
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
  }, [finding])

  useEffect(() => {
    setIndex(0)
    setMatches(finding && query && code.current ? findRanges(code.current, query) : [])
  }, [finding, query, source])

  useEffect(() => {
    if (!matches.length || !CSS.highlights) return
    CSS.highlights.set('source-matches', new Highlight(...matches))
    return () => {
      CSS.highlights.delete('source-matches')
    }
  }, [matches])

  useEffect(() => {
    const active = matches[index]
    const view = viewport.current
    if (!active || !view) return
    if (CSS.highlights) CSS.highlights.set('source-current', new Highlight(active))
    const reveal = () => {
      const box = view.getBoundingClientRect()
      const hit = active.getBoundingClientRect()
      if (hit.top < box.top || hit.bottom > box.top + view.clientHeight)
        view.scrollTop += hit.top - box.top - view.clientHeight / 2
      const left = box.left + (gutter.current?.offsetWidth ?? 0)
      if (hit.left < left + 8 || hit.right > box.left + view.clientWidth)
        view.scrollLeft += hit.left - left - 28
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
  }, [index, matches, fontSize, lineNumbers])

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-white"
      aria-label={t('文件内容：', 'File contents: ') + path}
    >
      <div className="flex h-[33px] shrink-0 items-center gap-1 border-b bg-[#f9fafb] px-2 text-xs text-muted-foreground">
        <div className="source-breadcrumbs" title={repo.name + '/' + path}>
          {[repo.name, ...path.split('/')].map((part, i) => (
            <span key={i}>
              {i > 0 && <ChevronRight size={12} />}
              <span className="truncate">{part}</span>
            </span>
          ))}
        </div>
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
          <div className="flex h-[27px] min-w-0 flex-1 items-center gap-2 rounded border border-input px-2 focus-within:border-primary">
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
      <SourceMenu
        compare={compare}
        code={code}
        source={source}
        annotated={annotated}
        toggle={() => setAnnotated(!annotated)}
      >
        <div
          className="source-viewport"
          style={{ fontSize }}
          ref={viewport}
          tabIndex={0}
          aria-label={path}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && code.current) {
              e.preventDefault()
              window.getSelection()?.selectAllChildren(code.current)
            }
          }}
        >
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
          <code className="source-text" ref={code} dangerouslySetInnerHTML={markup}>
            {markup ? undefined : source}
          </code>
        </div>
      </SourceMenu>
    </section>
  )
}
