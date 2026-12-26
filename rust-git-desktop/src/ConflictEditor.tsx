import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronsDownUp,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  LockKeyhole,
  Redo2,
  RotateCcw,
  Settings,
  TriangleAlert,
  Undo2,
  WandSparkles,
} from 'lucide-react'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { closeSearchPanel, openSearchPanel } from '@codemirror/search'
import { createTwoFilesPatch } from 'diff'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { DiffView } from './DiffView'
import { explain } from './errors'
import { incomingBranch, type Conflict, type Resolution, type Stage } from './integration'
import { useText } from './localeContext'
import { editedText } from './mergeText'
import {
  applySimpleChanges,
  canApplyAutomatically,
  createMergeDocument,
  decide,
  mergeBlocks,
  replaceResult,
  unresolved,
  type Block,
  type Side,
} from './mergeDocument'
import { MergePanes } from './MergePanes'
import { Modal } from './Modal'
import { Menu, Option, Tool } from './ui'
import type { Workbench } from './useDesktop'
import { commitDate, shortId, type Commit, type Session } from './workspace'
import './conflict-editor.css'

type Confirmation = Side | 'reopen' | 'reset' | 'working' | 'unfinished'
type Props = {
  app: Workbench
  s: Session
  data: Conflict
  back: () => void
  writable: boolean
  restoring: boolean
}

