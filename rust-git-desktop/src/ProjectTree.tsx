import { useMemo, useState, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, Folder } from 'lucide-react'
import { FileIcon } from '@/FileIcon'
import { useText } from './localeContext'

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

export function ProjectTree(props: ProjectTreeProps) {
  return <Tree key={`${props.location}:${props.query}`} {...props} />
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
  const selectedRow = useRef<HTMLButtonElement>(null)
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
    if (selected && selected === activeFile) selectedRow.current?.scrollIntoView({ block: 'nearest' })
  }, [activeFile, selected, opened])

  function toggle(path: string) {
    const next = new Set(search ? searchClosed : opened)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    if (search) setSearchClosed(next)
    else setExpanded([...next].slice(-100000))
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, node: Entry, open: boolean) {
    const button = event.currentTarget
    const rows = Array.from(
      button.closest('[role="tree"]')!.querySelectorAll<HTMLButtonElement>('button'),
    )
    const index = rows.indexOf(button)
    switch (event.key) {
      case 'ArrowUp':
        rows[index - 1]?.focus()
        break
      case 'ArrowDown':
        rows[index + 1]?.focus()
        break
      case 'Home':
        rows[0]?.focus()
        break
      case 'End':
        rows[rows.length - 1]?.focus()
        break
      case 'ArrowRight':
        if (open) rows[index + 1]?.focus()
        else if (node.children) toggle(node.path)
        break
      case 'ArrowLeft':
        if (open) toggle(node.path)
        else
          rows
            .slice(0, index)
            .reverse()
            .find((row) => row.ariaLevel === String(Number(button.ariaLevel) - 1))
            ?.focus()
        break
      default:
        return
    }
    event.preventDefault()
  }

  function render(node: Entry, depth: number): React.ReactNode {
    const { path, name, children } = node
    const open = !!children && (search ? !searchClosed.has(path) : opened.has(path))
    const Arrow = open ? ChevronDown : ChevronRight
    return (
      <div key={path} role="none">
        <button
          type="button"
          role="treeitem"
          aria-level={depth + 1}
          ref={selected === path ? selectedRow : undefined}
          aria-selected={selected === path}
          aria-expanded={children ? open : undefined}
          tabIndex={selected === path ? 0 : -1}
          title={path || location}
          className="flex h-[27px] w-full items-center gap-1 rounded-[4px] pr-1.5 text-left hover:bg-[#eef1f5] aria-selected:bg-[#dce9ff]"
          style={{ paddingLeft: 4 + depth * 16 }}
          onKeyDown={(event) => navigate(event, node, open)}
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
        {open && children && (
          <div role="group">
            {Array.from(children.values())
              .sort(
                (a, b) => Number(!!b.children) - Number(!!a.children) || byName.compare(a.name, b.name),
              )
              .map((child) => render(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  if (!root.children?.size)
    return (
      <div className="p-3 text-center text-[#68758b]">{t('未找到匹配的文件', 'No matching files')}</div>
    )
  return (
    <div role="tree" aria-label={t('项目', 'Project')} className="px-1.5 py-1">
      {render(root, 0)}
    </div>
  )
}
