import { diffChars, diffWordsWithSpace } from 'diff'

export type DiffLine = {
  mark: 'meta' | 'hunk' | ' ' | '-' | '+'
  text: string
  before?: number
  after?: number
  noNewline?: boolean
}

export const maxDiffRows = 5000

/** Count the entire patch, but stop building rows once even the paired view is too long. */
export function parseDiff(patch: string) {
  const lines: DiffLine[] = []
  let before = 0
  let after = 0
  let inHunk = false
  let added = 0
  let removed = 0
  let newFile = false

  for (let offset = 0; offset < patch.length;) {
    const newline = patch.indexOf('\n', offset)
    const end = newline < 0 ? patch.length : newline
    const raw = patch.slice(offset, patch[end - 1] === '\r' && newline >= 0 ? end - 1 : end)
    offset = end + 1
    const keep = lines.length <= 2 * maxDiffRows
    const mark = raw[0]
    if (inHunk && (mark === '-' || mark === '+' || mark === ' ')) {
      if (mark === '+') added++
      if (mark === '-') removed++
      if (!keep) continue
      const line: DiffLine = { mark, text: raw.slice(1) }
      if (mark !== '+') line.before = before++
      if (mark !== '-') line.after = after++
      lines.push(line)
    } else if (inHunk && raw.startsWith('\\ ')) {
      // The end-of-file marker belongs to the preceding line, not its own row.
      if (keep) lines[lines.length - 1].noNewline = true
    } else if (raw) {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
      inHunk = !!hunk
      if (hunk) {
        before = Number(hunk[1])
        after = Number(hunk[2])
      } else if (raw === '--- /dev/null' || raw.startsWith('new file mode ')) newFile = true
      if (keep) lines.push({ mark: hunk ? 'hunk' : 'meta', text: raw })
    }
  }
  const truncated = lines.length > 2 * maxDiffRows
  return { lines: truncated ? [] : lines, added, removed, newFile, truncated }
}

type Pair = [DiffLine | undefined, DiffLine | undefined]

/** Line up replacements within each change block, never across context or hunk boundaries. */
export function alignDiff(lines: DiffLine[]) {
  const rows: (DiffLine | Pair)[] = []
  const left: DiffLine[] = []
  const right: DiffLine[] = []
  function flush() {
    for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push([left[i], right[i]])
    left.length = right.length = 0
  }
  for (const line of lines) {
    if (line.mark === '-') left.push(line)
    else if (line.mark === '+') right.push(line)
    else {
      flush()
      rows.push(line.mark === ' ' ? [line, line] : line)
    }
  }
  flush()
  return rows
}

export function selectedDiffStats(lines: DiffLine[], hunks: number[]): [number, number] {
  const selected = new Set(hunks)
  let index = -1,
    added = 0,
    removed = 0
  for (const line of lines) {
    if (line.mark === 'hunk') index++
    if (!selected.has(index)) continue
    if (line.mark === '+') added++
    if (line.mark === '-') removed++
  }
  return [added, removed]
}

export type Highlight = 'words' | 'chars' | 'lines'
export function highlightPairs(rows: ReturnType<typeof alignDiff>, mode: Highlight) {
  const highlights = new Map<DiffLine, { text: string; changed: boolean }[]>()
  if (mode === 'lines' || rows.length > maxDiffRows) return highlights
  for (const row of rows) {
    if (!Array.isArray(row)) continue
    const [a, b] = row
    if (a?.mark !== '-' || b?.mark !== '+' || a.text.length + b.text.length > 4000) continue
    const parts =
      mode === 'chars'
        ? diffChars(a.text, b.text, { maxEditLength: 128 })
        : diffWordsWithSpace(a.text, b.text, { maxEditLength: 128 })
    if (!parts) continue
    highlights.set(
      a,
      parts.filter((p) => !p.added).map((p) => ({ text: p.value, changed: p.removed })),
    )
    highlights.set(
      b,
      parts.filter((p) => !p.removed).map((p) => ({ text: p.value, changed: p.added })),
    )
  }
  return highlights
}

// Bound the rendered marks, even when every character of a large patch matches.
export function findDiffMatches(lines: DiffLine[], query: string | null) {
  const matches = new Map<DiffLine, string[]>()
  if (!query) return matches
  const pattern = new RegExp(query.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&'), 'gi')
  let count = 0
  for (const line of lines) {
    if (line.mark === 'meta' || line.mark === 'hunk') continue
    let start = 0
    const segments: string[] = []
    for (const match of line.text.matchAll(pattern)) {
      segments.push(line.text.slice(start, match.index), match[0])
      start = match.index + match[0].length
      if (++count === 5000) break
    }
    if (segments.length) matches.set(line, [...segments, line.text.slice(start)])
    if (count === 5000) break
  }
  return matches
}