export function ConflictEditor({ app: a, s, data, back, writable, restoring }: Props) {
  const t = useText()
  const { ours, theirs, ancestor, working, path, version, resolved } = data
  const { operation, base: head } = s.snapshot
  const incoming = incomingBranch(s.snapshot, a.mergeSource)
  const key = s.workspace.id + '\0' + path
  const binary = [ours, theirs, ancestor].some((stage) => stage?.text === null)
  const editable = !!ours && !!theirs && !binary && !resolved
  const baseText = ancestor?.text ?? ''
  const original = useMemo(
    () => (editable ? createMergeDocument(baseText, ours.text!, theirs.text!) : { text: '', blocks: [] }),
    [data],
  )
  const [initial] = useState(() => {
    const saved = a.conflictDrafts.get(key)
    if (saved?.version === version) return saved
    return a.settings.autoMergeEdits ? applySimpleChanges(original, false) : original
  })
  const [state, setState] = useState<EditorState>()
  const center = useRef<EditorView | null>(null)
  const [confirm, setConfirm] = useState<Confirmation | undefined>(
    a.modal?.kind === 'conflicts' && a.modal.reopen ? (resolved ? 'reopen' : 'reset') : undefined,
  )
  const [compare, setCompare] = useState<[number, number]>()
  const [details, setDetails] = useState<Side>()
  const [commit, setCommit] = useState<Commit>()
  const [wrap, setWrap] = useState(false)
  const [folded, setFolded] = useState(false)
  const [sync, setSync] = useState(true)
  const [words, setWords] = useState(true)
  const [onlyConflicts, setOnlyConflicts] = useState(false)
  const blocks = state?.field(mergeBlocks) ?? initial.blocks
  const pending = blocks.filter(unresolved)
  const conflicts = pending.filter((b) => b.kind === 'conflict')
  const changes = pending.filter((b) => b.kind !== 'conflict')
  const automatic = pending.filter((b) => state && canApplyAutomatically(state.doc, b))
  const changeNoun = changes.length === 1 ? 'change' : 'changes'
  const conflictNoun = conflicts.length === 1 ? 'conflict' : 'conflicts'
  const count = t(
    changes.length + ' 个更改, ' + conflicts.length + ' 个冲突',
    `${changes.length} ${changeNoun}, ${conflicts.length} ${conflictNoun}`,
  )
  const output = editable ? (state?.doc.toString() ?? initial.text) : working
  const hasMarkers = /^(?:<{7}|>{7}) /m.test(output ?? '')
  const leftLabel = restoring
    ? t('合并后版本', 'Merged version')
    : operation === 'rebase'
      ? t('当前基底 · 阶段 2', 'Current base · Stage 2')
      : (head.branch ?? 'HEAD')
  const rightLabel = restoring
    ? t('临时储藏', 'Autostash')
    : operation === 'rebase'
      ? t('重放提交 · 阶段 3', 'Replayed commit · Stage 3')
      : (incoming?.name ?? t('传入版本', 'Theirs'))
  const labels = [
    t('左侧', 'Left'),
    t('共同祖先', 'Base'),
    t('右侧', 'Right'),
    t('合并结果', 'Result'),
    t('工作区', 'Working tree'),
  ]
  const texts = [ours?.text, ancestor?.text, theirs?.text, output, working]
  const patch = useMemo(() => {
    if (!compare) return
    const [l, r] = compare
    return createTwoFilesPatch(labels[l], labels[r], texts[l]!, texts[r]!, undefined, undefined, {
      context: 4,
      maxEditLength: 3500,
      timeout: 200,
    })
  }, [compare, output])

  function saveAndClose() {
    if (compare) {
      setCompare(undefined)
      return
    }
    if (editable && state) {
      if (blocks !== original.blocks || output !== original.text)
        a.conflictDrafts.set(key, { version, text: state.doc.toString(), blocks })
      else a.conflictDrafts.delete(key)
    }
    back()
  }

  function stage(choice: Resolution['choice']) {
    setConfirm(undefined)
    a.resolveConflict([{ path, version, choice }])
  }
  function apply() {
    if (!editable || !writable || hasMarkers || !state) return
    if (pending.length && confirm !== 'unfinished') {
      setConfirm('unfinished')
      return
    }
    stage({ kind: 'manual', text: editedText(state.doc.toString(), baseText || ours.text!) })
  }
  function bulk(which: Side | 'all' | 'simple') {
    const view = center.current!
    const match = (b: Block) =>
      canApplyAutomatically(view.state.doc, b) &&
      (which === 'simple'
        ? b.kind === 'conflict'
        : b.kind !== 'conflict' && (which === 'all' || b.kind === which || b.kind === 'both'))
    view.dispatch(decide(view.state.doc, blocks, match, { kind: 'auto' }))
    view.focus()
  }

  function navigate(step: number) {
    const view = center.current!
    const options = onlyConflicts ? conflicts : pending
    if (!options.length) return
    const cursor = view.state.selection.main.head
    const target =
      step === 1
        ? (options.find((b) => b.from > cursor) ?? options[0])
        : ([...options].reverse().find((b) => b.from < cursor) ?? options[options.length - 1])
    view.dispatch({
      selection: { anchor: target.from },
      effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
    })
    view.focus()
  }

  useEffect(() => {
    if (!editable || confirm || compare || details) return
    const keydown = (e: KeyboardEvent) => {
      const view = center.current
      if (
        !view ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('[role="menu"][data-state="open"]')
      )
        return
      if (e.key === 'F7') navigate(e.shiftKey ? -1 : 1)
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) apply()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('keydown', keydown, true)
    return () => document.removeEventListener('keydown', keydown, true)
  })

  function showDetails(side: Side) {
    const ref = side === 'ours' ? 'HEAD' : incoming?.ref
    const oid = side === 'ours' ? head.oid : incoming?.oid
    setDetails(side)
    setCommit(undefined)
    if (ref && oid)
      void api
        .history(s.workspace.id, ref)
        .then((page) => {
          setCommit(page.commits.find((c) => c.oid === oid))
        })
        .catch(() => setCommit(undefined))
  }
  function describe(stage: Stage | null) {
    return stage
      ? shortId(stage.oid) + (stage.text === null ? t(' · 二进制', ' · Binary') : '')
      : t('已删除', 'Deleted')
  }
  function sideHeader(side: Side, name: string) {
    return (
      <div className="merge-side-heading">
        <LockKeyhole size={12} />
        <span title={name} className="truncate">
          {t('来自 ', 'Changes from ')}
          <b>{name}</b>
          {t(' 的更改', '')}
        </span>
        <button title={name} onClick={() => showDetails(side)}>
          {t('显示详细信息', 'Show details')}
        </button>
      </div>
    )
  }

  const confirmation =
    confirm === 'unfinished'
      ? t('未处理的更改', 'Unprocessed changes')
      : confirm === 'reset'
        ? t('重置所有编辑', 'Reset all edits')
        : confirm === 'working'
          ? t('载入工作区文本', 'Load working copy')
          : confirm === 'reopen'
            ? t('撤销冲突解决', 'Reopen conflict')
            : confirm === 'ours'
              ? ours
                ? t('接受左侧整文件', 'Accept entire left file')
                : t('接受左侧删除', 'Accept left deletion')
              : theirs
                ? t('接受右侧整文件', 'Accept entire right file')
                : t('接受右侧删除', 'Accept right deletion')

  function confirmAction() {
    if (!confirm) return
    if (confirm === 'unfinished') apply()
    else if (confirm === 'working' || confirm === 'reset') {
      const view = center.current!
      const doc = confirm === 'reset' ? original : { text: working!.replaceAll('\r\n', '\n'), blocks: [] }
      view.dispatch(replaceResult(doc, view.state.doc.length))
      setConfirm(undefined)
    } else stage({ kind: confirm })
  }
  const fullPath =
    s.workspace.root + (s.workspace.root.includes('\\') ? '\\' + path.replaceAll('/', '\\') : '/' + path)
  const side = details && data[details]
  const commitId = details === 'ours' ? head.oid : incoming?.oid
  return (
    <Modal
      className="integration-dialog conflict-editor"
      locked={a.busy}
      title={t('合并 ' + fullPath + ' 的修订', 'Merge Revisions for ' + fullPath)}
      close={saveAndClose}
      onEscapeKeyDown={(e) => {
        if (compare) return
        const pane = (e.target as HTMLElement).closest<HTMLElement>('.cm-editor')
        const view = pane ? EditorView.findFromDOM(pane) : center.current
        if (view && closeSearchPanel(view)) e.preventDefault()
      }}
      footer={
        compare ? (
          <Button variant="outline" onClick={() => setCompare(undefined)}>
            {t('返回编辑器', 'Back to editor')}
          </Button>
        ) : (
          <>
            {!resolved && (
              <>
                <Button variant="outline" disabled={!writable} onClick={() => setConfirm('ours')}>
                  {ours ? t('接受左侧', 'Accept Left') : t('接受左侧删除', 'Accept Left Deletion')}
                </Button>
                <Button variant="outline" disabled={!writable} onClick={() => setConfirm('theirs')}>
                  {theirs ? t('接受右侧', 'Accept Right') : t('接受右侧删除', 'Accept Right Deletion')}
                </Button>
              </>
            )}
            <span className="flex-1" />
            <Button
              variant="outline"
              disabled={a.busy}
              onClick={saveAndClose}
              title={t(
                '保留本窗口的编辑进度，不改动工作区和暂存区',
                'Keep progress in this window without changing the worktree or index',
              )}
            >
              {editable ? t('保存并关闭', 'Save and Close') : t('关闭', 'Close')}
            </Button>
            {resolved ? (
              <Button variant="outline" disabled={!writable} onClick={() => setConfirm('reopen')}>
                {t('撤销冲突解决…', 'Reopen conflict…')}
              </Button>
            ) : (
              editable && (
                <Button
                  disabled={!state || !writable || hasMarkers}
                  onClick={apply}
                  title={t(
                    '将结果写入工作区并暂存 (Ctrl/⌘+Enter)',
                    'Write the result and stage it (Ctrl/⌘+Enter)',
                  )}
                >
                  {t('应用更改', 'Apply Changes')}
                </Button>
              )
            )}
          </>
        )
      }
    >
      <div className="merge-surface" hidden={!!compare}>
        <div className="conflict-toolbar">
          {editable && (
            <>
              <Tool
                icon={ArrowUp}
                label={t('上一处差异 (Shift+F7)', 'Previous difference (Shift+F7)')}
                caption=""
                disabled={!(onlyConflicts ? conflicts.length : pending.length)}
                onClick={() => navigate(-1)}
              />
              <Tool
                icon={ArrowDown}
                label={t('下一处差异 (F7)', 'Next difference (F7)')}
                caption=""
                disabled={!(onlyConflicts ? conflicts.length : pending.length)}
                onClick={() => navigate(1)}
              />
              <span className="merge-divider" />
            </>
          )}
          {!binary && (
            <Menu
              align="start"
              trigger={
                <button
                  className="merge-tool"
                  aria-label={t('比较版本', 'Compare versions')}
                  title={t('比较版本', 'Compare versions')}
                >
                  <ArrowLeftRight size={16} />
                </button>
              }
            >
              {[
                [0, 2],
                [1, 0],
                [1, 2],
                [1, 3],
                [0, 3],
                [2, 3],
                [4, 3],
              ].map(
                ([l, r]) =>
                  texts[l] != null &&
                  texts[r] != null &&
                  (r !== 3 || editable || resolved) && (
                    <Option key={l + '-' + r} onClick={() => setCompare([l, r])}>
                      {labels[l]} → {labels[r]}
                    </Option>
                  ),
              )}
            </Menu>
          )}
          {editable && (
            <>
              <Tool
                icon={folded ? ChevronsUpDown : ChevronsDownUp}
                caption=""
                label={
                  folded
                    ? t('展开未更改行', 'Expand unchanged lines')
                    : t('折叠未更改行', 'Collapse unchanged lines')
                }
                aria-pressed={folded}
                onClick={() => setFolded(!folded)}
              />
              <span className="merge-divider" />
              <span className="merge-bulk-label">
                {t('应用不冲突的更改:', 'Apply non-conflicting changes:')}
              </span>
              <Tool
                icon={ChevronsRight}
                className="merge-bulk"
                caption={t('左侧', 'Left')}
                label={t('应用左侧不冲突的更改', 'Apply non-conflicting changes from the left')}
                disabled={!automatic.some((b) => b.kind === 'ours' || b.kind === 'both')}
                onClick={() => bulk('ours')}
              />
              <button
                className="merge-tool merge-bulk"
                aria-label={t('应用所有不冲突的更改', 'Apply all non-conflicting changes')}
                title={t('应用所有不冲突的更改', 'Apply all non-conflicting changes')}
                disabled={!automatic.some((b) => b.kind !== 'conflict')}
                onClick={() => bulk('all')}
              >
                <ChevronsRight size={14} />
                <ChevronsLeft size={14} />
                <span>{t('所有', 'All')}</span>
              </button>
              <Tool
                icon={ChevronsLeft}
                className="merge-bulk"
                caption={t('右侧', 'Right')}
                label={t('应用右侧不冲突的更改', 'Apply non-conflicting changes from the right')}
                disabled={!automatic.some((b) => b.kind === 'theirs' || b.kind === 'both')}
                onClick={() => bulk('theirs')}
              />
              <span className="merge-divider" />
              <Tool
                icon={WandSparkles}
                label={t('解决简单冲突', 'Resolve simple conflicts')}
                caption=""
                disabled={!automatic.some((b) => b.kind === 'conflict')}
                onClick={() => bulk('simple')}
              />
              <Tool
                icon={Undo2}
                label={t('撤销编辑', 'Undo edit')}
                caption=""
                disabled={!state || !undoDepth(state)}
                onClick={() => undo(center.current!)}
              />
              {state && redoDepth(state) > 0 && (
                <Tool
                  icon={Redo2}
                  label={t('重做编辑', 'Redo edit')}
                  caption=""
                  onClick={() => redo(center.current!)}
                />
              )}
            </>
          )}
          <span className="merge-count" role="status">
            {editable ? count : resolved ? t('已解决', 'Resolved') : describe(ancestor)}
          </span>
          {editable && (
            <Menu
              trigger={
                <button
                  className="merge-tool"
                  aria-label={t('合并设置', 'Merge settings')}
                  title={t('合并设置', 'Merge settings')}
                >
                  <Settings size={16} />
                </button>
              }
            >
              <Option onClick={() => openSearchPanel(center.current!)}>
                {t('在结果中查找…', 'Find in result…')}
              </Option>
              <Option chosen={onlyConflicts} onClick={() => setOnlyConflicts(!onlyConflicts)}>
                {t('仅导航未解决的冲突', 'Navigate unresolved conflicts only')}
              </Option>
              <Option
                chosen={a.settings.autoMergeEdits}
                disabled={a.busy || !!a.boot.storageError}
                onClick={() =>
                  void a.apply(
                    { ...a.settings, autoMergeEdits: !a.settings.autoMergeEdits },
                    false,
                    false,
                  )
                }
              >
                {t(
                  '打开文件时自动应用不冲突的更改',
                  'Automatically apply non-conflicting changes on open',
                )}
              </Option>
              <Option chosen={words} onClick={() => setWords(!words)}>
                {t('高亮行内更改', 'Highlight inline changes')}
              </Option>
              <Option chosen={wrap} onClick={() => setWrap(!wrap)}>
                {t('自动换行', 'Soft wraps')}
              </Option>
              <Option chosen={sync} onClick={() => setSync(!sync)}>
                {t('同步滚动', 'Synchronize scrolling')}
              </Option>
              <Option disabled={working === null} onClick={() => setConfirm('working')}>
                {t('载入工作区文本', 'Load working copy')}
              </Option>
              <Option icon={RotateCcw} onClick={() => setConfirm('reset')}>
                {t('重置所有编辑', 'Reset all edits')}
              </Option>
            </Menu>
          )}
        </div>
        <div className="merge-headings">
          {sideHeader('ours', leftLabel)}
          <div className="merge-result-heading">
            {t('结果', 'Result')}{' '}
            <span className="truncate" title={path}>
              {path}
            </span>
          </div>
          {sideHeader('theirs', rightLabel)}
        </div>
        {editable ? (
          <MergePanes
            data={data}
            blocks={blocks}
            initial={initial}
            center={center}
            onChange={setState}
            wrap={wrap}
            folded={folded}
            words={words}
            sync={sync}
          />
        ) : (
          <div className="whole-versions">
            <pre>{ours?.text ?? describe(ours)}</pre>
            <pre>
              {resolved
                ? (working ?? t('已解决', 'Resolved'))
                : binary
                  ? t(
                      '二进制或非 UTF-8 文件，请接受一侧的完整版本。',
                      'Binary or non-UTF-8 file. Choose one complete version.',
                    )
                  : t(
                      '一侧已删除此文件。选择保留文件或接受删除。',
                      'One side deleted this file. Keep a version or accept the deletion.',
                    )}
            </pre>
            <pre>{theirs?.text ?? describe(theirs)}</pre>
          </div>
        )}
        {(a.formError || (editable && hasMarkers)) && (
          <div role="alert" className="merge-error">
            {explain(t, a.formError || 'conflict_markers')}
          </div>
        )}
      </div>
      {compare &&
        (patch === undefined ? (
          <p className="empty">{explain(t, 'tooLarge')}</p>
        ) : (
          <DiffView
            path={path}
            patch={patch}
            split
            labels={[labels[compare[0]], labels[compare[1]]]}
            close={() => setCompare(undefined)}
          />
        ))}
      {details && (
        <Modal
          title={details === 'ours' ? leftLabel : rightLabel}
          close={() => setDetails(undefined)}
          footer={<Button onClick={() => setDetails(undefined)}>{t('关闭', 'Close')}</Button>}
        >
          <div className="select-text space-y-3 text-xs break-all">
            {commitId && (
              <p>
                {t('提交', 'Commit')} <code>{commitId}</code>
              </p>
            )}
            {commit && (
              <>
                <p>
                  {commit.author} · {commitDate(commit.timestamp, true)}
                </p>
                <p className="whitespace-pre-wrap">
                  {commit.title}
                  {'\n'}
                  {commit.body}
                </p>
              </>
            )}
            <p>{path}</p>
            <p>
              {t('文件对象', 'Blob')} <code>{side?.oid ?? t('已删除', 'Deleted')}</code>
            </p>
            {ancestor && (
              <p>
                {t('共同祖先文件', 'Base blob')} <code>{ancestor.oid}</code>
              </p>
            )}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={confirmation}
          close={() => setConfirm(undefined)}
          className={confirm === 'unfinished' ? 'merge-unfinished' : 'merge-confirm'}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirm(undefined)}>
                {confirm === 'unfinished' ? t('返回解析', 'Continue resolving') : t('取消', 'Cancel')}
              </Button>
              <Button onClick={confirmAction}>
                {confirm === 'unfinished' ? t('保存当前结果', 'Save current result') : confirmation}
              </Button>
            </>
          }
        >
          {confirm === 'unfinished' ? (
            <>
              <TriangleAlert aria-hidden size={28} />
              {t(
                conflicts.length + ' 个未解决的冲突和 ' + changes.length + ' 个未处理的更改仍然存在。',
                `${conflicts.length} unresolved ${conflictNoun} and ${changes.length} unprocessed ${changeNoun} remain.`,
              )}
              <br />
              {t(
                '将按“结果”窗格的内容保存并暂存文件。',
                'The file will be saved and staged exactly as shown in Result.',
              )}
            </>
          ) : confirm === 'reset' || confirm === 'working' ? (
            t(
              '替换中栏内容，可通过撤销恢复。工作区和暂存区保持不变。',
              'Replace the result. You can undo this edit. The worktree and index stay untouched.',
            )
          ) : (
            t('将改写此文件的工作区和暂存区。', 'This replaces the file in both the worktree and index.')
          )}
          {confirm !== 'unfinished' && <p className="mt-2 break-all text-muted-foreground">{path}</p>}
        </Modal>
      )}
    </Modal>
  )
}
