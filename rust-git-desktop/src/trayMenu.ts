import { NativeIcon, type MenuOptions, type SubmenuOptions } from '@tauri-apps/api/menu'
import { modeLabels } from './commitPlan.ts'
import type { Text } from './locale'
import type { ToolbarProps } from './Toolbar'
import { filename, type PushReview, type Workspace } from './workspace.ts'

export type TrayTarget = 'project' | 'changes' | 'log' | 'plan' | 'outgoing'
export type TrayCommit =
  | { mode: 'normal' | 'aggregate'; push?: PushReview }
  | { mode: 'batch'; planOnly?: boolean }
  | { mode: 'push'; push: PushReview }
type RepositoryAction = TrayTarget | 'open' | 'folder' | 'copy' | 'locate'
export type TrayAction =
  | { kind: RepositoryAction; id: string }
  | { kind: 'commit'; id: string; request: TrayCommit }
  | { kind: 'show' | 'settings' | 'quit' | 'cancel' }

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
    storageError,
    catalog,
    unavailable,
    trayStatus,
    trayPlanId,
    canCancelTray,
  }: Pick<
    ToolbarProps,
    | 's'
    | 'busy'
    | 'dialogOpen'
    | 'storageError'
    | 'catalog'
    | 'unavailable'
    | 'trayStatus'
    | 'trayPlanId'
    | 'canCancelTray'
  >,
  mac: boolean,
  run: (action: TrayAction) => void,
  previews: Record<string, PushReview> = {},
) {
  const ready = !busy && !dialogOpen
  const modes = modeLabels(t.locale)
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
    const action = (kind: keyof typeof icons, text: string, enabled = ready) => ({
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
      const idle = ready && !(current ? s.pending : catalog.pendingOperations[id])
      const writable = idle && !storageError && !(current && s.snapshot.blocked)
      const wholeFiles = idle && !(current && Object.keys(s.saved.commit.hunks).length)
      const push = !current || s.snapshot.remotes.length ? previews[id] : undefined
      const commits = (mode: 'normal' | 'aggregate') => [
        {
          text: t('提交', 'Commit'),
          icon: NativeIcon.MenuOnState,
          enabled: writable,
          action: () => run({ kind: 'commit', id, request: { mode } }),
        },
        {
          text: t('提交并推送', 'Commit and Push'),
          icon: NativeIcon.Share,
          enabled: writable && !!push,
          action: () => push && run({ kind: 'commit', id, request: { mode, push } }),
        },
      ]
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
      )
      if (push) {
        const target = push.remote + '/' + push.target.replace(/^refs\/heads\//, '')
        const count = push.commits.length
        items.push({
          text:
            t('推送至 ', 'Push to ') +
            target.replaceAll('&', '&&') +
            (count
              ? t(' · 含 ' + count + ' 条已有提交', ' · Includes ' + count + ' existing')
              : t(' · 仅本次提交', ' · New commit only')),
          items: [
            {
              text: ((push.base.branch ?? 'HEAD') + ' → ' + target).replaceAll('&', '&&'),
              enabled: false,
            },
            { text: push.endpoint.replaceAll('&', '&&'), enabled: false },
            {
              text: t(
                '「提交并推送」还会包含本次勾选生成的提交',
                'Commit and Push also includes a new commit from checked changes',
              ),
              enabled: false,
            },
            // A new remote branch can include the entire reachable history. Use the existing
            // full review for long lists instead of rebuilding thousands of native items.
            ...(count > 150
              ? [
                  {
                    text: t(
                      '查看全部 ' + count + ' 条已有提交…',
                      'Review all ' + count + ' existing commits…',
                    ),
                    enabled: idle && !storageError,
                    action: () => run({ kind: 'outgoing', id }),
                  },
                ]
              : push.commits.map(({ oid, title }) => ({
                  text: oid.slice(0, 8) + '  ' + title.replaceAll('&', '&&'),
                  enabled: false,
                }))),
          ],
        })
      }
      items.push(...commits('normal'), {
        text: t('其他模式', 'Other Modes'),
        enabled: idle,
        items: [
          { text: modes.aggregate, enabled: writable, items: commits('aggregate') },
          {
            text: modes.batch,
            enabled: wholeFiles,
            items: [
              {
                text: t('一键分批提交', 'One-Click Batch Commit'),
                icon: NativeIcon.MultipleDocuments,
                enabled: wholeFiles && writable,
                action: () => run({ kind: 'commit', id, request: { mode: 'batch' } }),
              },
              {
                text: t('生成提交计划', 'Generate Commit Plan'),
                icon: NativeIcon.ListView,
                enabled: wholeFiles,
                action: () => run({ kind: 'commit', id, request: { mode: 'batch', planOnly: true } }),
              },
            ],
          },
        ],
      })
      if (push?.commits.length)
        items.push({
          text: t('仅推送已有提交', 'Push Existing Commits Only'),
          enabled: idle && !storageError,
          action: () => run({ kind: 'commit', id, request: { mode: 'push', push } }),
        })
      items.push(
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
      { text: t('显示主窗口', 'Show Main Window'), action: () => run({ kind: 'show' }) },
      ...(trayStatus ? [{ text: trayStatus.replaceAll('&', '&&'), enabled: false }] : []),
      ...(trayPlanId
        ? [
            {
              text: t('查看提交计划…', 'View Commit Plan…'),
              enabled: ready,
              action: () => run({ kind: 'plan', id: trayPlanId }),
            },
          ]
        : []),
      ...(canCancelTray
        ? [{ text: t('取消生成', 'Stop Generation'), action: () => run({ kind: 'cancel' }) }]
        : []),
      separator,
      {
        item: 'SectionHeader',
        text: repositories.length
          ? t('最近的仓库', 'Recent Repositories')
          : t('暂无最近仓库', 'No Recent Repositories'),
      },
      ...submenus,
      separator,
      { text: t('设置…', 'Settings…'), enabled: ready, action: () => run({ kind: 'settings' }) },
      { text: t('退出 RustGit', 'Quit RustGit'), enabled: !busy, action: () => run({ kind: 'quit' }) },
    ],
  } satisfies MenuOptions
}
