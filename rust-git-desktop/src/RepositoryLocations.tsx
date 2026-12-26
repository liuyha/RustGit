import { ChevronUp, Cloud, Copy, ExternalLink, HardDrive, FolderOpen } from 'lucide-react'
import { Popover } from 'radix-ui'
import { toast } from 'sonner'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { copy } from './ui'
import type { RemoteAddress, Session, Workspace } from './workspace'
import './repository-locations.css'

function Address({ workspace, remote }: { workspace: Workspace; remote?: RemoteAddress }) {
  const t = useText()
  const url = remote ? remote.url : workspace.root
  const Icon = remote ? Cloud : HardDrive
  const Open = remote?.webUrl ? ExternalLink : FolderOpen
  const label = remote
    ? t(remote.name + ' 远端地址', remote.name + ' remote URL')
    : t('仓库路径', 'Repository path')
  const copyLabel = t('复制' + label, remote ? 'Copy ' + label : 'Copy repository path')
  const openLabel = !remote
    ? t('打开本地仓库目录', 'Open repository folder')
    : remote.webUrl
      ? t('在浏览器打开 ' + remote.name, 'Open ' + remote.name + ' in browser')
      : t('打开远端目录 ' + remote.name, 'Open remote folder ' + remote.name)
  return (
    <div className="repo-address">
      <span className="repo-address-label">
        <Icon size={14} />
        <span className="truncate" title={remote?.name}>
          {remote?.name ?? t('本地路径', 'Local path')}
        </span>
      </span>
      <span className="repo-address-value" title={url ?? undefined}>
        {url ?? t('地址不可用', 'Address unavailable')}
      </span>
      {url && (
        <div className="repo-address-actions">
          <button
            aria-label={copyLabel}
            title={copyLabel}
            onClick={() => copy(url, label, t, 'top-center')}
          >
            <Copy size={14} />
          </button>
          <button
            aria-label={openLabel}
            title={openLabel + '\n' + (remote?.webUrl ?? url)}
            onClick={() =>
              api
                .openLocation(workspace.id, remote?.name ?? null, url)
                .catch((error) => toast.error(explain(t, error), { position: 'top-center' }))
            }
          >
            <Open size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

export function RepositoryLocations({ s }: { s: Session }) {
  const t = useText()
  return (
    <div className="repo-address-list">
      <Address workspace={s.workspace} />
      {s.snapshot.remotes.map((remote) => (
        <Address key={remote.name} workspace={s.workspace} remote={remote} />
      ))}
      {!s.snapshot.remotes.length && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Cloud size={14} />
          {t('未配置远端仓库', 'No remote configured')}
        </div>
      )}
    </div>
  )
}

export function StatusLocations({ s }: { s: Session }) {
  const t = useText()
  const label = t('仓库地址', 'Repository locations')
  return (
    <div className="status-locations">
      <Popover.Root>
        <Popover.Trigger className="locations-trigger" aria-label={label} title={s.workspace.root}>
          <span className="truncate" dir="rtl">
            <bdi dir="ltr">{s.workspace.root}</bdi>
          </span>
          <ChevronUp size={13} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            align="end"
            sideOffset={5}
            collisionPadding={8}
            aria-label={label}
            className="locations-popover z-50 overflow-auto rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg"
          >
            <h3 className="mb-2 font-semibold">{label}</h3>
            <RepositoryLocations s={s} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
