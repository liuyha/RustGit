import assert from 'node:assert/strict'
import test from 'node:test'
import { runTrayCommit } from '../src/trayCommit.ts'

const preview = {
  base: { branch: 'main', oid: 'old' },
  remote: 'origin',
  target: 'refs/heads/release',
  endpoint: '/tmp/local.git',
  tracking: 'refs/remotes/origin/release',
  previous: 'upstream',
  setUpstream: false,
  commits: [{ oid: 'old', parents: ['upstream'] }],
}
const pushed = {
  ...preview,
  base: { ...preview.base, oid: 'new' },
  commits: [{ oid: 'new', parents: ['old'] }, ...preview.commits],
}

function fixture({ destination = preview, outgoing = pushed, error } = {}) {
  const session = {
    workspace: { id: 'B' },
    saved: { revision: 5, commit: { draft: 'original', selection: [{ path: 'b' }], hunks: {} } },
    snapshot: { base: destination.base },
  }
  let revision = session.saved.revision
  const logs = [],
    saves = [],
    confirmed = [],
    discarded = []
  const git = {
    async save(id, saved) {
      assert.equal(id, 'B')
      assert.equal(saved.revision, revision)
      saves.push(structuredClone(saved.commit))
      return ++revision
    },
    async review(id, rev, kind, options) {
      assert.equal(id, 'B')
      assert.equal(rev, revision)
      assert.equal(options.tray, true)
      if (kind === 'push') return { kind, token: kind, data: outgoing }
      assert.equal(kind, destination ? 'commit_push' : 'commit')
      return { kind: 'commit', token: kind, data: { batches: [{}] }, destination }
    },
    async confirm(id, token) {
      assert.equal(id, 'B')
      confirmed.push(token)
      if (token === 'push' && error) throw error
      revision++
    },
    async discard(token) {
      discarded.push(token)
    },
    async session(id, path, activate) {
      assert.deepEqual([id, path, activate], ['B', undefined, false])
      return { saved: { revision }, snapshot: { base: pushed.base } }
    },
    async metadata(_id, _base, kind) {
      assert.equal(kind, 'signoff')
      return 'Signed-off-by: Tester <dev@example.invalid>'
    },
  }
  const generate = async (id, flush, english, options) => {
    assert.equal(id, 'B')
    assert.equal(english, true)
    assert.equal(options.tray, true)
    await flush()
    return { draft: 'new message' }
  }
  return {
    session,
    saves,
    confirmed,
    discarded,
    logs,
    run: (request, generator = generate, signoff = false) =>
      runTrayCommit(git, generator, session, request, true, signoff, (message) => logs.push(message)),
  }
}

test('托盘按选定仓库的聚合模式生成、签署、提交，再用更新的版本号推送预览范围', async () => {
  const f = fixture()
  await f.run({ mode: 'aggregate', push: preview }, undefined, true)
  assert.equal(f.saves[0].lastMode, 'aggregate')
  assert.match(f.saves.at(-1).draft, /^new message\n\nSigned-off-by: Tester/)
  assert.equal(f.session.saved.commit.draft, 'original')
  assert.deepEqual(f.confirmed, ['commit_push', 'push'])
  assert.equal(f.logs.at(-1)[0], '推送成功')
})

test('首次提交可以推送到预览中尚无历史的分支', async () => {
  const destination = {
    ...preview,
    base: { branch: 'main', oid: null },
    previous: '',
    setUpstream: true,
    commits: [],
  }
  const outgoing = { ...destination, base: pushed.base, commits: [{ oid: 'new', parents: [] }] }
  const f = fixture({ destination, outgoing })
  await f.run({ mode: 'normal', push: destination })
  assert.deepEqual(f.confirmed, ['commit_push', 'push'])
})

test('提交前推送地址发生变化时丢弃过期授权，保留生成的草稿', async () => {
  const f = fixture({ destination: { ...preview, endpoint: '/elsewhere.git' } })
  await assert.rejects(f.run({ mode: 'normal', push: preview }), (e) => e === 'remote_changed')
  assert.deepEqual(f.confirmed, [])
  assert.deepEqual(f.discarded, ['commit_push'])
  assert.equal(f.saves.at(-1).draft, 'new message')
})

test('本地提交后推送目标、父提交或范围变化时保留本地提交并停止推送', async () => {
  for (const changed of [
    { target: 'refs/heads/other' },
    { remote: 'second' },
    { previous: 'other' },
    { commits: [...pushed.commits, { oid: 'unexpected' }] },
    { commits: [{ oid: 'new', parents: ['unexpected'] }, ...preview.commits] },
    { commits: [pushed.commits[0], { oid: 'other' }] },
  ]) {
    const f = fixture({ outgoing: { ...pushed, ...changed } })
    await assert.rejects(f.run({ mode: 'normal', push: preview }), (e) => e === 'remote_changed')
    assert.deepEqual(f.confirmed, ['commit_push'])
    assert.deepEqual(f.discarded, ['push'])
  }
})

test('推送失败后可仅推送已有提交，不生成说明或创建重复提交', async () => {
  const f = fixture({ error: 'network' })
  await assert.rejects(f.run({ mode: 'normal', push: preview }), (e) => e === 'network')
  assert.deepEqual(f.confirmed, ['commit_push', 'push'])
  const retry = fixture({ outgoing: pushed })
  retry.session.saved.commit.selection = []
  await retry.run({ mode: 'push', push: pushed }, assert.fail)
  assert.deepEqual(retry.saves, [])
  assert.deepEqual(retry.confirmed, ['push'])
})

test('分批生成中止时保存已完成的批次，不提交也不推送', async () => {
  const f = fixture()
  const generate = async (_id, save, _english, { plan }, update) => {
    await save()
    if (!plan) return { grouping: { batches: [{ message: '' }, { message: '' }] } }
    update({ batches: [{ message: 'first' }, { message: '' }] })
    throw 'agent_cancelled'
  }
  await assert.rejects(f.run({ mode: 'batch' }, generate), (e) => e === 'agent_cancelled')
  assert.equal(f.saves.at(-1).plan.batches[0].message, 'first')
  assert.deepEqual(f.confirmed, [])
})

test('空勾选、待核对状态或分批含局部代码块时不写草稿也不调用助手', async () => {
  for (const reason of ['no_selection', 'operation_pending', 'whole_only']) {
    const f = fixture()
    if (reason === 'no_selection') f.session.saved.commit.selection = []
    if (reason === 'operation_pending') f.session.pending = {}
    if (reason === 'whole_only') f.session.saved.commit.hunks = { b: [0] }
    await assert.rejects(f.run({ mode: 'batch' }, assert.fail), (e) => e === reason)
    assert.deepEqual(f.saves, [])
    assert.deepEqual(f.confirmed, [])
  }
})

test('只生成计划时保存分组并返回分组理由，不生成批次消息或创建提交', async () => {
  const f = fixture()
  const proposal = { grouping: { batches: [{ message: '', paths: ['b'] }] }, reasons: ['same subject'] }
  let requests = 0
  const result = await f.run({ mode: 'batch', planOnly: true }, async (_id, save) => {
    requests++
    await save()
    return proposal
  })
  assert.deepEqual(result, proposal)
  assert.equal(requests, 1)
  assert.equal(f.saves.at(-1).draft, 'original')
  assert.deepEqual(f.saves.at(-1).plan, proposal.grouping)
  assert.deepEqual(f.confirmed, [])
})
