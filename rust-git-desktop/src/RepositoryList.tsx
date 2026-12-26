import { useRef, useState } from 'react'
import { Check, Copy, Ellipsis, FolderOpen, FolderSearch, GitBranch, Search, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { DropdownMenuSubContent } from '@/components/ui/dropdown-menu'
import { useText } from './localeContext'
import { copy, Option, RepoIcon } from './ui'
import { filename, type Catalog, type Session, type Workspace } from './workspace'

export type RepositoryListProps = {
  s: Session | null
  catalog: Catalog
  busy: boolean
  select: (id: string) => void
  locate: (workspace: Workspace) => void
  remove: (workspace: Workspace) => void
  unavailable: string[]
}

export function RepositoryList({
  catalog,
  s,
  busy,
  select,
  locate,
  remove,
  unavailable,
}: RepositoryListProps) {
  const t = useText()
  const [query, setQuery] = useState('')
  const first = useRef<HTMLDivElement>(null)
  const term = query.trim().toLowerCase()
  const order = new Map(catalog.recency.map((id, i) => [id, i]))
  const results = catalog.workspaces
    .filter((w) => w.root.toLowerCase().includes(term))
    .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
  const search = t('搜索仓库', 'Find repository')

  return (
    <div className="repo-picker">
      <label className="panel-search m-1 flex h-8 items-center gap-2 rounded border border-input px-2">
        <Search size={15} className="text-muted-foreground" />
        <input
          type="search"
          className="min-w-0 flex-1 outline-none"
          autoFocus
          placeholder={search}
          aria-label={search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Keep typed characters out of the menu's typeahead.
            if (e.key === 'Escape') return
            e.stopPropagation()
            if (e.nativeEvent.isComposing || busy) return
            if (e.key === 'ArrowDown') first.current?.focus()
            if (e.key === 'Enter') first.current?.click()
          }}
        />
      </label>
      <div className="repo-list overflow-auto">
        {results.map((space, i) => {
          const name = filename(space.root)
          const selected = space.id === s?.workspace.id
          const branch = selected ? (s.snapshot.base.branch ?? 'HEAD') : space.lastBranch
          const actions = t('仓库操作 ', 'Repository actions ') + name
          return (
            <div className="repo-row" key={space.id}>
              <DropdownMenu.Item
                ref={i === 0 ? first : undefined}
                className="repo"
                title={space.root}
                aria-current={selected}
                disabled={busy}
                textValue={name}
                onSelect={() => select(space.id)}
              >
                <RepoIcon name={name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{name}</span>
                    {selected && <Check size={15} className="text-primary" />}
                    {unavailable.includes(space.id) ? (
                      <span className="truncate text-xs text-destructive">
                        {catalog.unbound.includes(space.id)
                          ? t('原仓库 · 重新定位', 'Original · Locate')
                          : t('不可用 · 点击重试', 'Unavailable · click to retry')}
                      </span>
                    ) : (
                      branch && (
                        <span
                          className="repo-branch ml-auto flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
                          title={
                            selected ? branch : t('上次查看的分支 · ', 'Last viewed branch · ') + branch
                          }
                        >
                          <GitBranch size={12} />
                          <span className="truncate">{branch}</span>
                        </span>
                      )
                    )}
                  </div>
                  <div className="repo-path truncate text-left text-xs text-muted-foreground" dir="rtl">
                    <bdi>{space.root}</bdi>
                  </div>
                </div>
              </DropdownMenu.Item>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger
                  className="repo-more tool"
                  aria-label={actions}
                  title={actions}
                  disabled={busy}
                >
                  <Ellipsis size={16} />
                  <span className="icon-label">{t('更多', 'More')}</span>
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal>
                  <DropdownMenuSubContent collisionPadding={8}>
                    <Option icon={FolderOpen} onClick={() => select(space.id)}>
                      {t('打开', 'Open')}
                    </Option>
                    <Option icon={Copy} onClick={() => copy(space.root, t('仓库路径', 'Path'), t)}>
                      {t('复制路径', 'Copy path')}
                    </Option>
                    <Option icon={FolderSearch} onClick={() => locate(space)}>
                      {t('重新定位…', 'Locate workspace…')}
                    </Option>
                    <Option icon={Trash2} onClick={() => remove(space)}>
                      {t('移除记录…', 'Remove from list…')}
                    </Option>
                  </DropdownMenuSubContent>
                </DropdownMenu.Portal>
              </DropdownMenu.Sub>
            </div>
          )
        })}
        {!results.length && <p className="empty">{t('未找到仓库', 'No repositories found')}</p>}
      </div>
    </div>
  )
}
