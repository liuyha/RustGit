import { version } from '../package.json' with { type: 'json' }
import { applyPanelSettings, type Panels, type Drawer } from './panelSettings'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Button } from '@/components/ui/button'
import { explain } from './errors'
import { copy } from './ui'
import { mac, modifier } from './platform'
import { BranchDialog, ProjectEntryDialog, RepositoryDialog } from './Dialogs'
import { lazy, Suspense } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { InputPreview } from './InputPreview'
import { languageName, previewInput } from './aiSettings'
import { previewRepo } from './preview'
import { ChangeListDialog, ChangeConfirm, PathHistory } from './ChangeDialogs'
import { ReviewDialog } from './ReviewDialog'
import { RecoveryDialogs } from './RecoveryDialogs'
import { BatchDialog } from './BatchDialog'
import { Confirm, Modal } from './Modal'
import type { Workbench } from './useDesktop'
import './integration.css'

const CompareDialog = lazy(() => import('./CompareDialog').then((m) => ({ default: m.CompareDialog })))
const FileCompareDialog = lazy(() =>
  import('./FileCompareDialog').then((m) => ({ default: m.FileCompareDialog })),
)
const MergeDialog = lazy(() => import('./MergeDialog').then((m) => ({ default: m.MergeDialog })))
const MergeReviewDialog = lazy(() =>
  import('./MergeDialog').then((m) => ({ default: m.MergeReviewDialog })),
)
const ConflictDialog = lazy(() => import('./ConflictDialog').then((m) => ({ default: m.ConflictDialog })))

const SettingsDialog = lazy(() =>
  import('./SettingsDialog').then(({ SettingsDialog }) => ({ default: SettingsDialog })),
)

