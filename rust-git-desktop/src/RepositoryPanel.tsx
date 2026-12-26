import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CheckCheck,
  ChevronRight,
  Cloud,
  Copy,
  Files,
  GitBranch,
  GitCommitHorizontal,
  PanelRightClose,
  RefreshCw,
  Tag,
} from 'lucide-react'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { RepositoryLocations } from './RepositoryLocations'
import { copy, RepoIcon, Tool } from './ui'
import { commitDate, filename, shortId, type FileCommit, type Session } from './workspace'
import './repository-panel.css'

export function RepositoryPanel({
  s,
  refresh,
  close,
  focusCommit,
}: {
  s: Session
  refresh: () => void
  close: () => void
  focusCommit: () => void
}) {
  const t = useText()
  const { workspace } = s
  const { root } = workspace
  const name = filename(root)
  const { base, references, changes, upstream, ahead, behind, blocked } = s.snapshot
  const { branch, oid } = base
  const [head, setHead] = useState<FileCommit | null>()
  useEffect(() => {
    if (!oid) return
    let active = true
    setHead(undefined)
    api.headCommit(workspace.id).then(
      (result) => {
        if (active) setHead(result?.oid === oid ? result : null)
      },
      () => {
        if (active) setHead(null)
      },
    )
    return () => {
      active = false
    }
  }, [workspace, oid])
  const counts = useMemo(() => {
    const refs = { local: 0, remote: 0, tags: 0 }
    for (const { name } of references) {
      if (name.startsWith('refs/heads/')) refs.local++
      else if (name.startsWith('refs/remotes/')) refs.remote++
      else if (name.startsWith('refs/tags/')) refs.tags++
    }
    return refs
  }, [references])
  const files = useMemo(() => {
    const summary = { staged: 0, unstaged: 0, mixed: 0, untracked: 0, conflict: 0 }
    for (const { status, reason } of changes) {
      if (reason === 'conflict') summary.conflict++
      else if (status === '??') summary.untracked++
      else if (status[0] === '.') summary.unstaged++
      else if (status[1] === '.') summary.staged++
      else summary.mixed++
    }
    return summary
  }, [changes])

  return (
    <aside
      tabIndex={-1}
      aria-label={t('仓库信息', 'Repository info')}
      className="right-panel repository-panel flex min-h-0 min-w-0 flex-col border-l"
    >
      <div className="panel-title border-b">
        <h2 className="mr-auto">{t('仓库信息', 'Repository info')}</h2>
        <Tool
          icon={RefreshCw}
          label={t('刷新仓库信息', 'Refresh repository info')}
          caption={t('刷新', 'Reload')}
          onClick={refresh}
          disabled={!!s.pending}
        />
        <Tool
          icon={PanelRightClose}
          label={t('隐藏仓库信息', 'Hide repository info')}
          caption={t('隐藏', 'Hide')}
          onClick={close}
        />
      </div>
      <div className="repo-summary overflow-auto">
        <section>
          <div className="flex items-center gap-2.5">
            <RepoIcon name={name} />
            <strong className="repo-name truncate" title={name}>
              {name}
            </strong>
          </div>
          <RepositoryLocations s={s} />
          <dl className="repo-ref-counts">
            <div>
              <dt>
                <GitBranch size={14} />
                {t('本地', 'Local')}
              </dt>
              <dd>{counts.local}</dd>
            </div>
            <div>
              <dt>
                <Cloud size={14} />
                {t('远端', 'Remote')}
              </dt>
              <dd>{counts.remote}</dd>
            </div>
            <div>
              <dt>
                <Tag size={14} />
                {t('标签', 'Tags')}
              </dt>
              <dd>{counts.tags}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h3>
            <GitBranch size={16} />
            {t('分支与同步', 'Branch & sync')}
          </h3>
          <dl className="repo-facts repo-tracking">
            <dt>{t('当前分支', 'Branch')}</dt>
            <dd>{branch ?? t('分离 HEAD', 'Detached HEAD')}</dd>
            {branch && (
              <>
                <dt>{t('上游分支', 'Upstream')}</dt>
                <dd>{upstream ?? t('未配置', 'Not configured')}</dd>
              </>
            )}
            {upstream && (
              <>
                <dt>{t('同步状态', 'Status')}</dt>
                <dd className="repo-sync">
                  {ahead === null || behind === null ? (
                    t('未知', 'Unknown')
                  ) : !ahead && !behind ? (
                    <span className="repo-clean">
                      <CheckCheck size={15} />
                      {t('已同步', 'Up to date')}
                    </span>
                  ) : (
                    <>
                      <span>
                        <ArrowUp size={14} />
                        {t('领先 ', 'Ahead ')}
                        {ahead}
                      </span>
                      <span>
                        <ArrowDown size={14} />
                        {t('落后 ', 'Behind ')}
                        {behind}
                      </span>
                    </>
                  )}
                </dd>
              </>
            )}
            <dt>{t('最近抓取', 'Last fetch')}</dt>
            <dd>{s.lastFetch === null ? t('暂无记录', 'No record') : commitDate(s.lastFetch / 1000)}</dd>
          </dl>
          {blocked && <p className="notice warn mt-2">{explain(t, blocked)}</p>}
        </section>
        <section>
          <h3>
            <GitCommitHorizontal size={16} />
            {t('最近提交', 'Last commit')}
            {oid && (
              <button
                aria-label={t('复制完整提交号', 'Copy full hash')}
                title={t('复制完整提交号', 'Copy full hash') + '\n' + oid}
                onClick={() => copy(oid, t('提交号', 'Commit hash'), t)}
              >
                <code>{shortId(oid)}</code>
                <Copy size={13} />
              </button>
            )}
          </h3>
          {!oid ? (
            <p className="text-muted-foreground">{t('暂无提交记录', 'No commits yet')}</p>
          ) : head?.oid === oid ? (
            <>
              <p className="select-text">{head.title || t('无标题', 'Untitled')}</p>
              <p className="repo-author">
                <span>{head.author}</span>
                <time>{commitDate(head.timestamp)}</time>
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">
              {head === null
                ? t('无法读取提交信息', 'Could not load commit')
                : t('正在读取…', 'Loading…')}
            </p>
          )}
        </section>
        <section>
          <h3>
            <Files size={16} />
            {t('工作区', 'Working tree')}
            {changes.length > 0 && (
              <button onClick={focusCommit}>
                {t('查看变更', 'View changes')}
                <ChevronRight size={14} />
              </button>
            )}
          </h3>
          {!changes.length ? (
            <p className="repo-clean">
              <CheckCheck size={15} />
              {t('工作区干净', 'Working tree clean')}
            </p>
          ) : (
            <dl className="repo-facts">
              <dt>{t('变更总数', 'Total changes')}</dt>
              <dd>{changes.length}</dd>
              <dt>{t('已暂存', 'Staged')}</dt>
              <dd>{files.staged}</dd>
              <dt>{t('未暂存', 'Unstaged')}</dt>
              <dd>{files.unstaged}</dd>
              {!!files.mixed && (
                <>
                  <dt>{t('部分暂存', 'Partially staged')}</dt>
                  <dd>{files.mixed}</dd>
                </>
              )}
              <dt>{t('未跟踪', 'Untracked')}</dt>
              <dd>{files.untracked}</dd>
              {!!files.conflict && (
                <>
                  <dt>{t('冲突', 'Conflicts')}</dt>
                  <dd className="text-destructive">{files.conflict}</dd>
                </>
              )}
            </dl>
          )}
        </section>
      </div>
    </aside>
  )
}
