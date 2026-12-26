import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { defaultLists, moveChanges, type ChangeDialog } from './changeLists'
import { DiffView } from './DiffView'
import { explain } from './errors'
import { Modal } from './Modal'
import { mac } from './platform'
import { countText, Select } from './ui'
import type { Workbench } from './useDesktop'
import { commitDate, shortId, type Commit } from './workspace'

export function ChangeListDialog({
  app: a,
  dialog,
}: {
  app: Workbench
  dialog: Extract<ChangeDialog, { kind: 'changeList' }>
}) {
  const { t, close } = a
  const stored = a.session!.saved.view.changeLists
  const lists = stored?.length ? stored : defaultLists
  const { index, mode, paths } = dialog
  const moving = mode === 'move'
  const editing = mode === 'edit'
  const [destination, choose] = useState(
    moving && index > 0 ? 0 : lists.findIndex((_, i) => i > 0 && i !== index),
  )
  const creating = !editing && (!moving || destination === -1)
  const label = (i: number) => lists[i].name || t('变更', 'Changes')
  const [name, setName] = useState(editing ? label(index) : '')
  const trimmed = name.trim()
  const duplicate = lists.some((_, i) => (!editing || i !== index) && label(i) === trimmed)
  const title = editing
    ? t('编辑更改列表', 'Edit changelist')
    : moving
      ? t('移至另一个更改列表', 'Move to another changelist')
      : t('新建更改列表', 'New changelist')
  const disabled =
    (creating || editing) && (!trimmed || duplicate || (editing && trimmed === label(index)))
  return (
    <Modal
      title={title}
      close={close}
      footer={
        <>
          {editing && index > 0 && (
            <Button
              variant="ghost"
              className="mr-auto text-destructive"
              onClick={() => {
                a.view({ changeLists: lists.filter((_, i) => i !== index) })
                close()
              }}
            >
              {t('移除列表', 'Remove list')}
            </Button>
          )}
          <Button variant="outline" onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button type="submit" form="changelist" disabled={disabled}>
            {editing ? t('保存', 'Save') : moving ? t('移动', 'Move') : t('创建', 'Create')}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3"
        id="changelist"
        onSubmit={(e) => {
          e.preventDefault()
          if (disabled) return
          const next = [...lists]
          if (editing) next[index] = { ...lists[index], name: trimmed }
          if (creating) next.push({ name: trimmed, paths: [] })
          a.view({
            changeLists: editing ? next : moveChanges(next, paths, creating ? lists.length : destination),
          })
          close()
        }}
      >
        {moving && (
          <label className="field">
            {t('目标更改列表', 'Destination changelist')}
            <Select
              className="modal-input"
              value={destination}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {lists.map((_, i) => (
                <option key={i} value={i}>
                  {label(i)}
                </option>
              ))}
              {lists.length < 100 && <option value={-1}>{t('新建更改列表…', 'New changelist…')}</option>}
            </Select>
          </label>
        )}
        {(editing || creating) && (
          <label className="field">
            {t('列表名称', 'Changelist name')}
            <input
              autoFocus
              className="modal-input"
              value={name}
              maxLength={80}
              spellCheck={false}
              onChange={(e) => setName(e.target.value)}
            />
            {duplicate && (
              <span role="alert" className="text-destructive">
                {t('列表名称已存在', 'This name is in use')}
              </span>
            )}
          </label>
        )}
        {editing ? (
          index > 0 && (
            <p className="text-muted-foreground">
              {t(
                '移除列表会将文件移回默认分组，保留文件和勾选。',
                'Removing this list returns files to their default groups and keeps the files and checkboxes intact.',
              )}
            </p>
          )
        ) : (
          <p>
            {countText(paths.length, t)} ·{' '}
            {t('仅调整本工作空间的分组。', 'Only affects grouping in this workspace.')}
          </p>
        )}
      </form>
    </Modal>
  )
}

export function ChangeConfirm({
  app: a,
  dialog,
}: {
  app: Workbench
  dialog: Extract<ChangeDialog, { kind: 'changeConfirm' }>
}) {
  const { t, close, busy } = a
  const { action, selection } = dialog
  const trash = action.kind === 'trash'
  const [title, confirm, description] = trash
    ? [
        t('删除所列文件？', 'Delete listed files?'),
        mac ? t('移入废纸篓', 'Move to Trash') : t('移入回收站', 'Move to Recycle Bin'),
        t(
          '仅移走下列文件，目录中的其他内容和 Git 暂存区保持不变。',
          'Only the files below will be removed. Other files and the Git index will stay unchanged.',
        ),
      ]
    : action.kind === 'ignore'
      ? [
          t('忽略整个目录？', 'Ignore the entire folder?'),
          t('添加到 .gitignore', 'Add to .gitignore'),
          t(
            '将目录写入仓库根目录的 .gitignore。该目录现在和以后新增的未跟踪文件都会被忽略。',
            'Add the folder to the root .gitignore, including current and future untracked files.',
          ),
        ]
      : [
          t('搁置更改？', 'Shelve changes?'),
          t('搁置', 'Shelve'),
          t(
            '将所列改动保存到 Git stash 并从工作区移除。可在外部终端用 git stash list 找到 RustGit 记录，再用 git stash apply stash@{编号} 恢复。',
            'Save the listed changes in Git stash and remove them from the working tree. In an external terminal, find the RustGit entry with git stash list and restore it with git stash apply stash@{n}.',
          ),
        ]
  return (
    <Modal
      title={title}
      locked={busy}
      close={close}
      description={description}
      footer={
        <>
          <Button variant="outline" autoFocus disabled={busy} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            variant={trash ? 'destructive' : 'default'}
            disabled={busy}
            onClick={() => a.changeAction(action, selection)}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {action.kind === 'ignore' ? (
        <p className="break-all select-text">{action.directory}/</p>
      ) : (
        <>
          <b>{countText(selection.length, t)}</b>
          <ul className="max-h-72 overflow-auto select-text">
            {selection.map(({ path }) => (
              <li key={path} className="border-b py-2 break-all">
                {path}
              </li>
            ))}
          </ul>
        </>
      )}
      {a.formError && (
        <p role="alert" className="mt-3 text-destructive">
          {explain(t, a.formError)}
        </p>
      )}
    </Modal>
  )
}

export function PathHistory({
  app: a,
  dialog,
}: {
  app: Workbench
  dialog: Extract<ChangeDialog, { kind: 'pathHistory' }>
}) {
  const { t, close } = a
  const { path, local } = dialog
  const id = a.session!.workspace.id
  const snapshots = a.localHistory.current.filter((entry) => entry.id === id && entry.path === path)
  const [commits, setCommits] = useState<Commit[]>()
  const [index, select] = useState(0)
  const [error, setError] = useState('')
  const [patch, setPatch] = useState<string>()
  const oid = commits?.[index]?.oid
  useEffect(() => {
    if (local) return
    void api.pathHistory(id, path).then(setCommits, (e) => setError(String(e)))
  }, [id, path, local])
  useEffect(() => {
    if (!oid) return
    let active = true
    setError('')
    setPatch(undefined)
    void api.patch(id, path, oid).then(
      (text) => {
        if (active) setPatch(text)
      },
      (e) => {
        if (active) setError(String(e))
      },
    )
    return () => {
      active = false
    }
  }, [id, path, oid])
  const rows = local
    ? snapshots.map((e) => commitDate(e.time / 1000))
    : commits?.map((c) => shortId(c.oid) + ' · ' + c.title)
  const diff = local ? snapshots[index]?.patch : patch
  return (
    <Modal
      wide
      title={local ? t('本地历史记录', 'Local history') : t('Git 历史', 'Git history')}
      description={
        <span className="break-all select-text">
          {path} ·{' '}
          {local
            ? t(
                '当前会话最多保留 20 个手动快照，关闭应用后清除。',
                'The session keeps up to 20 manual snapshots until the app closes.',
              )
            : t('当前分支最近 100 条相关提交', 'Up to 100 recent commits on the current branch')}
        </span>
      }
      close={close}
    >
      {!rows || !rows.length ? (
        <p className="empty">
          {error
            ? explain(t, error)
            : !rows
              ? t('正在读取…', 'Loading…')
              : local
                ? t(
                    '还没有快照。请在本地历史记录中选择“保存本次会话快照”。',
                    'Choose Save session snapshot in Local history to capture these changes.',
                  )
                : t('暂无提交记录', 'No commits yet')}
        </p>
      ) : (
        <div className="review-grid">
          <div className="review-list">
            {rows.map((label, i) => (
              <button key={i} title={label} aria-pressed={index === i} onClick={() => select(i)}>
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
          {error ? (
            <p className="empty">{explain(t, error)}</p>
          ) : diff === undefined ? (
            <p className="empty">{t('正在读取…', 'Loading…')}</p>
          ) : (
            <DiffView key={index} path={path} patch={diff} split={a.settings.defaultSplit} />
          )}
        </div>
      )}
    </Modal>
  )
}
