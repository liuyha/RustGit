import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Undo2,
  ArrowUp,
  ArrowDown,
  Download,
  ChevronRight,
  Cloud,
  GitBranch,
  GitCommitHorizontal,
  LoaderCircle,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FileIcon } from './FileIcon'
import { Modal } from './Modal'
import { DiffView } from './DiffView'
import { useText } from './localeContext'
import { OutgoingCommits } from './OutgoingCommits'
import { FileRows } from './ui'
import { listRowHeight } from './platform'
import { indexOnly, sessionRepository, shortId, shortRef, type Approval, type Session } from './workspace'

export function ReviewDialog({
  approval,
  s,
  close,
  submit,
  running,
}: {
  approval: Approval
  s: Session
  close: () => void
  submit: () => void
  running: boolean
}) {
  const t = useText()
  const [[group, index], setIndex] = useState([0, 0])
  const d = approval.data
  const selected = 'batches' in d ? d.batches[group]?.files[index] : undefined
  const staged = useMemo(
    () =>
      new Set(
        approval.kind === 'rollback'
          ? approval.data.staged
          : s.snapshot.changes.filter(indexOnly).map((f) => f.path),
      ),
    [approval, s.snapshot.changes],
  )
  const untracked = new Set(approval.kind === 'rollback' ? approval.data.untracked : [])
  const pull = approval.kind === 'pull'
  const agent = approval.kind === 'agent'
  const actions = {
    rollback: [t('回滚所选变更', 'Roll back selected changes'), t('确认回滚', 'Confirm rollback'), Undo2],
    fetch: [t('抓取上游分支', 'Fetch upstream'), t('确认抓取', 'Confirm fetch'), Download],
    pull: [t('拉取上游分支', 'Pull upstream'), t('确认拉取', 'Confirm pull'), ArrowDown],
    push: [t('推送提交', 'Push commits'), t('确认推送', 'Confirm push'), ArrowUp],
    agent: [t('智能体输入预览', 'Agent input preview'), t('关闭', 'Close'), Sparkles],
    commit: [
      approval.kind === 'commit' && approval.data.amend
        ? t('核对修订内容', 'Review amended commit')
        : t('核对本地提交', 'Review local commits'),
      t('先提交，再核对推送', 'Commit, then review push'),
      GitCommitHorizontal,
    ],
  } as const
  const [title, label, Icon] = actions[approval.kind]
  const base = 'base' in d ? d.base : s.snapshot.base
  const destination = approval.kind === 'push' ? approval.data : approval.destination
  const target = destination && destination.remote + '/' + shortRef(destination.target)
  const outgoing = destination && destination.commits.length > 0 && (
    <OutgoingCommits commits={destination.commits} rowHeight={listRowHeight(s.catalog.settings)} />
  )
  return (
    <Modal
      title={title}
      close={close}
      locked={running}
      wide={agent || approval.kind === 'commit' || approval.kind === 'push'}
      description={
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 select-text">
          <span className="flex min-w-0 items-center gap-2">
            <strong className="max-w-[min(32vw,20rem)] shrink-0 truncate" title={s.workspace.root}>
              {sessionRepository(s).name}
            </strong>
            <ChevronRight size={12} />
            <GitBranch size={14} />
            <b className="truncate" title={base.branch ?? 'HEAD'}>
              {base.branch ?? 'HEAD'}
            </b>
            {base.oid && <span title={base.oid}>{shortId(base.oid)}</span>}
          </span>
          {target && (
            <span className="flex min-w-0 items-center gap-2">
              <ArrowRight size={15} />
              <b className="truncate text-foreground" title={target}>
                {target}
              </b>
            </span>
          )}
        </span>
      }
      footer={
        <>
          {running && (
            <span className="mr-auto flex items-center gap-2 text-muted-foreground">
              <LoaderCircle className="animate-spin" size={16} />
              {t('正在执行…', 'Working…')}
            </span>
          )}
          {agent ? (
            <Button onClick={close}>{label}</Button>
          ) : (
            <>
              <Button variant="outline" disabled={running} onClick={close}>
                {t('取消', 'Cancel')}
              </Button>
              <Button
                variant={approval.kind === 'rollback' ? 'destructive' : 'default'}
                disabled={running}
                title={label}
                onClick={submit}
              >
                <Icon />
                <span className="icon-label">{label}</span>
              </Button>
            </>
          )}
        </>
      }
    >
      {approval.kind === 'rollback' ? (
        <div className="review-stack">
          <div className="notice warn">
            {t(
              '将下列路径恢复至当前提交的内容，移除选中的未跟踪文件和暂存改动。只有完成后的提示中可以撤销。',
              'These paths will be restored to HEAD. Selected untracked files and staged changes will be removed. Undo is available in the confirmation toast.',
            )}
          </div>
          <b>
            {approval.data.files.length} {t('个路径', 'paths')}
          </b>
          <ul className="max-h-72 overflow-auto select-text">
            {approval.data.files.map((path) => (
              <li className="flex gap-2 break-all border-b py-2" key={path}>
                <FileIcon path={path} />
                {path}
                {untracked.has(path) && (
                  <span className="ml-auto shrink-0 text-destructive">
                    {t('未跟踪 · 删除', 'Untracked · delete')}
                  </span>
                )}
                {staged.has(path) && (
                  <span className="ml-auto shrink-0 text-amber-600">{t('已暂存', 'Staged')}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : approval.kind === 'agent' ? (
        <div className="review-stack">
          <div className="notice warn">
            <Cloud size={17} />
            <div>
              <b>
                {approval.data.client.name} · {approval.data.client.model}
              </b>{' '}
              · {approval.data.timeout}s<br />
              <span className="break-all select-text">
                {approval.data.destination} · {approval.data.template}
                {approval.data.client.provider !== 'cli' && approval.data.client.apiKeyEnv && (
                  <>
                    {' '}
                    · {t('密钥变量', 'Key variable')} {approval.data.client.apiKeyEnv}
                  </>
                )}
              </span>
              <br />
              {approval.data.client.provider !== 'cli' && (
                <strong>
                  {approval.data.destination.startsWith('http://') &&
                    t('此地址使用未加密的 HTTP。', 'This endpoint uses unencrypted HTTP. ')}
                  {t('点击生成时会将差异发送到此服务。', 'Generating sends the diff to this service.')}
                  <br />
                </strong>
              )}
              {approval.data.client.provider === 'cli' &&
                t('本机客户端可能使用云端服务。', 'This local client may use cloud services. ')}
              {t(
                '此处仅预览，未发送。请留意密钥或敏感信息。',
                'This preview stays local. Check for secrets and sensitive information.',
              )}
            </div>
          </div>
          <pre className="patch-text">{approval.data.text}</pre>
        </div>
      ) : approval.kind === 'fetch' || approval.kind === 'pull' ? (
        <div className="review-stack">
          <div className="notice">
            <Cloud size={16} />
            <span className="select-text break-all">{approval.data.endpoint}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 select-text">
            <GitBranch size={15} />
            <strong className="break-all">
              {approval.data.remote}/{shortRef(approval.data.target)}
            </strong>
            <ArrowRight size={15} />
            <code className="break-all">{pull ? approval.data.base.branch : approval.data.tracking}</code>
          </div>
          <p className="leading-relaxed text-muted-foreground">
            {pull
              ? t(
                  '先抓取，再将当前分支快进到上游版本。存在本地改动或分支已分叉时会停止，保留已抓取的记录。',
                  'Fetch, then fast-forward the current branch. Local edits or diverging branches stop the update. Fetched history is kept.',
                )
              : t(
                  '只更新当前上游分支的跟踪记录。当前分支、工作区和暂存区保持不变。',
                  'Only the upstream tracking reference is updated. Your current branch, working tree and index stay unchanged.',
                )}
          </p>
        </div>
      ) : approval.kind === 'push' ? (
        <div className="review-stack">
          <div className="notice">
            <Cloud size={16} />
            <span className="select-text break-all">{approval.data.endpoint}</span>
          </div>
          {approval.data.through && (
            <p className="text-sm">
              {t('仅推送至所选提交（含）', 'Push up to and including ')}
              <code className="select-text" title={approval.data.through}>
                {shortId(approval.data.through)}
              </code>
            </p>
          )}
          {!approval.data.previous && (
            <p className="notice warn">
              {t(
                '本地没有目标分支的跟踪记录。以下列出完整可达历史，可能包含其他分支已有的提交。确认时若远端已有同名分支，将停止推送。',
                'There is no local tracking ref for this destination. The full reachable history includes any commits shared with other branches. The push stops if the branch already exists on the remote.',
              )}
            </p>
          )}
          {approval.data.setUpstream && (
            <p className="text-xs">
              {t('推送成功后将跟踪 ', 'After a successful push, track ')}
              <code className="break-all">{target}</code>
            </p>
          )}
          <strong>
            {t('全部待推送提交', 'All outgoing commits')} · {approval.data.commits.length}
          </strong>
          {outgoing}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              '将核对远端当前版本，再推送以上提交。不会强制覆盖远端。',
              'The remote tip will be checked first. This push never forces an update.',
            )}
          </p>
        </div>
      ) : (
        <div className="review-stack">
          {approval.data.amend && (
            <p className="notice warn">
              {t(
                '这会改写当前 HEAD 并生成新的提交号。保留原作者和父提交。若原提交已推送，远端将分叉，应用不会强制推送。',
                'This rewrites HEAD, preserving its author and parents. Amending a published commit can cause divergence. RustGit will never force-push.',
              )}
            </p>
          )}
          <p className="notice">
            {t(
              '本次确认只创建本地提交。成功后，将列出全部待推记录并单独确认推送。',
              'This creates local commits. You will review all outgoing commits separately before pushing.',
            )}
          </p>
          {approval.data.batches.some((b) => b.files.some((f) => staged.has(f.path))) && (
            <p className="notice warn">
              {t(
                '标记为「仅暂存」的文件只提交已暂存版本。未暂存改动将保留在工作区。',
                'Files marked “Index only” use the staged version. Their unstaged edits remain in your working tree.',
              )}
            </p>
          )}
          {approval.destination && (
            <section className="planned-push rounded border p-2 select-text">
              <p className="flex items-center gap-2 break-all">
                <Cloud size={15} />
                <b>
                  {approval.destination.remote}/{shortRef(approval.destination.target)}
                </b>{' '}
                <span className="text-muted-foreground">{approval.destination.endpoint}</span>
              </p>
              <p className="mt-1 text-xs font-medium">
                {t('拟提交', 'Planned')} · {approval.data.batches.length}　
                {t('已有待推送提交', 'Already outgoing')} · {approval.destination.commits.length}
              </p>
              {!approval.destination.previous && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(
                    '将尝试新建远端分支，以下包含全部可达历史。',
                    'New remote branch. The list includes all reachable history.',
                  )}
                </p>
              )}
              {outgoing}
            </section>
          )}
          <div className="review-grid">
            <div data-row-viewport className="review-list">
              {approval.data.batches.map((b, i) => (
                <section key={b.id ?? 'single'}>
                  <div className="mb-2 flex items-start gap-2 px-2 pt-2">
                    <span className="batch-number">{i + 1}</span>
                    <strong className="min-w-0 leading-normal break-words whitespace-pre-wrap select-text">
                      {b.message}
                    </strong>
                  </div>
                  <FileRows items={b.files} selected={i === group ? index : -1}>
                    {(f, top, j) => (
                      <button
                        style={{ top }}
                        key={f.path}
                        aria-pressed={f === selected}
                        onClick={() => setIndex([i, j])}
                        title={f.path}
                      >
                        <FileIcon path={f.path} />
                        <span className="truncate text-left" dir="rtl">
                          <bdi>{f.path}</bdi>
                        </span>
                        {staged.has(f.path) && (
                          <span className="shrink-0 text-xs text-primary">
                            {t('仅暂存', 'Index only')}
                          </span>
                        )}
                      </button>
                    )}
                  </FileRows>
                </section>
              ))}
            </div>
            {!selected && (
              <p className="m-auto text-muted-foreground">
                {t(
                  '仅修改提交消息，文件内容保持不变。',
                  'Only the message will change. All file contents are preserved.',
                )}
              </p>
            )}
            {selected && (
              <DiffView
                key={selected.path}
                path={selected.path}
                patch={selected.patch}
                split={s.catalog.settings.defaultSplit}
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
