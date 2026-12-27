export type SourcePosition = { line: number; column: number; length?: number }
export type SourceJump = SourcePosition & { kind: 'source'; path: string }
export type HistoryJump = { kind: 'commit'; oid: string } | { kind: 'ref' }
export type SearchJump = SourceJump | HistoryJump

type Key = Pick<
  KeyboardEvent,
  'type' | 'key' | 'timeStamp' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing'
>

// Count complete taps so a second Shift used to type a capital never opens search.
export function doubleShift() {
  let down: number | undefined
  let released: number | undefined
  return (event?: Key) => {
    if (
      !event ||
      event.key !== 'Shift' ||
      event.repeat ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing
    ) {
      down = released = undefined
      return false
    }
    if (event.type === 'keydown') {
      if (down !== undefined) down = released = undefined
      else down = event.timeStamp
      return false
    }
    const pressed = down
    down = undefined
    if (pressed === undefined || event.timeStamp - pressed >= 400) {
      released = undefined
      return false
    }
    const twice = released !== undefined && pressed - released < 400
    released = twice ? undefined : event.timeStamp
    return twice
  }
}

export function fileQuery(query: string) {
  const location = /:(\d+)(?::(\d+))?$/.exec(query)
  const path = (location ? query.slice(0, location.index) : query)
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
  return {
    path,
    position: location
      ? { line: Math.max(1, +location[1]), column: Math.max(1, +(location[2] ?? 1)) }
      : undefined,
  }
}

// Smaller is better. Prefer contiguous names, then initials (FB, foo_bar),
// then ordered fragments. Record positions only when rendering visible rows.
export function matchScore(value: string, term: string, positions?: number[]) {
  if (!term) return 0
  const lower = value.toLowerCase()
  const start = lower.indexOf(term)
  if (start >= 0) {
    if (positions) for (let i = 0; i < term.length; i++) positions.push(start + i)
    return lower === term ? 0 : start === 0 ? 1 : 2
  }
  let last = -1
  let initials = true
  for (let i = 0; i < term.length; i++) {
    const next = lower.indexOf(term[i], last + 1)
    if (next < 0) return Infinity
    if (next > 0 && value[next] === lower[next] && !/[\s./_-]/.test(value[next - 1])) initials = false
    positions?.push(next)
    last = next
  }
  return initials ? 3 : 4
}

export function findFiles(files: string[], recent: string[], query: string) {
  const term = query.toLowerCase()
  const recency = new Map(recent.map((path, index) => [path, index]))
  const matches = []
  for (const path of files) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    const score = term.includes('/')
      ? matchScore(path, term)
      : Math.min(matchScore(name, term), matchScore(path, term) + 2)
    if (score !== Infinity) matches.push({ path, name, score, rank: recency.get(path) ?? recent.length })
  }
  return matches.sort((a, b) => a.score - b.score || a.rank - b.rank || a.name.length - b.name.length)
}
