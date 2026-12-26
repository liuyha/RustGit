import {
  memo,
  useMemo,
  useState,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
  type KeyboardEvent,
} from 'react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FileDiff,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  GitCompare,
  Link2,
  Pencil,
  SquareTerminal,
  Trash2,
} from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import type { BranchAction } from './integration'
import { FileIcon } from '@/FileIcon'
import { useText } from './localeContext'
import { rowDestination, useRowWindow } from './useRowWindow'
import {
  buildProjectTree,
  describeEntry,
  projectAncestors,
  type Entry,
  type ProjectAction,
  type ProjectEntry,
} from './projectEntries'
import { copy } from './ui'
import type { Change } from './workspace'

type ProjectTreeProps = {
  rowHeight: number
  repo: string
  location: string
  files: string[]
  changes: Change[]
  entries?: ProjectEntry[]
  compactFolders?: boolean
  onDeleted?: (path: string) => void
  activeFile: string
  query: string
  searchClosed?: Set<string>
  setSearchClosed?: Dispatch<SetStateAction<Set<string>>>
  expanded: string[]
  setExpanded: (paths: string[]) => void
  onOpen: (path: string) => void
  compare?: BranchAction
  onAction?: (action: ProjectAction) => void
  readOnly?: boolean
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
  rowHeight,
  repo,
  location,
  files,
  entries,
  compactFolders,
  changes,
  onDeleted,
  query,
  searchClosed: closed,
  setSearchClosed: setClosed,
  expanded,
  setExpanded,
  activeFile,
  onOpen,
  compare: onCompare,
  onAction,
  readOnly,
}: ProjectTreeProps) {
  const t = useText()
  const byName = useMemo(
    () => new Intl.Collator(t.locale, { numeric: true, sensitivity: 'base' }),
    [t.locale],
  )
  const search = query.trim().toLowerCase()
  const root = useMemo(
    () => buildProjectTree(repo, files, changes, search, entries, compactFolders),
    [repo, files, changes, search, entries, compactFolders],
  )
  const [localClosed, setLocalClosed] = useState(() => new Set<string>())
  const searchClosed = closed ?? localClosed
  const setSearchClosed = setClosed ?? setLocalClosed
  const opened = useMemo(() => new Set(expanded), [expanded])
  const [selected, setSelected] = useState('')
  const rows = useMemo(() => {
    const result: TreeRow[] = []
    function visit(entry: Entry, parent: number, depth: number, position: number, siblings: number) {
      const expanded =
        !!entry.children &&
        (entry.chain ?? [entry.path]).every((path) =>
          search ? !searchClosed.has(path) : opened.has(path),
        )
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
        rows.findIndex(({ entry }) => entry.path === selected || entry.chain?.includes(selected)),
      ),
    [rows, selected],
  )
  const { viewport, indices } = useRowWindow(rows.length, rowHeight, selectedIndex)
  const selectedRow = useRef<HTMLButtonElement>(null)
  const focusRequested = useRef(false)
  const lastPath = useRef('')
  useLayoutEffect(() => {
    if (activeFile === lastPath.current) return
    lastPath.current = activeFile
    if (activeFile && activeFile.toLowerCase().includes(search)) {
      setSelected(activeFile)
      const ancestors = projectAncestors(activeFile)
      if (search) setSearchClosed((prev) => new Set([...prev].filter((p) => !ancestors.includes(p))))
      else if (ancestors.some((path) => !opened.has(path)))
        setExpanded([...new Set([...ancestors, ...opened])].slice(0, 100000))
    }
  }, [activeFile, search, opened, setExpanded, setSearchClosed])
  useLayoutEffect(() => {
    if (focusRequested.current) {
      if (selected && selectedIndex === 0) return
      focusRequested.current = false
      selectedRow.current?.focus({ preventScroll: true })
      selectedRow.current?.scrollIntoView({ block: 'nearest' })
    } else if (selected && selected === activeFile)
      selectedRow.current?.scrollIntoView({ block: 'nearest' })
  }, [activeFile, selected, selectedIndex, opened])

  function onCreated(path: string) {
    if (search) {
      if (!path.toLowerCase().includes(search)) return
      const ancestors = projectAncestors(path)
      setSearchClosed((prev) => new Set([...prev].filter((p) => !ancestors.includes(p))))
    }
    focusRequested.current = true
    setSelected(path)
  }

  function toggle({ entry, expanded }: TreeRow) {
    const next = new Set(search ? searchClosed : opened)
    for (const path of entry.chain ?? [entry.path]) {
      if (search ? expanded : !expanded) next.add(path)
      else next.delete(path)
    }
    if (search) setSearchClosed(next)
    else setExpanded([...next].slice(-100000))
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const { entry, expanded, parent } = rows[index]
    let next = rowDestination(
      event.key,
      index,
      rows.length,
      viewport.current?.clientHeight ?? 0,
      rowHeight,
    )
    if (event.key === 'ArrowRight') {
      next = expanded && rows[index + 1]?.parent === index ? index + 1 : index
      if (!expanded && entry.children) toggle(rows[index])
    } else if (event.key === 'ArrowLeft') {
      if (expanded) toggle(rows[index])
      next = expanded ? index : parent
    }
    if (next === undefined) return
    event.preventDefault()
    if (next !== index && rows[next]) {
      focusRequested.current = true
      setSelected(rows[next].entry.path)
    }
  }

  function render(index: number) {
    const { entry, depth, expanded: open, position, siblings } = rows[index]
    const { path, name, children, status, unavailable } = entry
    const description = describeEntry(t, entry)
    const compare = !children && !unavailable && status !== 'deleted' ? onCompare : undefined
    const directory = !!children
    const actions = entry.missing || entry.link ? undefined : onAction
    const Arrow = open ? ChevronDown : ChevronRight
    const other = activeFile && path !== activeFile ? activeFile : undefined
    const row = (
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
        aria-disabled={(unavailable && !onAction) || undefined}
        aria-description={description || undefined}
        title={[path || location, description].filter(Boolean).join('\n')}
        data-git-status={status ?? 'clean'}
        className="flex w-max min-w-full items-center gap-1 rounded-[4px] pr-1.5 text-left hover:bg-[#eef1f5] aria-selected:bg-[#dce9ff]"
        style={{
          position: 'absolute',
          top: index * rowHeight,
          height: rowHeight,
          paddingLeft: 4 + depth * 16,
        }}
        onKeyDown={(event) => {
          if (!children && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
            event.preventDefault()
            if (compare) compare({ kind: 'compare', left: 'HEAD', right: ':worktree', path })
            else if (status === 'deleted') onDeleted?.(path)
          } else navigate(event, index)
        }}
        onFocus={() => setSelected(path)}
        onClick={(event) => {
          if (unavailable) return
          if (compare && other && (event.metaKey || event.ctrlKey)) {
            compare({ kind: 'compareFiles', left: other, right: path })
            return
          }
          setSelected(path)
          if (children) toggle(rows[index])
          else if (status === 'deleted') onDeleted?.(path)
          else onOpen(path)
        }}
      >
        {children ? (
          <>
            <Arrow size={13} className="shrink-0 text-[#788293]" />
            <Folder size={16} strokeWidth={1.6} className="shrink-0 fill-primary/15 text-[var(--link)]" />
          </>
        ) : (
          <span className="ml-[17px] flex w-[15px] shrink-0 justify-center">
            {entry.link ? (
              <Link2 size={15} className="text-muted-foreground" />
            ) : (
              <FileIcon path={path} />
            )}
          </span>
        )}
        <span className={`project-name whitespace-pre ${path ? '' : 'font-semibold'}`}>{name}</span>
      </button>
    )
    if (!onAction && !compare) return row
    return (
      <ContextMenu.Root key={path} modal={false} onOpenChange={(open) => open && setSelected(path)}>
        <ContextMenu.Trigger asChild>{row}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            className="branch-actions"
            collisionPadding={6}
            onCloseAutoFocus={(event) => {
              // Keep focus in the new terminal or rename input.
              if (document.activeElement instanceof HTMLInputElement) event.preventDefault()
            }}
          >
            <strong title={path || location}>{name}</strong>
            {actions && directory && (
              <>
                <ContextMenu.Item
                  disabled={readOnly}
                  onSelect={() => actions({ kind: 'createEntry', path, directory: false, onCreated })}
                >
                  <FilePlus size={15} />
                  {t('新建文件…', 'New file…')}
                </ContextMenu.Item>
                <ContextMenu.Item
                  disabled={readOnly}
                  onSelect={() => actions({ kind: 'createEntry', path, directory: true, onCreated })}
                >
                  <FolderPlus size={15} />
                  {t('新建文件夹…', 'New folder…')}
                </ContextMenu.Item>
                <ContextMenu.Separator className="my-1 h-px bg-border" />
              </>
            )}
            {actions && (
              <ContextMenu.Item onSelect={() => actions({ kind: 'openDirectory', path })}>
                <FolderOpen size={15} />
                {directory ? t('打开目录', 'Open folder') : t('打开所在目录', 'Open containing folder')}
              </ContextMenu.Item>
            )}
            {actions && directory && (
              <ContextMenu.Item onSelect={() => actions({ kind: 'terminal', path })}>
                <SquareTerminal size={15} />
                {t('在终端中打开', 'Open in terminal')}
              </ContextMenu.Item>
            )}
            <ContextMenu.Item
              onSelect={() => {
                const slash = location.includes('\\') ? '\\' : '/'
                const full = path
                  ? location.replace(/[\\/]$/, '') + slash + path.replaceAll('/', slash)
                  : location
                void copy(full, t('绝对路径', 'Absolute path'), t)
              }}
            >
              <Copy size={15} />
              {t('复制绝对路径', 'Copy absolute path')}
            </ContextMenu.Item>
            {path && (
              <ContextMenu.Item onSelect={() => void copy(path, t('相对路径', 'Relative path'), t)}>
                <Copy size={15} />
                {t('复制相对路径', 'Copy relative path')}
              </ContextMenu.Item>
            )}
            {compare && (
              <>
                <ContextMenu.Separator className="my-1 h-px bg-border" />
                <ContextMenu.Item
                  onSelect={() => compare({ kind: 'compare', left: 'HEAD', right: ':worktree', path })}
                >
                  <GitCompare size={15} />
                  {t('与分支或提交比较…', 'Compare with branch or commit…')}
                </ContextMenu.Item>
                {other && (
                  <ContextMenu.Item
                    title={other}
                    onSelect={() => compare({ kind: 'compareFiles', left: other, right: path })}
                  >
                    <FileDiff size={15} />
                    <span className="truncate">
                      {t('与当前文件比较', 'Compare with active file')} · {other}
                    </span>
                  </ContextMenu.Item>
                )}
                <ContextMenu.Item onSelect={() => compare({ kind: 'compareFiles', left: path })}>
                  <FileDiff size={15} />
                  {t('与文件或粘贴文本比较…', 'Compare with file or pasted text…')}
                </ContextMenu.Item>
              </>
            )}
            {actions && path && (
              <>
                <ContextMenu.Separator className="my-1 h-px bg-border" />
                <ContextMenu.Item
                  disabled={readOnly}
                  onSelect={() => actions({ kind: 'renameEntry', path, directory })}
                >
                  <Pencil size={15} />
                  {t('重命名…', 'Rename…')}
                </ContextMenu.Item>
                <ContextMenu.Item
                  className="text-destructive"
                  disabled={readOnly}
                  onSelect={() => actions({ kind: 'trashEntry', path, directory })}
                >
                  <Trash2 size={15} />
                  {t('删除…', 'Delete…')}
                </ContextMenu.Item>
              </>
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    )
  }

  if (search && !root.children?.size)
    return (
      <div className="p-3 text-center text-[#68758b]">{t('未找到匹配的文件', 'No matching files')}</div>
    )
  return (
    <div
      ref={viewport}
      role="tree"
      aria-label={t('项目', 'Project')}
      className="project-tree h-full overflow-auto px-1.5 py-1"
    >
      <div className="relative" role="none" style={{ height: rows.length * rowHeight }}>
        {indices.map(render)}
      </div>
    </div>
  )
}
