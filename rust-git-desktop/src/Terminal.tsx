import { useEffect, useRef, type PointerEvent } from 'react'
import { Maximize2, Minimize2, Plus, SquareTerminal, Trash2, X } from 'lucide-react'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { Tool } from './ui'
import { filename, type Session, type View } from './workspace'
import {
  completion,
  historyInput,
  newTerminal,
  parseCommand,
  record,
  type TerminalState,
  type TerminalTab,
} from './terminalCommands'

export type SaveTerminal = (change: (state?: TerminalState) => TerminalState | undefined) => void
type Props = {
  s: Session
  update: (v: Partial<View>) => void
  session?: TerminalState
  save: SaveTerminal
  onFile: (path: string) => void
  onSwitch: (name: string, create: boolean) => void
}
export function Terminal({ s, update, session, save, onFile, onSwitch }: Props) {
  const t = useText()
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const current = session?.tabs.find((tab) => tab.id === session.active)
  const max = s.saved.view.terminal === 'maximized'
  const height = s.saved.view.terminalHeight
  const prompt = filename(s.workspace.root) + (current?.cwd ? '/' + current.cwd : '') + ' >'
  function add() {
    save(newTerminal)
  }
  function close(id: string) {
    if (session?.tabs.length === 1) update({ terminal: 'hidden' })
    save((state) => {
      if (!state) return
      const next = state.tabs.findIndex((t) => t.id === id)
      const tabs = state.tabs.filter((t) => t.id !== id)
      if (!tabs.length) return
      return {
        ...state,
        tabs,
        active: state.active === id ? tabs[Math.min(next, tabs.length - 1)].id : state.active,
      }
    })
  }
  function patch(change: Partial<TerminalTab>) {
    if (!current) return
    save(
      (state) =>
        state && {
          ...state,
          tabs: state.tabs.map((tab) => (tab.id === current.id ? { ...tab, ...change } : tab)),
        },
    )
  }
  function input(value: string) {
    patch({ input: value, cursor: 0, scratch: '', matches: [] })
  }
  useEffect(() => {
    if (current && !current.busy) {
      field.current?.focus({ preventScroll: true })
      field.current?.scrollIntoView({ block: 'nearest' })
      panel.current
        ?.querySelector('[data-selected=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [current?.id, current?.busy, current?.matches.length, current?.entries.length])
  async function submit(tab: TerminalTab) {
    const line = tab.input.trim()
    if (!line || tab.busy) return
    const action = parseCommand(line, tab.cwd, s, t)
    const entry = { prompt, input: line, output: '', error: false }
    if (action.kind === 'clear') {
      patch({ ...record(tab, entry), entries: [] })
      return
    }
    if (action.kind === 'exit') {
      close(tab.id)
      return
    }
    const change: Partial<TerminalTab> = {}
    try {
      switch (action.kind) {
        case 'git':
          patch({ busy: true, matches: [] })
          entry.output = (await api.inspect(s.workspace.id, action.query)).trimEnd()
          break
        case 'read':
          patch({ busy: true, matches: [] })
          entry.output = await api.source(s.workspace.id, action.path)
          break
        case 'cd':
          change.cwd = action.path
          break
        case 'open':
          onFile(action.path)
          break
        case 'switch':
          entry.output = t('请在对话框中确认分支操作。', 'Confirm the branch operation in the dialog.')
          onSwitch(action.name, action.create)
          break
        case 'text':
          entry.output = action.output
          entry.error = !!action.error
          break
      }
    } catch (e) {
      entry.output = explain(t, e)
      entry.error = true
    }
    patch({ ...record(tab, entry), ...change })
  }
  function resize(e: PointerEvent<HTMLDivElement>) {
    if (!panel.current || e.button !== 0) return
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const start = e.clientY,
      original = panel.current.clientHeight
    const limit = Math.max(120, Math.min(1000, (panel.current.parentElement?.clientHeight ?? 800) - 130))
    const move = (ev: globalThis.PointerEvent) =>
      update({
        terminalHeight: Math.min(limit, Math.max(120, Math.round(original + start - ev.clientY))),
      })
    handle.addEventListener('pointermove', move)
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), {
      once: true,
    })
  }
  return (
    <div
      ref={panel}
      className={'terminal-panel ' + (max ? 'flex-1' : '')}
      style={max ? undefined : { height }}
    >
      {!max && (
        <div
          className="terminal-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('调节终端高度', 'Resize terminal')}
          onPointerDown={resize}
          onDoubleClick={() => update({ terminalHeight: 220 })}
        />
      )}
      <header className="terminal-header">
        <h2>
          <SquareTerminal size={16} />
          {t('终端', 'Terminal')}
        </h2>
        <div className="terminal-tabs">
          {session?.tabs.map((tab) => (
            <div data-selected={tab.id === session.active} className="terminal-tab" key={tab.id}>
              <button
                aria-pressed={tab.id === session.active}
                title={tab.cwd || '/'}
                onClick={() => save((state) => state && { ...state, active: tab.id })}
              >
                {t('会话 ', 'Session ') + tab.number}
              </button>
              <button
                className="tab-close"
                aria-label={t('关闭会话 ', 'Close session ') + tab.number}
                onClick={() => close(tab.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
        <Tool icon={Plus} label={t('新建终端', 'New terminal')} onClick={add} />
        <div className="flex-1" />
        <Tool
          icon={Trash2}
          disabled={!current || current.busy}
          label={t('清屏', 'Clear terminal')}
          onClick={() => patch({ entries: [], matches: [] })}
        />
        <Tool
          icon={max ? Minimize2 : Maximize2}
          label={max ? t('还原终端', 'Restore terminal') : t('最大化终端', 'Maximize terminal')}
          onClick={() => update({ terminal: max ? 'docked' : 'maximized' })}
        />
        <Tool
          icon={X}
          label={t('隐藏终端', 'Hide terminal')}
          onClick={() => update({ terminal: 'hidden' })}
        />
      </header>
      {!current ? (
        <div className="empty my-auto">
          {t('上次会话已结束。', 'The previous session has ended.')}
          <button className="ml-2 text-primary" onClick={add}>
            {t('开始新会话', 'Start new session')}
          </button>
        </div>
      ) : (
        <div
          className="terminal-body"
          key={current.id}
          onClick={() => {
            if (!window.getSelection()?.toString()) field.current?.focus()
          }}
        >
          {!current.entries.length && (
            <div className="mb-2 text-muted-foreground">
              {t(
                '输入 help 查看可用命令。不会启动系统 Shell。',
                'Type help for commands. No system shell runs here.',
              )}
            </div>
          )}
          {current.entries.map((r, i) => (
            <div key={i} className="terminal-record">
              <span className="terminal-prompt">{r.prompt} </span>
              {r.input}
              {r.output && (
                <div className={r.error ? 'text-destructive' : 'terminal-output'}>{r.output}</div>
              )}
            </div>
          ))}
          {!!current.matches.length && (
            <div className="terminal-matches">
              {current.matches.map((m) => (
                <button key={m.input} onClick={() => input(m.input)}>
                  {m.label}
                </button>
              ))}
            </div>
          )}
          <div className="terminal-line">
            <span className="terminal-prompt">{prompt}</span>
            <input
              ref={field}
              spellCheck={false}
              aria-label={t('终端输入', 'Terminal input')}
              disabled={current.busy}
              value={current.input}
              maxLength={8192}
              onChange={(e) => input(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') void submit(current)
                else if (e.key === 'Escape') input('')
                else if (e.key === 'Tab' && !e.shiftKey) {
                  const matches = completion(current.input, current.cwd, s)
                  if (matches.length === 1) input(matches[0].input)
                  else patch({ matches })
                } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
                  patch(historyInput(current, e.key === 'ArrowUp' ? 1 : -1))
                else if (e.ctrlKey && e.key.toLowerCase() === 'l') patch({ entries: [], matches: [] })
                else if (
                  e.ctrlKey &&
                  e.key.toLowerCase() === 'c' &&
                  e.currentTarget.selectionStart === e.currentTarget.selectionEnd &&
                  !window.getSelection()?.toString()
                )
                  patch(record(current, { prompt, input: current.input + '^C', output: '' }, false))
                else return
                e.preventDefault()
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
