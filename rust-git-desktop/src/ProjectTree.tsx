import { memo, useMemo, useState, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, Folder } from 'lucide-react'
import { FileIcon } from '@/FileIcon'
import { useText } from './localeContext'
import { useRowWindow } from './useRowWindow'

type ProjectTreeProps = {
  repo: string
  location: string
  files: string[]
  activeFile: string
  query: string
  expanded: string[]
  setExpanded: (paths: string[]) => void
  onOpen: (path: string) => void
}

type Entry = { name: string; path: string; children?: Map<string, Entry> }

function buildTree(repo: string, files: string[], query: string) {
  const root: Entry = { name: repo, path: '', children: new Map() }
  for (const file of files) {
    const path = file.replaceAll('\\', '/')
    if (!path.toLowerCase().includes(query)) continue
    let parent = root
    const parts = path.split('/').filter(Boolean)
    parts.forEach((name, i) => {
      parent.children ??= new Map()
      if (!parent.children.has(name)) {
        parent.children.set(name, { name, path: parts.slice(0, i + 1).join('/') })
      }
      parent = parent.children.get(name)!
    })
  }
  return root
}

export const ProjectTree = memo(function ProjectTree(props: ProjectTreeProps) {
  return <Tree key={JSON.stringify([props.location, props.query])} {...props} />
})

type TreeRow = {
  entry: Entry
  parent: number
  depth: number
  expanded: boolean
  position: number
  siblings: number
}

