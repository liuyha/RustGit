import { useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  GitMerge,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { BranchPicker } from './BranchList'
import { DiffBrowser } from './DiffBrowser'
import { explain } from './errors'
import { mergeSources, type Comparison, type IntegrationDialog } from './integration'
import { useText } from './localeContext'
import { Modal } from './Modal'
import { Menu, Option, Tool } from './ui'
import type { Workbench } from './useDesktop'
import {
  commitDate,
  shortId,
  shortRef,
  type Commit,
  type HistoryPage,
  type Session,
  type FileInfo,
} from './workspace'

function CommitRange({ s, from, to }: { s: Session; from: string; to: string }) {
  const t = useText()
  const id = s.workspace.id
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<HistoryPage>()
  const [selected, setSelected] = useState<Commit>()
  const [files, setFiles] = useState<{ oid: string; files: FileInfo[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setError('')
    api
      .uniqueCommits(id, from, to, offset)
      .then((result) => {
        if (active) {
          setPage(result)
          setSelected(result.commits[0])
        }
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [id, from, to, offset])
  useEffect(() => {
    if (!selected) return
    let active = true
    setError('')
    api
      .detail(id, selected.oid)
      .then((result) => {
        if (active) setFiles({ oid: selected.oid, ...result })
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [id, selected])
  return (
    <>
      {page && (
        <div className="range-list">
          {(page.previous !== null || page.more) && (
            <div className="flex gap-1 items-center border-b px-2">
              <Tool
                icon={ChevronLeft}
                label={t('上一页', 'Previous page')}
                disabled={page.previous === null}
                onClick={() => setOffset(page.previous!)}
              />
              {page.offset + 1} – {page.offset + page.commits.length}
              <Tool
                icon={ChevronRight}
                label={t('下一页', 'Next page')}
                disabled={!page.more}
                onClick={() => setOffset(page.offset + page.commits.length)}
              />
            </div>
          )}
          <div key={page.offset} className="overflow-auto min-h-0">
            {page.commits.map((c) => (
              <button
                key={c.oid}
                title={[c.oid, c.title, c.body].join('\n')}
                aria-pressed={c === selected}
                onClick={() => setSelected(c)}
              >
                <code>{shortId(c.oid)}</code>
                <span className="truncate">{c.title}</span>
                <small className="truncate">{c.author}</small>
                <small>{commitDate(c.timestamp)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {error ? (
        <p role="alert" className="empty">
          {explain(t, error)}
        </p>
      ) : selected && selected.oid === files?.oid ? (
        <DiffBrowser
          id={id}
          key={selected.oid}
          files={files.files}
          left={selected.parents[0] ?? ''}
          right={selected.oid}
          labels={[
            selected.parents[0] ? shortId(selected.parents[0]) : t('空树', 'Empty tree'),
            shortId(selected.oid),
          ]}
          split={s.catalog.settings.defaultSplit}
        />
      ) : (
        <p className="empty">{t('正在读取…', 'Loading…')}</p>
      )}
    </>
  )
}

export function CompareDialog({
  app: a,
  s,
  dialog,
}: {
  app: Workbench
  s: Session
  dialog: Extract<IntegrationDialog, { kind: 'compare' }>
}) {
  const t = useText()
  const {
    snapshot,
    workspace: { id },
  } = s
  const sources = mergeSources(snapshot)
  const suggested = sources.find((r) => shortRef(r.name) === snapshot.upstream) ?? sources[0]
  const [left, setLeft] = useState(dialog.left ?? 'HEAD')
  const [right, setRight] = useState(dialog.right ?? suggested?.name ?? ':worktree')
  const [common, setCommon] = useState(false)
  const [tab, setTab] = useState<'files' | 'left' | 'right'>('files')
  const [result, setResult] = useState<Comparison>()
  const [revision, setRevision] = useState(0)
  const [applied, setApplied] = useState<string>()
  const [error, setError] = useState('')
  const [hash, setHash] = useState('')
  const [editing, setEditing] = useState<'left' | 'right'>()
  const working = right.startsWith(':')
  const current = snapshot.base.branch
  const mergeable = sources.find((r) => r.name === right && r.oid === result?.right)
  const canMerge =
    mergeable &&
    current &&
    !s.pending &&
    !snapshot.blocked &&
    !a.boot.storageError &&
    result?.left === snapshot.base.oid &&
    !dialog.back
  const name = (value: string) =>
    value === ':worktree'
      ? t('工作区', 'Working tree')
      : value === ':index'
        ? t('暂存区', 'Index')
        : value === 'HEAD'
          ? current
            ? current + ' (HEAD)'
            : 'HEAD'
          : value.startsWith('refs/')
            ? shortRef(value)
            : /^[a-f0-9]{8,64}$/i.test(value)
              ? shortId(value)
              : value
  useEffect(() => {
    let active = true
    setResult(undefined)
    setError('')
    api
      .compare(id, left, right, common)
      .then((r) => {
        if (active) setResult(r)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [id, left, right, common, revision])
  function change(l: string, r: string) {
    setLeft(l)
    setRight(r)
    setApplied(undefined)
    setCommon(false)
    setTab('files')
    setEditing(undefined)
  }
  function picker(side: 'left' | 'right') {
    const value = side === 'left' ? left : right
    const choose = (v: string) =>
      side === 'left'
        ? change(v, v === ':index' ? ':worktree' : right)
        : change(left === ':index' && v !== ':worktree' ? 'HEAD' : left, v)
    const label = side === 'left' ? t('左侧版本', 'Left revision') : t('右侧版本', 'Right revision')
    if (editing === side)
      return (
        <form
          className="revision-input"
          onSubmit={(e) => {
            e.preventDefault()
            if (hash.trim()) choose(hash.trim())
          }}
        >
          <input
            aria-label={label}
            autoFocus
            value={hash}
            onChange={(e) => setHash(e.target.value)}
            placeholder={t('提交号或分支名', 'Commit hash or branch')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setEditing(undefined)
              }
            }}
          />
          <button type="submit">{t('确定', 'Apply')}</button>
        </form>
      )
    return (
      <Menu
        align="start"
        trigger={
          <button className="revision-picker" title={value} aria-label={label}>
            <GitBranch size={15} />
            <span className="truncate">{name(value)}</span>
            {result && !value.startsWith(':') && name(value) !== shortId(result[side]) && (
              <code>{shortId(result[side])}</code>
            )}
            <ChevronDown size={14} />
          </button>
        }
      >
        <Option onClick={() => choose('HEAD')}>{name('HEAD')}</Option>
        {side === 'right' && <Option onClick={() => choose(':worktree')}>{name(':worktree')}</Option>}
        <Option onClick={() => choose(':index')}>{name(':index')}</Option>
        <Option
          onClick={() => {
            setHash('')
            setEditing(side)
          }}
        >
          {t('输入提交号或分支名…', 'Enter commit hash or branch…')}
        </Option>
        <BranchPicker s={s} onBranch={choose} filter={value} autoFocus />
      </Menu>
    )
  }
  const close = () => (dialog.back ? a.show({ kind: 'merge', request: dialog.back }) : a.close())
  const from = common && result?.ancestor ? result.ancestor : result?.left
  return (
    <Modal
      className="integration-dialog"
      title={t('比较版本', 'Compare revisions')}
      close={close}
      footer={
        <>
          <span className="mr-auto text-xs text-muted-foreground select-text">
            {result?.ancestor
              ? t('共同祖先 ', 'Common ancestor ') + shortId(result.ancestor)
              : result && !working
                ? t('无共同祖先', 'Unrelated histories')
                : t('基于本地文件和引用', 'Local files and references')}
          </span>
          <Button variant="outline" onClick={close}>
            {dialog.back ? t('返回合并', 'Back to merge') : t('关闭', 'Close')}
          </Button>
          {canMerge && (
            <Button onClick={() => a.show({ kind: 'merge', source: mergeable.name })}>
              <GitMerge />
              {t('合并到当前分支…', 'Merge into current…')}
            </Button>
          )}
        </>
      }
    >
      <div className="revision-bar">
        {picker('left')}
        <Tool
          label={t('交换左右版本', 'Swap revisions')}
          caption={t('交换', 'Swap')}
          disabled={working}
          icon={ArrowLeftRight}
          onClick={() => change(right, left)}
        />
        {picker('right')}
        <Tool
          label={t('重新比较', 'Refresh comparison')}
          caption={t('刷新', 'Refresh')}
          icon={RefreshCw}
          onClick={() => setRevision(revision + 1)}
        />
      </div>
      {error && (
        <p className="empty text-destructive" role="alert">
          {explain(t, error)}
          {common && (
            <button className="ml-3 text-primary" onClick={() => setCommon(false)}>
              {t('比较两端', 'Compare tips')}
            </button>
          )}
        </p>
      )}
      {!error && !result && <p className="empty">{t('正在计算差异…', 'Comparing…')}</p>}
      {result && (
        <>
          <div className="review-tabs">
            <button aria-pressed={tab === 'files'} onClick={() => setTab('files')}>
              {t('文件', 'Files')} <b>{result.files.length}</b>
            </button>
            {!working && (
              <>
                <button
                  aria-pressed={tab === 'left'}
                  disabled={!result.leftOnly}
                  title={name(left)}
                  onClick={() => setTab('left')}
                >
                  {t('仅左侧提交', 'Left only')} <b>{result.leftOnly}</b>
                </button>
                <button
                  aria-pressed={tab === 'right'}
                  disabled={!result.rightOnly}
                  title={name(right)}
                  onClick={() => setTab('right')}
                >
                  {t('仅右侧提交', 'Right only')} <b>{result.rightOnly}</b>
                </button>
                {tab === 'files' && result.ancestor && (
                  <label className="ml-auto flex gap-1 items-center px-2">
                    <input
                      type="checkbox"
                      checked={common}
                      onChange={(e) => setCommon(e.target.checked)}
                    />
                    {t('从共同祖先比较右侧', 'Right since common ancestor')}
                  </label>
                )}
              </>
            )}
          </div>
          {tab === 'files' ? (
            <DiffBrowser
              id={id}
              files={result.files}
              left={from!}
              right={result.right}
              resolve={(path) => a.show({ kind: 'conflicts', path })}
              edit={
                right === ':worktree' && !a.boot.storageError && !s.pending && !snapshot.blocked
                  ? {
                      app: a,
                      base: snapshot.base,
                      refresh: (path) => {
                        setApplied(path)
                        setRevision(revision + 1)
                      },
                    }
                  : undefined
              }
              labels={[
                common ? t('共同祖先 ', 'Common ancestor ') + shortId(from!) : name(left),
                name(right),
              ]}
              path={applied && result.files.some((f) => f.path === applied) ? applied : dialog.path}
              split={s.catalog.settings.defaultSplit}
            />
          ) : (
            <CommitRange
              key={tab}
              s={s}
              from={tab === 'left' ? result.right : result.left}
              to={result[tab]}
            />
          )}
        </>
      )}
    </Modal>
  )
}
