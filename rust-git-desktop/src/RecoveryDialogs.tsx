import { getCurrentWindow } from '@tauri-apps/api/window'
import { Button } from '@/components/ui/button'
import { explain } from './errors'
import { Modal } from './Modal'
import { copy } from './ui'
import type { Workbench } from './useDesktop'
import type { Base } from './workspace'

export function RecoveryDialogs({ app: a }: { app: Workbench }) {
  const { t, close, busy, modal, session: s } = a
  if (modal?.kind === 'storage') {
    const { drafts, exiting } = modal
    const text = drafts
      .map(([root, prep]) =>
        [
          root,
          prep.draft,
          prep.amendDraft,
          ...(prep.plan?.batches ?? []).map((b) => b.message + '\n' + b.paths.join('\n')),
        ]
          .filter(Boolean)
          .join('\n\n'),
      )
      .join('\n\n-----------\n\n')
    return (
      <Modal
        title={
          exiting
            ? t('临时草稿尚未保存', 'Temporary drafts are not saved')
            : t('重新连接工作空间存储', 'Reconnect workspace storage')
        }
        description={explain(t, a.boot.storageError)}
        close={close}
        locked={busy}
        footer={
          <>
            {text && (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => copy(text, t('全部草稿', 'All drafts'), t)}
              >
                {t('复制全部草稿', 'Copy all drafts')}
              </Button>
            )}
            <Button disabled={busy} variant="outline" onClick={close}>
              {t('取消', 'Cancel')}
            </Button>
            {exiting ? (
              <Button variant="destructive" onClick={() => void getCurrentWindow().destroy()}>
                {t('仍然退出', 'Exit anyway')}
              </Button>
            ) : (
              <Button disabled={busy} onClick={a.retryStorage}>
                {t('重新连接', 'Reconnect')}
              </Button>
            )}
          </>
        }
      >
        <p className="leading-relaxed">
          {exiting
            ? t(
                '退出会清除本次的临时工作空间和草稿。退出前可先复制文字。',
                'Closing will clear this temporary session and its drafts. Copy the text first if needed.',
              )
            : t(
                '恢复数据库访问权限后重试。连接成功后将加载原有记录并关闭临时会话，不会合并临时修改。连接失败时保留当前会话。',
                'Restore access to the database and retry. Success loads the original records and discards temporary edits. On failure, this session stays open.',
              )}
        </p>
        {text && (
          <>
            <p className="notice warn my-3">
              {t(
                '有 ' + drafts.length + ' 个仓库的临时草稿，请先复制。',
                'Copy temporary drafts from ' + drafts.length + ' workspaces first.',
              )}
            </p>
            <textarea
              className="modal-input h-40 resize-y"
              aria-label={t('临时草稿', 'Temporary drafts')}
              value={text}
              readOnly
            />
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
  if (!s || modal?.kind !== 'changes') return null
  const { changed, previous, stalePlan } = s.recovery
  const changes = new Map(s.snapshot.changes.map((c) => [c.path, c]))
  const ref = (base: Base) => (base.branch ?? 'HEAD') + ' · ' + (base.oid ?? t('尚无提交', 'Unborn'))
  return (
    <Modal
      title={t('恢复勾选时的变化', 'Selection changes during recovery')}
      close={close}
      description={t(
        '只保留与原内容和暂存状态一致的勾选。请在提交面板中重新选择需要的文件。',
        'Only matching file and index states are selected. Recheck files in the commit panel.',
      )}
      footer={<Button onClick={close}>{t('知道了', 'Got it')}</Button>}
    >
      {previous && (
        <dl className="mb-3 grid gap-1 text-xs select-text">
          <dt className="text-muted-foreground">{t('原分支和版本', 'Previous branch and revision')}</dt>
          <dd className="break-all">{ref(previous)}</dd>
          <dt className="mt-1 text-muted-foreground">
            {t('当前分支和版本', 'Current branch and revision')}
          </dt>
          <dd className="break-all">{ref(s.snapshot.base)}</dd>
        </dl>
      )}
      {stalePlan && (
        <p className="notice warn mb-3">
          {t(
            '旧计划保留供查看，重新分析前不能提交。',
            'You can inspect the old plan. Reanalyze it before committing.',
          )}
        </p>
      )}
      {changed.length > 0 && (
        <ul className="divide-y select-text">
          {changed.map((path) => {
            const c = changes.get(path)
            const reason = previous
              ? t('分支或 HEAD 已变化', 'Branch or HEAD changed')
              : !c
                ? t('已不在变更列表中', 'No longer in the change list')
                : c.reason
                  ? explain(t, c.reason)
                  : !c.fingerprint
                    ? t('无法确认文件内容', 'Could not verify content')
                    : t('内容、模式或暂存状态已变化', 'Content, mode or index state changed')
            return (
              <li key={path} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="break-all">{path}</span>
                <span className="text-xs text-muted-foreground">{reason}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
