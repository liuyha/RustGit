import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initialRepos,
  headOf,
  createCommit,
  historyFrom,
  makeRepo,
  refsOf,
  recentPaths,
  shortDate,
} from '../src/model.ts'

test('日志按界面语言显示今天和昨天，保留原始时间和较早日期', () => {
  assert.equal(shortDate('2026-12-24T08:05:31'), '今天 08:05')
  assert.equal(shortDate('2026-12-24T08:05:31', 'en'), 'Today 08:05')
  assert.equal(shortDate('2026-12-23T23:59:01', 'zh'), '昨天 23:59')
  assert.equal(shortDate('2026-12-23T23:59:01', 'en'), 'Yesterday 23:59')
  assert.equal(shortDate('2026-12-20T09:12:34'), '2026/12/20 09:12')
})

test('最近的仓库只保留最后打开的十个路径，重访置顶，同名仓库互不覆盖', () => {
  const paths = Array.from({ length: 12 }, (_, i) => '/projects/' + i + '/demo')
  const recent = paths.reduce(recentPaths, [])
  assert.deepEqual(recent, paths.slice(2).reverse())
  const again = recentPaths(recent, paths[4])
  assert.deepEqual(again, [paths[4], ...recent.filter((p) => p !== paths[4])])
  assert.deepEqual(recentPaths(again, paths[4]), again)
})

test('each sample repository has a complete, ordered history with valid references', () => {
  for (const repo of initialRepos()) {
    const { history } = repo
    assert.deepEqual(historyFrom(history, headOf(repo).hash), history)
    const ids = history.map((c) => c.hash)
    assert.equal(new Set(ids).size, history.length)
    for (const id of Object.values(refsOf(repo))) assert.ok(ids.includes(id))
    history.forEach(({ parents }, i) => parents.forEach((h) => assert.ok(ids.indexOf(h) > i)))
  }
})

test('feature branch follows its ancestry without unrelated trunk commits', () => {
  const [repo] = initialRepos()
  const reachable = historyFrom(repo.history, repo.heads['feature/review-rule'])
  assert.deepEqual(
    reachable.slice(0, 4),
    [3, 5, 6, 7].map((i) => repo.history[i]),
  )
  assert.equal(historyFrom(repo.history, repo.tags['1.0.1'])[0].hash, repo.tags['1.0.1'])
})

test('commit includes just the checked changes and tracks a new file', () => {
  const [repo] = initialRepos()
  const target = repo.changes.find((f) => f.status === '?')
  const next = createCommit(
    { ...repo, checked: [target.path], message: 'feat: add sample list\n\nFile selection test' },
    false,
  )
  assert.equal(next.changes.length, repo.changes.length - 1)
  assert.equal(headOf(next).body, 'File selection test')
  assert.equal(headOf(next).files.length, 1)
  assert.equal(headOf(next).files[0].status, 'A')
  assert.equal(target.status, '?')
  assert.equal(next.outgoing.develop, 1)
  assert.equal(next.remotes.develop, repo.heads.develop)
  assert.deepEqual(headOf(next).parents, [headOf(repo).hash])
  assert.deepEqual(next.checked, [])
})

test('amend and push an unpublished commit maintains its parents and updates origin', () => {
  const [repo] = initialRepos()
  const local = createCommit({ ...repo, message: 'draft' }, false)
  const sent = createCommit({ ...local, message: 'final', amend: true }, true)
  assert.equal(sent.history.length, local.history.length)
  assert.deepEqual(headOf(sent).files, headOf(local).files)
  assert.deepEqual(headOf(sent).parents, headOf(local).parents)
  assert.equal(sent.outgoing.develop, 0)
  assert.equal(sent.heads.develop, sent.remotes.develop)
})

test('new sample folders use independent data', () => {
  const repo = makeRepo('D:\\demo\\sample', '#654321')
  assert.equal(repo.name, 'sample')
  assert.equal(repo.history.length, 1)
  assert.equal(headOf(repo).message, 'Initial commit')
})
