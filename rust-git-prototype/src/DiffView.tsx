import { useState } from 'react'
import { ArrowRight, Columns2, Rows3, X } from 'lucide-react'
import { FileIcon } from '@/FileIcon'
import { readDiff, type Line } from './projectFiles'
import { useText } from './localeContext'
import './diff-view.css'

type Props = {
  path: string
  fontSize: number
  defaultSplit: boolean
  status: 'M' | 'A' | 'D' | '?'
  revision?: string
  added?: number
  removed?: number
  onClose: () => void
}

// Keep unchanged context aligned across both panes, even for unequal replacement blocks.
function align(lines: Line[]) {
  const pairs: [Line | undefined, Line | undefined][] = []
  const removed: Line[] = [],
    added: Line[] = []
  function flush() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      pairs.push([removed[i], added[i]])
    }
    removed.length = added.length = 0
  }
  for (const line of lines) {
    if (line.mark === '-') removed.push(line)
    else if (line.mark === '+') added.push(line)
    else {
      flush()
      pairs.push([line, line])
    }
  }
  flush()
  return pairs
}

const token =
  /('[^']*'|"[^"]*"|\b(?:import|export|default|from|const|return|function|interface|async|await|true|false|pub|fn|use|struct|impl|match|if|def|not|for|in|assert)\b)/g

function CodeLine({ line, side }: { line?: Line; side?: 'before' | 'after' }) {
  return (
    <div className="diff-line" data-mark={line?.mark ?? 'empty'}>
      {side !== 'after' && <span>{line?.before}</span>}
      {side !== 'before' && <span>{line?.after}</span>}
      <span className="diff-sign">{line?.mark}</span>
      <code>
        {line?.text.split(token).map((part, i) =>
          i % 2 === 0 ? (
            part
          ) : (
            <span key={i} className={/^['"]/.test(part) ? 'text-[#247637]' : 'text-[#3155b8]'}>
              {part}
            </span>
          ),
        )}
      </code>
    </div>
  )
}

export function DiffView({
  path,
  status,
  revision,
  added,
  removed,
  fontSize,
  defaultSplit,
  onClose,
}: Props) {
  const t = useText()
  const unified = t('统一', 'Unified')
  const sideBySide = t('左右对照', 'Side by side')
  const [split, setSplit] = useState(defaultSplit)
  const { lines, before, after } = readDiff(path, status)
  const additions = added ?? lines.length - before
  const deletions = removed ?? lines.length - after
  const excerpt = additions !== lines.length - before || deletions !== lines.length - after
  const slash = path.lastIndexOf('/')
  const base = !before ? t('新文件', 'New file') : revision ? revision + '^' : 'HEAD'
  return (
    <section className="git-diff">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[#dfe1e5] px-3">
        <FileIcon path={path} />
        <span title={path} className="truncate font-semibold">
          {path.slice(slash + 1)}
        </span>
        <span className="diff-directory truncate text-xs text-[#687180]">
          {path.slice(0, Math.max(0, slash))}
        </span>

        <div
          className="diff-modes ml-auto flex shrink-0"
          role="group"
          aria-label={t('差异视图', 'Diff mode')}
        >
          <button
            type="button"
            title={unified}
            aria-label={unified}
            aria-pressed={!split}
            onClick={() => setSplit(false)}
          >
            <Rows3 size={14} />
            <span>{unified}</span>
          </button>
          <button
            type="button"
            title={sideBySide}
            aria-label={sideBySide}
            aria-pressed={split}
            onClick={() => setSplit(true)}
          >
            <Columns2 size={14} />
            <span>{sideBySide}</span>
          </button>
        </div>
        <button
          type="button"
          aria-label={t('关闭差异视图', 'Close diff')}
          className="shrink-0 rounded p-1.5 hover:bg-[#e8ebef]"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[#dfe1e5] bg-[#f7f8fa] px-4 text-xs text-[#525866]">
        <span className="truncate">{base}</span>
        <ArrowRight size={14} />
        <span className="truncate">{revision || t('工作区', 'Working Tree')}</span>
        <span className="ml-auto font-mono text-[#23723b]">+{additions}</span>
        <span className="font-mono text-[#b43b43]">−{deletions}</span>
      </div>
      <div
        className="diff-body"
        style={{ fontSize }}
        tabIndex={0}
        aria-label={t('文件变更', 'File changes')}
      >
        <div className="flex items-center justify-between bg-[#edf4ff] px-4 py-1 text-xs text-[#486892]">
          @@ -{before ? 1 : 0},{before} +{after ? 1 : 0},{after} @@
          {excerpt && <span className="font-sans">{t('节选', 'Excerpt')}</span>}
        </div>
        {split
          ? align(lines).map(([left, right], i) => (
              <div className="diff-pair" key={i}>
                <CodeLine line={left} side="before" />
                <CodeLine line={right} side="after" />
              </div>
            ))
          : lines.map((line, i) => <CodeLine key={i} line={line} />)}
      </div>
    </section>
  )
}
