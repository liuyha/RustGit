import type { api } from './api'
import type { TrayCommit } from './trayMenu'
import type { useGeneration } from './useGeneration'
import { signPreparation, type PushReview, type Session } from './workspace.ts'

// A click covers the displayed range plus exactly one new child of the displayed HEAD.
function matchesPreview(expected: PushReview, actual: PushReview, created?: string) {
  const { base, commits } = actual
  if (created) {
    const first = commits[0]
    if (
      base.oid !== created ||
      first?.oid !== created ||
      first.parents.length !== (expected.base.oid ? 1 : 0) ||
      (first.parents[0] ?? null) !== expected.base.oid
    )
      return false
  } else if (base.oid !== expected.base.oid) return false
  const offset = created ? 1 : 0
  return (
    base.branch === expected.base.branch &&
    actual.remote === expected.remote &&
    actual.target === expected.target &&
    actual.endpoint === expected.endpoint &&
    actual.previous === expected.previous &&
    actual.tracking === expected.tracking &&
    actual.setUpstream === expected.setUpstream &&
    commits.length === expected.commits.length + offset &&
    expected.commits.every(({ oid }, index) => commits[index + offset].oid === oid)
  )
}

export async function runTrayCommit(
  git: Pick<typeof api, 'save' | 'review' | 'confirm' | 'discard' | 'session' | 'metadata'>,
  generate: ReturnType<typeof useGeneration>['runGeneration'],
  session: Session,
  request: TrayCommit,
  english: boolean,
  signoff: boolean,
  note: (message: [string, string]) => void,
) {
  const { id } = session.workspace
  const { mode } = request
  const push = mode === 'batch' ? undefined : request.push
  let { revision, commit } = session.saved
  let created: string | undefined
  if (session.pending) throw 'operation_pending'
  if (mode !== 'push') {
    const planOnly = mode === 'batch' && request.planOnly
    if (!planOnly && session.snapshot.blocked) throw session.snapshot.blocked
    if (!commit.selection.length) throw 'no_selection'
    if (mode === 'batch' && Object.keys(commit.hunks).length) throw 'whole_only'
    commit = { ...commit, lastMode: mode }
    // Keep edits local to the selected worktree, even if another one is on screen.
    const save = async () => {
      revision = await git.save(id, { ...session.saved, revision, commit })
      return revision
    }
    const run = (plan?: NonNullable<typeof commit.plan>) =>
      generate(id, save, english, { tray: true, plan }, (next) => {
        commit.plan = next
      })
    const result = await run()
    if (mode === 'batch') {
      if (!('grouping' in result)) throw 'agent_plan'
      commit.plan = result.grouping
      if (planOnly) {
        await save()
        return result
      }
      try {
        const messages = await run(result.grouping)
        if (!('plan' in messages)) throw 'agent_plan'
        commit.plan = messages.plan
        if (messages.partialError) throw messages.partialError
      } finally {
        // Cancellation can arrive after one or more batches have been filled.
        await save()
      }
    } else if ('draft' in result) {
      commit.draft = result.draft
      await save()
    } else throw 'agent_plan'
    if (signoff) {
      const trailer = await git.metadata(id, session.snapshot.base, 'signoff')
      commit = { ...commit, ...signPreparation(commit, trailer, false) }
      await save()
    }
    const approval = await git.review(id, revision, push ? 'commit_push' : 'commit', { tray: true })
    if (approval.kind !== 'commit') throw 'expired'
    if (push && (!approval.destination || !matchesPreview(push, approval.destination))) {
      await git.discard(approval.token)
      throw 'remote_changed'
    }
    await git.confirm(id, approval.token)
    const count = approval.data.batches.length
    note([`已创建 ${count} 条本地提交`, `Local commits created · ${count}`])
    if (!push) return
    const next = await git.session(id, undefined, false)
    revision = next.saved.revision
    if (!next.snapshot.base.oid) throw 'selection_changed'
    created = next.snapshot.base.oid
  }
  if (push) {
    const approval = await git.review(id, revision, 'push', { tray: true })
    if (approval.kind !== 'push' || !matchesPreview(push, approval.data, created)) {
      await git.discard(approval.token)
      throw 'remote_changed'
    }
    await git.confirm(id, approval.token)
    note(['推送成功', 'Pushed successfully'])
  }
}
