import { useEffect, useState } from 'react'
import { ContextMenu as Menu } from 'radix-ui'
import { ArrowLeft, ArrowRight, Cherry, ChevronRight, Copy, Diff, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from './api'
import { explain } from './errors'
import { useText } from './localeContext'
import { mac } from './platform'
import { copy } from './ui'
import { shortId, type Commit, type Session } from './workspace'
import type { LogActions, RevisionContext, RevisionDialog } from './revisions'

export function LogMenu({
  s,
  commit,
  actions,
  branch,
  compare,
  go,
}: {
  s: Session
  commit: Commit
  actions: LogActions
  branch: () => void
  compare: () => void
  go: (oid: string) => void
}) {
  const t = useText()
  const { oid, title, parents } = commit
  const { base, blocked, operation, remotes } = s.snapshot
  const [context, setContext] = useState<RevisionContext>()
  useEffect(() => {
    let active = true
    void api.revisionContext(s.workspace.id, oid).then(
      (result) => {
        if (active) setContext(result)
      },
      (error) => {
        if (active) toast.error(explain(t, error))
      },
    )
    return () => {
      active = false
    }
  }, [s.workspace.id, oid, t])
  const head = oid === base.oid
  const locked = actions.readOnly || !!s.pending || !!operation
  const write = !locked && !blocked && !!base.oid
  const onBranch = head || context?.onBranch
  const rewrite = write && onBranch
  const open = (action: RevisionDialog['action']) => () =>
    actions.open({ kind: 'revision', action, oid, title, parent: parents[0] })
  const link = (ids: string[], parent: boolean) => {
    const label = parent ? t('转到父提交', 'Go to parent commit') : t('转到子提交', 'Go to child commit')
    const Arrow = parent ? ArrowRight : ArrowLeft
    if (ids.length <= 1)
      return (
        <Menu.Item disabled={!ids.length} onSelect={() => go(ids[0])}>
          {label}
          <kbd aria-hidden>
            <Arrow size={14} />
          </kbd>
        </Menu.Item>
      )
    return (
      <Menu.Sub>
        <Menu.SubTrigger>
          {label}
          <ChevronRight className="ml-auto" size={14} />
        </Menu.SubTrigger>
        <Menu.Portal>
          <Menu.SubContent className="branch-actions log-relatives" collisionPadding={6}>
            {ids.map((id) => (
              <Menu.Item key={id} title={id} onSelect={() => go(id)}>
                <code>{shortId(id)}</code>
              </Menu.Item>
            ))}
          </Menu.SubContent>
        </Menu.Portal>
      </Menu.Sub>
    )
  }
  return (
    <Menu.Portal>
      <Menu.Content
        className="branch-actions log-menu"
        collisionPadding={6}
        aria-label={t('提交操作', 'Commit actions')}
      >
        <Menu.Item onSelect={() => void copy(oid, t('修订号', 'Revision number'), t)}>
          <Copy size={14} />
          {t('复制修订号', 'Copy revision number')}
          <kbd aria-hidden>{mac ? '⌥⇧⌘C' : 'Ctrl+Shift+Alt+C'}</kbd>
        </Menu.Item>
        <Menu.Item onSelect={open('patch')}>
          <Diff size={14} />
          {t('创建补丁…', 'Create patch…')}
        </Menu.Item>
        <Menu.Item disabled={!write || head} onSelect={open('cherryPick')}>
          <Cherry size={15} />
          {t('优选', 'Cherry-pick')}
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item disabled={locked || (!base.branch && head)} onSelect={open('checkout')}>
          {t('签出修订', 'Checkout revision')}
        </Menu.Item>
        <Menu.Item onSelect={open('browse')}>
          {t('在修订版中显示仓库', 'Show repository at revision')}
        </Menu.Item>
        <Menu.Item onSelect={compare}>{t('与本地比较', 'Compare with local')}</Menu.Item>
        <Menu.Separator />
        <Menu.Item disabled={!write || head} onSelect={open('reset')}>
          <Undo2 size={15} />
          {t('将当前分支重置到此处…', 'Reset current branch to here…')}
        </Menu.Item>
        <Menu.Item disabled={!write} onSelect={open('revert')}>
          {t('还原提交', 'Revert commit')}
        </Menu.Item>
        <Menu.Item disabled={!write || !head || !parents.length} onSelect={open('undo')}>
          {t('撤消提交…', 'Undo commit…')}
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item disabled={!rewrite} onSelect={open('reword')}>
          {t('编辑提交消息…', 'Edit commit message…')}
          <kbd aria-hidden>F2</kbd>
        </Menu.Item>
        <Menu.Item disabled={!rewrite || parents.length !== 1} onSelect={open('fixup')}>
          Fixup…
        </Menu.Item>
        <Menu.Item disabled={!rewrite || parents.length !== 1} onSelect={open('squash')}>
          {t('压缩到…', 'Squash into…')}
        </Menu.Item>
        <Menu.Item disabled={!rewrite || parents.length !== 1} onSelect={open('drop')}>
          {t('删除提交', 'Drop commit')}
        </Menu.Item>
        <Menu.Item disabled={!rewrite} onSelect={open('rebase')}>
          {t('从这里进行交互式变基…', 'Interactively rebase from here…')}
        </Menu.Item>
        <Menu.Item disabled={!write || !onBranch || !remotes.length} onSelect={() => actions.push(oid)}>
          {t('推送此前所有提交…', 'Push up to here…')}
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item disabled={locked} onSelect={branch}>
          {t('新建分支…', 'New branch…')}
          <kbd aria-hidden>{mac ? '⌥⌘N' : 'Ctrl+Alt+N'}</kbd>
        </Menu.Item>
        <Menu.Item disabled={locked} onSelect={open('tag')}>
          {t('新建标记…', 'New tag…')}
        </Menu.Item>
        <Menu.Separator />
        {link(context?.children ?? [], false)}
        {link(parents, true)}
      </Menu.Content>
    </Menu.Portal>
  )
}
