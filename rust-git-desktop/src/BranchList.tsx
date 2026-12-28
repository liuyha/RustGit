import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ContextMenu, DropdownMenu } from 'radix-ui'
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Cloud,
  Folder,
  GitBranch,
  GitCompare,
  GitMerge,
  FileDiff,
  Search,
  Star,
  Tag,
} from 'lucide-react'
import { branchGroups, branchRows } from './branchTree'
import { useText } from './localeContext'
import { listRowHeight } from './platform'
import { RepoIcon, Tool } from './ui'
import { rowDestination, useRowWindow } from './useRowWindow'
import { filename, shortRef, type RepositoryGroup, type Session } from './workspace'
import type { IntegrationDialog } from './integration'
import './branch-tree.css'

export function useBranchSearch(repositories?: RepositoryGroup[]) {
  const [query, setQuery] = useState('')
  const roots = useMemo(() => new Set(repositories?.map((repo) => repo.root)), [repositories])
  const [folded, setFolded] = useState<Set<string>>()
  const [foldedMatches, setFoldedMatches] = useState(() => new Set<string>())
  const closed = query ? foldedMatches : (folded ?? roots)
  const setClosed = query ? setFoldedMatches : setFolded

  function toggle(ref?: string) {
    if (!ref) {
      setClosed(new Set(closed.size ? [] : repositories ? roots : branchGroups))
      return
    }
    const next = new Set(closed)
    if (next.has(ref)) next.delete(ref)
    else next.add(ref)
    setClosed(next)
  }

  return {
    query,
    closed,
    setSearchClosed: setFoldedMatches,
    toggle,
    search(value: string) {
      setQuery(value)
      setFoldedMatches(new Set())
    },
  }
}

type Props = {
  s: Session
  repositories?: RepositoryGroup[]
  onBranch: (ref: string, repo?: RepositoryGroup) => void
  integrate?: (dialog: IntegrationDialog, repo?: RepositoryGroup) => void
  busy?: boolean
  folders: ReturnType<typeof useBranchSearch>
  filter?: string | null
  onFilter?: (ref: string | null) => void
}

export function BranchPicker({
  s,
  repositories,
  onBranch,
  busy,
  autoFocus,
  filter,
  integrate,
}: Pick<Props, 's' | 'repositories' | 'onBranch' | 'busy' | 'filter' | 'integrate'> & {
  autoFocus: boolean
}) {
  const t = useText()
  const folders = useBranchSearch(repositories)
  const picker = useRef<HTMLDivElement>(null)
  const search = repositories
    ? t('搜索仓库或分支', 'Find repository or branch')
    : filter === undefined
      ? t('搜索分支', 'Find branch')
      : t('搜索分支或标签', 'Find branch or tag')
  const expand = !!folders.closed.size
  return (
    <div ref={picker} className="branch-picker" data-multiple={!!repositories}>
      <div className="m-1 flex items-center gap-1">
        <label className="panel-search flex min-w-0 flex-1 items-center gap-2 px-2">
          <Search size={15} className="text-muted-foreground" />
          <input
            type="search"
            className="min-w-0 flex-1 outline-none"
            autoFocus={autoFocus}
            placeholder={search}
            aria-label={search}
            value={folders.query}
            onChange={(e) => folders.search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') return
              e.stopPropagation()
              if (e.nativeEvent.isComposing || busy) return
              if (e.key !== 'ArrowDown' && e.key !== 'Enter') return
              // Enter selects a result. Its default action could also submit the new dialog.
              e.preventDefault()
              const first = picker.current?.querySelector<HTMLElement>(
                '.branch-leaf:not([data-disabled])',
              )
              if (e.key === 'ArrowDown')
                (first ?? picker.current?.querySelector<HTMLElement>('.branch-repository'))?.focus()
              else if (folders.query.trim()) first?.click()
            }}
          />
        </label>
        <Tool
          label={expand ? t('全部展开', 'Expand all') : t('全部折叠', 'Collapse all')}
          caption={expand ? t('展开', 'Expand') : t('折叠', 'Fold')}
          icon={expand ? ChevronsUpDown : ChevronsDownUp}
          onClick={() => folders.toggle()}
        />
      </div>
      <BranchTree
        s={s}
        repositories={repositories}
        folders={folders}
        onBranch={onBranch}
        busy={busy}
        filter={filter}
        integrate={integrate}
      />
    </div>
  )
}

