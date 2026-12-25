import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { CircleHelp, Maximize2, Minimize2, Minus, Plus, SquareTerminal, Trash2, X } from 'lucide-react'
import type { Repo } from './model'
import { completeCommand, runCommand } from './shell'
import { Tool } from './ui'
import { useText } from './localeContext'
import './workspace.css'

type TerminalProps = {
  reserve: number
  visible: boolean
  fontSize: number
  repo: Repo
  onHide: () => void
  maximized: boolean
  onMaximize: () => void
  onCheckout: (name: string) => void
  onCreate: (name: string) => void
  onOpen: (path: string) => void
}

type RecordLine = { prompt: string; command: string; output: string; error?: boolean }
type Session = { id: number; cwd: string; input: string; lines: RecordLine[]; history: string[] }
type Tabs = { active: number; sessions: Session[] }
function createSession(id = 1): Session {
  return { id, cwd: '', input: '', lines: [], history: [] }
}
const initial: Tabs = { active: 1, sessions: [createSession()] }

function Output({ value, error }: { value: string; error?: boolean }) {
  return (
    <div className="terminal-output">
      {value.split('\n').map((line, i) => {
        const color =
          error || /^(-|\?\?| M | D |\s*modified:|\s*已修改：)/.test(line)
            ? 'remove'
            : /^(\+|\* |A )/.test(line)
              ? 'add'
              : /^(?:[\da-f]{8} |commit |提交 |## |On branch |当前分支：)/.test(line)
                ? 'info'
                : ''
        return (
          <div key={i} className={color}>
            {line || '\u00a0'}
          </div>
        )
      })}
    </div>
  )
}

export function Terminal({
  repo,
  reserve,
  visible,
  fontSize,
  onHide,
  maximized,
  onMaximize,
  onOpen,
  onCreate,
  onCheckout,
}: TerminalProps) {
  const t = useText()
  const [workspaces, setWorkspaces] = useState<Record<string, Tabs>>({})
  const { sessions, active } = workspaces[repo.path] ?? initial
  const session = sessions.find((s) => s.id === active)!
  const [height, setHeight] = useState<number>()
  const [suggestions, setSuggestions] = useState<string[]>([])
  const cursor = useRef<{ index: number; draft: string }>(null)
  const input = useRef<HTMLInputElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const prompt = runCommand(repo, session.cwd, 'pwd', t.locale).output + '>'

  function save(next: Tabs) {
    setWorkspaces((prev) => ({ ...prev, [repo.path]: next }))
  }
  function update(changes: Partial<Session>) {
    save({ active, sessions: sessions.map((s) => (s === session ? { ...session, ...changes } : s)) })
  }
  function focus() {
    input.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    cursor.current = null
    setSuggestions([])
    if (visible) focus()
  }, [active, repo.path, visible])
  useLayoutEffect(() => {
    const node = scroll.current
    if (node) node.scrollTop = node.scrollHeight
  }, [session.lines, active, repo.path, suggestions, visible, maximized, fontSize])
  useLayoutEffect(() => {
    const node = scroll.current
    if (!node || !visible) return
    const observer = new ResizeObserver(() => {
      node.scrollTop = node.scrollHeight
    })
    observer.observe(node)
    if (input.current) observer.observe(input.current)
    return () => observer.disconnect()
  }, [visible])
  const panelRef = useRef<HTMLElement>(null)
  const [bounds, setBounds] = useState({ current: 0, max: 0 })
  useLayoutEffect(() => {
    const panel = panelRef.current
    const editor = panel?.parentElement
    if (!panel || !editor || maximized) return
    const observer = new ResizeObserver(() => {
      setBounds({ current: panel.offsetHeight, max: editor.clientHeight - reserve })
    })
    observer.observe(panel)
    observer.observe(editor)
    return () => observer.disconnect()
  }, [visible, maximized, reserve])
  if (!visible) return null

  function addSession() {
    const s = createSession(sessions[sessions.length - 1].id + 1)
    save({ active: s.id, sessions: [...sessions, s] })
  }
  function close(id: number) {
    const next = sessions.filter((s) => s.id !== id)
    if (!next.length) {
      save(initial)
      onHide()
    } else save({ active: id === active ? next[next.length - 1].id : active, sessions: next })
  }
  function edit(text: string) {
    setSuggestions([])
    cursor.current = null
    update({ input: text })
  }
  function execute(command: string) {
    const line = command.trim()
    const result = runCommand(repo, session.cwd, line, t.locale)
    if (result.close) {
      close(active)
      return
    }
    cursor.current = null
    setSuggestions([])
    const record = { prompt, command: line, output: result.output, error: result.error }
    update({
      lines: result.clear ? [] : [...session.lines, record].slice(-100),
      input: '',
      cwd: result.cwd ?? session.cwd,
      history:
        line && line !== session.history.at(-1)
          ? [...session.history, line].slice(-200)
          : session.history,
    })
    if (result.checkout) onCheckout(result.checkout)
    if (result.createBranch) onCreate(result.createBranch)
    if (result.open) onOpen(result.open)
    focus()
  }
  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    const { input: text, history, lines } = session
    if (event.key === 'Enter') {
      event.preventDefault()
      execute(text)
    } else if (event.key === 'Tab' && !event.shiftKey && text.trim()) {
      event.preventDefault()
      const choices = completeCommand(repo, session.cwd, text)
      if (choices.length === 1) edit(choices[0])
      else {
        let prefix = choices[0] ?? text
        while (prefix && !choices.every((c) => c.startsWith(prefix))) prefix = prefix.slice(0, -1)
        if (prefix.length > text.length) edit(prefix)
        setSuggestions(choices)
      }
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      setSuggestions([])
      const state = cursor.current ?? { index: history.length, draft: text }
      state.index = Math.max(
        0,
        Math.min(history.length, state.index + (event.key === 'ArrowUp' ? -1 : 1)),
      )
      cursor.current = state
      update({ input: history[state.index] ?? state.draft })
      requestAnimationFrame(() => {
        const end = input.current?.value.length ?? 0
        input.current?.setSelectionRange(end, end)
      })
    } else if (event.key === 'Escape') {
      edit('')
    } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault()
      setSuggestions([])
      update({ lines: [] })
    } else if (
      event.ctrlKey &&
      event.key.toLowerCase() === 'c' &&
      !window.getSelection()?.toString() &&
      event.currentTarget.selectionStart === event.currentTarget.selectionEnd
    ) {
      event.preventDefault()
      cursor.current = null
      setSuggestions([])
      update({ input: '', lines: [...lines, { prompt, command: text + '^C', output: '' }].slice(-100) })
    }
  }
  function resize(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const handle = e.currentTarget
    const panel = handle.parentElement!
    const bottom = panel.getBoundingClientRect().bottom
    const max = bounds.max
    handle.setPointerCapture(e.pointerId)
    function move(event: globalThis.PointerEvent) {
      setHeight(Math.max(104, Math.min(max, bottom - event.clientY)))
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), {
      once: true,
    })
  }

  return (
    <section
      ref={panelRef}
      className="terminal-panel"
      aria-label={t('终端面板', 'Terminal panel')}
      style={{ height: maximized ? '100%' : height }}
    >
      {!maximized && bounds.max > 104 && (
        <div
          role="separator"
          tabIndex={0}
          aria-label={t('调节终端高度', 'Resize terminal')}
          aria-valuemin={104}
          aria-valuemax={bounds.max}
          aria-valuenow={bounds.current}
          aria-orientation="horizontal"
          className="terminal-handle"
          title={t(
            '拖动或按上下键调整高度，双击或按回车复位',
            'Drag or use Up/Down to resize. Double-click or press Enter to reset.',
          )}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 48 : 16
            switch (e.key) {
              case 'ArrowUp':
                setHeight(Math.min(bounds.max, bounds.current + step))
                break
              case 'ArrowDown':
                setHeight(Math.max(104, bounds.current - step))
                break
              case 'Home':
                setHeight(104)
                break
              case 'End':
                setHeight(bounds.max)
                break
              case 'Enter':
                setHeight(undefined)
                break
              default:
                return
            }
            e.preventDefault()
          }}
          onPointerDown={resize}
          onDoubleClick={() => setHeight(undefined)}
        />
      )}
      <div className="terminal-header">
        <h2>
          <SquareTerminal size={15} /> {t('终端', 'Terminal')}
        </h2>
        <div className="terminal-tabs">
          {sessions.map((s) => (
            <div
              className="terminal-tab"
              key={s.id}
              data-selected={s === session}
              ref={(node) => {
                if (node && s === session) node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }}
            >
              <button
                aria-pressed={s === session}
                onClick={() => {
                  save({ active: s.id, sessions })
                  focus()
                }}
              >
                {t('本地', 'Local')}
                {s.id > 1 ? ' ' + s.id : ''}
              </button>
              <button
                className="tab-close"
                aria-label={t('关闭终端 ', 'Close terminal ') + s.id}
                onClick={() => close(s.id)}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
        <Tool label={t('新建终端', 'New terminal')} icon={Plus} onClick={addSession} />
        <span
          className="terminal-demo"
          title={t('命令仅在演示仓库中模拟执行', 'Commands run only on the demo repository')}
        >
          {t('演示', 'Demo')}
        </span>
        <Tool
          label={t('查看可用命令', 'Show available commands')}
          icon={CircleHelp}
          onClick={() => execute('help')}
        />
        <Tool
          label={t('清空终端', 'Clear terminal')}
          icon={Trash2}
          onClick={() => {
            setSuggestions([])
            update({ lines: [] })
            focus()
          }}
        />
        <Tool
          label={maximized ? t('还原终端', 'Restore terminal') : t('最大化终端', 'Maximize terminal')}
          icon={maximized ? Minimize2 : Maximize2}
          onClick={() => {
            onMaximize()
            focus()
          }}
        />
        <Tool label={t('隐藏终端', 'Hide terminal')} icon={Minus} onClick={onHide} />
      </div>
      <div
        className="terminal-body"
        style={{ fontSize }}
        ref={scroll}
        onClick={() => {
          if (!window.getSelection()?.toString()) focus()
        }}
      >
        <div role="log" aria-label={t('终端输出', 'Terminal output')}>
          {session.lines.map((row, i) => (
            <div className="terminal-record" key={i}>
              <div>
                <span className="terminal-prompt">{row.prompt}</span> {row.command}
              </div>
              {row.output && <Output value={row.output} error={row.error} />}
            </div>
          ))}
        </div>
        {suggestions.length > 0 && (
          <div className="terminal-matches">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => {
                  edit(s)
                  focus()
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="terminal-line">
          <span className="terminal-prompt" title={prompt}>
            <bdi dir="ltr">{prompt}</bdi>
          </span>
          <input
            ref={input}
            aria-label={t('终端命令', 'Terminal command')}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={session.lines.length ? '' : t('输入 help 查看命令', 'Type help')}
            value={session.input}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={key}
          />
        </div>
      </div>
    </section>
  )
}
