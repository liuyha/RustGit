import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { FileTabs } from './FileTabs'
import { FileViewer } from './FileViewer'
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

type Props = {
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
  refresh: () => void
  terminal?: TerminalState
  onSwitch: (name: string, create: boolean) => void
  saveTerminal: SaveTerminal
}
function FileContent({
  commit,
  s,
  target,
  setTarget,
}: {
  s: Session
  target: DiffTarget | null
  setTarget: Props['setTarget']
  commit: Props['commit']
}) {
  const t = useText()
  const { id, root } = s.workspace
  const path = target?.path ?? s.saved.view.activeFile!
  const f = s.snapshot.changes.find((c) => c.path === path)
  const staged = !target?.oid && indexOnly(f)
  const [all, setAll] = useState(false)
  const [annotated, setAnnotated] = useState(false)
  const full = staged && all
  const [value, setValue] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setValue(undefined)
    setError('')
    const request = target ? api.patch(id, path, target.oid, full) : api.source(id, path)
    request
      .then((result) => {
        if (active) setValue(result)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [target, path, id, s.snapshot, full])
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
      repo={{ id, name: filename(root), changes: s.snapshot.changes }}
      annotated={annotated}
      setAnnotated={setAnnotated}
      source={value}
      path={path}
      lineNumbers={s.catalog.settings.lineNumbers}
      fontSize={s.catalog.settings.codeSize || s.catalog.settings.fontSize}
      onDiff={(f) => setTarget({ path: f.path })}
    />
  )
}

export function Editor(p: Props) {
  const t = useText()
  const { s, update, target, setTarget, filter, setFilter, terminal, saveTerminal } = p
  const view = s.saved.view
  const showFile = !!target || !!view.activeFile
  return (
    <main
      className={
        'log flex min-h-0 min-w-0 flex-col ' +
        (s.catalog.settings.showHash ? '' : 'hide-hash ') +
        (view.terminal === 'maximized' ? 'terminal-maximized' : '')
      }
    >
      <div className="panel-title workspace-title border-b">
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
          className="ml-auto"
          icon={RefreshCw}
          onClick={p.refresh}
        />
      </div>
      <div className="min-h-0 min-w-0 flex-1 flex-col" style={{ display: showFile ? 'none' : 'flex' }}>
        <LogView
          toggleLog={p.toggleLog}
          s={s}
          update={update}
          filter={filter}
          setFilter={setFilter}
          open={(path, oid) => setTarget({ path, oid })}
          onBranch={p.onBranch}
        />
      </div>
      {showFile && (
        <FileContent
          commit={p.commit}
          key={JSON.stringify([s.workspace.id, target?.path, target?.oid, view.activeFile])}
          s={s}
          target={target}
          setTarget={setTarget}
        />
      )}
      {view.terminal !== 'hidden' && (
        <Terminal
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
