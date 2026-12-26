import {
  EditorState,
  StateEffect,
  StateField,
  type ChangeSpec,
  type Text,
  type TransactionSpec,
} from '@codemirror/state'
import { invertedEffects, isolateHistory } from '@codemirror/commands'
import { joinSides, mergePieces, type Piece } from './mergeText.ts'

export type Side = 'ours' | 'theirs'
type Decision = 'pending' | 'accepted' | 'ignored'
export type Block = Piece & {
  left: number
  right: number
  from: number
  to: number
  oursState: Decision
  theirsState: Decision
}
export type MergeDocument = { text: string; blocks: Block[] }
export type Draft = MergeDocument & { version: string }
export type Action =
  | { kind: 'accept' | 'ignore' | 'take'; side: Side }
  | { kind: 'keep' | 'base' | 'reset' | 'both' | 'reverse' | 'auto' }

export function createMergeDocument(base: string, ours: string, theirs: string): MergeDocument {
  const text = base.replaceAll('\r\n', '\n')
  const pieces = mergePieces(text, ours.replaceAll('\r\n', '\n'), theirs.replaceAll('\r\n', '\n'))
  const blocks: Block[] = []
  let left = 0,
    right = 0,
    from = 0
  for (const p of pieces) {
    if (p.kind !== 'same') {
      blocks.push({
        ...p,
        left,
        right,
        from,
        to: from + p.base.length,
        oursState: p.kind === 'theirs' ? 'ignored' : 'pending',
        theirsState: p.kind === 'ours' ? 'ignored' : 'pending',
      })
    }
    left += p.ours.length
    right += p.theirs.length
    from += p.base.length
  }
  return { text, blocks }
}

export function unresolved(b: Block) {
  return b.oursState === 'pending' || b.theirsState === 'pending'
}

// Do not overwrite hand-edited text or partial decisions in a bulk action.
export function canApplyAutomatically(doc: Text, b: Block) {
  if (
    b.kind === 'conflict' &&
    (b.simple === undefined || b.oursState !== 'pending' || b.theirsState !== 'pending')
  )
    return false
  return unresolved(b) && doc.sliceString(b.from, b.to) === b.base
}

export function applySimpleChanges(document: MergeDocument, includeSimple: boolean) {
  const state = EditorState.create({ doc: document.text, extensions: trackBlocks(document.blocks) })
  const { state: result } = state.update(
    decide(
      state.doc,
      document.blocks,
      (b) => (includeSimple || b.kind !== 'conflict') && canApplyAutomatically(state.doc, b),
      { kind: 'auto' },
    ),
  )
  return { text: result.doc.toString(), blocks: result.field(mergeBlocks) }
}

// A manual edit moves the tracked ranges. Only an explicit decision removes a
// gutter action. Keep these decisions in the editor's ordinary undo history.
const replaceBlocks = StateEffect.define<Block[]>()
export const mergeBlocks = StateField.define<Block[]>({
  create: () => [],
  update(blocks, tr) {
    // Grouped typing is undone newest first. The last snapshot belongs to
    // the start of the whole group, which is the document we now display.
    for (let i = tr.effects.length - 1; i >= 0; i--) {
      const effect = tr.effects[i]
      if (effect.is(replaceBlocks)) return effect.value
    }
    if (!tr.docChanged) return blocks
    return blocks.map((b) => ({
      ...b,
      from: tr.changes.mapPos(b.from, -1),
      to: tr.changes.mapPos(
        b.to,
        b.from === b.to || (b.to === tr.startState.doc.length && !b.base.endsWith('\n')) ? 1 : -1,
      ),
    }))
  },
})

export function trackBlocks(initial: Block[]) {
  return [
    mergeBlocks.init(() => initial),
    invertedEffects.of((tr) =>
      tr.docChanged || tr.effects.some((e) => e.is(replaceBlocks))
        ? [replaceBlocks.of(tr.startState.field(mergeBlocks))]
        : [],
    ),
  ]
}

export function replaceResult({ text, blocks }: MergeDocument, length: number): TransactionSpec {
  return {
    changes: { from: 0, to: length, insert: text },
    effects: replaceBlocks.of(blocks),
    annotations: isolateHistory.of('full'),
  }
}

// One click, including a bulk action, is a single undoable editor transaction.
// The first accepted side replaces the ancestor. Accepting the opposite side
// next appends it to the current result, including any intervening edits.
export function decide(
  doc: Text,
  blocks: Block[],
  matches: (block: Block, index: number) => boolean,
  action: Action,
): TransactionSpec {
  const changes: ChangeSpec[] = []
  let delta = 0
  const next = blocks.map((b, index): Block => {
    const from = b.from + delta
    const to = b.to + delta
    if (!matches(b, index)) return delta ? { ...b, from, to } : b
    const current = doc.sliceString(b.from, b.to)
    let value = current
    let oursState: Decision = 'ignored'
    let theirsState: Decision = 'ignored'
    switch (action.kind) {
      case 'reset':
        oursState = b.kind === 'theirs' ? 'ignored' : 'pending'
        theirsState = b.kind === 'ours' ? 'ignored' : 'pending'
        value = b.base
        break
      case 'keep':
        break
      case 'base':
        value = b.base
        break
      case 'both':
      case 'reverse':
        value = action.kind === 'both' ? joinSides(b.ours, b.theirs) : joinSides(b.theirs, b.ours)
        break
      case 'auto':
        value = b.simple ?? (b.kind === 'theirs' ? b.theirs : b.ours)
        break
      case 'take':
        value = b[action.side]
        break
      case 'accept':
      case 'ignore': {
        const left = action.side === 'ours'
        const accept = action.kind === 'accept'
        const other = left ? b.theirsState : b.oursState
        if (accept) value = other === 'accepted' ? joinSides(current, b[action.side]) : b[action.side]
        const decision = accept ? 'accepted' : 'ignored'
        const remaining = b.kind === 'both' && accept ? 'ignored' : other
        oursState = left ? decision : remaining
        theirsState = left ? remaining : decision
        break
      }
    }
    if (value !== current) {
      changes.push({ from: b.from, to: b.to, insert: value })
      delta += value.length - current.length
    }
    return { ...b, from, to: from + value.length, oursState, theirsState }
  })
  return { changes, effects: replaceBlocks.of(next), annotations: isolateHistory.of('full') }
}
