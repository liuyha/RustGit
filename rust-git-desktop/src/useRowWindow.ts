import { useLayoutEffect, useMemo, useRef, useState } from 'react'

// Keep a buffer on both sides of the viewport and retain the focused row.
// Groups share a scroll container and derive row height from the current CSS
// (density, user font, line height and the stacked layout all affect it).
const overscan = 10
export function useRowWindow(count: number, height: number | 'group', selected: number) {
  const viewport = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState({ start: 0, end: 40 })
  const grouped = height === 'group'
  const virtual = count > (grouped ? 100 : 500)
  useLayoutEffect(() => {
    const node = viewport.current
    if (!virtual || !node) return
    const scroll = grouped ? node.closest<HTMLElement>('[data-row-viewport]') : node
    if (!scroll) return
    const update = () => {
      if (!scroll.clientHeight) return
      let rowHeight: number
      let top: number
      if (height === 'group') {
        const bounds = node.getBoundingClientRect()
        rowHeight = bounds.height / count
        top = scroll.getBoundingClientRect().top - bounds.top
      } else {
        rowHeight = height
        top = scroll.scrollTop
      }
      if (!rowHeight) return
      const first = Math.floor(top / rowHeight)
      const visible = Math.ceil(scroll.clientHeight / rowHeight)
      const start = Math.max(0, Math.min(count, first - overscan))
      const end = Math.min(count, Math.max(start, first + visible + overscan))
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
    }
    const observer = new ResizeObserver(update)
    observer.observe(scroll)
    if (grouped) {
      observer.observe(node)
      // Folding an earlier group moves this one without resizing it.
      for (const child of scroll.children) observer.observe(child)
    }
    scroll.addEventListener('scroll', update)
    update()
    return () => {
      scroll.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [count, height, grouped, virtual])

  const start = virtual ? Math.min(range.start, count) : 0
  const end = virtual ? Math.min(range.end, count) : count
  const indices = useMemo(() => {
    const items = Array.from({ length: end - start }, (_, i) => start + i)
    if (selected >= 0 && selected < start) items.unshift(selected)
    if (selected >= end && selected < count) items.push(selected)
    // A checkbox list uses native Tab navigation, so keep both entry points.
    if (virtual && grouped) {
      if (items[0] !== 0) items.unshift(0)
      if (items.at(-1) !== count - 1) items.push(count - 1)
    }
    return items
  }, [start, end, count, selected, virtual, grouped])
  return { viewport, indices }
}

export function rowDestination(
  key: string,
  index: number,
  count: number,
  height: number,
  rowHeight: number,
) {
  const page = Math.max(1, Math.floor(height / rowHeight) - 1)
  switch (key) {
    case 'ArrowDown':
      return Math.min(count - 1, index + 1)
    case 'ArrowUp':
      return Math.max(0, index - 1)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    case 'PageDown':
      return Math.min(count - 1, index + page)
    case 'PageUp':
      return Math.max(0, index - page)
  }
}