export function AppDialogs({
  app: a,
  panels,
  width,
  setDrawer,
}: {
  app: Workbench
  panels: Panels
  width: number
  setDrawer: (drawer: Drawer) => void
}) {
  const { session: s, t, modal: m, close, busy, boot } = a
  if (!m) return null
  const error = a.formError ? explain(t, a.formError) : ''
  switch (m.kind) {
    case 'changeList':
      return <ChangeListDialog app={a} dialog={m} />
    case 'changeConfirm':
      return <ChangeConfirm app={a} dialog={m} />
    case 'pathHistory':
      return <PathHistory app={a} dialog={m} />
    case 'createEntry':
    case 'renameEntry':
    case 'trashEntry':
      return (
        <ProjectEntryDialog
          edit={m}
          close={close}
          busy={busy}
          error={error}
          submit={a.editProjectEntry}
        />
      )
    case 'compareFiles':
      return (
        s && (
          <Suspense>
            <FileCompareDialog s={s} dialog={m} close={close} />
          </Suspense>
        )
      )
    case 'compare':
      return (
        s && (
          <Suspense>
            <CompareDialog app={a} s={s} dialog={m} />
          </Suspense>
        )
      )
    case 'merge':
      return (
        s && (
          <Suspense>
            <MergeDialog app={a} s={s} dialog={m} />
          </Suspense>
        )
      )
    case 'mergeReview':
      return (
        s && (
          <Suspense>
            <MergeReviewDialog app={a} s={s} approval={m.approval} />
          </Suspense>
        )
      )
    case 'conflicts':
      return (
        s && (
          <Suspense>
            <ConflictDialog key={m.path} app={a} s={s} dialog={m} />
          </Suspense>
        )
      )
    case 'storage':
    case 'changes':
      return <RecoveryDialogs app={a} />
    case 'open':
    case 'new':
    case 'clone':
    case 'locate':
      return (
        <RepositoryDialog
          settings={a.settings}
          mode={m.kind}
          close={close}
          busy={busy}
          submit={a.repository}
          error={error}
        />
      )
    case 'relocate': {
      const existing = !!m.location.existingId
      return (
        <Modal
          title={t('确认工作空间位置', 'Confirm workspace location')}
          close={close}
          locked={busy}
          footer={
            <>
              <Button variant="outline" disabled={busy} onClick={close}>
                {t('取消', 'Cancel')}
              </Button>
              <Button disabled={busy} onClick={() => a.relocate(m.location)}>
                {existing
                  ? t('打开已有记录', 'Open existing workspace')
                  : t('确认新路径', 'Confirm location')}
              </Button>
            </>
          }
        >
          <dl className="grid gap-2 select-text">
            <dt className="text-muted-foreground">{t('原路径', 'Original location')}</dt>
            <dd className="mb-2 break-all">{m.location.oldRoot}</dd>
            <dt className="text-muted-foreground">{t('目标路径', 'New location')}</dt>
            <dd className="break-all">{m.location.newRoot}</dd>
          </dl>
          <p className="notice mt-4">
            {existing
              ? t(
                  '目标已有独立的工作空间。两边的草稿和记录都会保留。',
                  'The destination has its own workspace. Both drafts and records will be kept.',
                )
              : t(
                  '已核对工作树和 Git 目录。确认后沿用原草稿和布局，磁盘文件不会移动。',
                  'Worktree and Git directory verified. Your draft and layout will be kept. Files stay in place.',
                )}
          </p>
          {error && (
            <p role="alert" className="mt-3 text-destructive">
              {error}
            </p>
          )}
        </Modal>
      )
    }
    case 'branch':
      return (
        s && (
          <BranchDialog
            s={s}
            close={close}
            busy={busy}
            branch={m.name}
            preset={m.preset}
            remote={m.remote}
            oid={m.oid}
            submit={a.switchBranch}
            error={error}
          />
        )
      )
    case 'replace':
      return (
        <Confirm
          title={t('此路径已换成另一个仓库', 'A different repository is at this path')}
          close={close}
          action={t('作为新仓库打开', 'Open as a new repository')}
          submit={() => a.replace(m.replacement)}
        >
          <p className="mb-3 break-all select-text">{m.replacement.root}</p>
          <p className="leading-relaxed">
            {t(
              '确认后解除原工作空间与此路径的关联。原草稿、布局和操作记录都会保留，可通过「重新定位」找回。新仓库使用独立的工作空间。',
              'Detach the old workspace from this path. Its drafts, layout and operation records stay available via Locate workspace. The new repository will use a separate workspace.',
            )}
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </Confirm>
      )
    case 'abandon':
      return (
        <Confirm
          danger
          title={t('放弃核对并移除记录？', 'Abandon verification and remove this workspace?')}
          close={close}
          action={t('放弃核对并移除记录', 'Abandon verification and remove')}
          submit={() => a.remove(m.workspace, m.operation)}
        >
          <p className="mb-3 break-all select-text">{m.workspace.root}</p>
          <p className="leading-relaxed">
            {t(
              '有一项提交或推送尚未核实结果。仅当原仓库永久丢失时继续。此操作无法撤销，会删除草稿和待核对记录。磁盘上的文件和远端保持不变。',
              'A commit or push is still unverified. Continue only if the original repository was permanently lost. This permanently deletes drafts and the pending record. Files and remotes are preserved.',
            )}
          </p>
          <p className="mt-3 text-xs text-muted-foreground select-text">{m.operation}</p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </Confirm>
      )
    case 'remove':
      return (
        <Confirm
          danger
          title={t('移除工作空间记录', 'Remove workspace record')}
          close={close}
          action={t('移除记录', 'Remove record')}
          submit={() => a.remove(m.workspace)}
        >
          <p className="mb-3 break-all select-text">{m.workspace.root}</p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <p className="leading-relaxed">
            {t(
              '将删除此工作空间的设置、草稿和操作记录。磁盘上的仓库及文件保持不变。',
              'Settings, drafts and operation records for this workspace will be deleted. The repository and files on disk will be preserved.',
            )}
          </p>
        </Confirm>
      )
    case 'settings':
      return (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
        >
          <Suspense fallback={null}>
            <SettingsDialog
              repo={previewRepo(s)}
              initialPage={m.page}
              defaultDirectory={boot.defaultDirectory}
              agents={boot.agents}
              value={{ ...a.settings, ...panels }}
              onLanguage={a.changeLanguage}
              error={error}
              width={width}
              onApply={async (draft, reset, finish) => {
                const { next, edits, drawer } = applyPanelSettings(
                  a.settings,
                  panels,
                  draft,
                  width,
                  reset,
                )
                const ok = await a.apply(next, reset, finish, edits)
                if (ok && s && width < 600) setDrawer(drawer)
                return ok
              }}
              onClose={close}
              syncing={busy || !!s?.pending}
              onPreviewTheme={a.setPreviewTheme}
              onResetData={a.resetRecords}
            />
          </Suspense>
        </Dialog>
      )
    case 'input': {
      if (!s) return null
      const repo = previewRepo(s)
      const data = previewInput(a.settings, repo, s.workspace.id, repo.commitMode, t.locale)
      return (
        <Modal
          title={t('预览本次输入', 'Preview current input')}
          close={close}
          description={
            data.client.name +
            ' · ' +
            data.client.model +
            ' · ' +
            languageName(data.profile.language, t.locale)
          }
          footer={
            <>
              <Button variant="outline" onClick={close}>
                {t('关闭', 'Close')}
              </Button>
              <Button disabled={busy || !repo.checked.length} onClick={() => a.review('agent')}>
                {t('核对实际差异…', 'Review actual diff…')}
              </Button>
            </>
          }
        >
          <p className="notice mb-3">
            {t(
              '此处仅预览模板和文件统计。可查看完整差异，预览不会调用智能体。',
              'Preview the template and file statistics or inspect the full diff. Neither preview contacts the agent.',
            )}
          </p>
          <InputPreview input={data} repo={repo} />
        </Modal>
      )
    }
    case 'review':
      return (
        s && (
          <ReviewDialog
            approval={m.approval}
            afterPush={m.afterPush}
            s={s}
            close={close}
            running={busy}
            submit={a.submit}
          />
        )
      )
    case 'batches':
      return (
        s?.saved.commit.plan && (
          <BatchDialog
            session={s}
            workbench={a}
            proposal={m.proposal}
            partialError={m.partialError}
            prep={s.saved.commit}
            update={a.commit}
            close={close}
            submit={(push) => a.review('commit', push)}
            canCommit={!s.snapshot.blocked && !s.pending && !boot.storageError && !busy}
            upstream={!!s.snapshot.remotes.length}
          />
        )
      )
    case 'decision': {
      if (!s?.pending) return null
      const { basis } = s.pending
      return (
        <Modal
          title={t('上次操作结果待核对', 'Verify the previous operation')}
          close={close}
          locked={busy}
          footer={
            <>
              <Button disabled={busy} variant="outline" onClick={close}>
                {t('稍后核对', 'Check later')}
              </Button>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() =>
                  a.show({ kind: 'resolveResult', decision: { ...m.result, applied: false } })
                }
              >
                {t('标记未生效…', 'Mark not applied…')}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  a.show({ kind: 'resolveResult', decision: { ...m.result, applied: true } })
                }
              >
                {t('标记已完成…', 'Mark completed…')}
              </Button>
            </>
          }
        >
          <p className="notice warn">
            {t(
              '当前版本与操作前后版本均不一致。请核对历史和提交号。无法确定时保留待核对状态。',
              'The current revision matches neither the original nor the expected result. Check the history and commit IDs. Leave this pending if uncertain.',
            )}
          </p>
          <dl className="mt-3 grid gap-1 break-all text-xs select-text">
            <dt className="mt-2 text-muted-foreground">
              {basis.kind === 'push' ? basis.remote + ' / ' + basis.target : basis.base.branch}
            </dt>
            <dt className="mt-2 text-muted-foreground">{t('操作前', 'Before')}</dt>
            <dd>{(basis.kind === 'push' ? basis.previous : basis.base.oid) || '—'}</dd>
            <dt className="mt-2 text-muted-foreground">{t('预期结果', 'Expected')}</dt>
            <dd>{basis.kind === 'push' ? basis.base.oid : basis.expected}</dd>
            <dt className="mt-2 text-muted-foreground">{t('当前版本', 'Current revision')}</dt>
            <dd>{m.result.observed || '—'}</dd>
          </dl>
        </Modal>
      )
    }
    case 'resolveResult':
      return (
        <Confirm
          danger
          title={
            m.decision.applied
              ? t('将操作标记为已完成？', 'Mark the operation completed?')
              : t('将操作标记为未生效？', 'Mark the operation as not applied?')
          }
          close={close}
          action={t('确认结果', 'Confirm result')}
          submit={() => a.reconcile(m.decision)}
        >
          <p className="leading-relaxed">
            {t(
              '将重新核对版本并更新操作记录，不会再次提交或推送。',
              'Recheck the revision and update the operation record without repeating the commit or push.',
            )}
          </p>
          {s?.pending?.basis.kind === 'commit' && m.decision.applied && (
            <p className="notice warn mt-3">
              {t(
                '会按提交成功处理相应草稿或批次。',
                'The corresponding draft or batch will be treated as committed.',
              )}
            </p>
          )}
          {s?.pending?.basis.kind === 'push' && (
            <p className="notice mt-3">
              {t('会重新连接远端核对目标分支。', 'This reconnects to the remote to verify the branch.')}
            </p>
          )}
          {error && (
            <p className="text-destructive" role="alert">
              {error}
            </p>
          )}
        </Confirm>
      )
    case 'reconcile': {
      const basis = s?.pending?.basis
      if (!basis) return null
      return (
        <Confirm
          title={t('核对上次操作', 'Check previous operation')}
          close={close}
          action={t('开始核对', 'Check now')}
          submit={() => a.reconcile()}
        >
          {error && (
            <p role="alert" className="mb-2 text-destructive">
              {error}
            </p>
          )}
          {basis.kind === 'push' ? (
            <>
              <b>
                {basis.remote} / {basis.target}
              </b>
              <p className="mt-2">
                {t(
                  '将连接远端查询目标分支，不会再次推送。',
                  'Connect to the remote and check the target without pushing again.',
                )}
              </p>
            </>
          ) : (
            <>
              <p>
                {t(
                  '将核对本地分支和以下提交号，不会再次提交。',
                  'Check the local branch and this commit ID without committing again.',
                )}
              </p>
              <code className="select-text">{basis.expected}</code>
            </>
          )}
        </Confirm>
      )
    }
    case 'reload':
    case 'exit': {
      const reload = m.kind === 'reload'
      const prep = s?.saved.commit
      const text = [
        prep?.draft,
        prep?.amendDraft,
        ...(prep?.plan?.batches ?? []).map((b) => b.message + '\n' + b.paths.join('\n')),
      ]
        .filter(Boolean)
        .join('\n\n')
      return (
        <Modal
          title={t('草稿尚未保存', 'Unsaved draft')}
          close={close}
          description={explain(t, a.saveError)}
          footer={
            <>
              <Button variant="outline" onClick={() => copy(text, t('草稿', 'Draft'), t)}>
                {t('复制草稿', 'Copy draft')}
              </Button>
              <Button
                variant="outline"
                onClick={() => (reload ? a.refresh(true) : void getCurrentWindow().destroy())}
              >
                {reload ? t('放弃本地修改并重载', 'Discard and reload') : t('仍然退出', 'Exit anyway')}
              </Button>
              <Button
                onClick={() =>
                  void a
                    .flush()
                    .then(() => {
                      if (reload) close()
                      else void getCurrentWindow().destroy()
                    })
                    .catch(() => {})
                }
              >
                {t('重试', 'Retry')}
              </Button>
            </>
          }
        >
          <pre className="patch-text">{text}</pre>
        </Modal>
      )
    }
    case 'help':
      if (m.page === 'about')
        return (
          <Modal title="RustGit" description={version + ' · Tauri 2 + Rust'} close={close}>
            <p className="leading-relaxed">
              {t(
                '在本机查看 Git 历史和项目文件，按文件或代码块准备提交，并在推送前核对范围。',
                'Inspect local Git history and files, prepare changes by file or hunk, and review the full outgoing range before pushing.',
              )}
            </p>
            <p className="notice mt-3">
              {t(
                '工作空间设置与草稿保存在用户主目录的 .rust-git 中。草稿为明文。调用智能体前请核对将要发送的内容。',
                'Workspace settings and plain-text drafts live in .rust-git under your home directory. Review the content before calling an agent.',
              )}
            </p>
          </Modal>
        )
      if (m.page === 'guide')
        return (
          <Modal
            title={t('快速上手', 'Quick start')}
            close={close}
            description={t('从本地仓库到第一次推送', 'From opening a repository to the first push')}
          >
            <ol className="grid gap-4">
              {[
                [
                  t('打开仓库', 'Open a repository'),
                  t(
                    `按 ${modifier}O 选择 Git 工作树或其中的文件夹。新建或克隆可在「文件」菜单中找到。`,
                    `Press ${modifier}O to open a worktree or a folder inside it. The File menu also offers Create and Clone.`,
                  ),
                ],
                [
                  t('核对分支和内容', 'Check branch and scope'),
                  t(
                    '在顶部菜单点击分支，选择“检出…”并确认切换。左栏单击分支筛选日志，双击切换。点击文件名查看差异，勾选本次提交的文件。',
                    'In the branch menu, click a branch, choose “Check out…” and confirm. In the sidebar, click to filter the log or double-click to switch. Click a file to inspect changes and check it to include it in the commit.',
                  ),
                ],
                [
                  t('比较与合并', 'Compare and merge'),
                  t(
                    '右键来源分支，比较提交和文件，预览后确认合并。双击冲突文件，先应用不冲突的更改，再用箭头接受、叉号忽略，或直接编辑中栏。“保存并关闭”只在当前窗口保留进度，“应用更改”才会写入并暂存。',
                    'Right-click the source branch to compare, preview and merge. Double-click a conflict. Apply non-conflicting changes, then use arrows to accept, crosses to ignore, or edit the result. Save and Close keeps progress in this window. Apply Changes writes and stages the file.',
                  ),
                ],
                [
                  t('准备说明', 'Prepare the message'),
                  t(
                    '手写说明，或点击生成，直接将勾选的差异交给智能体。智能分批先生成计划，再一键生成各批说明。',
                    'Write a message or generate it from the selected changes. In Smart Batches, create the plan first, then generate the group messages together.',
                  ),
                ],
                [
                  t('分开确认提交与推送', 'Confirm commit and push separately'),
                  t(
                    `按 ${modifier}Enter 核对本地提交。推送前检查远端、目标分支和全部待推记录。`,
                    `Press ${modifier}Enter to review the local commit. Before pushing, check the remote, target branch and every outgoing commit.`,
                  ),
                ],
              ].map(([title, detail], i) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="batch-number">{i + 1}</span>
                  <div>
                    <b>{title}</b>
                    <p className="mt-1 leading-relaxed text-muted-foreground">{detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Modal>
        )
      return (
        <Modal title={t('键盘快捷键', 'Keyboard shortcuts')} description="RustGit" close={close}>
          <div className="shortcut-list">
            {[
              [modifier + 'O', t('打开仓库', 'Open repository')],
              [modifier + ',', t('设置', 'Settings')],
              ...(mac ? [] : [['F10', t('主菜单', 'Main menu')]]),
              ['F5', t('刷新仓库', 'Refresh repository')],
              [t('连按两次 Shift', 'Double Shift'), t('随处搜索', 'Search Everywhere')],
              [modifier + 'F', t('查找日志、源码或差异', 'Search log, source or diff')],
              [modifier + 'D', t('比较选中分支、提交或文件', 'Compare selected branch, commit or file')],
              [
                modifier + t('单击', 'Click'),
                t('在日志中比较两条提交', 'Compare two commits in the log'),
              ],
              ['F7 / Shift+F7', t('下一处或上一处差异、冲突', 'Next or previous difference or conflict')],
              [mac ? '⌥← / ⌥→' : 'Alt+← / Alt+→', t('比较窗口切换文件', 'Switch files in comparison')],
              [modifier + 'K', t('聚焦提交面板', 'Focus commit panel')],
              [
                modifier + 'Enter',
                t('核对提交，或在合并编辑器中应用更改', 'Review commit or apply merge edits'),
              ],
              [mac ? '⇧⌘Enter' : 'Ctrl+Shift+Enter', t('预览提交并推送', 'Review commit and push')],
              [mac ? '⌥F12' : 'Alt+F12 / Ctrl+`', t('开关终端', 'Toggle terminal')],
              ['↑ ↓ / Enter', t('移动选中项或展开详情', 'Select or show details')],
              [modifier + 'C', t('在日志复制提交号', 'Copy selected commit hash')],
              ['Enter / Shift+Enter', t('查找下一个或上一个', 'Next or previous search match')],
              ['Tab / Ctrl+L', t('终端补全或清屏', 'Complete or clear terminal')],
            ].map(([key, text]) => (
              <div key={key}>
                <span>{text}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </Modal>
      )
  }
}
