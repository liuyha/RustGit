import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { api } from './api'
import type { SearchJump, SourceJump } from './search'
import { explain } from './errors'
import { useText } from './localeContext'
import { listRowHeight } from './platform'
import { FileTabs } from './FileTabs'
import { DiffView } from './DiffView'
import type { LogActions } from './revisions'
import { LogView } from './LogView'
import { Terminal, type SaveTerminal } from './Terminal'
import type { TerminalState } from './terminalCommands'
import { Select, Tool } from './ui'
import {
  chooseHunks,
  indexOnly,
  type Preparation,
  closeTab,
  filename,
  shortId,
  type Session,
  type View,
  type DiffTarget,
} from './workspace'

const FileViewer = lazy(() => import('./FileViewer').then(({ FileViewer }) => ({ default: FileViewer })))

type Props = {
  logActions: LogActions
  inert: boolean
  jump?: SearchJump
  onJumped: () => void
  toggleLog: (option: 'showHash' | 'showLabels') => void
  commit: (part: Partial<Preparation>, hunk?: { path: string; stats: [number, number] }) => void
  s: Session
  update: (v: Partial<View>) => void
  target: DiffTarget | null
  setTarget: (v: DiffTarget | null) => void
  onFile: (p: string) => void
  filter: string | null
  setFilter: (value: string | null) => void
  onBranch: (oid: string) => void
  compare: (left: string, right: string, path?: string) => void
  resolve: (path: string) => void
  refresh: () => void
  terminal?: TerminalState
  onSwitch: (name: string, create: boolean) => void
  saveTerminal: SaveTerminal
}
function FileContent({
  onFile,
  jump,
  onJumped,
  commit,
  compare,
  resolve,
  s,
  target,
  setTarget,
}: {
  s: Session
  target: DiffTarget | null
  setTarget: Props['setTarget']
  onFile: Props['onFile']
  jump?: SourceJump
  onJumped: Props['onJumped']
  commit: Props['commit']
  compare: Props['compare']
  resolve: Props['resolve']
}) {
  const t = useText()
  const { id, root } = s.workspace
  const path = target?.path ?? s.saved.view.activeFile!
  const f = s.snapshot.changes.find((c) => c.path === path)
  const staged = !target?.oid && indexOnly(f)
  const [all, setAll] = useState(false)
  const [annotated, setAnnotated] = useState(false)
  const full = staged && all
  // A refresh still re-reads this file, but unrelated repository events must
  // not discard the current search, scroll position or diff mode.
  const snapshot = target?.oid ? undefined : s.snapshot
  const version =
    target?.oid ?? JSON.stringify([snapshot?.base.oid, f?.status, f?.fingerprint, f?.reason, full])
  const [loaded, setLoaded] = useState<{ version: string; text: string; revision: number }>()
  const value = loaded?.version === version ? loaded.text : undefined
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setError('')
    const request = target ? api.patch(id, path, target.oid, full) : api.source(id, path)
    request
      .then((result) => {
        if (active)
          setLoaded((previous) =>
            previous?.version === version && previous.text === result
              ? previous
              : { version, text: result, revision: (previous?.revision ?? 0) + 1 },
          )
      })
      .catch((e) => {
        if (active) {
          setLoaded(undefined)
          setError(String(e))
        }
      })
    return () => {
      active = false
    }
  }, [target, path, id, snapshot, version, full])
  useEffect(() => {
    if (error && jump) onJumped()
  }, [error, jump, onJumped])
  if (error)
    return (
      <div className="empty m-auto">
        {explain(t, error)}
        {target && (
          <button className="ml-3 text-primary" onClick={() => setTarget(null)}>
            {t('返回', 'Back')}
          </button>
        )}
      </div>
    )
  if (value === undefined) return <p className="empty m-auto">{t('正在读取…', 'Loading…')}</p>
  const prep = s.saved.commit
  const canSplit =
    !target?.oid &&
    f?.status === '.M' &&
    !!f.fingerprint &&
    !s.pending &&
    prep.lastMode !== 'batch' &&
    !value.includes('\nold mode ')
  if (target)
    return (
      <DiffView
        path={path}
        patch={value}
        chunks={
          canSplit
            ? {
                chosen: prep.selection.some((i) => i.path === path),
                selected: Object.hasOwn(prep.hunks, path) ? prep.hunks[path] : undefined,
                change: (ids, total, stats) =>
                  commit(chooseHunks(s.snapshot.changes, prep, path, ids, total), { path, stats }),
              }
            : undefined
        }
        split={s.catalog.settings.defaultSplit}
        close={() => setTarget(null)}
        indexView={staged ? { full, setFull: setAll } : undefined}
        source={
          target.oid
            ? shortId(target.oid)
            : staged && !full
              ? t('暂存区', 'Index')
              : t('工作区', 'Working tree')
        }
      />
    )
  return (
    <FileViewer
      key={loaded?.revision}
      repo={{ id, name: filename(root), changes: s.snapshot.changes, project: s.project }}
      onFile={onFile}
      jump={jump}
      onJumped={onJumped}
      annotated={annotated}
      setAnnotated={setAnnotated}
      source={value}
      path={path}
      lineNumbers={s.catalog.settings.lineNumbers}
      fontSize={s.catalog.settings.codeSize || s.catalog.settings.fontSize}
      onDiff={(f) => (f.reason === 'conflict' ? resolve(f.path) : setTarget({ path: f.path }))}
      compare={() => compare('HEAD', ':worktree', path)}
    />
  )
}

