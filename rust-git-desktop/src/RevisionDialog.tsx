import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ClipboardCopy, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { explain } from './errors'
import { FileIcon } from './FileIcon'
import { Modal } from './Modal'
import { FileRows, Select, Tool } from './ui'
import { highlight } from './syntax'
import { fileLanguage, sessionRepository, shortId, type Session } from './workspace'
import type { Workbench } from './useDesktop'
import type { Revision, RevisionDialog as Request, ResetMode, RebaseStep } from './revisions'
import './file-viewer.css'
import './revision-dialog.css'

type Props = { app: Workbench; s: Session; dialog: Request }

function RevisionBrowser({ app: a, s, dialog }: Props) {
  const { t } = a
  const { id } = s.workspace
  const { oid } = dialog
  const [paths, setPaths] = useState<string[]>()
  const [query, filter] = useState('')
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const [source, setSource] = useState<string>()
  const files = useMemo(() => {
    const term = query.trim().toLowerCase()
    return term ? paths?.filter((p) => p.toLowerCase().includes(term)) : paths
  }, [paths, query])
  const path = files?.includes(selected) ? selected : files?.[0]
  useEffect(() => {
    void api.revisionFiles(id, oid).then(setPaths, (e) => setError(String(e)))
  }, [id, oid])
  useEffect(() => {
    if (!path) return
    let active = true
    setError('')
    setSource(undefined)
    void api.revisionSource(id, oid, path).then(
      (value) => {
        if (active) setSource(value)
      },
      (e) => {
        if (active) setError(String(e))
      },
    )
    return () => {
      active = false
    }
  }, [id, oid, path])
  const markup = useMemo(
    () => (path && source ? highlight(fileLanguage(path), source) : undefined),
    [path, source],
  )
  return (
    <Modal
      wide
      title={t('在修订版中显示仓库', 'Show repository at revision')}
      description={sessionRepository(s).name + ' · ' + shortId(oid) + ' · ' + dialog.title}
      close={a.close}
      footer={
        <>
          <Button
            variant="outline"
            disabled={!path}
            onClick={() => a.show({ kind: 'compare', left: oid, right: ':worktree', path })}
          >
            {t('与本地比较', 'Compare with local')}
          </Button>
          <Button onClick={a.close}>{t('关闭', 'Close')}</Button>
        </>
      }
    >
      <div className="review-grid revision-browser">
        <div className="flex min-h-0 flex-col">
          <input
            type="search"
            className="modal-input m-2"
            aria-label={t('筛选文件', 'Filter files')}
            placeholder={t('筛选文件', 'Filter files')}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <div className="review-list min-h-0 flex-1" data-row-viewport>
            {files && (
              <FileRows items={files}>
                {(item, top) => (
                  <button
                    key={item}
                    title={item}
                    style={{ top }}
                    aria-pressed={item === path}
                    onClick={() => select(item)}
                  >
                    <FileIcon path={item} />
                    <span className="truncate" dir="rtl">
                      <bdi>{item}</bdi>
                    </span>
                  </button>
                )}
              </FileRows>
            )}
          </div>
        </div>
        <section className="flex min-h-0 min-w-0 flex-col border-l">
          {path && (
            <div className="truncate border-b px-3 py-2 select-text" title={path}>
              {path}
            </div>
          )}
          {error ? (
            <p className="empty">{explain(t, error)}</p>
          ) : !files?.length || source === undefined ? (
            <p className="empty">
              {files?.length === 0
                ? t('没有匹配的文件', 'No matching files')
                : t('正在读取…', 'Loading…')}
            </p>
          ) : (
            <pre key={path} className="syntax min-h-0 flex-1 overflow-auto p-3 select-text">
              {markup ? <code dangerouslySetInnerHTML={markup} /> : <code>{source}</code>}
            </pre>
          )}
        </section>
      </div>
    </Modal>
  )
}

type Row = Revision & { position: number; action: RebaseStep['action']; edited?: string }