function Tree({
  repo,
  location,
  files,
  query,
  expanded,
  setExpanded,
  activeFile,
  onOpen,
}: ProjectTreeProps) {
  const t = useText()
  const byName = useMemo(
    () => new Intl.Collator(t.locale, { numeric: true, sensitivity: 'base' }),
    [t.locale],
  )
  const search = query.trim().toLowerCase()
  const root = useMemo(() => buildTree(repo, files, search), [repo, files, search])
  const [searchClosed, setSearchClosed] = useState(() => new Set<string>())
  const opened = useMemo(() => new Set(expanded), [expanded])
  const [selected, setSelected] = useState('')
  const rows = useMemo(() => {
    const result: TreeRow[] = []
    function visit(entry: Entry, parent: number, depth: number, position: number, siblings: number) {
      const expanded =
        !!entry.children && (search ? !searchClosed.has(entry.path) : opened.has(entry.path))
      const index = result.length
      result.push({ entry, parent, depth, expanded, position, siblings })
      if (expanded && entry.children) {
        const children = [...entry.children.values()].sort(
          (a, b) => Number(!!b.children) - Number(!!a.children) || byName.compare(a.name, b.name),
        )
        children.forEach((child, i) => visit(child, index, depth + 1, i + 1, children.length))
      }
    }
    visit(root, -1, 0, 1, 1)
    return result
  }, [byName, root, search, searchClosed, opened])
  const selectedIndex = useMemo(
    () =>
      Math.max(
        0,
        rows.findIndex((row) => row.entry.path === selected),
      ),
    [rows, selected],
  )
  const { viewport, indices } = useRowWindow(rows.length, 27, selectedIndex)
  const selectedRow = useRef<HTMLButtonElement>(null)
  const focusRequested = useRef(false)
  const lastPath = useRef('')
  useLayoutEffect(() => {
    if (activeFile === lastPath.current) return
    lastPath.current = activeFile
    const match = activeFile && activeFile.toLowerCase().includes(search)
    setSelected(match ? activeFile : '')
    if (match) {
      const ancestors = ['']
      for (let i = activeFile.indexOf('/'); i >= 0; i = activeFile.indexOf('/', i + 1))
        ancestors.push(activeFile.slice(0, i))
      if (search) setSearchClosed((prev) => new Set([...prev].filter((p) => !ancestors.includes(p))))
      else if (ancestors.some((path) => !opened.has(path)))
        setExpanded([...new Set([...ancestors, ...opened])].slice(0, 100000))
    }
  }, [activeFile, search, opened, setExpanded])
  useLayoutEffect(() => {
    if (focusRequested.current) {
      focusRequested.current = false
      selectedRow.current?.focus({ preventScroll: true })
      selectedRow.current?.scrollIntoView({ block: 'nearest' })
    } else if (selected && selected === activeFile)
      selectedRow.current?.scrollIntoView({ block: 'nearest' })
  }, [activeFile, selected, selectedIndex, opened])

  function toggle(path: string) {
    const next = new Set(search ? searchClosed : opened)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    if (search) setSearchClosed(next)
    else setExpanded([...next].slice(-100000))
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const { entry, expanded, parent } = rows[index]
    const jump = Math.max(1, Math.floor((viewport.current?.clientHeight ?? 0) / 27) - 1)
    let next = index
    switch (event.key) {
      case 'ArrowUp':
        next--
        break
      case 'ArrowDown':
        next++
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = rows.length - 1
        break
      case 'PageUp':
        next = Math.max(0, index - jump)
        break
      case 'PageDown':
        next = Math.min(rows.length - 1, index + jump)
        break
      case 'ArrowRight':
        if (expanded && rows[index + 1]?.parent === index) next++
        else if (entry.children) toggle(entry.path)
        break
      case 'ArrowLeft':
        if (expanded) toggle(entry.path)
        else next = parent
        break
      default:
        return
    }
    event.preventDefault()
    if (next !== index && rows[next]) {
      focusRequested.current = true
      setSelected(rows[next].entry.path)
    }
  }

  function render(index: number) {
    const {
      entry: { path, name, children },
      depth,
      expanded: open,
      position,
      siblings,
    } = rows[index]
    const Arrow = open ? ChevronDown : ChevronRight
    return (
      <button
        key={path}
        aria-posinset={position}
        aria-setsize={siblings}
        type="button"
        role="treeitem"
        aria-level={depth + 1}
        ref={selectedIndex === index ? selectedRow : undefined}
        aria-selected={selectedIndex === index}
        aria-expanded={children ? open : undefined}
        tabIndex={selectedIndex === index ? 0 : -1}
        title={path || location}
        className="flex h-[27px] w-full items-center gap-1 rounded-[4px] pr-1.5 text-left hover:bg-[#eef1f5] aria-selected:bg-[#dce9ff]"
        style={{
          position: 'absolute',
          top: index * 27,
          paddingLeft: 'min(' + (4 + depth * 16) + 'px, 55%)',
        }}
        onKeyDown={(event) => navigate(event, index)}
        onFocus={() => setSelected(path)}
        onClick={() => {
          setSelected(path)
          if (!children) onOpen(path)
          else toggle(path)
        }}
      >
        {children ? (
          <>
            <Arrow size={13} className="shrink-0 text-[#788293]" />
            <Folder size={15} strokeWidth={1.6} className="shrink-0 fill-[#e6e9ef] text-[#667284]" />
          </>
        ) : (
          <span className="ml-[17px] flex w-[15px] shrink-0 justify-center">
            <FileIcon path={path} />
          </span>
        )}
        <span
          className={`truncate ${!path ? 'max-w-[85%] shrink-0 font-semibold' : name === 'node_modules' ? 'text-[#ad581a]' : ''}`}
        >
          {name}
        </span>
        {!path && <span className="truncate text-xs text-[#68758b]">{location}</span>}
      </button>
    )
  }

  if (!root.children?.size)
    return (
      <div className="p-3 text-center text-[#68758b]">{t('未找到匹配的文件', 'No matching files')}</div>
    )
  return (
    <div
      ref={viewport}
      role="tree"
      aria-label={t('项目', 'Project')}
      className="h-full overflow-auto px-1.5 py-1"
    >
      <div className="relative" role="none" style={{ height: rows.length * 27 }}>
        {indices.map(render)}
      </div>
    </div>
  )
}
