import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  Funnel,
  Pencil,
  Plus,
  Search,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { copyName, saveItem } from './aiSettings'
import { libraryView, type EntryInfo, type LibraryItem } from './libraryView'
import { Menu, Option, Tool } from './ui'
import { useText } from './localeContext'
import './ai-library.css'

type LibraryProps<T> = {
  kind: 'client' | 'prompt'
  items: T[]
  selected: string
  used: string[]
  scope: string
  target?: ReactNode
  select: (id: string) => void
  back: () => void
  onChange: (items: T[]) => void
  describe: (item: T) => EntryInfo
  icon: (item: T) => LucideIcon
  details: (item: T) => ReactNode
  editor: (item: T | undefined, save: (item: T) => void, close: () => void) => ReactNode
}

export function AiLibrary<T extends LibraryItem>({
  kind,
  items,
  selected,
  used,
  scope,
  target,
  select,
  back,
  onChange,
  describe,
  icon,
  details,
  editor,
}: LibraryProps<T>) {
  const t = useText()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [focusedId, setFocusedId] = useState(selected)
  const [editing, setEditing] = useState<T | 'new'>()
  const [removing, setRemoving] = useState<T>()
  const list = useRef<HTMLDivElement>(null)
  const currentRow = useRef<HTMLButtonElement>(null)
  const detailPanel = useRef<HTMLDivElement>(null)
  const { categories, category, groups, focused } = libraryView(items, describe, query, filter, focusedId)
  const item = focused?.item
  const fallback = items.find((entry) => entry.id !== removing?.id)
  const client = kind === 'client'
  const label = client ? t('客户端', 'Client') : t('提示词', 'Prompt')
  const addLabel = client ? t('添加客户端', 'Add client') : t('新建提示词', 'New prompt')
  const filterLabel = client
    ? t('筛选客户端类型', 'Filter by client type')
    : t('筛选提示词来源', 'Filter by prompt source')
  const allLabel = client ? t('全部类型', 'All types') : t('全部来源', 'All sources')
  const searchLabel = client ? t('搜索客户端', 'Search clients') : t('搜索提示词', 'Search prompts')
  const activeLabel = t('使用中', 'In use')

  useLayoutEffect(() => {
    currentRow.current?.scrollIntoView({ block: 'nearest' })
  }, [item?.id, query, category, items])

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => currentRow.current?.scrollIntoView({ block: 'nearest' }))
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    detailPanel.current?.scrollTo(0, 0)
  }, [item?.id])

  function clearFilters() {
    setQuery('')
    setFilter('')
  }

  function save(next: T) {
    onChange(saveItem(items, next))
    setFocusedId(next.id)
    setEditing(undefined)
    clearFilters()
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    const index = rows.indexOf(currentRow.current!)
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
        rows.at(-1)?.focus()
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <div className="ai-library">
      <div className="ai-browser">
        <div className="ai-browser-tools" role="group" aria-label={label + t('列表工具', ' list tools')}>
          <div className="settings-search">
            <Search size={14} />
            <input
              type="search"
              placeholder={searchLabel}
              aria-label={searchLabel}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  currentRow.current?.focus()
                }
              }}
            />
          </div>
          <Menu
            trigger={
              <Tool
                icon={Funnel}
                className="ai-filter"
                label={filterLabel}
                aria-pressed={!!category}
                title={filterLabel + ' · ' + (category || allLabel)}
                caption={t('筛选', 'Filter')}
              />
            }
          >
            {['', ...categories].map((name) => (
              <Option key={name} chosen={name === category} onClick={() => setFilter(name)}>
                {name || allLabel}
              </Option>
            ))}
          </Menu>
          <Tool
            icon={Plus}
            label={addLabel}
            caption={t('新增', 'Add')}
            onClick={() => setEditing('new')}
          />
          <Tool
            icon={Trash2}
            className="ai-delete"
            label={t('删除 ', 'Delete ') + (item?.name ?? label)}
            caption={t('删除', 'Delete')}
            disabled={!item || items.length === 1}
            title={items.length === 1 ? t('至少保留一项', 'Keep at least one item') : undefined}
            onClick={() => setRemoving(item)}
          />
          <Tool
            icon={Copy}
            label={t('复制 ', 'Copy ') + (item?.name ?? label)}
            caption={t('复制', 'Copy')}
            disabled={!item}
            onClick={() => {
              if (item)
                setEditing({
                  ...item,
                  id: crypto.randomUUID(),
                  name: copyName(items, item.name, t.locale),
                })
            }}
          />
        </div>
        <div
          ref={list}
          className="ai-list"
          role="listbox"
          aria-label={label + t('列表', ' list')}
          onKeyDown={move}
        >
          {groups.map(({ name, rows }) => (
            <div role="group" aria-label={name} key={name}>
              <div className="ai-list-heading" aria-hidden="true">
                {name}
                <span>{rows.length}</span>
              </div>
              {rows.map(({ item: entry, summary }) => {
                const Icon = icon(entry)
                const focused = item?.id === entry.id
                const active = selected === entry.id
                return (
                  <button
                    className="ai-entry"
                    key={entry.id}
                    role="option"
                    ref={focused ? currentRow : null}
                    aria-selected={focused}
                    aria-label={entry.name}
                    aria-description={active ? activeLabel : undefined}
                    tabIndex={focused ? 0 : -1}
                    onFocus={() => setFocusedId(entry.id)}
                    onClick={() => setFocusedId(entry.id)}
                    onDoubleClick={() => setEditing(entry)}
                  >
                    <Icon size={15} />
                    <span className="min-w-0">
                      <span className="block truncate" title={entry.name}>
                        {entry.name}
                      </span>
                      <span className="ai-summary">{summary}</span>
                    </span>
                    {active && <span className="ai-badge">{activeLabel}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {item ? (
        <div
          className="ai-details"
          ref={detailPanel}
          role="region"
          aria-label={label + t('详情', ' details')}
        >
          <div className="ai-details-heading">
            <div className="ai-title">
              <h3>{item.name}</h3>
              <span className="ai-badge">{focused.badge}</span>
              <Tool
                icon={Pencil}
                label={t('编辑 ', 'Edit ') + item.name}
                caption={t('编辑', 'Edit')}
                onClick={() => setEditing(item)}
              />
            </div>
            {item.id === selected ? (
              <span className="ai-current">
                <Check size={14} />
                {activeLabel}
              </span>
            ) : (
              <Button
                size="xs"
                aria-label={t('使用 ', 'Use ') + item.name}
                onClick={() => select(item.id)}
              >
                {t('使用', 'Use')}
              </Button>
            )}
          </div>
          <div className="ai-details-scope">
            <span title={scope}>{scope}</span>
            <button title={t('前往提交助手', 'Commit Assistant')} className="ai-link" onClick={back}>
              <span className="icon-label">{t('前往提交助手', 'Commit Assistant')}</span>{' '}
              <ChevronRight size={13} />
            </button>
          </div>
          {target}
          {details(item)}
        </div>
      ) : (
        <div className="settings-empty" role="status">
          {t('没有匹配的' + label, client ? 'No matching clients' : 'No matching prompts')}
          <button onClick={clearFilters}>{t('清空筛选', 'Clear filters')}</button>
        </div>
      )}
      {editing && editor(editing === 'new' ? undefined : editing, save, () => setEditing(undefined))}
      {removing && fallback && (
        <Dialog open onOpenChange={(open) => !open && setRemoving(undefined)}>
          <DialogContent className="sm:max-w-[420px]">
            <DialogTitle>{t(`删除${label}？`, `Delete ${kind}?`)}</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {t(
                `将从共享列表中移除「${removing.name}」。`,
                `This will remove “${removing.name}” from the shared list. `,
              )}
              {used.includes(removing.id) &&
                t(
                  `引用它的配置将改用「${fallback.name}」。`,
                  `Profiles using it will switch to “${fallback.name}”. `,
                )}
              {t('应用设置后生效。', 'The change takes effect when you apply settings.')}
            </DialogDescription>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">{t('取消', 'Cancel')}</Button>
              </DialogClose>
              <Button
                variant="destructive"
                onClick={() => {
                  onChange(items.filter((item) => item.id !== removing.id))
                  setFocusedId(fallback.id)
                  setRemoving(undefined)
                }}
              >
                {t('删除', 'Delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