export function BranchTree({
  s,
  repositories,
  folders,
  onBranch,
  busy,
  filter,
  onFilter,
  integrate,
}: Props) {
  const t = useText()
  const { references } = s.snapshot
  const { query, closed, toggle } = folders
  const sidebar = !!onFilter
  const filtering = filter !== undefined
  const rows = useMemo(
    () => branchRows(references, query, filtering, closed, repositories),
    [references, query, filtering, closed, repositories],
  )

  const rowHeight = listRowHeight(s.catalog.settings)
  const [cursor, setCursor] = useState(0)
  const selected = Math.min(cursor, rows.length - 1)
  const { viewport, indices } = useRowWindow(rows.length, rowHeight, selected)
  const moving = useRef(false)
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0
  }, [query, viewport])
  useLayoutEffect(() => {
    if (!moving.current) return
    moving.current = false
    viewport.current?.querySelector<HTMLElement>('[data-index="' + selected + '"]')?.focus()
  }, [selected, viewport])

  function navigate(e: KeyboardEvent, i: number) {
    const { key, open, parent } = rows[i]
    let next = sidebar
      ? rowDestination(e.key, i, rows.length, viewport.current!.clientHeight, rowHeight)
      : undefined
    if (e.key === 'ArrowRight' && open !== undefined) {
      if (!open) toggle(key)
      next = open ? i + 1 : i
    } else if (e.key === 'ArrowLeft') {
      if (open) toggle(key)
      next = open ? i : parent
    }
    if (next === undefined) return
    e.preventDefault()
    if (next !== i && rows[next]) {
      moving.current = true
      setCursor(next)
    }
  }

  function render(i: number) {
    const { node, depth, open, key, repository } = rows[i]
    const snapshot = repository?.snapshot ?? s.snapshot
    const { base } = snapshot
    const Chevron = open ? ChevronDown : ChevronRight
    if (!node) {
      const { root, path } = repository!
      const name = path || filename(root)
      const active = root === s.workspace.root
      return (
        <DropdownMenu.Item
          key={key}
          data-index={i}
          data-active={active}
          className="tree-row branch-row branch-repository"
          aria-label={t('仓库 ', 'Repository ') + name}
          aria-expanded={open}
          title={root}
          style={{ top: i * rowHeight, height: rowHeight }}
          textValue={name}
          onFocus={() => setCursor(i)}
          onKeyDown={(e) => navigate(e, i)}
          onSelect={(e) => {
            e.preventDefault()
            toggle(key)
          }}
        >
          <Chevron size={14} />
          <RepoIcon name={filename(root)} />
          <span className="truncate font-medium">{name}</span>
          {active && (
            <Check size={14} className="text-primary" aria-label={t('当前仓库', 'Current repository')} />
          )}
          <span className="ml-auto flex min-w-0 max-w-[42%] items-center gap-1 text-xs text-muted-foreground">
            <GitBranch size={13} />
            <span className="truncate">{base.branch ?? 'HEAD'}</span>
          </span>
        </DropdownMenu.Item>
      )
    }
    const { name, ref, count, upstream } = node
    const group = depth === (repository ? 1 : 0)
    const folder = group || open !== undefined
    const remote = ref.startsWith('refs/remotes/')
    const tag = ref.startsWith('refs/tags/')
    const current = base.branch !== null && ref === 'refs/heads/' + base.branch
    const checked = !sidebar && filtering ? filter === ref : current
    const title = tag ? t('标签', 'Tags') : remote ? t('远端', 'Remotes') : t('本地', 'Local')
    const text = group ? title : name
    const path = group ? title : folder ? shortRef(ref).slice(0, -1) : shortRef(ref)
    const Icon = tag ? Tag : group && remote ? Cloud : folder && !group ? Folder : GitBranch
    const content = (
      <>
        {folder && <Chevron size={14} className={!count ? 'invisible' : undefined} />}
        {checked ? (
          <Check size={15} className="text-green-600" />
        ) : (
          <Icon size={15} className="text-muted-foreground" />
        )}
        <span className="truncate">{text}</span>
        {group && <span className="text-xs text-muted-foreground">{count}</span>}
        {sidebar && (ref === 'refs/heads/main' || ref === 'refs/heads/master') && (
          <Star size={12} className="ml-auto fill-amber-400 text-amber-500" />
        )}
        {!filtering && upstream && (
          <span className="ml-auto max-w-[60%] truncate text-xs text-muted-foreground" title={upstream}>
            {upstream}
          </span>
        )}
      </>
    )
    const item = {
      'data-index': i,
      'aria-label': path,
      ...(folder && { 'aria-expanded': open }),
      'aria-current': checked || undefined,
      title: path,
      className:
        'tree-row branch-row ' +
        (group ? 'group-row' : folder ? 'branch-folder' : sidebar ? 'local-leaf' : 'branch-leaf'),
      style: {
        top: i * rowHeight,
        height: rowHeight,
        paddingLeft: 'min(' + (4 + 16 * depth + (folder ? 0 : 19)) + 'px, 52%)',
      },
      onFocus: () => setCursor(i),
    }
    const switchable = !folder && !tag && !current
    const Item = sidebar ? ContextMenu.Item : DropdownMenu.Item
    const actions = !folder && integrate && (
      <>
        {switchable && (
          <Item onSelect={() => onBranch(ref, repository)}>
            <GitBranch size={15} />
            {t('检出…', 'Check out…')}
          </Item>
        )}
        {!current && (
          <Item
            disabled={!base.oid}
            onSelect={() => integrate({ kind: 'compare', left: 'HEAD', right: ref }, repository)}
          >
            <GitCompare size={15} />
            {t('与当前分支比较', 'Compare with current')}
          </Item>
        )}
        <Item onSelect={() => integrate({ kind: 'compare', left: ref, right: ':worktree' }, repository)}>
          <FileDiff size={15} />
          {t('与工作区比较', 'Show diff with working tree')}
        </Item>
        {switchable && (
          <Item
            disabled={!!snapshot.blocked || !base.oid || (repository?.pending ?? !!s.pending)}
            onSelect={() => integrate({ kind: 'merge', source: ref }, repository)}
          >
            <GitMerge size={15} />
            <span className="truncate">
              {t('合并到 ', 'Merge into ')}
              {base.branch}…
            </span>
          </Item>
        )}
      </>
    )
    if (!onFilter) {
      if (actions)
        return (
          <DropdownMenu.Sub key={key}>
            <DropdownMenu.SubTrigger
              {...item}
              disabled={busy}
              textValue={path}
              onKeyDown={(e) => navigate(e, i)}
            >
              {content}
              <ChevronRight
                size={14}
                className={'shrink-0 text-muted-foreground' + (upstream ? '' : ' ml-auto')}
              />
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent className="branch-actions" collisionPadding={6}>
                {actions}
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
        )
      return (
        <DropdownMenu.Item
          {...item}
          key={key}
          disabled={!count || (!folder && (busy || (!filtering && current)))}
          textValue={path}
          onKeyDown={(e) => navigate(e, i)}
          onSelect={(e) => {
            if (!folder) return onBranch(ref, repository)
            e.preventDefault()
            toggle(key)
          }}
        >
          {content}
        </DropdownMenu.Item>
      )
    }
    const row = (
      <button
        {...item}
        key={ref}
        role="treeitem"
        aria-level={depth + 1}
        tabIndex={selected === i ? 0 : -1}
        aria-selected={folder ? undefined : filter ? filter === ref : current}
        title={path + (switchable ? t(' · 双击切换', ' · Double-click to switch') : '')}
        onClick={() => (folder ? toggle(ref) : onFilter(filter === ref ? null : ref))}
        onDoubleClick={() => switchable && onBranch(ref)}
        onKeyDown={(e) => {
          if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey) && actions) {
            e.preventDefault()
            integrate?.(
              current
                ? { kind: 'compare', left: ref, right: ':worktree' }
                : { kind: 'compare', left: 'HEAD', right: ref },
            )
          } else if (e.key === 'Enter' && switchable) {
            e.preventDefault()
            onBranch(ref)
          } else navigate(e, i)
        }}
      >
        {content}
      </button>
    )
    if (!actions) return row
    return (
      <ContextMenu.Root key={ref}>
        <ContextMenu.Trigger asChild>{row}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className="branch-actions" collisionPadding={6}>
            <strong title={path}>{path}</strong>
            {actions}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    )
  }

  if (!rows.length)
    return query ? (
      <p className="empty">
        {filtering
          ? t('没有匹配的引用', 'No matching references')
          : t('没有匹配的分支', 'No matching branches')}
      </p>
    ) : null
  return (
    <div
      ref={viewport}
      role={sidebar ? 'tree' : 'group'}
      aria-label={t('分支', 'Branches')}
      className="branch-tree min-h-0 overflow-auto"
    >
      <div className="relative" role="none" style={{ height: rows.length * rowHeight }}>
        {indices.map(render)}
      </div>
    </div>
  )
}
