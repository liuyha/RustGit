import { useMemo, useState } from 'react'
import { Columns2, Rows3, X } from 'lucide-react'
import { FileIcon } from './FileIcon'
import { alignDiff, parseDiff, selectedDiffStats, type DiffLine } from './diff'
import { useText } from './localeContext'
import { Tool } from './ui'
import './diff-view.css'

function Row({ line, side }: { line?: DiffLine; side?: 'before' | 'after' }) {
  const t = useText()
  if (!line) return <div className="diff-line" data-mark="empty" />
  if (line.mark === 'meta' || line.mark === 'hunk')
    return <div className={'patch-info ' + line.mark}>{line.text}</div>
  return (
    <div className="diff-line" data-mark={line.mark}>
      {side !== 'after' && <span>{line.before}</span>}
      {side !== 'before' && <span>{line.after}</span>}
      <span className="diff-sign">{line.mark}</span>
      <code>
        {line.text}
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
}: {
  path: string
  patch: string
  split: boolean
  close?: () => void
  source?: string
  indexView?: { full: boolean; setFull: (full: boolean) => void }
  chunks?: {
    chosen: boolean
    selected?: number[]
    change: (indices: number[], total: number, stats: [number, number]) => void
  }
}) {
  const t = useText()
  const [paired, setPaired] = useState(split)
  const parsed = useMemo(() => parseDiff(patch), [patch])
  const rows = useMemo(() => (paired ? alignDiff(parsed.lines) : parsed.lines), [paired, parsed])
  const long = rows.length > 5000
  const hunkLines = parsed.lines.filter((l) => l.mark === 'hunk')
  const indices = hunkLines.map((_, i) => i)
  const picks = chunks?.chosen ? (chunks.selected ?? indices) : []
  const selectable = chunks && hunkLines.length > 1 && !long
  const choose = (selected: number[], total: number) =>
    chunks?.change(selected, total, selectedDiffStats(parsed.lines, selected))
  return (
    <section className="git-diff">
      <div className="flex min-w-0 shrink-0 items-center gap-2 border-b px-3 py-2">
        <FileIcon path={path} />
        <strong className="truncate" title={path}>
          {path}
        </strong>
        {source && (
          <span className="diff-directory truncate text-xs text-muted-foreground">{source}</span>
        )}
        <span className="ml-auto text-green-600">+{parsed.added}</span>
        <span className="text-red-600">−{parsed.removed}</span>
        {!long && (
          <div className="diff-modes flex">
            <button
              aria-label={t('统一', 'Unified')}
              aria-pressed={!paired}
              onClick={() => setPaired(false)}
            >
              <Rows3 size={14} />
              <span>{t('统一', 'Unified')}</span>
            </button>
            <button
              aria-label={t('左右对照', 'Side by side')}
              aria-pressed={paired}
              onClick={() => setPaired(true)}
            >
              <Columns2 size={14} />
              <span>{t('左右对照', 'Side by side')}</span>
            </button>
          </div>
        )}
        {close && <Tool icon={X} label={t('关闭差异', 'Close diff')} onClick={close} />}
      </div>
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
      <div className="diff-body select-text" tabIndex={0} key={String(paired)}>
        {long ? (
          <pre className="p-3">{patch}</pre>
        ) : (
          rows.map((line, i) =>
            Array.isArray(line) ? (
              <div key={i} className="diff-pair">
                <Row line={line[0]} side="before" />
                <Row line={line[1]} side="after" />
              </div>
            ) : selectable && line.mark === 'hunk' ? (
              (() => {
                const n = hunkLines.indexOf(line)
                return (
                  <label
                    key={i}
                    className="flex items-center gap-2 bg-muted px-3 py-1 cursor-pointer font-mono text-primary"
                  >
                    <input
                      type="checkbox"
                      aria-label={t('提交代码块 ', 'Include hunk ') + (n + 1)}
                      checked={picks.includes(n)}
                      onChange={(e) =>
                        choose(
                          e.target.checked ? [...picks, n] : picks.filter((x) => x !== n),
                          indices.length,
                        )
                      }
                    />
                    {line.text}
                  </label>
                )
              })()
            ) : (
              <Row key={i} line={line} />
            ),
          )
        )}
        {!rows.length && (
          <p className="empty">
            {t('与基准版本没有内容差异', 'No content changes from the base version')}
          </p>
        )}
      </div>
    </section>
  )
}
