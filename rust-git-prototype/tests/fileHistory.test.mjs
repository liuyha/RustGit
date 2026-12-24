import assert from 'node:assert/strict'
import test from 'node:test'
import { fileBlame, fileCommit } from '../src/fileHistory.ts'
import { createCommit, headOf, initialRepos } from '../src/model.ts'
import { fileText, projectPaths } from '../src/projectFiles.ts'

test('最近提交只查询当前分支中改过此路径的记录', () => {
  const [repo] = initialRepos()
  assert.deepEqual(fileCommit(repo, 'package.json'), {
    oid: '4b0a6c29',
    author: 'liuyh',
    timestamp: Date.parse('2026-12-23T10:22:00') / 1000,
    title: 'chore: 调整项目配置及维护性内容',
  })
  const path = 'src/pages/review-rule/index.tsx'
  const feature = { ...repo, branch: 'feature/review-rule' }
  assert.equal(fileCommit(repo, path).oid, 'c8a4f12e')
  assert.equal(fileCommit(feature, path).oid, '72c5d10b')
  assert.equal(fileCommit(feature, 'README.md'), null)
  assert.equal(fileCommit({ ...repo, heads: {} }, path), null)
})

test('未提交的替换行与新增行在提交后归属新记录，保留上下文的原有归属', () => {
  const [repo] = initialRepos()
  const path = '.env.test'
  const source = fileText(repo, path)
  const base = fileCommit(repo, path)
  const expected = (commit) => [
    { count: 2, commit: base },
    { count: 2, commit },
    { count: 1, commit: base },
  ]
  assert.deepEqual(fileBlame(repo, path, source), expected(null))
  const next = createCommit({ ...repo, checked: [path], message: '更新配置' }, false)
  const latest = fileCommit(next, path)
  assert.equal(latest.oid, headOf(next).hash)
  assert.deepEqual(fileBlame(next, path, source), expected(latest))
  const amended = createCommit({ ...next, amend: true, message: '修订配置' }, false)
  assert.deepEqual(fileBlame(amended, path, source), expected(fileCommit(amended, path)))
  assert.equal(fileCommit(amended, path).title, '修订配置')
})

test('同名历史不会覆盖未跟踪文件，首次提交后整份文件归属新记录', () => {
  const [, , repo] = initialRepos()
  const path = 'README.md'
  const source = fileText(repo, path)
  assert.equal(fileCommit(repo, path), null)
  assert.deepEqual(fileBlame(repo, path, source), [{ count: 3, commit: null }])
  const next = createCommit({ ...repo, checked: [path], message: '添加说明' }, false)
  assert.deepEqual(fileBlame(next, path, source), [{ count: 3, commit: fileCommit(next, path) }])
})

test('缺少历史的原有行和未提交行可区分，结尾换行不产生注解', () => {
  const [, , repo] = initialRepos()
  const path = 'src/App.tsx'
  assert.equal(fileCommit(repo, path), null)
  assert.deepEqual(fileBlame(repo, path, fileText(repo, path)).slice(0, 2), [
    { count: 2, commit: null, unknown: true },
    { count: 1, commit: null },
  ])
  assert.deepEqual(fileBlame(repo, 'index.html', ''), [])
  assert.deepEqual(fileBlame(repo, 'index.html', 'a\n\nb\n'), [{ count: 3, commit: null, unknown: true }])
})

test('所有项目文件的注解与预览逐行对齐，连续归属合并', () => {
  for (const repo of initialRepos()) {
    for (const path of projectPaths(repo)) {
      const source = fileText(repo, path)
      const ranges = fileBlame(repo, path, source)
      const count = ranges.reduce((sum, range) => sum + range.count, 0)
      assert.equal(count, source.split('\n').length - Number(source.endsWith('\n')), path)
      for (let i = 1; i < ranges.length; i++) {
        const owner = ({ commit, unknown }) => (unknown ? undefined : commit)
        assert.notDeepEqual(owner(ranges[i]), owner(ranges[i - 1]), path)
      }
    }
  }
})
