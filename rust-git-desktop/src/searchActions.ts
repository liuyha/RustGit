import {
  ArrowDown,
  ArrowUp,
  Bell,
  BookMarked,
  BookOpen,
  CloudDownload,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  GitBranchPlus,
  GitCompare,
  GitMerge,
  History,
  Info,
  Keyboard,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelsTopLeft,
  RefreshCw,
  Rows3,
  Search,
  Settings,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import type { ToolbarProps } from './Toolbar'
import type { Text } from './locale'
import { conflictFiles, mergeSources } from './integration'
import { syncBlock } from './workspace'
import { mac, modifier } from './platform'
import { copy } from './ui'

type Action = [string, string, LucideIcon, () => void, string?]

export function searchActions(a: ToolbarProps, t: Text, native: boolean) {
  const { s } = a
  const actions: Action[] = []
  if (native) {
    actions.push(['打开仓库', 'Open repository', FolderOpen, a.open, modifier + 'O'])
    if (!a.storageError)
      actions.push(
        ['新建仓库', 'New repository', FolderPlus, a.create],
        ['克隆仓库', 'Clone repository', CloudDownload, a.clone],
      )
  }
  if (s) {
    const { snapshot, saved } = s
    const branch = snapshot.base.branch
    actions.push(
      ['提交面板', 'Commit panel', PanelRight, a.focusCommit, modifier + 'K'],
      ['打开日志', 'Show log', History, a.goLog],
      ['搜索日志', 'Search log', Search, a.focusLog, modifier + 'F'],
      ['刷新仓库', 'Refresh repository', RefreshCw, a.refresh, 'F5'],
      ['分支与项目侧栏', 'Branches and project sidebar', PanelLeft, () => a.toggle('left')],
      ['仓库信息', 'Repository info', BookMarked, () => a.toggle('repository')],
      ['通知', 'Notifications', Bell, () => a.toggle('notifications')],
      ['终端', 'Terminal', SquareTerminal, () => a.toggle('terminal'), mac ? '⌥F12' : 'Alt+F12'],
      ['提交详情', 'Commit details', PanelBottom, a.details],
      ['新建分支', 'New branch', GitBranchPlus, () => a.branch()],
      [
        '比较文件和文本',
        'Compare files and text',
        GitCompare,
        () => a.integrate({ kind: 'compareFiles', left: saved.view.activeFile ?? undefined }),
      ],
    )
    if (branch)
      actions.push([
        '复制分支名',
        'Copy branch name',
        Copy,
        () => void copy(branch, t('分支名', 'Branch'), t),
      ])
    if (snapshot.base.oid)
      actions.push(['比较分支', 'Compare branches', GitCompare, () => a.integrate({ kind: 'compare' })])
    if (!s.pending) {
      if (!syncBlock(snapshot))
        actions.push(
          ['抓取', 'Fetch', Download, () => a.sync('fetch')],
          ['拉取', 'Pull', ArrowDown, () => a.sync('pull')],
          ['推送', 'Push', ArrowUp, a.push],
        )
      if (conflictFiles(snapshot).length || snapshot.merge)
        actions.push([
          '解决冲突或继续合并',
          'Resolve conflicts or continue merge',
          GitMerge,
          () => a.integrate({ kind: 'conflicts' }),
        ])
      else if (!a.storageError && !snapshot.blocked && snapshot.base.oid && mergeSources(snapshot).length)
        actions.push(['合并分支', 'Merge branches', GitMerge, () => a.integrate({ kind: 'merge' })])
    }
    actions.push(['恢复默认布局', 'Reset layout', PanelsTopLeft, a.resetLayout])
  }
  actions.push(
    ['设置', 'Settings', Settings, a.settings, modifier + ','],
    ['紧凑模式', 'Compact mode', Rows3, a.compact],
    ['键盘快捷键', 'Keyboard shortcuts', Keyboard, () => a.help('keys')],
    ['快速上手', 'Quick start', BookOpen, () => a.help('guide')],
    ['关于 RustGit', 'About RustGit', Info, () => a.help('about')],
  )
  return actions
}
