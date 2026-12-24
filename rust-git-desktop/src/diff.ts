export type DiffLine = {
  mark: 'meta' | 'hunk' | ' ' | '-' | '+'
  text: string
  before?: number
  after?: number
  noNewline?: boolean
}

/** Parse Git's unified patches. Keep headers for mode, rename, and binary-only changes. */
export function parseDiff(patch: string) {
  const lines: DiffLine[] = []
  let before = 0
  let after = 0
  let inHunk = false
  let added = 0
  let removed = 0
  let newFile = false

  for (const raw of patch.split(/\r?\n/)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    const mark = raw[0]
    if (hunk) {
      before = Number(hunk[1])
      after = Number(hunk[2])
      inHunk = true
      lines.push({ mark: 'hunk', text: raw })
    } else if (inHunk && (mark === '-' || mark === '+' || mark === ' ')) {
      const line: DiffLine = { mark, text: raw.slice(1) }
      if (mark !== '+') line.before = before++
      if (mark !== '-') line.after = after++
      if (mark === '+') added++
      if (mark === '-') removed++
      lines.push(line)
    } else if (inHunk && raw.startsWith('\\ ')) {
      // The end-of-file marker belongs to the preceding line, not its own row.
      lines[lines.length - 1].noNewline = true
    } else if (raw) {
      inHunk = false
      if (raw === '--- /dev/null' || raw.startsWith('new file mode ')) newFile = true
      lines.push({ mark: 'meta', text: raw })
    }
  }
  return { lines, added, removed, newFile }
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
