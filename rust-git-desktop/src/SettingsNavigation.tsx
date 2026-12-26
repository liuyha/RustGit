import { Tool } from './ui'
import { useText } from './localeContext'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CodeXml,
  GitBranch,
  ListTree,
  PanelsTopLeft,
  RotateCcw,
  Search,
  Sparkles,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  filterSettingsTree,
  selectedPage,
  settingsPages,
  settingsPath,
  type SettingsNode,
  type SettingsPage,
} from './settingsTree'

const icons: Record<string, LucideIcon> = {
  behavior: PanelsTopLeft,
  ai: Sparkles,
  editing: CodeXml,
  vcs: GitBranch,
  tools: Wrench,
}

export function useSettingsNavigation(initialPage: SettingsPage = 'appearance') {
  const t = useText()
  const [history, setHistory] = useState<SettingsPage[]>([initialPage])
  const [index, setIndex] = useState(0)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const tree = filterSettingsTree(query, t.locale)
  const page = selectedPage(tree, history[index], query)
  const path = page ? settingsPath(page, t.locale) : []

  function reveal(id: string) {
    const parents = settingsPath(id).map((item) => item.id)
    setCollapsed((prev) => prev.filter((item) => !parents.includes(item)))
  }
  function goTo(next: SettingsPage, position?: number) {
    if (position !== undefined) setIndex(position)
    else if (history[index] !== next) {
      setHistory([...history.slice(0, index + 1), next])
      setIndex(index + 1)
    }
    reveal(next)
    setQuery('')
    setMenuOpen(false)
  }
  function escape(event: globalThis.KeyboardEvent) {
    if (!query && !menuOpen) return
    event.preventDefault()
    setQuery('')
    setMenuOpen(false)
  }
  return {
    page,
    tree,
    path,
    query,
    setQuery,
    collapsed,
    setCollapsed,
    menuOpen,
    setMenuOpen,
    goTo,
    reveal,
    escape,
    back: index > 0 ? () => goTo(history[index - 1], index - 1) : undefined,
    forward: index + 1 < history.length ? () => goTo(history[index + 1], index + 1) : undefined,
  }
}

type Props = {
  nav: ReturnType<typeof useSettingsNavigation>
  changed: Set<SettingsPage>
  onUndo: (page: SettingsPage) => void
  children: ReactNode
  narrow: boolean
}

