import { useText } from './localeContext'
import { useState } from 'react'
import { Folder, GitBranch, Network } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Repo } from './model'
import {
  cloneSource,
  repositoryPath,
  resolveRepository,
  type RepositoryAction,
} from './repositoryActions'
import { proxySummary, type ProxySettingsValue } from './proxySettings'

export type { RepositoryAction } from './repositoryActions'

export function RepositoryDialog({
  action,
  repos,
  directory,
  initialBranch,
  proxy,
  onChoose,
}: {
  action: RepositoryAction
  repos: Repo[]
  directory: string
  initialBranch: string
  proxy: ProxySettingsValue
  onChoose: (repo: Repo) => void
}) {
  const t = useText()
  const actions = {
    'new-repo': {
      title: t('新建仓库', 'New Repository'),
      description: t(
        '在演示工作区创建本地仓库，不会在磁盘上写入文件。',
        'Create a repository in the demo workspace. No files will be written to disk.',
      ),
      submit: t('创建', 'Create'),
    },
    clone: {
      title: t('从 Git 服务器克隆', 'Clone from Git Server'),
      description: t(
        '仅模拟克隆，不会连接服务器。请勿输入密码或访问令牌。',
        'Cloning is simulated. No server will be contacted. Do not enter passwords or access tokens.',
      ),
      submit: t('克隆', 'Clone'),
    },
    'open-repo': {
      title: t('打开仓库', 'Open Repository'),
      description: t(
        '选择已有仓库，或输入路径打开示例仓库。原型不会读取本地文件。',
        'Select a repository or enter a path to open a demo repository. Local files will not be read.',
      ),
      submit: t('打开', 'Open'),
    },
  }

  const [path, setPath] = useState('')
  const [address, setAddress] = useState('')
  const [parent, setParent] = useState(directory)
  const [customName, setCustomName] = useState<string>()
  const [branch, setBranch] = useState(initialBranch)
  const [invalid, setInvalid] = useState(false)
  const source = action === 'clone' ? cloneSource(address) : undefined
  const name = customName ?? source?.name ?? ''
  const { title, description, submit } = actions[action]
  function resolve() {
    return resolveRepository(
      repos,
      action === 'open-repo'
        ? { action, path, directory }
        : action === 'clone'
          ? { action, address, name, directory: parent }
          : { action, name, branch, directory: parent },
      t.locale,
    )
  }
  // Re-evaluate the message in the current language while the dialog stays open.
  const result = invalid ? resolve() : null
  function choose() {
    const result = resolve()
    if ('error' in result) setInvalid(true)
    else onChoose(result.repo)
  }
  return (
    <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-2 overflow-y-auto p-5 sm:max-w-[494px]">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription className="text-[13px]">{description}</DialogDescription>
      <form
        className="mt-2 grid min-w-0 gap-3"
        autoComplete="off"
        onChange={() => setInvalid(false)}
        onSubmit={(event) => {
          event.preventDefault()
          choose()
        }}
      >
        {action === 'open-repo' ? (
          <>
            <label className="grid gap-1">
              {t('仓库路径', 'Repository path')}
              <input
                className="modal-input"
                placeholder={repositoryPath(directory, 'my-project')}
                value={path}
                onChange={(e) => setPath(e.target.value)}
                spellCheck={false}
              />
            </label>
            <div className="min-w-0">
              <h3 className="mb-1.5 text-xs text-muted-foreground">
                {t('已有仓库', 'Existing repositories')}
              </h3>
              <div className="max-h-52 overflow-auto rounded-md border p-1">
                {repos.map((repo) => (
                  <button
                    type="button"
                    key={repo.path}
                    title={repo.path}
                    className="flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left hover:bg-accent"
                    onClick={() => onChoose(repo)}
                  >
                    <span className="repo-icon" style={{ backgroundColor: repo.color }}>
                      {repo.initials}
                    </span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate font-semibold">{repo.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{repo.path}</span>
                    </span>
                    <span className="flex max-w-1/3 items-center gap-1 text-xs text-muted-foreground">
                      <GitBranch size={13} />
                      <span className="truncate">{repo.branch}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {action === 'clone' && (
              <label className="grid gap-1">
                {t('仓库地址', 'Repository URL')}
                <input
                  className="modal-input"
                  placeholder="https://git.example.com/team/my-project.git"
                  spellCheck={false}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value)
                    if (!customName) setCustomName(undefined)
                  }}
                />
              </label>
            )}
            <label className="grid gap-1">
              {t('仓库名称', 'Repository name')}
              <input
                className="modal-input"
                placeholder="my-project"
                value={name}
                spellCheck={false}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </label>
            <label className="grid gap-1">
              {t('父目录', 'Parent directory')}
              <input
                className="modal-input"
                value={parent}
                spellCheck={false}
                onChange={(e) => setParent(e.target.value)}
              />
            </label>
            {action === 'new-repo' && (
              <label className="grid gap-1">
                {t('初始分支', 'Initial branch')}
                <input
                  className="modal-input"
                  value={branch}
                  spellCheck={false}
                  onChange={(e) => setBranch(e.target.value)}
                />
              </label>
            )}
            {name.trim() && parent.trim() && (
              <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Folder size={14} />
                <span className="break-all">{repositoryPath(parent, name)}</span>
              </div>
            )}
            {action === 'clone' && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Network size={14} />
                <span className="break-all">
                  {t('模拟连接', 'Simulated connection')} · {proxySummary(proxy, source?.host, t.locale)}
                </span>
              </div>
            )}
          </>
        )}
        {result && 'error' in result && (
          <p role="alert" className="text-destructive">
            {result.error}
          </p>
        )}
        <DialogFooter className="mt-1 flex-row justify-end">
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('取消', 'Cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" className="min-w-18">
            {submit}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
