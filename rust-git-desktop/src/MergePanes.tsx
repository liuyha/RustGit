import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ContextMenu } from 'radix-ui'
import { ChevronsLeft, ChevronsRight, X } from 'lucide-react'
import { Compartment, EditorState, Text, type Extension } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { codeFolding, foldEffect, unfoldAll } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import type { Conflict } from './integration'
import { useText } from './localeContext'
import { useEventCallback } from './useEventCallback'
import { extent, mergeLanguage, shadeChanges, shading, setShading, tone, type Pane } from './mergeView'
import {
  decide,
  mergeBlocks,
  trackBlocks,
  unresolved,
  type Action,
  type Block,
  type MergeDocument,
  type Side,
} from './mergeDocument'

const panes = ['ours', 'result', 'theirs'] as const
const wrapMode = new Compartment()
type Views = Record<Pane, EditorView>
type Span = { top: number; bottom: number }
type Link = { index: number; side: Side; source: Span; result: Span; mode: string }
type Props = {
  data: Conflict
  initial: MergeDocument
  blocks: Block[]
  center: RefObject<EditorView | null>
  onChange: (state: EditorState) => void
  wrap: boolean
  words: boolean
  folded: boolean
  sync: boolean
}

function lineRange(view: EditorView, block: Block, pane: Pane): Span {
  const { from, to } = extent(block, pane)
  const top = view.lineBlockAt(from).top
  const bottom = from === to ? top : view.lineBlockAt(to - 1).bottom
  return { top, bottom }
}

