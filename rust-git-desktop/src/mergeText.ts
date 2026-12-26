import { diffChars, diffLines, type ChangeObject } from 'diff'

type Side = 'ours' | 'theirs'
type Edit = { side: Side; start: number; end: number; value: string }
export type Piece = {
  base: string
  ours: string
  theirs: string
  kind: 'same' | Side | 'both' | 'conflict'
  simple?: string
}

function edits(parts: ChangeObject<string>[], side: Side) {
  const result: Edit[] = []
  let offset = 0
  for (const part of parts) {
    if (!part.added && !part.removed) {
      offset += part.value.length
      continue
    }
    let last = result.at(-1)
    if (!last || last.end !== offset) {
      last = { side, start: offset, end: offset, value: '' }
      result.push(last)
    }
    if (part.added) last.value += part.value
    else last.end = offset += part.value.length
  }
  return result
}

// Both sets of edits use offsets in the common ancestor. Group overlapping
// ranges (including inserts at the same point) before constructing each pane.
function regions(base: string, ours: string, theirs: string, chars: boolean) {
  const limit = { maxEditLength: chars ? 256 : 2500, timeout: 150 }
  const left = chars ? diffChars(base, ours, limit) : diffLines(base, ours, limit)
  const right = chars ? diffChars(base, theirs, limit) : diffLines(base, theirs, limit)
  if (!left || !right) return [{ base, ours, theirs }]
  const all = [...edits(left, 'ours'), ...edits(right, 'theirs')].sort(
    (a, b) => a.start - b.start || a.end - b.end,
  )
  const result: { base: string; ours: string; theirs: string }[] = []
  let pos = 0
  function context(end: number) {
    if (end === pos) return
    const text = base.slice(pos, end)
    result.push({ base: text, ours: text, theirs: text })
  }
  for (let i = 0; i < all.length;) {
    const start = all[i].start
    context(start)
    const group = [all[i++]]
    let end = group[0].end
    while (i < all.length && (all[i].start < end || all[i].start === start)) {
      end = Math.max(end, all[i].end)
      group.push(all[i++])
    }
    function render(side: Side) {
      let cursor = start
      let value = ''
      for (const edit of group) {
        if (edit.side !== side) continue
        value += base.slice(cursor, edit.start) + edit.value
        cursor = edit.end
      }
      return value + base.slice(cursor, end)
    }
    result.push({ base: base.slice(start, end), ours: render('ours'), theirs: render('theirs') })
    pos = end
  }
  context(base.length)
  return result
}

export function mergePieces(base: string, ours: string, theirs: string): Piece[] {
  return regions(base, ours, theirs, false).map((part) => {
    const { base, ours, theirs } = part
    const kind =
      ours === theirs
        ? ours === base
          ? 'same'
          : 'both'
        : base === ours
          ? 'theirs'
          : base === theirs
            ? 'ours'
            : 'conflict'
    let simple: string | undefined
    if (
      kind === 'conflict' &&
      base.length &&
      ours.length &&
      theirs.length &&
      base.length + ours.length + theirs.length < 4096
    ) {
      const parts = regions(base, ours, theirs, true)
      if (parts.every((p) => p.base === p.ours || p.base === p.theirs || p.ours === p.theirs)) {
        simple = parts.map((p) => (p.base === p.ours ? p.theirs : p.ours)).join('')
      }
    }
    return { ...part, kind, simple }
  })
}

export function joinSides(first: string, second: string) {
  if (!first || !second || first.endsWith('\n')) return first + second
  return first + (first.includes('\r\n') || second.includes('\r\n') ? '\r\n' : '\n') + second
}

export function editedText(value: string, original: string) {
  return original.includes('\r\n') ? value.replace(/\r?\n/g, '\r\n') : value
}
