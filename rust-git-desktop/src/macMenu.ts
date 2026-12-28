import type { CheckMenuItemOptions, MenuOptions } from '@tauri-apps/api/menu'
import type { Text } from './locale'
import type { ToolbarProps } from './Toolbar'
import { syncBlock, type Workspace } from './workspace.ts'
import { branchTree, type BranchNode } from './branchTree.ts'
import { mergeSources } from './integration.ts'

type Command = (toolbar: ToolbarProps) => void

export function macMenu(
  t: Text,
  { s, busy, dialogOpen, diffOpen, storageError, detailsVisible, catalog }: ToolbarProps,
  recent: Workspace[],
  run: (command: Command) => void,
  copyBranch: () => void,
  quit: () => void,
): MenuOptions {
  const ready = !busy && !dialogOpen
  const repo = ready && !!s
  const idle = repo && !s.pending
  const remote = idle && !syncBlock(s.snapshot)
  const view = s?.saved.view
  const current = s?.snapshot.base.branch
  const references = s?.snapshot.references ?? []
  const branches = branchTree(references)
  const separator = { item: 'Separator' } as const
  function command(
    text: string,
    action: Command,
    options: Pick<CheckMenuItemOptions, 'enabled' | 'checked' | 'accelerator'> = {},
  ) {
    return { text, enabled: ready, ...options, action: () => run(action) }
  }
  function branchItems(parent?: BranchNode): MenuOptions['items'] {
    if (!parent) return []
    return Array.from(parent.children.values(), (node) => {
      const text = node.name.replaceAll('&', '&&')
      if (node.children.size) return { text, items: branchItems(node) }
      const local = node.ref.startsWith('refs/heads/')
      const checked = !!current && node.ref === 'refs/heads/' + current
      return command(text, (a) => a.branch(node.ref), local ? { enabled: repo && !checked, checked } : {})
    })
  }
  return {
    items: [
      {
        text: 'RustGit',
        items: [
          command(t('关于 RustGit', 'About RustGit'), (a) => a.help('about')),
          separator,
          command(t('设置…', 'Settings…'), (a) => a.settings(), { accelerator: 'Cmd+Comma' }),
          separator,
          { item: 'Services', text: t('服务', 'Services') },
          separator,
          { item: 'Hide', text: t('隐藏 RustGit', 'Hide RustGit') },
          { item: 'HideOthers', text: t('隐藏其他', 'Hide Others') },
          { item: 'ShowAll', text: t('全部显示', 'Show All') },
          separator,
          { text: t('退出 RustGit', 'Quit RustGit'), accelerator: 'Cmd+Q', action: quit },
        ],
      },
      {
        text: t('文件', 'File'),
        items: [
          command(t('新建仓库…', 'New Repository…'), (a) => a.create(), {
            enabled: ready && !storageError,
          }),
          command(t('从 Git 服务器克隆…', 'Clone Repository…'), (a) => a.clone(), {
            enabled: ready && !storageError,
          }),
          command(t('打开…', 'Open…'), (a) => a.open(), { accelerator: 'Cmd+O' }),
          {
            text: t('最近的仓库', 'Recent Repositories'),
            enabled: ready && recent.length > 0,
            items: recent.map(({ id, root }) =>
              command(root.replaceAll('&', '&&'), (a) => a.select(id), {
                checked: id === s?.workspace.id,
                enabled: ready && id !== s?.workspace.id,
              }),
            ),
          },
          separator,
          { item: 'CloseWindow', text: t('关闭窗口', 'Close Window') },
        ],
      },
      {
        text: t('编辑', 'Edit'),
        items: [
          { item: 'Undo', text: t('撤销', 'Undo') },
          { item: 'Redo', text: t('重做', 'Redo') },
          separator,
          { item: 'Cut', text: t('剪切', 'Cut') },
          { item: 'Copy', text: t('复制', 'Copy') },
          { item: 'Paste', text: t('粘贴', 'Paste') },
          { item: 'PasteAndMatchStyle', text: t('粘贴并匹配样式', 'Paste and Match Style') },
          { item: 'Delete', text: t('删除', 'Delete') },
          { item: 'SelectAll', text: t('全选', 'Select All') },
        ],
      },
      {
        text: t('视图', 'View'),
        items: [
          command(t('随处搜索', 'Search Everywhere'), (a) => a.searchEverywhere()),
          separator,
          command(t('打开日志', 'Show Log'), (a) => a.goLog(), { enabled: repo }),
          command(t('搜索日志', 'Search Log'), (a) => a.focusLog(), {
            enabled: repo,
            // Let the active file or diff viewer handle ⌘F.
            accelerator: view?.activeFile || diffOpen || dialogOpen ? undefined : 'Cmd+F',
          }),
          separator,
          command(t('分支与项目侧栏', 'Sidebar'), (a) => a.toggle('left'), {
            enabled: repo,
            checked: !!view?.showLeft,
          }),
          command(t('提交面板', 'Commit Panel'), (a) => a.toggle('commit'), {
            enabled: repo,
            checked: !!view?.showRight && view.rightPanel === 'commit',
          }),
          command(t('仓库信息', 'Repository Info'), (a) => a.toggle('repository'), {
            enabled: repo,
            checked: !!view?.showRight && view.rightPanel === 'repository',
          }),
          command(t('通知', 'Notifications'), (a) => a.toggle('notifications'), {
            enabled: repo,
            checked: !!view?.showRight && view.rightPanel === 'notifications',
          }),
          command(t('终端', 'Terminal'), (a) => a.toggle('terminal'), {
            enabled: repo,
            checked: !!view && view.terminal !== 'hidden',
            accelerator: 'Alt+F12',
          }),
          command(t('提交详情', 'Commit Details'), (a) => a.details(), {
            enabled: repo,
            checked: detailsVisible,
          }),
          separator,
          command(t('紧凑模式', 'Compact Mode'), (a) => a.compact(), {
            checked: catalog.settings.compact,
          }),
          command(t('恢复默认布局', 'Reset Layout'), (a) => a.resetLayout(), { enabled: repo }),
          separator,
          { item: 'Fullscreen', text: t('切换全屏', 'Toggle Full Screen') },
        ],
      },
      {
        text: 'Git',
        items: [
          command(t('定位提交区', 'Focus Commit Panel'), (a) => a.focusCommit(), {
            enabled: repo,
            accelerator: 'Cmd+K',
          }),
          command(t('刷新仓库', 'Refresh Repository'), (a) => a.refresh(), {
            enabled: repo,
            accelerator: 'F5',
          }),
          separator,
          command(t('抓取…', 'Fetch…'), (a) => a.sync('fetch'), { enabled: remote }),
          command(t('拉取…', 'Pull…'), (a) => a.sync('pull'), { enabled: remote }),
          command(t('推送…', 'Push…'), (a) => a.push(), { enabled: remote }),
          separator,
          command(t('新建分支…', 'New Branch…'), (a) => a.branch(), { enabled: repo }),
          command(t('比较分支…', 'Compare Branches…'), (a) => a.integrate({ kind: 'compare' }), {
            enabled: repo && !!s.snapshot.base.oid,
          }),
          command(
            t('比较文件和文本…', 'Compare Files and Text…'),
            (a) => a.integrate({ kind: 'compareFiles', left: a.s?.saved.view.activeFile ?? undefined }),
            { enabled: repo },
          ),
          command(t('合并分支…', 'Merge Branches…'), (a) => a.integrate({ kind: 'merge' }), {
            enabled:
              idle &&
              !storageError &&
              !s.snapshot.blocked &&
              !!s.snapshot.base.oid &&
              !!mergeSources(s.snapshot).length,
          }),
          command(
            t('解决冲突或继续合并…', 'Resolve Conflicts or Continue Merge…'),
            (a) => a.integrate({ kind: 'conflicts' }),
            {
              enabled:
                idle &&
                (!!s.snapshot.merge || !!s.snapshot.changes?.some((c) => c.reason === 'conflict')),
            },
          ),
          command(t('复制分支名', 'Copy Branch Name'), copyBranch, { enabled: ready && !!current }),
          ...['heads', 'remotes'].map((group) => {
            const root = branches.find((node) => node.name === group)
            return {
              text:
                group === 'heads'
                  ? t('切换本地分支', 'Switch Local Branch')
                  : t('检出远端分支', 'Check Out Remote Branch'),
              enabled: repo && !!root,
              items: branchItems(root),
            }
          }),
        ],
      },
      {
        // Tauri registers the Window and Help menus with AppKit by these IDs.
        id: '__tauri_window_menu__',
        text: t('窗口', 'Window'),
        items: [
          { item: 'Minimize', text: t('最小化', 'Minimize') },
          { item: 'Zoom', text: t('缩放', 'Zoom') },
          separator,
          { item: 'BringAllToFront', text: t('全部置于顶层', 'Bring All to Front') },
        ],
      },
      {
        id: '__tauri_help_menu__',
        text: t('帮助', 'Help'),
        items: [
          command(t('快速上手', 'Quick Start'), (a) => a.help('guide')),
          command(t('键盘快捷键', 'Keyboard Shortcuts'), (a) => a.help('keys')),
        ],
      },
    ],
  }
}