function diffKey(target: DiffTarget) {
  return target.paths?.join('\0') ?? target.path
}

export function Editor(p: Props) {
  const t = useText()
  const { s, update, target, setTarget, filter, setFilter, terminal, saveTerminal } = p
  const view = s.saved.view
  const showFile = !!target || !!view.activeFile
  // The workspace is keyed by repository. Keep local diffs out of the saved source tabs.
  const [diffs, setDiffs] = useState(() => new Map<string, DiffTarget>())
  const pinned = target?.pinned ? target : null
  const changed = useMemo(() => new Set(s.snapshot.changes.map((f) => f.path)), [s.snapshot.changes])
  useLayoutEffect(() => {
    if (target && !target.oid && !changed.has(target.path)) setTarget(null)
    setDiffs((tabs) => {
      if (!pinned && !tabs.size) return tabs
      const next = new Map(tabs)
      if (pinned) next.set(diffKey(pinned), pinned)
      for (const [key, diff] of next) if (!changed.has(diff.path)) next.delete(key)
      return next
    })
  }, [changed, pinned, target, setTarget])
  function closeDiff(tab: DiffTarget) {
    const remaining = new Map(diffs)
    remaining.delete(diffKey(tab))
    setDiffs(remaining)
    if (tab === target) setTarget([...remaining.values()].at(-1) ?? null)
  }
  const paths = useMemo(
    () => target?.paths?.filter((path) => changed.has(path)),
    [target?.paths, changed],
  )
  const index = target && paths ? paths.indexOf(target.path) : -1
  const rowHeight = listRowHeight(s.catalog.settings)
  // Keep room for the tabs, filter bar, column labels and two complete rows.
  const reserve = 100 + 2 * Math.max(28, rowHeight)
  return (
    <main
      inert={p.inert}
      style={{ '--history-min': reserve + 'px' } as CSSProperties}
      className={
        'log flex min-h-0 min-w-0 flex-col ' +
        (s.catalog.settings.showHash ? '' : 'hide-hash ') +
        (view.terminal === 'maximized' ? 'terminal-maximized' : '')
      }
    >
      <LogView
        actions={p.logActions}
        jump={p.jump?.kind === 'source' ? undefined : p.jump}
        onJumped={p.onJumped}
        rowHeight={rowHeight}
        hidden={showFile}
        toggleLog={p.toggleLog}
        s={s}
        update={update}
        filter={filter}
        setFilter={setFilter}
        open={(path, oid) => setTarget({ path, oid })}
        onBranch={p.onBranch}
        compare={p.compare}
      >
        <FileTabs
          editor={{
            tabs: [
              ...view.tabs.map((path) => ({
                key: path,
                path,
                active: !pinned && view.activeFile === path,
                open: () => p.onFile(path),
                close: () => update(closeTab(view, path)),
              })),
              ...Array.from(diffs, ([key, diff]) => ({
                key: '\0' + key,
                path: diff.path,
                diff: true,
                active: diff === pinned,
                open: () => setTarget(diff),
                close: () => closeDiff(diff),
              })),
            ],
            log: () => p.onFile(''),
            closeAll: () => {
              setDiffs(new Map())
              setTarget(null)
              update({ activeFile: null, tabs: [] })
            },
          }}
        />
        <Tool
          label={t('刷新仓库', 'Refresh repository')}
          caption={t('刷新', 'Refresh')}
          className="ml-auto"
          icon={RefreshCw}
          onClick={p.refresh}
        />
      </LogView>
      {target && paths && paths.length > 1 && (
        <nav className="diff-controls" aria-label={t('差异文件导航', 'Diff file navigation')}>
          <Tool
            icon={ChevronLeft}
            label={t('上一个文件', 'Previous file')}
            caption={t('上一个', 'Prev')}
            disabled={index === 0}
            onClick={() => setTarget({ ...target, path: paths[index - 1] })}
          />
          <span className="diff-count">
            {index + 1}/{paths.length}
          </span>
          <Tool
            icon={ChevronRight}
            label={t('下一个文件', 'Next file')}
            caption={t('下一个', 'Next')}
            disabled={index === paths.length - 1}
            onClick={() => setTarget({ ...target, path: paths[index + 1] })}
          />
          <Select
            aria-label={t('选择差异文件', 'Select diff file')}
            className="min-w-0 flex-1 truncate"
            value={target.path}
            onChange={(event) => setTarget({ ...target, path: event.target.value })}
          >
            {paths.map((path) => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </Select>
        </nav>
      )}
      {showFile && (
        <Suspense fallback={<p className="empty m-auto">{t('正在读取…', 'Loading…')}</p>}>
          <FileContent
            onFile={p.onFile}
            jump={p.jump?.kind === 'source' && p.jump.path === view.activeFile ? p.jump : undefined}
            onJumped={p.onJumped}
            commit={p.commit}
            compare={p.compare}
            resolve={p.resolve}
            key={JSON.stringify([s.workspace.id, target?.path, target?.oid, view.activeFile])}
            s={s}
            target={target}
            setTarget={(next) => (!next && pinned ? closeDiff(pinned) : setTarget(next))}
          />
        </Suspense>
      )}
      {view.terminal !== 'hidden' && (
        <Terminal
          reserve={reserve}
          key={s.workspace.id}
          onFile={p.onFile}
          onSwitch={p.onSwitch}
          s={s}
          update={update}
          session={terminal}
          save={saveTerminal}
        />
      )}
    </main>
  )
}
