import { ContextMenu as Menu } from 'radix-ui'
import {
  Archive,
  ArrowLeftRight,
  Ban,
  Camera,
  ChevronRight,
  ClipboardCopy,
  Copy,
  FileDiff,
  FilePlus2,
  FolderOpen,
  GitCommitHorizontal,
  GitCompare,
  History,
  ListPlus,
  ListTree,
  Pencil,
  PenLine,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { mac, modifier } from './platform'
import { copy, countText } from './ui'
import { filename, indexOnly, type Change, type Session } from './workspace'
import type { ChangeList } from './changeLists'
import type { Workbench } from './useDesktop'

export type ChangeTarget = {
  files: Change[]
  path?: string
  directory?: boolean
  list: number
}

const menuStyle = 'branch-actions change-menu'

export function changeCommands(
  a: Workbench,
  s: Session,
  target: ChangeTarget,
  locked: boolean,
  readOnly: boolean,
  source: (path: string) => void,
  open: (path: string, paths?: string[], pinned?: boolean) => void,
) {
  const { path, directory, files, list } = target
  const { id } = s.workspace
  const prep = s.saved.commit
  const paths = files.map((f) => f.path)
  const selection = files.flatMap(({ path, fingerprint }) => (fingerprint ? [{ path, fingerprint }] : []))
  const conflict = files.some((f) => f.reason === 'conflict')
  const missing = files.every((f) => f.status.includes('D'))
  const unavailable = locked || !files.length || selection.length !== files.length
  const disabled = unavailable || readOnly || !!s.snapshot.blocked
  const partial = paths.some((path) => Object.hasOwn(prep.hunks, path))
  const whole = !partial && !files.some(indexOnly)
  const canStage = files.every((f) => ['??', '.M', '.A', '.D', '.R'].includes(f.status))
  const editList = (mode: 'move' | 'new' | 'edit') =>
    a.show({ kind: 'changeList', mode, index: list, paths })
  const openDirectory = () =>
    void api.openProjectDirectory(id, path!).catch((e) => toast.error(explain(a.t, e)))
  const actions = {
    rollback: {
      disabled: disabled || !whole,
      onSelect: () => a.review('rollback', false, { rollbackSelection: selection }),
    },
    move: { disabled: readOnly || unavailable, onSelect: () => editList('move') },
    diff: { disabled: !paths.length || conflict, onSelect: () => open(paths[0], paths) },
    source: {
      disabled: !path || missing || (!directory && files[0]?.reason === 'submodule'),
      onSelect: () => (directory ? openDirectory() : source(path!)),
    },
    trash: {
      disabled: disabled || !path || !whole || files.some((f) => f.status.includes('D')),
      onSelect: () => a.show({ kind: 'changeConfirm', action: { kind: 'trash' }, selection }),
    },
    stage: {
      disabled: disabled || partial || !canStage,
      onSelect: () => a.changeAction({ kind: 'stage' }, selection),
    },
    edit: { disabled: locked || readOnly || list < 0, onSelect: () => editList('edit') },
  }
  return {
    actions,
    selection,
    disabled,
    unavailable,
    partial,
    conflict,
    missing,
    openDirectory,
    newList: () => editList('new'),
    newTab: () => open(paths[0], paths, true),
  }
}

export function ChangeMenu({
  app: a,
  s,
  lists,
  target,
  locked,
  readOnly,
  commands,
  filtered,
}: {
  app: Workbench
  s: Session
  lists: ChangeList[]
  target: ChangeTarget
  locked: boolean
  readOnly: boolean
  commands: ReturnType<typeof changeCommands>
  filtered: boolean
}) {
  const t = useText()
  const { path, directory, files, list } = target
  const {
    actions,
    selection,
    disabled,
    unavailable,
    partial,
    conflict,
    missing,
    openDirectory,
    newList,
    newTab,
  } = commands
  const { root } = s.workspace
  const prep = s.saved.commit
  const untracked = files.every((f) => f.status === '??')
  const canShelve = !!s.snapshot.base.oid && files.every((f) => ['.M', '.D'].includes(f.status))
  const full = root.replace(/[\\/]$/, '') + '/' + path
  const arrow = <ChevronRight className="ml-auto" size={14} />
  return (
    <Menu.Portal>
      <Menu.Content
        className={menuStyle}
        collisionPadding={6}
        onCloseAutoFocus={(event) => {
          if (document.activeElement?.id === 'commit-message') event.preventDefault()
        }}
      >
        {files.length > 0 && (
          <>
            {conflict ? (
              <Menu.Item
                disabled={locked}
                onSelect={() => a.show({ kind: 'conflicts', path: directory ? undefined : path })}
              >
                <GitCompare size={15} />
                {t('解决冲突…', 'Resolve conflicts…')}
              </Menu.Item>
            ) : (
              <>
                <Menu.Item
                  disabled={disabled}
                  onSelect={() => {
                    const selected = a.commit({
                      selection,
                      lastMode: prep.lastMode === 'batch' ? 'normal' : prep.lastMode,
                    })
                    if (!selected) return
                    if ((a.amend ? prep.amendDraft : prep.draft)?.split('\n')[0].trim())
                      a.review('commit')
                    else requestAnimationFrame(() => document.getElementById('commit-message')?.focus())
                  }}
                >
                  <GitCommitHorizontal size={15} />
                  {t('提交文件…', 'Commit files…')}
                  {(directory || !path) && (
                    <span aria-hidden className="ml-auto text-xs text-muted-foreground">
                      {countText(files.length, t)}
                    </span>
                  )}
                </Menu.Item>
                <Menu.Item {...actions.rollback}>
                  <Undo2 size={15} />
                  {t('回滚…', 'Rollback…')}
                  <kbd aria-hidden>{mac ? '⌥⌘Z' : 'Ctrl+Alt+Z'}</kbd>
                </Menu.Item>
                <Menu.Item {...actions.move}>
                  <ListTree size={15} />
                  {t('移至另一个更改列表…', 'Move to changelist…')}
                  <kbd aria-hidden>{mac ? '⇧⌘M' : 'Ctrl+Shift+M'}</kbd>
                </Menu.Item>
                <Menu.Item {...actions.diff}>
                  <ArrowLeftRight size={15} />
                  {t('显示差异', 'Show diff')}
                  <kbd aria-hidden>{modifier}D</kbd>
                </Menu.Item>
                <Menu.Item onSelect={newTab}>
                  <FileDiff size={15} />
                  {t('在新标签页中显示差异', 'Show diff in new tab')}
                </Menu.Item>
              </>
            )}
            {path && (
              <>
                <Menu.Item {...actions.source}>
                  {directory ? <FolderOpen size={15} /> : <PenLine size={15} />}
                  {directory ? t('打开目录', 'Open folder') : t('跳转到源', 'Jump to source')}
                  <kbd aria-hidden>{modifier}↓</kbd>
                </Menu.Item>
                <Menu.Sub>
                  <Menu.SubTrigger>
                    <Copy size={15} />
                    {t('复制路径/引用', 'Copy path/reference')}
                    {arrow}
                  </Menu.SubTrigger>
                  <Menu.Portal>
                    <Menu.SubContent className={menuStyle} collisionPadding={6}>
                      {[
                        [
                          t('绝对路径', 'Absolute path'),
                          root.includes('\\') ? full.replaceAll('/', '\\') : full,
                        ],
                        [t('相对路径', 'Relative path'), path],
                        [t('名称', 'Name'), filename(path)],
                      ].map(([label, text]) => (
                        <Menu.Item key={label} title={text} onSelect={() => void copy(text, label, t)}>
                          {label}
                        </Menu.Item>
                      ))}
                    </Menu.SubContent>
                  </Menu.Portal>
                </Menu.Sub>
              </>
            )}
            <Menu.Separator />
            {path && (
              <Menu.Item className="text-destructive" {...actions.trash}>
                <Trash2 size={15} />
                {t('删除…', 'Delete…')}
                <kbd aria-hidden>{mac ? '⌫' : 'Del'}</kbd>
              </Menu.Item>
            )}
            <Menu.Item {...actions.stage}>
              <Plus size={15} />
              {t('添加到 VCS', 'Add to VCS')}
              <kbd aria-hidden>{mac ? '⌥⌘A' : 'Ctrl+Alt+A'}</kbd>
            </Menu.Item>
            {untracked && (
              <Menu.Sub>
                <Menu.SubTrigger disabled={disabled}>
                  <Ban size={15} />
                  {t('添加到 .gitignore', 'Add to .gitignore')}
                  {arrow}
                </Menu.SubTrigger>
                <Menu.Portal>
                  <Menu.SubContent className={menuStyle} collisionPadding={6}>
                    <Menu.Item
                      onSelect={() => a.changeAction({ kind: 'ignore', local: false }, selection)}
                    >
                      {t('仅所选文件', 'Selected files only')}
                    </Menu.Item>
                    {directory && !filtered && (
                      <Menu.Item
                        onSelect={() =>
                          a.show({
                            kind: 'changeConfirm',
                            action: { kind: 'ignore', local: false, directory: path },
                            selection,
                          })
                        }
                      >
                        {t('整个目录…', 'Entire folder…')}
                      </Menu.Item>
                    )}
                    <Menu.Item
                      onSelect={() => a.changeAction({ kind: 'ignore', local: true }, selection)}
                    >
                      {t('仅本地忽略', 'Exclude locally')} (.git/info/exclude)
                    </Menu.Item>
                  </Menu.SubContent>
                </Menu.Portal>
              </Menu.Sub>
            )}
            <Menu.Separator />
          </>
        )}
        {list >= 0 && (
          <>
            <Menu.Item
              disabled={locked || readOnly || (!!files.length && unavailable) || lists.length >= 100}
              onSelect={newList}
            >
              <ListPlus size={15} />
              {t('新建更改列表…', 'New changelist…')}
            </Menu.Item>
            <Menu.Item {...actions.edit}>
              <Pencil size={15} />
              {t('编辑更改列表…', 'Edit changelist…')}
              <kbd aria-hidden>F2</kbd>
            </Menu.Item>
          </>
        )}
        {!!files.length && !conflict && (
          <>
            <Menu.Item
              disabled={unavailable || partial}
              onSelect={() => a.changePatch(selection, 'file')}
            >
              <FilePlus2 size={15} />
              {t('从本地更改创建补丁…', 'Create patch from changes…')}
            </Menu.Item>
            <Menu.Item
              disabled={unavailable || partial}
              onSelect={() => a.changePatch(selection, 'clipboard')}
            >
              <ClipboardCopy size={15} />
              {t('作为补丁复制到剪贴板', 'Copy as patch to clipboard')}
            </Menu.Item>
            <Menu.Item
              disabled={disabled || partial || !canShelve}
              title={canShelve ? undefined : explain(t, 'shelve_unavailable')}
              onSelect={() => a.show({ kind: 'changeConfirm', action: { kind: 'shelve' }, selection })}
            >
              <Archive size={15} />
              {t('搁置更改…', 'Shelve changes…')}
            </Menu.Item>
          </>
        )}
        <Menu.Separator />
        <Menu.Item disabled={locked} onSelect={() => a.refresh()}>
          <RefreshCw size={15} />
          {t('刷新', 'Refresh')}
          <kbd aria-hidden>F5</kbd>
        </Menu.Item>
        {path && (
          <>
            <Menu.Separator />
            <Menu.Sub>
              <Menu.SubTrigger>
                <History size={15} />
                {t('本地历史记录', 'Local history')}
                {arrow}
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent className={menuStyle} collisionPadding={6}>
                  <Menu.Item onSelect={() => a.show({ kind: 'pathHistory', path, local: true })}>
                    <History size={15} />
                    {t('显示历史记录…', 'Show history…')}
                  </Menu.Item>
                  <Menu.Item
                    disabled={unavailable || partial}
                    onSelect={() => a.changePatch(selection, 'preview', path)}
                  >
                    <Camera size={15} />
                    {t('保存本次会话快照', 'Save session snapshot')}
                  </Menu.Item>
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
            <Menu.Sub>
              <Menu.SubTrigger>
                <GitCompare size={15} />
                Git{arrow}
              </Menu.SubTrigger>
              <Menu.Portal>
                <Menu.SubContent className={menuStyle} collisionPadding={6}>
                  <Menu.Item
                    onSelect={() =>
                      a.show({
                        kind: 'pathHistory',
                        path: directory ? path : (files[0].original ?? path),
                        local: false,
                      })
                    }
                  >
                    <History size={15} />
                    {t('显示 Git 历史…', 'Show Git history…')}
                  </Menu.Item>
                  {!directory && (
                    <Menu.Item
                      disabled={missing || !s.snapshot.base.oid}
                      onSelect={() => a.show({ kind: 'compare', left: 'HEAD', right: ':worktree', path })}
                    >
                      <GitCompare size={15} />
                      {t('与分支或提交比较…', 'Compare with branch or commit…')}
                    </Menu.Item>
                  )}
                  {!directory && (
                    <Menu.Item disabled={missing} onSelect={openDirectory}>
                      <FolderOpen size={15} />
                      {t('打开所在目录', 'Open containing folder')}
                    </Menu.Item>
                  )}
                </Menu.SubContent>
              </Menu.Portal>
            </Menu.Sub>
          </>
        )}
      </Menu.Content>
    </Menu.Portal>
  )
}