export function MergePanes({
  data,
  initial,
  blocks,
  center,
  onChange,
  wrap,
  words,
  folded,
  sync,
}: Props) {
  const t = useText()
  const sources = useMemo(
    () => ({
      ours: Text.of(data.ours!.text!.split(/\r\n?|\n/)),
      theirs: Text.of(data.theirs!.text!.split(/\r\n?|\n/)),
    }),
    [data],
  )
  const host = useRef<HTMLDivElement>(null)
  const views = useRef<Views | null>(null)
  const [links, setLinks] = useState<Link[]>([])
  const [context, setContext] = useState(-1)
  const frame = useRef(0)
  const measure = useEventCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const editors = views.current
      const bounds = host.current?.getBoundingClientRect()
      if (!editors || !bounds?.height) return
      const positions: Link[] = []
      const offsets = panes.map((p) => editors[p].documentTop - bounds.top)
      const visibleRange = (block: Block, pane: Pane) => {
        const view = editors[pane]
        const { from, to } = extent(block, pane)
        const { top, bottom } = lineRange(view, block, pane)
        const offset = offsets[panes.indexOf(pane)]
        const first =
          from >= view.viewport.from && from <= view.viewport.to ? view.coordsAtPos(from, 1) : null
        const last =
          to > from && to > view.viewport.from && to - 1 <= view.viewport.to
            ? view.coordsAtPos(to - 1, -1)
            : null
        const start = first
          ? first.top - bounds.top - (view.defaultLineHeight - first.bottom + first.top) / 2
          : top + offset
        const end = last
          ? last.bottom - bounds.top + (view.defaultLineHeight - last.bottom + last.top) / 2
          : bottom + offset
        return { top: Math.round(start), bottom: Math.round(from === to ? start : end) }
      }
      const current = editors.result.state.field(mergeBlocks)
      current.forEach((b, index) => {
        if (!unresolved(b)) return
        const result = visibleRange(b, 'result')
        for (const side of ['ours', 'theirs'] as const) {
          if ((side === 'ours' ? b.oursState : b.theirsState) !== 'pending') continue
          const source = visibleRange(b, side)
          if (
            Math.max(source.bottom, result.bottom) < 0 ||
            Math.min(source.top, result.top) > bounds.height
          )
            continue
          positions.push({ index, side, result, source, mode: tone(b, side) })
        }
      })
      // The left gutter is pinned inside the scroller. Native scrollbars can
      // move it inward, while the action buttons live in the adjacent column.
      const left = editors.ours.scrollDOM
      host.current!.style.setProperty(
        '--merge-left-scrollbar',
        left.offsetWidth - left.clientWidth + 'px',
      )
      setLinks(positions)
    })
  })
  useLayoutEffect(() => {
    const language = mergeLanguage(data.path)
    const editors = {} as Views
    for (const pane of panes) {
      const editable = pane === 'result'
      const label = editable
        ? t('合并结果全文', 'Full merge result')
        : pane === 'ours'
          ? t('左侧只读版本', 'Left read-only version')
          : t('右侧只读版本', 'Right read-only version')
      const extensions: Extension[] = [
        EditorView.contentAttributes.of({
          'aria-label': label,
          'aria-readonly': String(!editable),
          spellcheck: 'false',
        }),
        EditorState.readOnly.of(!editable),
        EditorState.tabSize.of(4),
        EditorState.phrases.of(
          t.locale === 'zh'
            ? {
                Find: '查找',
                Replace: '替换',
                next: '下一个',
                previous: '上一个',
                all: '全部',
                'match case': '区分大小写',
                regexp: '正则',
                'by word': '全词',
                replace: '替换',
                'replace all': '全部替换',
                close: '关闭',
              }
            : {},
        ),
        language,
        lineNumbers(),
        highlightActiveLineGutter(),
        codeFolding(),
        shading,
        wrapMode.of([]),
        search({ top: true }),
        keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (
            editable &&
            (update.docChanged ||
              update.startState.field(mergeBlocks) !== update.state.field(mergeBlocks))
          ) {
            onChange(update.state)
          }
          if (update.geometryChanged || update.viewportChanged || update.docChanged) measure()
        }),
      ]
      if (editable) extensions.push(history(), trackBlocks(initial.blocks))
      editors[pane] = new EditorView({
        parent: host.current!.querySelector('[data-pane=' + pane + ']')!,
        doc: pane === 'result' ? initial.text : sources[pane],
        extensions,
      })
    }
    views.current = editors
    const lines = Math.max(...panes.map((p) => editors[p].state.doc.lines))
    host.current!.style.setProperty('--merge-extra', Math.max(0, String(lines).length - 2) * 8 + 'px')
    center.current = editors.result
    const first = initial.blocks.find(unresolved)
    if (first) editors.result.dispatch({ selection: { anchor: first.from }, scrollIntoView: true })
    editors.result.focus()
    onChange(editors.result.state)
    const resize = new ResizeObserver(measure)
    resize.observe(host.current!)
    void document.fonts.ready.then(measure)
    measure()
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
      for (const view of Object.values(editors)) view.destroy()
      center.current = null
      views.current = null
    }
  }, [data, sources, initial, t, center, onChange, measure])

  useLayoutEffect(() => {
    for (const pane of panes) {
      const view = views.current![pane]
      view.dispatch({ effects: setShading.of(shadeChanges(view.state.doc, blocks, pane, words)) })
    }
    measure()
  }, [blocks, words, measure])

  useLayoutEffect(() => {
    for (const pane of panes) {
      const view = views.current![pane]
      view.dispatch({ effects: wrapMode.reconfigure(wrap ? EditorView.lineWrapping : []) })
    }
    measure()
  }, [wrap, measure])

  useLayoutEffect(() => {
    const editors = views.current!
    const spans = editors.result.state.field(mergeBlocks)
    for (const pane of panes) {
      const view = editors[pane]
      if (!folded) {
        unfoldAll(view)
        continue
      }
      const doc = view.state.doc
      const effects = []
      let start = 1
      for (let i = 0; i <= spans.length; i++) {
        const range = spans[i] && extent(spans[i], pane)
        const end = range ? doc.lineAt(range.from).number : doc.lines
        if (end - start > 12) {
          effects.push(foldEffect.of({ from: doc.line(start + 3).to, to: doc.line(end - 4).to }))
        }
        if (range) start = doc.lineAt(range.to).number
      }
      view.dispatch({ effects })
    }
    measure()
  }, [folded, measure])

  // Anchor the three scroll positions on the changes, interpolating across
  // unchanged gaps. A block can have different heights on all three sides.
  useLayoutEffect(() => {
    const editors = views.current!
    const targets = new Map<HTMLElement, [number, number]>()
    const listeners = panes.map((pane) => {
      const source = editors[pane]
      const element = source.scrollDOM
      function scroll() {
        measure()
        if (!sync) return
        const { scrollTop, scrollLeft } = element
        const last = targets.get(element)
        if (last && last[0] === scrollTop && last[1] === scrollLeft) return
        targets.set(element, [scrollTop, scrollLeft])
        const middle = element.clientHeight / 2
        const y = scrollTop + middle
        const changes = editors.result.state.field(mergeBlocks)
        for (const target of panes) {
          if (target === pane) continue
          const view = editors[target]
          const scroller = view.scrollDOM
          let origin = 0,
            mapped = 0
          let finish = source.contentHeight,
            goal = view.contentHeight
          for (const block of changes) {
            const a = lineRange(source, block, pane)
            const b = lineRange(view, block, target)
            if (y < a.top) {
              finish = a.top
              goal = b.top
              break
            }
            if (y < a.bottom) {
              origin = a.top
              mapped = b.top
              finish = a.bottom
              goal = b.bottom
              break
            }
            origin = a.bottom
            mapped = b.bottom
          }
          const ratio = (y - origin) / Math.max(1, finish - origin)
          scroller.scrollTop = scrollTop === 0 ? 0 : mapped + ratio * (goal - mapped) - middle
          scroller.scrollLeft = scrollLeft
          targets.set(scroller, [scroller.scrollTop, scroller.scrollLeft])
        }
      }
      element.addEventListener('scroll', scroll)
      return () => element.removeEventListener('scroll', scroll)
    })
    return () => listeners.forEach((remove) => remove())
  }, [sync, measure])

  function apply(index: number, action: Action) {
    const view = center.current!
    const { state } = view
    view.dispatch(decide(state.doc, state.field(mergeBlocks), (_, i) => i === index, action))
    view.focus()
  }

  const choices: [Action, string][] = [
    [{ kind: 'take', side: 'ours' }, t('使用左侧解决', 'Resolve using left')],
    [{ kind: 'take', side: 'theirs' }, t('使用右侧解决', 'Resolve using right')],
    [{ kind: 'keep' }, t('保留当前结果并标记已解决', 'Mark current result as resolved')],
  ]
  if (blocks[context]?.kind === 'conflict') {
    choices.push(
      [{ kind: 'both' }, t('保留双方（先左后右）', 'Keep both (left first)')],
      [{ kind: 'reverse' }, t('保留双方（先右后左）', 'Keep both (right first)')],
    )
    if (blocks[context].simple !== undefined)
      choices.push([{ kind: 'auto' }, t('合并行内修改', 'Merge inline edits')])
  }
  choices.push(
    [{ kind: 'base' }, t('保留共同祖先', 'Keep base')],
    [{ kind: 'reset' }, t('重置此块', 'Reset change')],
  )

  function connectors(side: Side) {
    const left = side === 'ours'
    const Arrow = left ? ChevronsRight : ChevronsLeft
    const accept = left ? t('接受左侧', 'Accept left') : t('接受右侧', 'Accept right')
    const ignore = left ? t('忽略左侧', 'Ignore left') : t('忽略右侧', 'Ignore right')
    return (
      <div className="merge-connector" data-side={side}>
        {links
          .filter((l) => l.side === side)
          .map(({ index, source, result, mode }) => {
            const a = left ? source : result
            const b = left ? result : source
            const top = Math.min(a.top, b.top)
            const y1 = a.top - top,
              y2 = b.top - top
            const bottom1 = Math.max(y1 + 2, a.bottom - top)
            const bottom2 = Math.max(y2 + 2, b.bottom - top)
            const block = blocks[index]
            return (
              <div
                key={index}
                className="merge-link"
                data-kind={block?.kind}
                data-piece={index}
                data-tone={mode}
              >
                <div
                  className="merge-band"
                  aria-hidden
                  style={{
                    top,
                    height: Math.max(bottom1, bottom2),
                    clipPath: `polygon(0 ${y1}px,100% ${y2}px,100% ${bottom2}px,0 ${bottom1}px)`,
                  }}
                />
                <div className="merge-actions" style={{ top: source.top }}>
                  <button
                    type="button"
                    aria-label={accept + ' ' + (index + 1)}
                    title={
                      accept +
                      t('。按住 Ctrl 或 ⌘ 同时忽略另一侧。', ' · Ctrl or ⌘ to ignore the other side too')
                    }
                    onClick={(e) =>
                      apply(index, { kind: e.ctrlKey || e.metaKey ? 'take' : 'accept', side })
                    }
                  >
                    <Arrow size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={ignore + ' ' + (index + 1)}
                    title={ignore}
                    onClick={(e) =>
                      apply(index, e.ctrlKey || e.metaKey ? { kind: 'keep' } : { kind: 'ignore', side })
                    }
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            )
          })}
      </div>
    )
  }
  const overview = useMemo(
    () =>
      (['ours', 'theirs'] as const).map((side) => {
        const doc = sources[side]
        return (
          <div key={side} className="merge-overview" data-side={side}>
            {blocks.map((b, index) => {
              if ((side === 'ours' ? b.oursState : b.theirsState) !== 'pending') return null
              const { from, to } = extent(b, side)
              const line = doc.lineAt(from).number
              const count = doc.lineAt(Math.max(from, to - 1)).number - line + 1
              return (
                <button
                  key={index}
                  tabIndex={-1}
                  data-tone={tone(b, side)}
                  title={t('转到第 ' + line + ' 行', 'Go to line ' + line)}
                  style={{
                    top: ((line - 1) * 100) / (doc.lines + 4) + '%',
                    height: (Math.max(0, count - 1) * 100) / (doc.lines + 4) + '%',
                  }}
                  onClick={() => {
                    const view = center.current!
                    view.dispatch({
                      selection: { anchor: b.from },
                      effects: EditorView.scrollIntoView(b.from, { y: 'center' }),
                    })
                    view.focus()
                  }}
                />
              )
            })}
          </div>
        )
      }),
    [blocks, sources, t, center],
  )
  return (
    <div className="merge-panes" data-java={data.path.endsWith('.java') || undefined} ref={host}>
      <div data-pane="ours" />
      {connectors('ours')}
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div
            data-pane="result"
            onContextMenu={(e) => {
              const view = center.current!
              const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
              const i =
                pos === null
                  ? -1
                  : blocks.findIndex((b) => b.from <= pos && (pos < b.to || pos === b.from))
              setContext(i)
              if (i < 0) e.preventDefault()
            }}
          />
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="branch-actions merge-context">
            {choices.map(([action, label]) => (
              <ContextMenu.Item key={label} onSelect={() => apply(context, action)}>
                {label}
              </ContextMenu.Item>
            ))}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {connectors('theirs')}
      <div data-pane="theirs" />
      {overview}
    </div>
  )
}
