import {
  memo,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { ContextMenu } from 'radix-ui'
import { ChevronDown, ChevronRight, Folder, GitBranch } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { useEventCallback } from './useEventCallback'
import { useRowWindow } from './useRowWindow'
import { useText } from './localeContext'
import { countText } from './ui'
import { explain } from './errors'
import { FileIcon } from './FileIcon'
import { fileStatus } from './projectEntries'
import {
  filename,
  indexOnly,
  togglePaths,
  type Change,
  type RepositoryGroup,
  type Session,
} from './workspace'
import type { Workbench } from './useDesktop'
import { changeCommands, ChangeMenu, type ChangeTarget } from './ChangeMenu'
import { changeRows, defaultLists, groupChanges } from './changeLists'
import './change-menu.css'

function rowStyle(index: number, depth: number) {
  return {
    top: 'calc(var(--change-height) * ' + index + ')',
    paddingLeft: 'min(' + (42 + 19 * depth) + 'px, 42%)',
  }
}

type ChangeActions = {
  toggle: (paths: string[], v: boolean) => void
  open: (file: Change, event: ReactMouseEvent) => void
  menu: (target: ChangeTarget, event?: KeyboardEvent) => void
  list: number
  locked: boolean
}

const ChangeRow = memo(function ChangeRow({
  f,
  index,
  total,
  checked,
  current,
  hunks,
  list,
  depth,
  position,
  marked,
  menu,
  locked,
  toggle,
  open,
  focus,
}: ChangeActions & {
  f: Change
  index: number
  total: number
  position: number
  depth: number
  marked: boolean
  checked: boolean
  current: boolean
  hunks?: number
  focus: (path: string) => void
}) {
  const t = useText()
  const status = fileStatus(f)
  const untracked = status === 'untracked'
  const staged = indexOnly(f)
  const gitlink = f.reason === 'submodule'
  const label = untracked ? '?' : staged ? f.status[0] : f.status.replaceAll('.', '')
  const hint = gitlink
    ? t(
        '查看父仓库记录的子仓库提交号变化，引用只读',
        'View the read-only change to the recorded commit ID',
      )
    : f.reason
      ? explain(t, f.reason)
      : staged
        ? t('只提交已暂存内容，保留未暂存改动', 'Commit the staged version and keep unstaged changes')
        : untracked
          ? t('未跟踪文件', 'Untracked')
          : f.status[0] !== '.'
            ? t('已暂存', 'Staged')
            : t('未暂存', 'Unstaged')
  return (
    <div
      role="listitem"
      aria-posinset={position}
      aria-setsize={total}
      style={rowStyle(index, depth)}
      data-marked={marked}
      onContextMenu={() => menu({ files: [f], path: f.path, list })}
      onKeyDown={(event) => menu({ files: [f], path: f.path, list }, event)}
      onFocus={() => focus(f.path)}
      className="change-row"
      title={(f.original ? f.original + ' → ' : '') + f.path + '\n' + hint}
    >
      <Checkbox
        checked={checked}
        aria-label={t('勾选 ', 'Select ') + f.path}
        disabled={locked || !f.fingerprint}
        onCheckedChange={(v) => toggle([f.path], v === true)}
      />
      <button
        className="file-button"
        data-git-status={status}
        aria-current={current ? 'true' : undefined}
        onClick={(event) => open(f, event)}
        aria-label={
          gitlink
            ? t('子仓库引用 ', 'Gitlink ') + f.path
            : (f.reason === 'conflict'
                ? t('解决冲突 ', 'Resolve conflict ')
                : t('查看差异 ', 'View diff ')) + f.path
        }
      >
        {gitlink ? <GitBranch size={15} /> : <FileIcon path={f.path} />}
        <span className="file-name">{filename(f.path)}</span>
        {gitlink && (
          <span className="shrink-0 text-xs text-muted-foreground">{t('子仓库引用', 'Gitlink')}</span>
        )}
        {staged && <span className="shrink-0 text-xs text-primary">{t('仅暂存', 'Index only')}</span>}
        {hunks !== undefined && (
          <span className="shrink-0 text-xs text-primary">
            {hunks}
            {t(' 块', ' hunks')}
          </span>
        )}
        {f.original && (
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {'← ' + f.original}
          </span>
        )}
        <span className="file-status" aria-label={hint}>
          {!untracked && f.status[0] !== '.' && <i className="staged-dot" />}
          {label}
        </span>
      </button>
    </div>
  )
})

const ChangeGroup = memo(function ChangeGroup({
  title,
  rows,
  closed,
  foldPath,
  activePath,
  partial,
  items,
  chosen,
  toggle,
  open,
  menu,
  list,
  locked,
  marked,
  activeFolder,
}: ChangeActions & {
  title: string
  rows: ReturnType<typeof changeRows>
  closed: Set<string>
  foldPath: (list: number, path: string) => void
  activePath?: string
  partial: Record<string, number[]>
  items: Change[]
  chosen: Set<string>
  marked: Set<string>
  activeFolder?: string
}) {
  const t = useText()
  const fold = closed.has('')
  const [focused, setFocused] = useState('')
  const selected = useMemo(() => rows.findIndex((f) => f.path === focused), [rows, focused])
  const { viewport, indices } = useRowWindow(fold ? 0 : rows.length, 'group', selected)
  function checkbox(files: Change[], label: string) {
    const paths = files.filter((f) => f.fingerprint).map((f) => f.path)
    const count = paths.filter((p) => chosen.has(p)).length
    return (
      <Checkbox
        aria-label={t('勾选', 'Select ') + label}
        disabled={locked || !paths.length}
        checked={!count ? false : count === paths.length ? true : 'indeterminate'}
        onCheckedChange={(v) => toggle(paths, v === true)}
      />
    )
  }
  return (
    <section className="mb-3">
      <div
        className="group-check"
        onContextMenu={() => menu({ list, files: items })}
        onKeyDown={(event) => menu({ list, files: items }, event)}
      >
        {checkbox(items, title)}
        <button
          className="group-toggle flex min-w-0 flex-1 items-center gap-2 text-left font-medium"
          aria-expanded={!fold}
          aria-label={title}
          title={title}
          onClick={() => foldPath(list, '')}
        >
          {fold ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          <span className="truncate">{title}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{countText(items.length, t)}</span>
        </button>
      </div>
      {!fold && (
        <div
          className="change-rows"
          role="list"
          aria-label={title}
          ref={viewport}
          style={{ height: 'calc(var(--change-height) * ' + rows.length + ')' }}
        >
          {indices.map((index) => {
            const row = rows[index]
            const { path, depth } = row
            if ('files' in row) {
              const expanded = !closed.has(path)
              const Arrow = expanded ? ChevronDown : ChevronRight
              return (
                <div
                  className="change-folder min-w-max whitespace-nowrap"
                  key={'dir:' + path}
                  title={path}
                  data-marked={activeFolder === path}
                  style={rowStyle(index, depth)}
                  onFocus={() => setFocused(path)}
                  onContextMenu={() => menu({ list, files: row.files, path, directory: true })}
                  onKeyDown={(event) => menu({ list, files: row.files, path, directory: true }, event)}
                >
                  {checkbox(row.files, t('文件夹 ', 'folder ') + path)}
                  <button
                    aria-label={t('文件夹 ', 'Folder ') + path}
                    aria-expanded={expanded}
                    className="file-button"
                    onClick={() => foldPath(list, path)}
                  >
                    <Arrow size={14} className="folder-chevron" />
                    <Folder size={15} className="shrink-0 fill-current/15" />
                    <span>{row.label}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {countText(row.files.length, t)}
                    </span>
                  </button>
                </div>
              )
            }
            return (
              <ChangeRow
                key={path}
                f={row.file}
                index={index}
                position={row.position}
                total={items.length}
                depth={depth}
                checked={chosen.has(path)}
                marked={marked.has(path)}
                current={activePath === path}
                hunks={Object.hasOwn(partial, path) ? partial[path].length : undefined}
                locked={locked}
                toggle={toggle}
                open={open}
                menu={menu}
                list={list}
                focus={setFocused}
              />
            )
          })}
        </div>
      )}
    </section>
  )
})

const noSelection = new Set<string>()
const noHunks = {}

export function ChangeTree({
  app,
  s,
  repository,
  activate,
  items,
  allFolded,
  filtered,
  chosen,
  toggle,
  open,
  source,
  locked,
  readOnly,
}: {
  app: Workbench
  s: Session
  repository: RepositoryGroup
  activate: (repo: RepositoryGroup, callback?: (next: Session) => void) => void
  items: Change[]
  allFolded: boolean
  filtered: boolean
  chosen: Set<string>
  toggle: ChangeActions['toggle']
  open: (path: string, paths?: string[], pinned?: boolean) => void
  source: (path: string) => void
  locked: boolean
  readOnly: boolean
}) {
  const t = useText()
  const active = repository.root === s.workspace.root
  const lists = repository.changeLists?.length ? repository.changeLists : defaultLists
  const select = useEventCallback((paths: string[], checked: boolean) => {
    if (active) return toggle(paths, checked)
    // Clicking an inactive checkbox selects exactly what was visible and clicked.
    activate(repository, (next) => {
      if (!next.pending)
        app.commit({
          selection: togglePaths(next.snapshot.changes, [], paths, true),
          hunks: {},
        })
    })
  })
  const [closed, setClosed] = useState(new Map<number, Set<string>>())
  const foldPath = useEventCallback((list: number, path: string) => {
    const next = new Set(closed.get(list) ?? (allFolded ? [''] : []))
    if (next.has(path)) next.delete(path)
    else next.add(path)
    setClosed(new Map(closed).set(list, next))
  })
  const sections = useMemo(() => {
    const { conflicts, groups, untracked } = groupChanges(items, lists)
    return [
      { list: -2, title: t('合并冲突', 'Merge conflicts'), items: conflicts },
      ...groups.map((items, list) => ({ list, title: lists[list].name || t('变更', 'Changes'), items })),
      { list: -1, title: t('未跟踪文件', 'Untracked files'), items: untracked },
    ]
      .filter((group) => group.items.length || (group.list > 0 && !filtered))
      .map((group) => {
        const folded = closed.get(group.list) ?? new Set(allFolded ? [''] : [])
        const rows = folded.has('') ? [] : changeRows(group.items, folded)
        return { ...group, rows, closed: folded }
      })
  }, [items, lists, t, filtered, closed, allFolded])
  const [target, setTarget] = useState<ChangeTarget>()
  const [marked, mark] = useState(new Set<string>())
  const anchor = useRef('')
  const ordered = useMemo(
    () => sections.flatMap(({ rows }) => rows.flatMap((row) => ('file' in row ? [row.file] : []))),
    [sections],
  )
  const click = useEventCallback((file: Change, event: ReactMouseEvent) => {
    const { path } = file
    if (!active) {
      activate(repository, () => {
        if (file.reason === 'conflict') app.show({ kind: 'conflicts', path })
        else open(path)
      })
      return
    }
    if (event.shiftKey && anchor.current) {
      const start = ordered.findIndex((f) => f.path === anchor.current)
      const end = ordered.indexOf(file)
      if (start >= 0) {
        mark(new Set(ordered.slice(Math.min(start, end), Math.max(start, end) + 1).map((f) => f.path)))
        return
      }
    }
    anchor.current = path
    if (event.metaKey || event.ctrlKey) {
      const next = new Set(marked)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      mark(next)
      return
    }
    mark(new Set([path]))
    if (file.reason === 'conflict') app.show({ kind: 'conflicts', path })
    else open(path)
  })
  const commands = (item: ChangeTarget) => changeCommands(app, s, item, locked, readOnly, source, open)
  const menu = useEventCallback((next: ChangeTarget, event?: KeyboardEvent) => {
    if (!active) {
      if (!event) setTarget(next)
      return
    }
    const { path, directory } = next
    let current = next
    if (path && !directory && marked.has(path) && marked.size > 1) {
      const files = ordered.filter((f) => marked.has(f.path))
      if (files.length > 1) current = { list: next.list, files }
    }
    if (event) {
      const { code, altKey, shiftKey } = event
      const mod = event.metaKey || event.ctrlKey
      let key: keyof ReturnType<typeof changeCommands>['actions']
      if (mod && altKey && code === 'KeyZ') key = 'rollback'
      else if (mod && altKey && code === 'KeyA') key = 'stage'
      else if (mod && shiftKey && code === 'KeyM') key = 'move'
      else if (mod && code === 'KeyD') key = 'diff'
      else if (mod && code === 'ArrowDown') key = 'source'
      else if (code === 'F2') key = 'edit'
      else if (code === 'Delete' || code === 'Backspace') key = 'trash'
      else return
      event.preventDefault()
      const action = commands(current).actions[key]
      if (!action.disabled) action.onSelect()
      return
    }
    if (current === next) {
      anchor.current = path && !directory ? path : ''
      mark(new Set(anchor.current ? [anchor.current] : []))
    }
    setTarget(current)
  })
  const tools = {
    chosen: active ? chosen : noSelection,
    toggle: select,
    open: click,
    menu,
    marked,
    locked,
    foldPath,
    partial: active ? s.saved.commit.hunks : noHunks,
    activePath: !active || app.target?.oid ? undefined : app.target?.path,
  }
  return (
    <ContextMenu.Root
      modal={false}
      onOpenChange={(open) => {
        if (!open) setTarget(undefined)
      }}
    >
      <ContextMenu.Trigger asChild>
        <div
          className="change-groups"
          onContextMenu={(event) => {
            if (!(event.target as Element).closest('.change-row, .change-folder, .group-check'))
              event.preventDefault()
          }}
          onKeyDown={(event) => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
              event.preventDefault()
              const rect = (event.target as HTMLElement).getBoundingClientRect()
              event.target.dispatchEvent(
                new MouseEvent('contextmenu', {
                  bubbles: true,
                  cancelable: true,
                  clientX: rect.left + 10,
                  clientY: rect.bottom,
                }),
              )
            }
          }}
        >
          {sections.map((group) => (
            <ChangeGroup
              key={group.list}
              {...tools}
              {...group}
              activeFolder={target?.list === group.list && target.directory ? target.path : undefined}
            />
          ))}
        </div>
      </ContextMenu.Trigger>
      {target && !active && (
        <ContextMenu.Portal>
          <ContextMenu.Content className="branch-actions change-menu" collisionPadding={6}>
            <ContextMenu.Item disabled={app.busy} onSelect={() => activate(repository)}>
              <GitBranch size={15} />
              {t('切换到 ', 'Switch to ') + (repository.path || filename(repository.root))}
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      )}
      {target && active && (
        <ChangeMenu
          app={app}
          s={s}
          lists={lists}
          target={target}
          locked={locked}
          readOnly={readOnly}
          commands={commands(target)}
          filtered={filtered}
        />
      )}
    </ContextMenu.Root>
  )
}
