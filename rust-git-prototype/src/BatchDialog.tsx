import { useState, type DragEvent } from 'react'
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Ellipsis,
  GitBranch,
  GitMerge,
  GripVertical,
  Plus,
  RefreshCw,
  Sparkles,
  Split,
  TriangleAlert,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useText } from './localeContext'
import type { Text } from './locale'
import type { AiPrompt } from './aiPrompts'
import { previewBatchMessage, promptLabels } from './aiSettings'
import {
  batchMessage,
  mergeBatch,
  moveFile,
  newBatch,
  reorderBatch,
  type Batch,
  type CommitPlan,
} from './commitPlan'
import { DiffView } from './DiffView'
import { FileIcon } from './FileIcon'
import { directory, filename, type Change, type Repo } from './model'
import { countText, Menu, Option } from './ui'
import './batch-dialog.css'

type Props = {
  repo: Repo
  plan: CommitPlan
  planningPrompt: AiPrompt
  messagePrompt: AiPrompt
  language: string
  warnings: string[]
  error: string
  subjectLimit: number
  codeSize: number
  defaultSplit: boolean
  onChange: (batches: Batch[]) => void
  onClose: () => void
  onRegenerate: () => void
  onSubmit: (push: boolean) => void
}

function label(batch: Batch, index: number, t: Text) {
  const title = batch.message.split('\n')[0] || t('未填写说明', 'No message')
  return `${index + 1}. ${batch.enabled ? '' : t('（未勾选）', '(Unchecked) ')}${title}`
}