export function RevisionDialog(props: Props) {
  const { app: a, dialog, s } = props
  const { t, busy, close } = a
  const { action, oid, parent } = dialog
  const { base } = s.snapshot
  const [tag, setTag] = useState('')
  const [mode, setMode] = useState<ResetMode>('mixed')
  const [patch, setPatch] = useState<string>()
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const combine = action === 'fixup' || action === 'squash'
  const rewrite = combine || action === 'rebase' || action === 'reword' || action === 'drop'
  const from = combine ? parent! : oid
  useEffect(() => {
    const failed = (error: unknown) => setError(String(error))
    if (action === 'patch') {
      void api
        .changePatch(s.workspace.id, { kind: 'revision', oid }, 'preview')
        .then((text) => setPatch(text ?? ''), failed)
    } else if (rewrite) {
      void api.revisionRange(s.workspace.id, base, from).then((commits) => {
        setRows(
          commits.map((entry, position) => ({
            ...entry,
            position,
            action: entry.oid === oid && action !== 'rebase' ? action : 'pick',
          })),
        )
      }, failed)
    }
  }, [action, s.workspace.id, base, from, oid, rewrite])
  if (action === 'browse') return <RevisionBrowser {...props} />

  const labels = {
    tag: t('新建标记', 'New tag'),
    checkout: t('签出修订', 'Checkout revision'),
    reset: t('将当前分支重置到此处', 'Reset current branch to here'),
    cherryPick: t('优选', 'Cherry-pick'),
    revert: t('还原提交', 'Revert commit'),
    undo: t('撤消提交', 'Undo commit'),
    patch: t('创建补丁', 'Create patch'),
    reword: t('编辑提交消息', 'Edit commit message'),
    drop: t('删除提交', 'Drop commit'),
    rebase: t('交互式变基', 'Interactive rebase'),
    fixup: 'Fixup',
    squash: t('压缩到', 'Squash into'),
  }
  const result: Record<Exclude<Request['action'], 'browse' | 'patch'>, [string, string]> = {
    tag: ['已新建标记 ' + tag.trim(), 'Tag created · ' + tag.trim()],
    checkout: ['已签出 ' + shortId(oid), 'Checked out ' + shortId(oid)],
    reset: ['已重置当前分支', 'Current branch reset'],
    cherryPick: ['已优选提交', 'Commit cherry-picked'],
    revert: ['已还原提交', 'Commit reverted'],
    undo: ['已撤消提交，更改已暂存', 'Commit undone. Changes are staged.'],
    reword: ['已修改提交消息', 'Commit message updated'],
    drop: ['已删除提交', 'Commit dropped'],
    rebase: ['交互式变基完成', 'Interactive rebase complete'],
    fixup: ['已合并到父提交', 'Fixed up the parent commit'],
    squash: ['已压缩到父提交', 'Squashed into the parent commit'],
  }
  const change = (row: Row, diff: Partial<Row>) =>
    setRows(rows.map((r) => (r === row ? { ...r, ...diff } : r)))
  const move = (index: number, offset: number) => {
    const next = rows.slice()
    next.splice(index + offset, 0, ...next.splice(index, 1))
    setRows(next)
  }
  const first = rows.find((row) => row.action !== 'drop')
  const invalid =
    rewrite &&
    (!rows.length ||
      first?.action === 'fixup' ||
      first?.action === 'squash' ||
      rows.some(
        (row) => row.action === 'reword' && !(row.edited ?? row.message).split('\n', 1)[0].trim(),
      ) ||
      rows.every(
        (row, index) =>
          row.position === index &&
          (row.action === 'pick' ||
            (row.action === 'reword' && (row.edited ?? row.message).trimEnd() === row.message)),
      ))
  const disabled = busy || !!error || invalid || (action === 'tag' && !tag.trim())
  const submit = () => {
    if (disabled || action === 'patch') return
    if (action === 'tag') a.revisionAction(oid, { kind: 'tag', name: tag.trim() }, result.tag)
    else if (action === 'reset') a.revisionAction(oid, { kind: 'reset', mode }, result.reset)
    else if (action === 'undo' || action === 'revert' || action === 'checkout' || action === 'cherryPick')
      a.revisionAction(oid, { kind: action }, result[action])
    else
      a.revisionAction(
        from,
        {
          kind: 'rebase',
          steps: rows.map((row) => ({
            oid: row.oid,
            action: row.action,
            message: row.action === 'reword' ? (row.edited ?? row.message) : undefined,
          })),
        },
        result[action],
      )
  }
  const messageField = (row: Row) => (
    <textarea
      autoFocus={action === 'reword'}
      className="modal-input w-full resize-y font-mono leading-normal"
      rows={action === 'reword' ? 7 : 3}
      aria-label={t('提交消息', 'Commit message')}
      value={row.edited ?? row.message}
      onChange={(event) => change(row, { edited: event.target.value })}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          submit()
        }
      }}
    />
  )
  const issue = error || a.formError
  return (
    <Modal
      title={labels[action]}
      description={
        <span className="break-words select-text">
          {sessionRepository(s).name} · {base.branch ?? 'HEAD'} · <code title={oid}>{shortId(oid)}</code>{' '}
          · {dialog.title}
        </span>
      }
      className="revision-dialog"
      close={close}
      locked={busy}
      wide={action === 'rebase' || action === 'patch'}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          {action === 'patch' ? (
            <>
              <Button
                variant="outline"
                disabled={busy || !patch}
                onClick={() => a.changePatch(oid, 'clipboard')}
              >
                <ClipboardCopy />
                {t('复制补丁', 'Copy patch')}
              </Button>
              <Button disabled={busy || !patch} onClick={() => a.changePatch(oid, 'file')}>
                <Save />
                {t('保存补丁…', 'Save patch…')}
              </Button>
            </>
          ) : (
            <Button
              type="submit"
              form="revision-action"
              disabled={disabled}
              variant={['drop', 'reset', 'undo'].includes(action) ? 'destructive' : 'default'}
            >
              {action === 'reword'
                ? t('保存', 'Save')
                : action === 'rebase'
                  ? t('开始变基', 'Start rebase')
                  : action === 'reset'
                    ? t('重置', 'Reset')
                    : action === 'squash'
                      ? t('压缩', 'Squash')
                      : labels[action]}
            </Button>
          )}
        </>
      }
    >
      <form
        id="revision-action"
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {action === 'patch' &&
          (patch ? (
            <pre className="patch-text">{patch}</pre>
          ) : (
            !issue && (
              <p className="empty">
                {patch === undefined
                  ? t('正在读取…', 'Loading…')
                  : t('没有可导出的变更', 'No changes to export')}
              </p>
            )
          ))}
        {action === 'tag' && (
          <label className="field">
            {t('标记名称', 'Tag name')}
            <input
              className="modal-input"
              autoFocus
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            />
          </label>
        )}
        {action === 'checkout' && (
          <p className="notice warn">
            {t(
              '将以分离 HEAD 方式查看此版本。要在此基础上提交，请新建分支。',
              'Checkout detaches HEAD. Create a branch here before making new commits.',
            )}
          </p>
        )}
        {action === 'cherryPick' && (
          <p className="notice">
            {t(
              '将所选提交相对第一父提交的更改应用到当前分支，并创建一条新提交。',
              'Apply the changes relative to the first parent as a new commit on the current branch.',
            )}
          </p>
        )}
        {action === 'revert' && (
          <p className="notice">
            {t(
              '新建一条提交，抵消所选提交相对第一父提交的更改。原记录会保留。',
              'Create a new commit reversing the changes relative to the first parent. The original commit stays in history.',
            )}
          </p>
        )}
        {action === 'undo' && (
          <p className="notice warn">
            {t(
              '将当前分支移回第一父提交，保留暂存区和工作区。原提交的更改会回到暂存区。',
              'Move the branch to the first parent. The index and working files stay intact, so the undone changes are staged.',
            )}
          </p>
        )}
        {action === 'reset' && (
          <fieldset className="grid gap-3">
            <legend className="mb-3">{t('选择重置方式', 'Choose a reset mode')}</legend>
            {(
              [
                ['soft', t('软重置，保留暂存区和工作区', 'Soft, keep index and working files')],
                [
                  'mixed',
                  t('混合重置，重置暂存区，保留工作区', 'Mixed, reset index and keep working files'),
                ],
                ['keep', t('保留本地更改，冲突时停止', 'Keep local changes and stop on conflict')],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="radio" name="mode" checked={mode === key} onChange={() => setMode(key)} />
                <code>--{key}</code> {label}
              </label>
            ))}
            <p className="notice warn">
              {t(
                '将移动当前分支指针，之后的提交将不再属于该分支。',
                'The branch pointer will move. Later commits will no longer be on this branch.',
              )}
            </p>
          </fieldset>
        )}
        {rewrite && !rows.length && !issue && <p>{t('正在读取提交…', 'Loading commits…')}</p>}
        {action === 'reword' && rows.length > 0 && messageField(rows[0])}
        {action === 'drop' && (
          <p>
            {t(
              '移除这条提交及其更改，在父提交上重新应用之后的提交。',
              'Remove this commit and its changes, replaying later commits onto its parent.',
            )}
          </p>
        )}
        {combine && rows.length > 0 && (
          <p className="notice break-words">
            {action === 'fixup'
              ? t(
                  '将更改合入父提交，仅保留父提交的消息。',
                  'Fold the changes into the parent and keep its message.',
                )
              : t(
                  '将更改合入父提交，合并两条提交消息。',
                  'Combine the changes and both commit messages into the parent.',
                )}
            <code>{shortId(from)}</code> {rows[0].message.split('\n', 1)[0]}
          </p>
        )}
        {action === 'rebase' && !!rows.length && (
          <>
            <p>
              {t(
                '按从旧到新的顺序应用。Fixup 仅保留上一条消息，Squash 合并两条消息。',
                'Applied oldest first. Fixup keeps the previous message. Squash combines both messages.',
              )}
            </p>
            <ol className="rebase-list">
              {rows.map((row, index) => (
                <li key={row.oid}>
                  <div className="flex min-w-0 items-center gap-2">
                    <Select
                      className="modal-input"
                      aria-label={t('变基操作 ', 'Rebase action ') + shortId(row.oid)}
                      value={row.action}
                      onChange={(e) => change(row, { action: e.target.value as RebaseStep['action'] })}
                    >
                      <option value="pick">Pick</option>
                      <option value="reword">Reword</option>
                      <option value="fixup" disabled={!index}>
                        Fixup
                      </option>
                      <option value="squash" disabled={!index}>
                        Squash
                      </option>
                      <option value="drop" disabled={row.parents.length !== 1}>
                        Drop
                      </option>
                    </Select>
                    <code title={row.oid}>{shortId(row.oid)}</code>
                    <span
                      className={
                        'min-w-0 flex-1 truncate ' +
                        (row.action === 'drop' ? 'line-through opacity-60' : '')
                      }
                      title={row.message}
                    >
                      {row.message.split('\n', 1)[0]}
                    </span>
                    <Tool
                      icon={ArrowUp}
                      label={t('向上移动', 'Move up')}
                      disabled={!index || rows[index - 1].parents.length !== 1}
                      onClick={() => move(index, -1)}
                    />
                    <Tool
                      icon={ArrowDown}
                      label={t('向下移动', 'Move down')}
                      disabled={index === rows.length - 1 || row.parents.length !== 1}
                      onClick={() => move(index, 1)}
                    />
                  </div>
                  {row.action === 'reword' && messageField(row)}
                </li>
              ))}
            </ol>
          </>
        )}
        {rewrite && !!rows.length && (
          <p className="notice warn">
            {t(
              `将改写当前分支上的 ${rows.length} 条提交。若已推送，本地与远端历史可能分叉。`,
              `Rewrites ${rows.length} commit(s) on the current branch. Published history may diverge.`,
            )}
          </p>
        )}
        {issue && (
          <p className="text-destructive" role="alert">
            {explain(t, issue)}
          </p>
        )}
      </form>
    </Modal>
  )
}