export function SettingsNavigation({ nav, changed, onUndo, children, narrow }: Props) {
  const t = useText()
  const { tree, page, path, query, menuOpen } = nav
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [foldedResults, setFoldedResults] = useState<string[]>([])
  const folded = query ? foldedResults : nav.collapsed
  const cursor = path.find((node) => folded.includes(node.id))?.id ?? page
  const row = (id: string) => list.current?.querySelector<HTMLButtonElement>('[data-id="' + id + '"]')
  useLayoutEffect(() => {
    if (cursor) row(cursor)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, menuOpen, query])
  useLayoutEffect(() => {
    if (!narrow) nav.setMenuOpen(false)
  }, [narrow, nav.setMenuOpen])

  function toggle(id: string) {
    const update = query ? setFoldedResults : nav.setCollapsed
    update((old) => (old.includes(id) ? old.filter((key) => key !== id) : [...old, id]))
  }
  function focusGroup(id: string) {
    if (page) nav.goTo(page)
    nav.reveal(id)
    nav.setMenuOpen(narrow)
    requestAnimationFrame(() => row(id)?.focus())
  }
  function move(event: KeyboardEvent<HTMLButtonElement>, node: SettingsNode, open: boolean) {
    const rows = Array.from(list.current!.querySelectorAll<HTMLButtonElement>('[role="treeitem"]'))
    const index = rows.indexOf(event.currentTarget)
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
      case 'ArrowRight':
        if ('children' in node) {
          if (open) rows[index + 1]?.focus()
          else toggle(node.id)
        }
        break
      case 'ArrowLeft': {
        const parent = settingsPath(node.id).at(-2)
        if (open) toggle(node.id)
        else if (parent) row(parent.id)?.focus()
        break
      }
      default:
        return
    }
    event.preventDefault()
  }

  function render(nodes: SettingsNode[], depth = 1): ReactNode {
    return nodes.map((node, index) => {
      const group = 'children' in node
      const open = group && !folded.includes(node.id)
      const Arrow = open ? ChevronDown : ChevronRight
      const Icon = icons[node.id]
      const modified = group
        ? !open && settingsPages(node.children).some((id) => changed.has(id))
        : changed.has(node.id)
      return (
        <div role="none" key={node.id}>
          <button
            role="treeitem"
            data-id={node.id}
            aria-level={depth}
            aria-setsize={nodes.length}
            aria-posinset={index + 1}
            aria-expanded={group ? open : undefined}
            aria-selected={group ? undefined : page === node.id}
            tabIndex={cursor === node.id ? 0 : -1}
            className="settings-node"
            style={{ paddingLeft: depth === 1 ? 6 : 37 + (depth - 2) * 18 + (group ? 0 : 19) }}
            onKeyDown={(e) => move(e, node, open)}
            onClick={() => (group ? toggle(node.id) : nav.goTo(node.id))}
          >
            {group && <Arrow size={14} />}
            {Icon && <Icon size={15} />}
            <span className="truncate">{node.label}</span>
            {modified && (
              <span
                className="settings-changed"
                aria-hidden="true"
                title={t('有未应用的更改', 'Unapplied changes')}
              />
            )}
          </button>
          {open && render(node.children, depth + 1)}
        </div>
      )
    })
  }
  return (
    <div className="settings-body" data-menu-open={narrow && menuOpen}>
      <nav aria-label={t('设置分类', 'Settings categories')}>
        <div className="settings-tools">
          {narrow && (
            <button
              title={menuOpen ? t('返回', 'Back') : t('目录', 'Categories')}
              className="settings-directory"
              aria-expanded={menuOpen}
              onClick={() => nav.setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <ArrowLeft size={16} /> : <ListTree size={16} />}
              <span className="icon-label">{menuOpen ? t('返回', 'Back') : t('目录', 'Categories')}</span>
            </button>
          )}
          <div className="settings-search">
            <Search size={15} />
            <input
              ref={search}
              aria-label={t('搜索设置', 'Search settings')}
              placeholder={t('搜索设置', 'Search settings')}
              value={query}
              onChange={(e) => {
                nav.setQuery(e.target.value)
                setFoldedResults([])
                if (narrow) nav.setMenuOpen(true)
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !page) return
                if (e.key === 'ArrowDown' && cursor) {
                  e.preventDefault()
                  if (narrow) nav.setMenuOpen(true)
                  requestAnimationFrame(() => row(cursor)?.focus())
                }
                if (e.key === 'Enter') {
                  e.preventDefault()
                  nav.goTo(page)
                }
              }}
            />
            {query && (
              <Tool
                icon={X}
                label={t('清空搜索', 'Clear search')}
                caption={t('清空', 'Clear')}
                onClick={() => {
                  nav.setQuery('')
                  search.current?.focus()
                }}
              />
            )}
          </div>
        </div>
        <div className="settings-tree" role="tree" aria-label={t('设置目录', 'Settings tree')} ref={list}>
          {render(tree)}
          {!page && <p className="empty">{t('未找到匹配的设置', 'No matching settings')}</p>}
        </div>
      </nav>
      <div className="settings-detail">
        {page ? (
          <>
            <div className="settings-heading">
              <div className="settings-history">
                <Tool
                  icon={ArrowLeft}

                  label={t('上一页', 'Back')}
                  title={t('上一页', 'Back')}
                  disabled={!nav.back}
                  onClick={nav.back}
                  caption={t('后退', 'Back')}
                />
                <Tool
                  icon={ArrowRight}

                  label={t('下一页', 'Forward')}
                  title={t('下一页', 'Forward')}
                  disabled={!nav.forward}
                  onClick={nav.forward}
                  caption={t('前进', 'Next')}
                />
              </div>
              <div className="settings-path">
                {path.slice(0, -1).map((parent) => (
                  <span key={parent.id}>
                    <button onClick={() => focusGroup(parent.id)}>{parent.label}</button>
                    <ChevronRight size={14} />
                  </span>
                ))}
                <h2 id="settings-page-name">{path.at(-1)?.label}</h2>
              </div>
              {changed.has(page) && (
                <Tool
                  icon={RotateCcw}
                  className="ml-auto"
                  title={t('撤销本页更改', 'Undo changes on this page')}
                  label={t('撤销本页更改', 'Undo changes on this page')}
                  onClick={() => onUndo(page)}
                  caption={t('撤销', 'Undo')}
                />
              )}
            </div>
            <section className="settings-page" key={page} aria-labelledby="settings-page-name">
              {children}
            </section>
          </>
        ) : (
          <div className="settings-empty">
            <Search size={26} />
            <p>
              {t('没有匹配的设置，请尝试其他关键词。', 'No matching settings. Try a different keyword.')}
            </p>
            <button
              onClick={() => {
                nav.setQuery('')
                search.current?.focus()
              }}
            >
              {t('显示全部设置', 'Show all settings')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