// A new batch always takes a proper subset from one source, preserving its inclusion state.
function SplitDialog({
  batches,
  initial,
  onClose,
  onChange,
}: Pick<Props, 'onClose' | 'onChange'> & { batches: Batch[]; initial: number }) {
  const t = useText()
  const [index, setIndex] = useState(initial)
  const [picked, setPicked] = useState<string[]>([])
  const source = batches[index]
  const remaining = source.paths.filter((path) => !picked.includes(path))
  function split() {
    const next = batches.slice()
    const created = newBatch(source.paths.filter((path) => picked.includes(path)))
    const message =
      source.message === batchMessage(source.paths) ? batchMessage(remaining) : source.message
    next.splice(
      index,
      1,
      { ...source, paths: remaining, message },
      { ...created, enabled: source.enabled },
    )
    onChange(next)
    onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto p-5">
        <DialogTitle className="text-base">{t('新建批次', 'New batch')}</DialogTitle>
        <DialogDescription>
          {t(
            '勾选要移到新批次的文件，原批次至少保留一个文件。',
            'Choose the files to move to a new batch. Keep at least one file in the original batch.',
          )}
        </DialogDescription>
        <select
          aria-label={t('来源批次', 'Source batch')}
          className="modal-input"
          value={index}
          onChange={(e) => {
            setIndex(Number(e.target.value))
            setPicked([])
          }}
        >
          {batches.map((batch, i) => (
            <option key={batch.id} value={i} disabled={batch.paths.length < 2}>
              {label(batch, i, t)}
            </option>
          ))}
        </select>
        <div className="rounded border p-1">
          {source.paths.map((path) => (
            <label key={path} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted">
              <Checkbox
                checked={picked.includes(path)}
                onCheckedChange={(on) =>
                  setPicked(on ? [...picked, path] : picked.filter((p) => p !== path))
                }
              />
              <FileIcon path={path} />
              <span className="break-all">{path}</span>
            </label>
          ))}
        </div>
        <DialogFooter className="flex-row justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            {t('取消', 'Cancel')}
          </Button>
          <Button size="sm" disabled={!picked.length || !remaining.length} onClick={split}>
            {t('新建批次', 'New batch')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function BatchDialog({
  repo,
  plan: { batches },
  planningPrompt,
  messagePrompt,
  language,
  warnings,
  error,
  subjectLimit,
  codeSize,
  defaultSplit,
  onChange,
  onClose,
  onRegenerate,
  onSubmit,
}: Props) {
  const t = useText()
  const labels = promptLabels(t.locale)
  const [diff, setDiff] = useState<Change>()
  const [split, setSplit] = useState<number>()
  const [replace, setReplace] = useState<Batch>()
  const [drag, setDrag] = useState<{ from: number; path?: string }>()
  const [over, setOver] = useState<number>()
  const enabled = batches.filter((batch) => batch.enabled)
  const count = enabled.reduce((total, batch) => total + batch.paths.length, 0)
  const firstGroup = batches.findIndex((batch) => batch.paths.length > 1)

  function edit(batch: Batch, patch: Partial<Batch>) {
    onChange(batches.map((item) => (item.id === batch.id ? { ...item, ...patch } : item)))
  }
  function start(e: DragEvent, from: number, path?: string) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-rustgit-plan', path ?? batches[from].id)
    setDrag({ from, path })
  }
  function clearDrag() {
    setDrag(undefined)
    setOver(undefined)
  }
  function drop(e: DragEvent, to: number) {
    if (!drag) return
    e.preventDefault()
    clearDrag()
    if (drag.from === to) return
    onChange(
      drag.path ? moveFile(batches, drag.path, batches[to].id) : reorderBatch(batches, drag.from, to),
    )
  }
  function targets(batch: Batch, path?: string) {
    return batches.map((target, i) => {
      if (target.id === batch.id) return null
      return (
        <Option
          key={target.id}
          icon={path ? ArrowRightLeft : GitMerge}
          onClick={() =>
            onChange(path ? moveFile(batches, path, target.id) : mergeBatch(batches, batch.id, target.id))
          }
        >
          <span className="block max-w-72 truncate" title={label(target, i, t)}>
            {label(target, i, t)}
          </span>
        </Option>
      )
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="batch-dialog">
        <header className="batch-heading">
          <DialogTitle className="text-base">{t('提交计划', 'Commit plan')}</DialogTitle>
          <DialogDescription className="flex min-w-0 items-center gap-1.5 text-xs">
            <span className="truncate" title={repo.path}>
              {repo.name}
            </span>
            <GitBranch size={14} />
            <span className="truncate" title={repo.branch}>
              {repo.branch}
            </span>
          </DialogDescription>
        </header>
        <div className="batch-scroll" onDragEnd={clearDrag}>
          <div className="flex flex-wrap items-center justify-between gap-1 py-2">
            <div className="min-w-0 space-y-1.5 text-xs text-muted-foreground">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="truncate" title={planningPrompt.name}>
                  {labels.batch} · <span className="text-foreground">{planningPrompt.name}</span>
                </span>
                <span className="truncate" title={messagePrompt.name}>
                  {labels.batchMessage} · <span className="text-foreground">{messagePrompt.name}</span>
                </span>
              </div>
              <p>
                {t(
                  '按文件路径模拟分组，按下列顺序提交',
                  'This demo groups files by path and commits them in the order shown.',
                )}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-primary"
              disabled={firstGroup < 0}
              onClick={() => setSplit(firstGroup)}
            >
              <Plus /> {t('新建批次', 'New batch')}
            </Button>
          </div>
          {warnings.length > 0 && (
            <div className="batch-warnings text-amber-700" role="status">
              <TriangleAlert size={15} className="mt-0.5" />
              <ul>
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
          <ol className="batch-list">
            {batches.map((batch, index) => {
              const titleLength = batch.message.split('\n', 1)[0].length
              const number = index + 1
              const highlight = drag && over === index && index !== drag.from
              return (
                <li
                  key={batch.id}
                  className="batch-group"
                  data-checked={batch.enabled}
                  data-drop={
                    highlight ? (drag.path ? 'file' : index < drag.from ? 'before' : 'after') : undefined
                  }
                  onDragOver={(e) => {
                    if (!drag) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    setOver(index)
                  }}
                  onDragLeave={(e) => {
                    if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
                      setOver(undefined)
                    }
                  }}
                  onDrop={(e) => drop(e, index)}
                >
                  <div className="batch-row">
                    <span
                      className="batch-grip"
                      draggable
                      onDragStart={(e) => start(e, index)}
                      title={t('拖动调整批次顺序', 'Drag to reorder batches')}
                    >
                      <GripVertical size={16} />
                    </span>
                    <Checkbox
                      aria-label={t(`提交第 ${number} 批`, `Commit batch ${number}`)}
                      checked={batch.enabled}
                      onCheckedChange={(on) => edit(batch, { enabled: !!on })}
                    />
                    <span className="batch-number">{String(number).padStart(2, '0')}</span>
                    <textarea
                      rows={Math.min(5, batch.message.split('\n').length)}
                      spellCheck={false}
                      aria-label={t(`第 ${number} 批提交说明`, `Commit message for batch ${number}`)}
                      aria-invalid={batch.enabled && !batch.message.trim()}
                      placeholder={t('填写提交说明', 'Enter a commit message')}
                      value={batch.message}
                      onChange={(e) => edit(batch, { message: e.target.value })}
                    />
                    {titleLength > subjectLimit && (
                      <span
                        className="text-xs text-amber-700"
                        title={t('标题超过建议长度', 'Title exceeds the recommended length')}
                      >
                        {titleLength}/{subjectLimit}
                      </span>
                    )}
                    <Menu
                      trigger={
                        <button
                          className="tool"
                          aria-label={t(`第 ${number} 批操作`, `Actions for batch ${number}`)}
                        >
                          <Ellipsis size={17} />
                        </button>
                      }
                    >
                      <Option icon={Sparkles} onClick={() => setReplace(batch)}>
                        {t('重新生成说明…', 'Regenerate message…')}
                      </Option>
                      <Option
                        icon={Split}
                        disabled={batch.paths.length < 2}
                        onClick={() => setSplit(index)}
                      >
                        {t('拆分为新批次…', 'Split into a new batch…')}
                      </Option>
                      <DropdownMenuSeparator />
                      <Option
                        icon={ArrowUp}
                        disabled={!index}
                        onClick={() => onChange(reorderBatch(batches, index, index - 1))}
                      >
                        {t('上移批次', 'Move batch up')}
                      </Option>
                      <Option
                        icon={ArrowDown}
                        disabled={number === batches.length}
                        onClick={() => onChange(reorderBatch(batches, index, index + 1))}
                      >
                        {t('下移批次', 'Move batch down')}
                      </Option>
                      {batches.length > 1 && (
                        <>
                          <DropdownMenuSeparator />
                          <span className="menu-heading">{t('合并到', 'Merge into')}</span>
                          {targets(batch)}
                        </>
                      )}
                    </Menu>
                  </div>
                  {batch.paths.map((path) => {
                    const file = repo.changes.find((change) => change.path === path)
                    return (
                      <div
                        className="batch-file"
                        key={path}
                        draggable
                        onDragStart={(e) => start(e, index, path)}
                      >
                        <button
                          className="file-button"
                          aria-label={t(`查看 ${path} 的差异`, `Show diff for ${path}`)}
                          title={path}
                          disabled={!file}
                          onClick={() => setDiff(file)}
                        >
                          <FileIcon path={path} />
                          <span className={'file-name ' + (file?.status === '?' ? 'untracked' : '')}>
                            {filename(path)}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {directory(path)}
                          </span>
                          {file && (
                            <span className="batch-changes ml-auto flex gap-2 text-xs">
                              <span className="text-[#238653]">+{file.added}</span>
                              <span className="text-[#c33939]">−{file.removed}</span>
                            </span>
                          )}
                        </button>
                        {batches.length > 1 && (
                          <Menu
                            trigger={
                              <button
                                className="tool"
                                aria-label={t('移动文件 ', 'Move file ') + path}
                                title={t('移动文件', 'Move file')}
                              >
                                <ArrowRightLeft size={14} />
                              </button>
                            }
                          >
                            <span className="menu-heading">{t('移动到', 'Move to')}</span>
                            {targets(batch, path)}
                          </Menu>
                        )}
                      </div>
                    )
                  })}
                </li>
              )
            })}
          </ol>
        </div>
        <footer className="batch-footer">
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onRegenerate}>
              <RefreshCw /> {t('重新分析', 'Analyze again')}
            </Button>
            <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
              {t(
                `已选 ${enabled.length}/${batches.length} 批`,
                `${enabled.length}/${batches.length} ${batches.length === 1 ? 'batch' : 'batches'} selected`,
              )}{' '}
              · {countText(count, t)}
            </span>
            <div className="batch-actions">
              <Button variant="outline" size="sm" onClick={onClose}>
                {t('取消', 'Cancel')}
              </Button>
              <Button size="sm" disabled={!!error} onClick={() => onSubmit(false)}>
                {t(
                  `提交 ${enabled.length} 批`,
                  `Commit ${enabled.length} ${enabled.length === 1 ? 'batch' : 'batches'}`,
                )}
              </Button>
              <Button variant="outline" size="sm" disabled={!!error} onClick={() => onSubmit(true)}>
                {t('提交并推送…', 'Commit and Push…')}
              </Button>
            </div>
          </div>
        </footer>
        {split !== undefined && (
          <SplitDialog
            batches={batches}
            initial={split}
            onChange={onChange}
            onClose={() => setSplit(undefined)}
          />
        )}
        {replace && (
          <Dialog open onOpenChange={(open) => !open && setReplace(undefined)}>
            <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto">
              <DialogTitle className="text-base">{t('重新生成说明', 'Regenerate message')}</DialogTitle>
              <DialogDescription className="wrap-anywhere text-[13px]">
                {labels.batchMessage}
                {t('提示词', ' prompt')} · {messagePrompt.name}
              </DialogDescription>
              <details open>
                <summary className="cursor-pointer text-primary">
                  {t('本批输入预览', 'Batch input preview')} · {countText(replace.paths.length, t)}
                </summary>
                <pre className="ai-input-preview mt-2">
                  {previewBatchMessage(messagePrompt, repo, language, replace.paths, t.locale)}
                </pre>
              </details>
              <div>
                <h3 className="mb-2 font-semibold">{t('替换后的演示草稿', 'New demo draft')}</h3>
                <pre className="ai-input-preview">{batchMessage(replace.paths)}</pre>
              </div>
              <DialogFooter className="flex-row justify-end">
                <Button variant="outline" size="sm" onClick={() => setReplace(undefined)}>
                  {t('取消', 'Cancel')}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    edit(replace, { message: batchMessage(replace.paths) })
                    setReplace(undefined)
                  }}
                >
                  {t('替换草稿', 'Replace draft')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        {diff && (
          <Dialog open onOpenChange={(open) => !open && setDiff(undefined)}>
            <DialogContent
              className="block h-[82dvh] max-h-[640px] w-[92vw] gap-0 overflow-hidden p-0 sm:max-w-[920px]"
              aria-describedby={undefined}
              showCloseButton={false}
            >
              <DialogTitle className="sr-only">
                {t(`${diff.path} 的差异`, `Diff for ${diff.path}`)}
              </DialogTitle>
              <DiffView
                {...diff}
                defaultSplit={defaultSplit}
                fontSize={codeSize}
                onClose={() => setDiff(undefined)}
              />
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  )
}
