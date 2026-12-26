import { useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Eye, GitMerge, WandSparkles, X } from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { api } from './api'
import { ConflictEditor } from './ConflictEditor'
import { FileIcon } from './FileIcon'
import { explain } from './errors'
import {
  conflictFiles,
  incomingBranch,
  type Conflict,
  type IntegrationDialog,
  type Resolution,
} from './integration'
import { applySimpleChanges, createMergeDocument, unresolved, type Side } from './mergeDocument'
import { editedText } from './mergeText'
import { Menu, Option } from './ui'
import { useText } from './localeContext'
import { Modal } from './Modal'
import type { Workbench } from './useDesktop'
import { filename, parent, shortId, type Session } from './workspace'
import './conflict-list.css'

type ListProps = { app: Workbench; s: Session; dialog: Extract<IntegrationDialog, { kind: 'conflicts' }> }

function BatchResolution({
  app: a,
  id,
  paths,
  side,
  close,
}: {
  app: Workbench
  id: string
  paths: string[]
  side: Side | 'draft'
  close: () => void
}) {
  const t = useText()
  const [files, setFiles] = useState<(Resolution & { oid?: string })[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      const rows: typeof files = []
      for (const path of paths) {
        const entry = await api.conflict(id, path)
        if (!active) return
        if (entry.resolved) throw new Error('selection_changed')
        const { version } = entry
        if (side === 'draft') {
          const draft = a.conflictDrafts.get(id + '\0' + path)
          if (draft?.version !== version) throw new Error('selection_changed')
          const text = editedText(draft.text, entry.ancestor?.text || entry.ours!.text!)
          rows.push({ path, version, choice: { kind: 'manual', text } })
        } else {
          rows.push({ path, version, choice: { kind: side }, oid: entry[side]?.oid })
        }
      }
      setFiles(rows)
    }
    load().catch((e) => {
      if (active) setError(e instanceof Error ? e.message : String(e))
    })
    return () => {
      active = false
    }
  }, [id, paths, side])
  const title =
    side === 'draft'
      ? t('接受并完成', 'Accept and Finish')
      : side === 'ours'
        ? t('批量接受左侧版本', 'Accept all selected left versions')
        : t('批量接受右侧版本', 'Accept all selected right versions')
  return (
    <Modal
      title={title}
      close={close}
      locked={a.busy}
      footer={
        <>
          <Button variant="outline" disabled={a.busy} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={a.busy || !files.length}
            onClick={() =>
              a.resolveConflict(files.map(({ path, version, choice }) => ({ path, version, choice })))
            }
          >
            {t('确认并暂存', 'Confirm and stage')} ({paths.length})
          </Button>
        </>
      }
    >
      <div className="merge-form">
        <p className="notice warn">
          {side === 'draft'
            ? t(
                '将使用保存的合并结果替换并暂存所列文件。提交前仍可核对更改。',
                'Stage the saved merge results for these files. Review them before committing.',
              )
            : t(
                '所选版本将替换整个工作区文件并暂存。该侧已删除的文件也会从工作区删除。',
                'The selected versions will replace and stage entire files. Paths deleted on this side will be removed from the working tree.',
              )}
        </p>
        {files.length ? (
          <div className="conflict-list">
            {files.map((f) => (
              <div className="flex items-center gap-2 p-2" key={f.path}>
                <FileIcon path={f.path} />
                <span className="min-w-0 select-text break-all">{f.path}</span>
                <strong className="ml-auto shrink-0">
                  {side === 'draft' ? (
                    t('合并结果', 'Result')
                  ) : f.oid ? (
                    shortId(f.oid)
                  ) : (
                    <span className="text-destructive">{t('删除', 'Delete')}</span>
                  )}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          !error && <p>{t('正在读取冲突版本…', 'Loading conflict stages…')}</p>
        )}
        {(error || a.formError) && (
          <p role="alert" className="text-destructive">
            {explain(t, error || a.formError)}
          </p>
        )}
      </div>
    </Modal>
  )
}

export function ConflictDialog({ app: a, s, dialog }: ListProps) {
  const t = useText()
  const { snapshot } = s
  const { base, merge, operation } = snapshot
  const conflicts = conflictFiles(snapshot)
  const resolved = merge?.resolved.filter((p) => !conflicts.some((c) => c.path === p)) ?? []
  const [message, setMessage] = useState(dialog.message ?? merge?.message ?? '')
  const [data, setData] = useState<Conflict>()
  const [error, setError] = useState('')
  const path = dialog.path
  const back = () => a.show({ ...dialog, path: undefined, message, reopen: undefined })
  const [selected, setSelected] = useState<string[]>([])
  const [batch, setBatch] = useState<Side | 'draft'>()
  const [current, setCurrent] = useState<string>()
  const [showResolved, setShowResolved] = useState(true)
  const [collapsed, setCollapsed] = useState(false)
  const [fullPaths, setFullPaths] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [summary, setSummary] = useState('')
  const writable = !s.pending && !a.boot.storageError && !a.busy && !processing
  const { id } = s.workspace
  useEffect(() => {
    if (!path) return
    let active = true
    setData(undefined)
    setError('')
    api
      .conflict(s.workspace.id, path)
      .then((item) => {
        if (active) setData(item)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [s.workspace.id, dialog])
  if (path) {
    if (data?.path === path)
      return (
        <ConflictEditor
          key={data.version}
          app={a}
          s={s}
          data={data}
          back={back}
          writable={writable}
          restoring={dialog.origin === 'autostash'}
        />
      )
    return (
      <Modal title={path} close={back} footer={<Button onClick={back}>{t('返回', 'Back')}</Button>}>
        {error ? (
          <p role="alert">{explain(t, error)}</p>
        ) : (
          t('正在读取冲突版本…', 'Loading conflict stages…')
        )}
      </Modal>
    )
  }
  const source = incomingBranch(snapshot, a.mergeSource)?.name
  const pending = conflicts.flatMap((file) => {
    const draft = a.conflictDrafts.get(id + '\0' + file.path)
    const left = draft?.blocks.filter(unresolved).length
    if (draft && left === 0 && !/^(?:<{7}|>{7}) /m.test(draft.text)) {
      resolved.push(file.path)
      return []
    }
    return [{ file, draft, left }]
  })
  const ready = pending.length === 0
  const open = (path: string, reopen = false) => a.show({ ...dialog, path, message, reopen })
  const status: Record<string, string> = {
    A: t('已添加', 'Added'),
    D: t('已删除', 'Deleted'),
    U: t('已修改', 'Modified'),
  }
  async function resolveSimple() {
    setProcessing(true)
    setCurrent(undefined)
    setSelected([])
    setError('')
    let count = 0
    try {
      for (const { file, draft } of pending) {
        const item = await api.conflict(id, file.path)
        const { ours, theirs, ancestor, version } = item
        if (item.resolved || ours?.text == null || theirs?.text == null || ancestor?.text === null)
          continue
        const before =
          draft?.version === version
            ? draft
            : createMergeDocument(ancestor?.text ?? '', ours.text, theirs.text)
        const result = applySimpleChanges(before, true)
        const done = before.blocks.filter(unresolved).length - result.blocks.filter(unresolved).length
        if (done) {
          count += done
          a.conflictDrafts.set(id + '\0' + file.path, { version, ...result })
        }
      }
      setSummary(
        count
          ? t(
              '已处理 ' + count + ' 处更改，结果已保留，尚未暂存。',
              count +
                (count === 1 ? ' change' : ' changes') +
                ' resolved. Review the saved results before staging.',
            )
          : t('没有可自动处理的更改。', 'No changes can be resolved automatically.'),
      )
    } catch (e) {
      setError(String(e))
    } finally {
      setProcessing(false)
    }
  }

  if (batch && conflicts.length)
    return (
      <BatchResolution app={a} id={id} paths={selected} side={batch} close={() => setBatch(undefined)} />
    )
  function review(paths: string[], side: Side | 'draft') {
    setSelected(paths)
    setBatch(side)
  }
  const busy = a.busy || processing
  return (
    <Modal
      className="merge-list"
      title={conflicts.length ? t('冲突', 'Conflicts') : t('完成合并', 'Finish merge')}
      close={a.close}
      locked={busy}
      footer={
        <>
          {merge && (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={!writable}
              onClick={() => a.previewMerge({ kind: 'abort', base, heads: merge.heads })}
            >
              {t('中止合并…', 'Abort merge…')}
            </Button>
          )}
          <Button variant="outline" onClick={a.close} disabled={busy}>
            {t('关闭', 'Close')}
          </Button>
          {conflicts.length > 0 ? (
            <>
              <Button
                variant={ready ? 'default' : 'outline'}
                disabled={!ready || !writable}
                onClick={() =>
                  review(
                    conflicts.map((f) => f.path),
                    'draft',
                  )
                }
              >
                {t('接受并完成', 'Accept and Finish')}
              </Button>
              <Button
                variant={ready ? 'outline' : 'default'}
                disabled={busy}
                onClick={() => open(current ?? pending[0]?.file.path ?? conflicts[0].path)}
              >
                {t('手动解决', 'Resolve Manually')}
              </Button>
            </>
          ) : (
            merge && (
              <Button
                disabled={!writable || !message.split('\n')[0].trim()}
                onClick={() => a.previewMerge({ kind: 'finish', base, heads: merge.heads, message })}
              >
                <GitMerge />
                {t('核对合并提交', 'Review merge commit')}
              </Button>
            )
          )}
        </>
      }
    >
      <div className="merge-form">
        {conflicts.length ? (
          <div className="conflict-branch-pair">
            {source ? (
              <>
                {t('将分支 ', 'Merging branch ')}
                <b>{source}</b>
                {t(' 合并到分支 ', ' into branch ')}
                <b>{base.branch ?? 'HEAD'}</b>
              </>
            ) : (
              <>
                {base.branch ?? 'HEAD'} · {shortId(base.oid ?? '')} {operation}
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-green-600">
            <Check size={17} />
            {t('没有未解决的冲突。', 'No unresolved conflicts.')}
          </div>
        )}
        {!merge && operation && (
          <p className="notice">
            {t(
              '当前操作为 ' + operation + '，解决后请回到原操作继续。左右分别对应 Git 索引第 2、3 阶段。',
              'Continue ' +
                operation +
                ' in the original tool. Left and right correspond to Git stages 2 and 3.',
            )}
          </p>
        )}
        {dialog.origin === 'autostash' && (
          <p className="notice warn">
            {t(
              '合并已结束。恢复临时储藏时发生冲突，Git 保留了储藏副本。解决本地改动即可，无需重复合并。',
              'The merge is complete. Git kept the stash. Resolve conflicts from reapplication without merging again.',
            )}
          </p>
        )}
        {dialog.origin === 'squash' && (
          <p className="notice">
            {t(
              '解决后请在提交面板核对压缩结果并创建普通提交。',
              'Review the squash and create a regular commit in the Commit panel.',
            )}
          </p>
        )}
        {merge?.autostash && (
          <p className="notice">
            {t(
              '完成或中止后，Git 会恢复临时储藏的修改。',
              'Git will reapply the autostash after completion or abort.',
            )}
          </p>
        )}
        {conflicts.length > 0 && (
          <div className="conflict-list-actions">
            <Button variant="outline" disabled={!writable || ready} onClick={resolveSimple}>
              <WandSparkles size={15} />
              {processing
                ? t('正在处理…', 'Resolving…')
                : t('解决所有简单冲突', 'Resolve All Simple Conflicts')}
            </Button>
            {pending.length > 1 && (
              <>
                <label className="flex items-center gap-1">
                  <Checkbox
                    checked={
                      !selected.length
                        ? false
                        : selected.length === pending.length
                          ? true
                          : 'indeterminate'
                    }
                    disabled={busy}
                    onCheckedChange={(v) =>
                      setSelected(v === true ? pending.map(({ file }) => file.path) : [])
                    }
                  />
                  {t('全选', 'Select all')} ({selected.length}/{pending.length})
                </label>
                {selected.length > 0 && (
                  <>
                    <Button variant="outline" disabled={!writable} onClick={() => setBatch('ours')}>
                      {t('接受左侧…', 'Accept left…')}
                    </Button>
                    <Button variant="outline" disabled={!writable} onClick={() => setBatch('theirs')}>
                      {t('接受右侧…', 'Accept right…')}
                    </Button>
                  </>
                )}
              </>
            )}
            <Menu
              trigger={
                <button className="ml-auto" aria-label={t('视图选项', 'View options')}>
                  <Eye size={17} />
                </button>
              }
            >
              <Option
                chosen={showResolved || ready}
                disabled={ready}
                onClick={() => setShowResolved(!showResolved)}
              >
                {t('显示已解决的文件', 'Show resolved files')}
              </Option>
              <Option chosen={fullPaths} onClick={() => setFullPaths(!fullPaths)}>
                {t('显示完整路径', 'Show full paths')}
              </Option>
            </Menu>
          </div>
        )}
        {summary && <span role="status">{summary}</span>}
        {!!(conflicts.length || resolved.length) && (
          <div className="resolution-table conflict-list">
            {pending.length > 0 && (
              <>
                <div className="resolution-row resolution-labels">
                  <span />
                  <span title={base.branch ?? 'HEAD'}>
                    {t('您的更改', 'Yours')}({base.branch ?? 'HEAD'})
                  </span>
                  <span title={source}>
                    {t('他人的更改', 'Theirs')}
                    {source && '(' + source + ')'}
                  </span>
                </div>
                <button
                  className="resolution-group"
                  autoFocus
                  data-current={!current}
                  aria-expanded={!collapsed}
                  onFocus={() => setCurrent(undefined)}
                  onClick={() => setCollapsed(!collapsed)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      if (!busy) open(pending[0].file.path)
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
                      setCollapsed(e.key === 'ArrowLeft')
                    else if (e.key === 'ArrowDown' && !collapsed) {
                      e.preventDefault()
                      e.currentTarget
                        .closest('.resolution-table')!
                        .querySelector<HTMLButtonElement>('.conflict-file')
                        ?.focus()
                    }
                  }}
                >
                  {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <X size={15} className="text-destructive" />
                  {t('未解决', 'Unresolved')}{' '}
                  <small>
                    {pending.length} {t('文件', pending.length === 1 ? 'file' : 'files')}
                  </small>
                </button>
                {!collapsed &&
                  pending.map(({ file: f, draft, left }, i) => (
                    <div
                      key={f.path}
                      className="resolution-row"
                      data-current={current === f.path}
                      data-selected={selected.includes(f.path)}
                    >
                      <div className="resolution-filename">
                        {pending.length > 1 && (
                          <Checkbox
                            aria-label={t('选择 ', 'Select ') + f.path}
                            checked={selected.includes(f.path)}
                            disabled={busy}
                            onCheckedChange={(v) =>
                              setSelected(
                                v === true ? [...selected, f.path] : selected.filter((p) => p !== f.path),
                              )
                            }
                          />
                        )}
                        <button
                          className="conflict-file"
                          title={f.path}
                          disabled={busy}
                          aria-label={t('解决冲突 ', 'Resolve conflict ') + f.path}
                          aria-pressed={current === f.path}
                          onClick={() => setCurrent(f.path)}
                          onFocus={() => setCurrent(f.path)}
                          onDoubleClick={() => open(f.path)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              open(f.path)
                            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                              e.preventDefault()
                              const next = Math.min(
                                pending.length - 1,
                                i + (e.key === 'ArrowUp' ? -1 : 1),
                              )
                              const table = e.currentTarget.closest('.resolution-table')!
                              if (next < 0)
                                table.querySelector<HTMLButtonElement>('.resolution-group')!.focus()
                              else
                                table.querySelectorAll<HTMLButtonElement>('.conflict-file')[next].focus()
                            }
                          }}
                        >
                          <FileIcon path={f.path} />
                          <span className="truncate">{fullPaths ? f.path : filename(f.path)}</span>
                          {draft && (
                            <span className="file-progress">
                              {draft.blocks.length
                                ? draft.blocks.length - left! + '/' + draft.blocks.length
                                : t('含冲突标记', 'Conflict markers')}
                            </span>
                          )}
                          {!fullPaths && <small className="truncate">{parent(f.path)}</small>}
                        </button>
                      </div>
                      {(['ours', 'theirs'] as const).map((side, j) => (
                        <div key={side} className="resolution-accept">
                          <span>{status[f.status[j]]}</span>
                          <button
                            disabled={!writable}
                            aria-label={
                              (j === 0
                                ? t('接受左侧 ', 'Accept left ')
                                : t('接受右侧 ', 'Accept right ')) + f.path
                            }
                            onClick={() => review([f.path], side)}
                          >
                            {t('接受', 'Accept')}
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
              </>
            )}
            {(showResolved || ready) && resolved.length > 0 && (
              <>
                <div className="resolution-group">
                  <Check size={15} className="text-green-600" />
                  {t('已解决', 'Resolved')}{' '}
                  <small>
                    {resolved.length} {t('文件', resolved.length === 1 ? 'file' : 'files')}
                  </small>
                </div>
                {resolved.map((p) => {
                  const draft = a.conflictDrafts.get(id + '\0' + p)
                  return (
                    <ContextMenu.Root key={p}>
                      <ContextMenu.Trigger asChild>
                        <button
                          className="resolved-file"
                          title={p}
                          disabled={busy}
                          data-current={current === p}
                          aria-label={draft ? t('解决冲突 ', 'Resolve conflict ') + p : undefined}
                          onClick={() => (draft ? setCurrent(p) : open(p))}
                          onDoubleClick={() => open(p)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              open(p)
                            }
                          }}
                        >
                          <FileIcon path={p} />
                          <span className="truncate">{p}</span>
                          {!!draft?.blocks.length && (
                            <span className="file-progress">
                              {draft.blocks.length}/{draft.blocks.length}
                            </span>
                          )}
                          <small>
                            {draft
                              ? t('待暂存 · 继续编辑…', 'Unstaged · Edit…')
                              : t('已暂存 · 查看…', 'Staged · Review…')}
                          </small>
                        </button>
                      </ContextMenu.Trigger>
                      <ContextMenu.Portal>
                        <ContextMenu.Content className="branch-actions">
                          <ContextMenu.Item onSelect={() => open(p)}>
                            {t('查看解决结果', 'Review resolution')}
                          </ContextMenu.Item>
                          <ContextMenu.Item disabled={!writable} onSelect={() => open(p, true)}>
                            {draft
                              ? t('重置所有编辑…', 'Reset all edits…')
                              : t('撤销冲突解决…', 'Revert conflict resolution…')}
                          </ContextMenu.Item>
                        </ContextMenu.Content>
                      </ContextMenu.Portal>
                    </ContextMenu.Root>
                  )
                })}
              </>
            )}
          </div>
        )}
        {merge && !conflicts.length && (
          <label className="field">
            {t('合并提交说明', 'Merge commit message')}
            <textarea
              rows={4}
              className="modal-input"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={16384}
            />
            <small>
              {t(
                '将提交整个暂存区，保留未暂存的改动。',
                'The entire index will be committed. Unstaged edits stay local.',
              )}
            </small>
          </label>
        )}
        {(error || a.formError) && (
          <p role="alert" className="text-destructive">
            {explain(t, error || a.formError)}
          </p>
        )}
      </div>
    </Modal>
  )
}
