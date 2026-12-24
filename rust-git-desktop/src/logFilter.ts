export type HistoryFilter = {
  anchor?: string
  text: string
  matchCase: boolean
  regex: boolean
  directory: string
  author: string
  ascending: boolean
  since?: number
  until?: number
}

export type Facets = { authors: string[]; directories: string[] }

// Use local calendar days. Subtracting 24 hours gives the wrong midnight
// across changes in daylight saving time.
export function bounds(days: number, now = new Date()): Pick<HistoryFilter, 'since' | 'until'> {
  if (!days) return {}
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const d = new Date(today)
  if (days === 90) {
    d.setDate(1)
    d.setMonth(d.getMonth() - 3)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(today.getDate(), last))
  } else d.setDate(d.getDate() - (days === -1 ? 1 : days - 1))
  const end = new Date(today)
  if (days !== -1) end.setDate(end.getDate() + 1)
  return { since: d.getTime() / 1000, until: end.getTime() / 1000 }
}
