import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { listRowHeight } from './platform'
import { FileTabs } from './FileTabs'
import { DiffView } from './DiffView'
import { LogView } from './LogView'
import { Terminal, type SaveTerminal } from './Terminal'
import type { TerminalState } from './terminalCommands'
import { Tool } from './ui'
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
  inert: boolean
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
      repo={{ id, name: filename(root), changes: s.snapshot.changes }}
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

export function Editor(p: Props) {
  const t = useText()
  const { s, update, target, setTarget, filter, setFilter, terminal, saveTerminal } = p
  const view = s.saved.view
  const showFile = !!target || !!view.activeFile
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
            active: view.activeFile ?? '',
            paths: view.tabs,
            open: p.onFile,
            close: (path) => update(closeTab(view, path)),
            closeAll: () => update({ activeFile: null, tabs: [] }),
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
      {showFile && (
        <Suspense fallback={<p className="empty m-auto">{t('正在读取…', 'Loading…')}</p>}>
          <FileContent
            commit={p.commit}
            compare={p.compare}
            resolve={p.resolve}
            key={JSON.stringify([s.workspace.id, target?.path, target?.oid, view.activeFile])}
            s={s}
            target={target}
            setTarget={setTarget}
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
