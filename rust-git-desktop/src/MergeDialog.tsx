import { useState } from 'react'
import { ArrowRight, ChevronDown, GitBranch, GitCompare, GitMerge, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { BranchPicker } from './BranchList'
import { DiffBrowser } from './DiffBrowser'
import { explain } from './errors'
import { mergeSources, type IntegrationDialog, type MergeApproval, type StartMerge } from './integration'
import { useText } from './localeContext'
import { Modal } from './Modal'
import { Menu } from './ui'
import type { Workbench } from './useDesktop'
import { filename, shortId, shortRef, type Session } from './workspace'

export function MergeDialog({
  app: a,
  s,
  dialog,
}: {
  app: Workbench
  s: Session
  dialog: Extract<IntegrationDialog, { kind: 'merge' }>
}) {
  const t = useText()
  const { snapshot } = s
  const { base, changes } = snapshot
  const sources = mergeSources(snapshot)
  const [source, setSource] = useState(
    dialog.request?.source ??
      dialog.source ??
      sources.find((r) => shortRef(r.name) === snapshot.upstream)?.name ??
      sources[0]?.name ??
      '',
  )
  const selected = sources.find((r) => r.name === source)
  const [mode, setMode] = useState<StartMerge['mode']>(dialog.request?.mode ?? 'auto')
  const [pause, setPause] = useState(dialog.request?.noCommit ?? false)
  const [allowUnrelated, setUnrelated] = useState(dialog.request?.allowUnrelated ?? false)
  const [smart, setSmart] = useState(dialog.request?.autostash ?? false)
  const [custom, setCustom] = useState(dialog.request?.message)
  const message = custom ?? 'Merge branch ' + shortRef(source) + ' into ' + base.branch
  const staged = changes.some((f) => f.status !== '??' && !f.status.startsWith('.'))
  const edits = changes.filter((f) => f.status.startsWith('.'))
  const canCommit = mode === 'noFf' || mode === 'auto'
  const autostash = smart && !!edits.length && mode !== 'squash'
  const request: StartMerge = {
    kind: 'start',
    base,
    source,
    oid: selected?.oid ?? '',
    mode,
    noCommit: canCommit && pause,
    allowUnrelated: allowUnrelated && mode !== 'ffOnly',
    autostash,
    message,
  }
  const modes: [StartMerge['mode'], string, string][] = [
    [
      'auto',
      t('自动', 'Automatic'),
      t(
        '可以快进时直接移动分支，已分叉时创建合并提交。',
        'Fast-forward when possible. Create a merge commit on divergence.',
      ),
    ],
    ['noFf', t('始终创建合并提交', 'Always create a merge commit'), '--no-ff'],
    ['ffOnly', t('仅快进', 'Fast-forward only'), '--ff-only'],
    ['squash', t('压缩合并', 'Squash'), '--squash'],
  ]
  const blocked = !base.oid ? 'no_commits' : (snapshot.blocked ?? (staged ? 'staged_merge' : ''))
  const error = blocked || a.formError
  return (
    <Modal
      className="merge-setup"
      title={t('合并分支', 'Merge branches')}
      close={a.close}
      locked={a.busy}
      description={
        <span>
          {filename(s.workspace.root)} · {t('当前分支 ', 'Current branch ')}
          <b>{base.branch ?? 'HEAD'}</b> {shortId(base.oid ?? '')}
        </span>
      }
      footer={
        <>
          <Button
            variant="outline"
            className="mr-auto"
            disabled={!selected || a.busy}
            onClick={() => a.show({ kind: 'compare', left: 'HEAD', right: source, back: request })}
          >
            <GitCompare />
            {t('比较差异', 'Compare')}
          </Button>
          <Button variant="outline" disabled={a.busy} onClick={a.close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            disabled={
              !!blocked ||
              !selected ||
              a.busy ||
              (!!edits.length && !autostash) ||
              (canCommit && !message.split('\n')[0].trim())
            }
            onClick={() => a.previewMerge(request)}
          >
            <GitMerge />
            {a.busy ? t('计算中…', 'Calculating…') : t('预览合并', 'Preview merge')}
          </Button>
        </>
      }
    >
      <fieldset className="merge-form" disabled={a.busy}>
        <div className="merge-direction">
          <Menu
            align="start"
            trigger={
              <button
                type="button"
                aria-label={t('选择要合并的分支', 'Select branch to merge')}
                className="revision-picker"
                title={source}
                disabled={!sources.length}
              >
                <GitBranch size={16} />
                <span className="truncate">
                  {selected ? shortRef(source) : t('无可合并分支', 'No other branches')}
                </span>
                {selected && <code>{shortId(selected.oid)}</code>}
                <ChevronDown size={14} />
              </button>
            }
          >
            <BranchPicker
              s={s}
              onBranch={(ref) => {
                setSource(ref)
                setCustom(undefined)
              }}
              autoFocus
            />
          </Menu>
          <ArrowRight size={16} />
          <span className="truncate" title={base.branch ?? 'HEAD'}>
            {base.branch ?? 'HEAD'}
          </span>
        </div>
        <div className="merge-modes">
          {modes.map(([key, name, help]) => (
            <label key={key} data-active={key === mode}>
              <input
                type="radio"
                name="strategy"
                value={key}
                checked={mode === key}
                onChange={() => setMode(key)}
              />
              <span>{name}</span>
              <small>{help}</small>
            </label>
          ))}
        </div>
        {canCommit && (
          <>
            <label className="merge-option">
              <input type="checkbox" checked={pause} onChange={(e) => setPause(e.target.checked)} />
              {t('提交前暂停，保留合并状态', 'Pause before committing')} <code>--no-ff --no-commit</code>
            </label>
            <label className="field">
              <span>
                {t('合并提交说明', 'Merge commit message')}
                {mode === 'auto' && !pause && (
                  <small> · {t('快进时不创建提交', 'Unused for fast-forward')}</small>
                )}
              </span>
              <textarea
                className="modal-input"
                rows={3}
                maxLength={16384}
                value={message}
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
          </>
        )}
        {mode === 'squash' && (
          <p className="notice">
            {t(
              '把结果放入暂存区，稍后在提交面板创建一条普通提交。Git 不会留下可中止的合并状态。',
              'Stage the combined changes for a regular commit. Git leaves no merge operation to abort.',
            )}
          </p>
        )}
        {mode !== 'ffOnly' && (
          <label className="merge-option">
            <input
              type="checkbox"
              checked={allowUnrelated}
              onChange={(e) => setUnrelated(e.target.checked)}
            />
            {t('允许合并无共同祖先的历史', 'Allow unrelated histories')}
          </label>
        )}
        {!!edits.length && !staged && (
          <div className="smart-merge">
            <label className="merge-option">
              <input
                type="checkbox"
                checked={autostash}
                disabled={mode === 'squash'}
                onChange={(e) => setSmart(e.target.checked)}
              />
              {t('智能合并', 'Smart merge')} <code>--autostash</code>
            </label>
            <small>
              {mode === 'squash'
                ? t('压缩合并前请先处理本地改动。', 'Commit your local edits before squashing.')
                : t(
                    'Git 会临时储藏 ' +
                      edits.length +
                      ' 个未暂存文件，完成或中止合并后恢复。恢复时也可能发生冲突。',
                    'Git will temporarily stash ' +
                      edits.length +
                      ' unstaged files. Reapplying them after completion or abort can cause conflicts.',
                  )}
            </small>
          </div>
        )}
        {error && (
          <p role="alert" className="notice warn">
            <TriangleAlert size={15} />
            {explain(t, error)}
          </p>
        )}
      </fieldset>
    </Modal>
  )
}

export function MergeReviewDialog({
  app: a,
  s,
  approval,
}: {
  app: Workbench
  s: Session
  approval: MergeApproval
}) {
  const t = useText()
  const { request, effect, files, tree, conflicts, obstructions, autostash, local } = approval.data
  const { base } = request
  const source =
    request.kind === 'start'
      ? shortRef(request.source) + ' ' + shortId(request.oid)
      : request.heads.map(shortId).join(', ')
  const [title, label] = {
    upToDate: [t('当前分支已包含所有提交', 'Already up to date'), t('完成', 'Done')],
    fastForward: [t('核对快进合并', 'Review fast-forward'), t('确认快进', 'Fast-forward')],
    commit: [t('核对合并提交', 'Review merge commit'), t('合并并提交', 'Merge and commit')],
    pending: [
      t('核对合并结果', 'Review merge result'),
      conflicts.length ? t('合并并处理冲突', 'Merge and resolve') : t('合并后暂停', 'Merge and pause'),
    ],
    squash: [t('核对压缩合并', 'Review squash'), t('压缩并暂存', 'Squash and stage')],
    finish: [t('核对合并提交', 'Review merge commit'), t('完成合并', 'Finish merge')],
    abort: [t('确认中止合并', 'Abort merge?'), t('中止合并', 'Abort merge')],
  }[effect]
  const back = () => {
    void api.discard(approval.token)
    a.show(
      request.kind === 'start'
        ? { kind: 'merge', request }
        : { kind: 'conflicts', message: request.kind === 'finish' ? request.message : undefined },
    )
  }
  const target = base.branch + ' ' + shortId(base.oid!)
  const notStaged = local.filter((f) => !f.status.endsWith('.'))
  return (
    <Modal
      className="integration-dialog"
      title={title}
      close={back}
      locked={a.busy}
      description={
        <span className="flex items-center gap-2 select-text">
          <strong className="truncate" title={source}>
            {source}
          </strong>
          <ArrowRight size={14} />
          <span className="truncate" title={target}>
            {target}
          </span>
        </span>
      }
      footer={
        <>
          <small className="mr-auto text-muted-foreground">
            {files.length} {t('个文件', 'files')} · {t('仅在本地执行', 'Local only')}
          </small>
          <Button variant="outline" disabled={a.busy} onClick={back}>
            {t('返回', 'Back')}
          </Button>
          <Button
            variant={effect === 'abort' ? 'destructive' : 'default'}
            disabled={a.busy || !!obstructions.length}
            onClick={effect === 'upToDate' ? a.close : a.submit}
          >
            {a.busy ? t('处理中…', 'Working…') : label}
          </Button>
        </>
      }
    >
      <div className="merge-review-notes">
        {!!obstructions.length && (
          <div className="notice warn" role="alert">
            <TriangleAlert size={16} />
            <span>
              {explain(t, 'merge_obstructed')} {obstructions.join(' · ')}
            </span>
          </div>
        )}
        {effect === 'abort' ? (
          <div className="notice warn">
            <TriangleAlert size={16} />
            {t(
              '将执行 git merge --abort，撤销已暂存的合并结果和冲突解决。请先保留需要的修改。',
              'Git will abort this merge and discard staged merge results and resolutions. Save edits you want to keep first.',
            )}
          </div>
        ) : conflicts.length ? (
          <div className="notice warn">
            <TriangleAlert size={16} />
            {t(
              '预计有 ' + conflicts.length + ' 个文件冲突，Git 会暂停，等待你处理。',
              conflicts.length + ' files may conflict. Git will pause for resolution.',
            )}
          </div>
        ) : null}
        {!!conflicts.length && <div className="merge-paths">{conflicts.join(' · ')}</div>}
        {autostash && (
          <p>
            {t(
              '智能合并 · Git 将在结束时恢复临时储藏。',
              'Smart merge · Git reapplies the stash when done.',
            )}
          </p>
        )}
        {effect === 'finish' && !!notStaged.length && (
          <p className="notice warn">
            {t('未暂存改动保留在工作区', 'Unstaged edits stay local')} ·{' '}
            {notStaged.map((f) => f.path).join(' · ')}
          </p>
        )}
        {request.kind === 'start' && !!local.length && (
          <p>
            {t('临时储藏', 'Temporary stash')} · {local.map((f) => f.path).join(' · ')}
          </p>
        )}
        {effect === 'abort' && (
          <p>
            {t('当前已跟踪改动', 'Tracked changes')} · {local.map((f) => f.path).join(' · ') || '—'}
          </p>
        )}
        {'message' in request && ['finish', 'commit', 'pending'].includes(effect) && (
          <pre>{request.message}</pre>
        )}
      </div>
      {effect === 'upToDate' ? (
        <p className="empty m-auto">{t('无需更改工作树或创建提交。', 'No changes are necessary.')}</p>
      ) : (
        <DiffBrowser
          id={s.workspace.id}
          left={base.oid!}
          right={tree}
          files={files}
          conflicts={conflicts}
          labels={[
            target,
            effect === 'abort' ? t('当前工作区', 'Current worktree') : t('合并结果', 'Merge result'),
          ]}
          split={s.catalog.settings.defaultSplit}
        />
      )}
    </Modal>
  )
}
