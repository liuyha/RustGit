import { NativeIcon, type MenuOptions, type SubmenuOptions } from '@tauri-apps/api/menu'
import type { Text } from './locale'
import type { ToolbarProps } from './Toolbar'
import { filename, type Workspace } from './workspace.ts'

export type TrayPage = 'project' | 'changes' | 'log'
type RepositoryAction = TrayPage | 'open' | 'folder' | 'copy' | 'locate'
export type TrayAction = { kind: RepositoryAction; id: string } | { kind: 'settings' } | { kind: 'quit' }

const icons = {
  open: NativeIcon.Home,
  project: NativeIcon.ColumnView,
  changes: NativeIcon.QuickLook,
  log: NativeIcon.ListView,
  folder: NativeIcon.Folder,
  copy: NativeIcon.Path,
  locate: NativeIcon.RevealFreestanding,
}

export function trayMenu(
  t: Text,
  recent: Workspace[],
  {
    s,
    busy,
    dialogOpen,
    catalog,
    unavailable,
  }: Pick<ToolbarProps, 's' | 'busy' | 'dialogOpen' | 'catalog' | 'unavailable'>,
  mac: boolean,
  run: (action: TrayAction) => void,
) {
  const ready = !busy && !dialogOpen
  const repositories = recent.slice(0, 5)
  const names = repositories.map(({ root }) => filename(root))
  const separator = { item: 'Separator' } as const
  const submenus = repositories.map(({ id, root, lastBranch }, index): SubmenuOptions => {
    const name = names[index]
    const label = names.indexOf(name) === names.lastIndexOf(name) ? name : root
    const current = s?.workspace.id === id
    const unbound = catalog.unbound.includes(id)
    const missing = unbound || unavailable.includes(id)
    const branch = current ? (s.snapshot.base.branch ?? 'HEAD') : lastBranch
    const changes = t('查看本地变更', 'Show Local Changes')
    const action = (kind: RepositoryAction, text: string, enabled = ready) => ({
      text,
      icon: icons[kind],
      enabled,
      action: () => run({ kind, id }),
    })
    const items: NonNullable<MenuOptions['items']> = []
    if (missing) {
      items.push({ item: 'SectionHeader', text: t('仓库不可用', 'Repository Unavailable') })
      if (!unbound) items.push(action('open', t('重试打开', 'Retry Opening')))
      items.push(action('locate', t('重新定位…', 'Locate Repository…')))
    } else {
      if (branch === 'HEAD') {
        items.push({
          item: 'SectionHeader',
          text: current
            ? t('HEAD 已分离', 'Detached HEAD')
            : t('上次查看时 HEAD 已分离', 'Last Viewed · Detached HEAD'),
        })
      } else if (branch) {
        const prefix = current
          ? t('当前分支', 'Current Branch')
          : t('上次查看的分支', 'Last Viewed Branch')
        items.push({ item: 'SectionHeader', text: prefix + ' · ' + branch.replaceAll('&', '&&') })
      }
      items.push(
        action(
          'open',
          current ? t('显示主窗口', 'Show Main Window') : t('打开仓库', 'Open Repository'),
          current || ready,
        ),
        separator,
        action('project', t('浏览项目文件', 'Browse Project Files')),
        action('changes', current ? changes + ' (' + s.snapshot.changes.length + ')' : changes),
        action('log', t('查看提交日志', 'Show Commit Log')),
        separator,
        action(
          'folder',
          mac ? t('在访达中打开', 'Open in Finder') : t('打开仓库目录', 'Open Repository Folder'),
          true,
        ),
      )
    }
    if (!unbound) items.push(action('copy', t('复制仓库路径', 'Copy Repository Path'), true))
    return {
      text: label.replaceAll('&', '&&') + (current ? t('（当前）', ' (Current)') : ''),
      icon: missing ? NativeIcon.Caution : current ? NativeIcon.MenuOnState : NativeIcon.Folder,
      items,
    }
  })
  return {
    items: [
      {
        item: 'SectionHeader',
        text: repositories.length
          ? t('最近的仓库', 'Recent Repositories')
          : t('暂无最近仓库', 'No Recent Repositories'),
      },
      ...submenus,
      separator,
      { text: t('设置…', 'Settings…'), enabled: ready, action: () => run({ kind: 'settings' }) },
      { text: t('退出 RustGit', 'Quit RustGit'), action: () => run({ kind: 'quit' }) },
    ],
  } satisfies MenuOptions
}
