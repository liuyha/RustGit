import { useState } from 'react'
import { FolderOpen, GitBranch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from './api'
import { Modal } from './Modal'
import { mac } from './platform'
import type { ProjectEdit } from './projectEntries'
import { proxySummary } from './proxySettings'
import { repositoryPath } from './repositoryActions'
import { useText } from './localeContext'
import { cloneName, filename, sessionRepository, shortId, type Settings, type Session } from './workspace'

export function ProjectEntryDialog({
  edit,
  close,
  busy,
  error,
  submit,
}: {
  edit: ProjectEdit
  close: () => void
  busy: boolean
  error: string
  submit: (edit: ProjectEdit, name: string) => void
}) {
  const t = useText()
  const create = edit.kind === 'createEntry'
  const rename = edit.kind === 'renameEntry'
  const deleting = edit.kind === 'trashEntry'
  const original = rename ? filename(edit.path) : ''
  const [name, setName] = useState(original)
  const trash = mac ? t('废纸篓', 'Trash') : t('回收站', 'Recycle Bin')
  const title = {
    createEntry: edit.directory ? t('新建文件夹', 'New folder') : t('新建文件', 'New file'),
    renameEntry: edit.directory ? t('重命名文件夹', 'Rename folder') : t('重命名文件', 'Rename file'),
    trashEntry: edit.directory ? t('删除文件夹？', 'Delete folder?') : t('删除文件？', 'Delete file?'),
  }[edit.kind]
  return (
    <Modal
      title={title}
      locked={busy}
      close={close}
      footer={
        <>
          <Button variant="outline" autoFocus={deleting} disabled={busy} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            form="project-entry-form"
            type="submit"
            variant={deleting ? 'destructive' : 'default'}
            disabled={busy || (!deleting && (!name.trim() || name === original))}
          >
            {create
              ? t('创建', 'Create')
              : rename
                ? t('重命名', 'Rename')
                : t('移入' + trash, 'Move to ' + trash)}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3"
        id="project-entry-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit(edit, name)
        }}
      >
        <p className="break-all select-text" dir="ltr">
          {edit.path || t('仓库根目录', 'Repository root')}
        </p>
        {!deleting ? (
          <label className="field">
            {rename
              ? t('新名称', 'New name')
              : edit.directory
                ? t('文件夹名', 'Folder name')
                : t('文件名', 'File name')}
            <input
              className="modal-input"
              autoFocus
              spellCheck={false}
              autoComplete="off"
              value={name}
              onFocus={(event) => {
                const input = event.currentTarget
                const dot = name.lastIndexOf('.')
                // The dialog first selects the complete input on focus.
                if (rename && !edit.directory && dot > 0)
                  queueMicrotask(() => input.setSelectionRange(0, dot))
              }}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
            />
          </label>
        ) : (
          <p className="leading-relaxed">
            {edit.directory
              ? t(
                  '此文件夹及其全部内容（包括隐藏和忽略的文件）将移入' + trash + '。',
                  'This folder and all its contents, including hidden and ignored files, will move to the ' +
                    trash +
                    '.',
                )
              : t('此文件将移入' + trash + '。', 'This file will move to the ' + trash + '.')}
            {t('不会更改 Git 暂存区。', ' The Git index will stay unchanged.')}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

export function RepositoryDialog({
  settings,
  mode,
  close,
  submit,
  busy,
  error,
}: {
  settings: Settings
  mode: 'open' | 'new' | 'clone' | 'locate'
  close: () => void
  submit: (path: string, name: string, branch: string, url: string) => void
  busy: boolean
  error: string
}) {
  const t = useText()
  const [path, setPath] = useState(mode === 'new' || mode === 'clone' ? settings.directory : '')
  const [branch, setBranch] = useState(settings.initialBranch)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const create = mode === 'new' || mode === 'clone'
  const locate = mode === 'locate'
  const clone = mode === 'clone'
  const [picking, setPicking] = useState(false)
  const [pickerError, setPickerError] = useState(false)
  const title = locate
    ? t('重新定位工作空间', 'Locate workspace')
    : clone
      ? t('从 Git 服务器克隆', 'Clone repository')
      : create
        ? t('新建仓库', 'New repository')
        : t('打开仓库', 'Open repository')
  async function pick() {
    setPicking(true)
    try {
      const value = await api.pick()
      if (value) setPath(value)
    } catch {
      setPickerError(true)
    } finally {
      setPicking(false)
    }
  }
  return (
    <Modal
      title={title}
      close={close}
      locked={busy || picking}
      description={
        locate
          ? t(
              '选择移动后的仓库根目录，核对新旧路径后确认。',
              'Choose the root of the moved repository and review both paths before confirming.',
            )
          : clone
            ? t(
                '支持 HTTP(S)、SSH、Git 协议或本地绝对路径。请勿在地址中填写密码或令牌。',
                'Use HTTP(S), SSH, Git or an absolute local path. Keep passwords and access tokens out of the URL.',
              )
            : create
              ? t(
                  '在所选父目录中新建一个空的 Git 仓库。',
                  'Create an empty Git repository in the selected parent folder.',
                )
              : t(
                  '选择本机 Git 工作树或其中一个子目录。',
                  'Select a local Git working tree or one of its subfolders.',
                )
      }
      footer={
        <>
          <Button variant="outline" disabled={busy || picking} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            type="submit"
            form="repo-form"
            disabled={
              busy ||
              picking ||
              !path.trim() ||
              (clone && !url.trim()) ||
              (create && (!name.trim() || !branch.trim()))
            }
          >
            {busy
              ? t('处理中…', 'Working…')
              : locate
                ? t('核对位置', 'Check location')
                : clone
                  ? t('克隆并打开', 'Clone and open')
                  : create
                    ? t('创建', 'Create')
                    : t('打开', 'Open')}
          </Button>
        </>
      }
    >
      <form
        id="repo-form"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit(
            mode === 'open' && !/[\\/]/.test(path.trim())
              ? repositoryPath(settings.directory, path.trim())
              : path.trim(),
            name.trim(),
            branch.trim(),
            url.trim(),
          )
        }}
      >
        {clone && (
          <label className="field">
            {t('仓库地址', 'Repository URL')}
            <input
              id="clone-url"
              className="modal-input"
              value={url}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
              placeholder="https://git.example.com/team/project.git"
              onChange={(e) => {
                const value = e.target.value
                if (!name || name === cloneName(url)) setName(cloneName(value))
                setUrl(value)
              }}
            />
          </label>
        )}
        {clone && url.trim() && (
          <div className="text-xs text-muted-foreground">
            {/^https?:\/\//i.test(url.trim())
              ? proxySummary(
                  settings.proxy,
                  URL.canParse(url.trim()) ? new URL(url.trim()).hostname : undefined,
                  t.locale,
                )
              : t('使用对应传输方式，不走 HTTP 代理', 'Native transport without an HTTP proxy')}
            {/^(?:http|git):\/\//i.test(url.trim()) && (
              <p className="mt-2 text-amber-600">
                {t(
                  '此协议不加密。请仅用于可信网络，优先选择 HTTPS 或 SSH。',
                  'Unencrypted transport. Use only on trusted networks. Prefer HTTPS or SSH.',
                )}
              </p>
            )}
          </div>
        )}
        {create && (
          <label className="field">
            {t('仓库名称', 'Repository name')}
            <input
              className="modal-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus={!clone}
              disabled={busy}
            />
          </label>
        )}
        <div className="field">
          <label htmlFor="repo-path">
            {create ? t('父目录', 'Parent folder') : t('仓库路径', 'Repository path')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="repo-path"
              disabled={busy}
              autoFocus={!create}
              className="modal-input min-w-0"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder={t('输入绝对路径', 'Enter an absolute path')}
              spellCheck={false}
            />
            <Button
              title={t('浏览…', 'Browse…')}
              type="button"
              variant="outline"
              onClick={pick}
              disabled={busy || picking}
            >
              <FolderOpen />
              <span className="icon-label">{t('浏览…', 'Browse…')}</span>
            </Button>
          </div>
        </div>
        {create && (
          <>
            {!clone && (
              <label className="field">
                {t('初始分支', 'Initial branch')}
                <input
                  className="modal-input"
                  value={branch}
                  disabled={busy}
                  onChange={(e) => setBranch(e.target.value)}
                />
              </label>
            )}
            {name && path && (
              <p className="rounded bg-muted p-3 text-xs break-all">
                {path.replace(/[\\/]$/, '') + (path.includes('\\') ? '\\' : '/') + name}
              </p>
            )}
          </>
        )}
        {(error || pickerError) && (
          <p className="text-destructive" role="alert">
            {error ||
              t('无法打开选择器，请手动输入路径。', 'Folder picker unavailable. Enter a path manually.')}
          </p>
        )}
      </form>
    </Modal>
  )
}

export function BranchDialog({
  s,
  branch,
  preset,
  remote,
  oid,
  close,
  submit,
  busy,
  error,
}: {
  s: Session
  branch?: string
  preset?: string
  remote?: string
  oid?: string
  close: () => void
  submit: (name: string) => void
  busy: boolean
  error: string
}) {
  const t = useText()
  const [value, setValue] = useState(branch ?? preset ?? '')
  const start = oid || s.snapshot.base.oid
  return (
    <Modal
      title={branch ? t('切换分支', 'Switch branch') : t('新建分支', 'New branch')}
      close={close}
      locked={busy}
      description={
        sessionRepository(s).name +
        '  /  ' +
        (s.snapshot.base.branch ?? 'HEAD') +
        (start ? '  ·  ' + shortId(start) : '')
      }
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={busy}>
            {t('取消', 'Cancel')}
          </Button>
          <Button type="submit" form="branch-form" disabled={!value.trim() || busy}>
            {branch ? t('切换', 'Switch') : t('创建并切换', 'Create and switch')}
          </Button>
        </>
      }
    >
      <form
        id="branch-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim() && !busy) submit(value)
        }}
        className="grid gap-3"
      >
        {remote && (
          <p className="rounded bg-muted px-3 py-2 break-all">
            {t('将创建本地分支并跟踪 ', 'Create a local branch tracking ')}
            {remote.slice('refs/remotes/'.length)}
          </p>
        )}
        {branch ? (
          <b className="flex items-center gap-2 break-all">
            <GitBranch size={17} />
            {branch}
          </b>
        ) : (
          <label className="field">
            {t('分支名称', 'Branch name')}
            <input
              autoFocus
              className="modal-input"
              placeholder="feature/…"
              readOnly={!!remote}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              spellCheck={false}
            />
          </label>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t(
            '保留普通草稿和内容未变的勾选，退出修订。若会覆盖本地改动，Git 将拒绝切换。',
            'Keep the ordinary draft and unchanged selections and exit amend mode. Git will refuse to overwrite local edits.',
          )}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
