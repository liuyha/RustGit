import { memo, useState, type ReactElement, type RefObject } from 'react'
import { ContextMenu } from 'radix-ui'
import { Copy, EyeOff, GitCommitHorizontal, History, TextSelect } from 'lucide-react'
import type { BlameRange, FileCommit } from './fileHistory'
import { useText } from './localeContext'
import { copy } from './ui'

function dateText(timestamp: number, compact = false) {
  const date = new Date(timestamp * 1000)
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (compact) return [year, month, day].join('/')
  const pad = (n: number) => String(n).padStart(2, '0')
  return [year, pad(month), pad(day)].join('-') + ' ' + date.toTimeString().slice(0, 8)
}

function details(commit: FileCommit) {
  return [commit.author + '  ' + dateText(commit.timestamp), commit.title, commit.oid].join('\n')
}

export function FileCommitBar({ commit, status }: { commit?: FileCommit | null; status?: string }) {
  const t = useText()
  const label = t('文件最近一次提交', 'Last commit for this file')
  if (!commit)
    return (
      <div className="source-commit is-empty" aria-label={label} role="status">
        <GitCommitHorizontal size={16} />
        <span className="truncate" title={status}>
          {status ?? t('暂无提交记录', 'No commits yet')}
        </span>
      </div>
    )
  return (
    <div className="source-commit" role="group" aria-label={label} title={details(commit)}>
      <span className="author-mark" aria-hidden>
        {Array.from(commit.author)[0]?.toUpperCase() ?? '?'}
      </span>
      <span className="source-author truncate">{commit.author}</span>
      <span className="source-subject truncate">{commit.title}</span>
      <div className="source-revision">
        <button
          type="button"
          className="copy-hash"
          aria-label={t('复制提交号 ', 'Copy commit hash ') + commit.oid.slice(0, 8)}
          title={t('复制提交号', 'Copy commit hash') + '\n' + commit.oid}
          onClick={() => copy(commit.oid, t('提交号', 'Commit hash'), t)}
        >
          {commit.oid.slice(0, 8)}
        </button>
        <time className="truncate">{dateText(commit.timestamp)}</time>
      </div>
    </div>
  )
}

// Keep one text block per contiguous run, even in files with thousands of lines.
export const BlameGutter = memo(function BlameGutter({ ranges }: { ranges: BlameRange[] }) {
  const t = useText()
  return (
    <div className="source-blame" role="group" aria-label={t('Git 追溯注解', 'Git annotations')}>
      {ranges.map(({ commit, count, unknown }, i) => {
        const label = commit
          ? dateText(commit.timestamp, true) + ' ' + commit.author.slice(0, 48)
          : unknown
            ? t('无记录', 'No history')
            : t('未提交', 'Uncommitted')
        return (
          <div
            key={i}
            className={commit || unknown ? undefined : 'uncommitted'}
            title={commit ? details(commit) : label}
          >
            {(label + '\n').repeat(count)}
          </div>
        )
      })}
    </div>
  )
})

type MenuProps = {
  code: RefObject<HTMLElement | null>
  source: string
  annotated: boolean
  toggle: () => void
  children: ReactElement
}

export function SourceMenu({ code, source, annotated, toggle, children }: MenuProps) {
  const t = useText()
  const [selection, setSelection] = useState('')
  function capture(open: boolean) {
    if (!open) return
    const range = window.getSelection()
    setSelection(
      range?.rangeCount && code.current?.contains(range.getRangeAt(0).commonAncestorContainer)
        ? range.toString()
        : '',
    )
  }
  const text = selection ? t('所选文本', 'Selected text') : t('文件内容', 'File contents')
  return (
    <ContextMenu.Root onOpenChange={capture}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="source-menu" collisionPadding={6}>
          <ContextMenu.Item onSelect={() => void copy(selection || source, text, t)}>
            <Copy size={15} />
            {selection ? t('复制', 'Copy') : t('复制文件内容', 'Copy file contents')}
          </ContextMenu.Item>
          <ContextMenu.Item
            onSelect={() => code.current && window.getSelection()?.selectAllChildren(code.current)}
          >
            <TextSelect size={15} />
            {t('全选', 'Select all')}
          </ContextMenu.Item>
          <ContextMenu.Separator className="my-1 h-px bg-border" />
          <ContextMenu.Item disabled={!source} onSelect={toggle}>
            {annotated ? <EyeOff size={15} /> : <History size={15} />}
            {annotated
              ? t('隐藏 Git 追溯注解', 'Hide Git annotations')
              : t('使用 Git 追溯注解', 'Annotate with Git')}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}
