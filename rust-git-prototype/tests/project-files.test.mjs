import assert from 'node:assert/strict'
import test from 'node:test'
import { createCommit, initialRepos, makeRepo } from '../src/model.ts'
import { fileText, projectPaths, readDiff } from '../src/projectFiles.ts'

test('all Project entries contain file-specific source and JSON files parse', () => {
  for (const repo of initialRepos()) {
    const paths = projectPaths(repo)
    const texts = paths.map((path) => fileText(repo, path))
    assert.ok(texts.every((text) => text.trim().length > 0))
    assert.equal(new Set(texts).size, paths.length)
    for (const path of paths.filter((path) => path.endsWith('.json'))) {
      assert.doesNotThrow(() => JSON.parse(fileText(repo, path)), path)
    }
    assert.match(fileText(repo, 'README.md'), /^# /)
    assert.equal(fileText(repo, 'missing.txt'), '')
  }
})

test('Project and the diff share the working-tree content, including untracked files', () => {
  for (const repo of initialRepos()) {
    const paths = projectPaths(repo)
    for (const { path, status, added, removed } of repo.changes) {
      assert.ok(paths.includes(path))
      const { lines, before, after } = readDiff(path, status)
      assert.equal(lines.length - before, added, path)
      assert.equal(lines.length - after, removed, path)
      const expected = lines
        .filter((l) => l.after)
        .map((l) => l.text)
        .join('\n')
      assert.equal(fileText(repo, path), expected)
      assert.equal(fileText(repo, path.replaceAll('/', '\\')), expected)
    }
  }
})

test('Project tracks commits, restored changes and branch switches', () => {
  const [repo] = initialRepos()
  const paths = ['src/components/SampleList.tsx', 'package.json']
  const committed = createCommit({ ...repo, checked: paths, message: 'include samples' }, false)
  for (const path of paths) assert.equal(fileText(committed, path), fileText(repo, path))
  const previous = { ...committed, branch: 'master' }
  assert.ok(!projectPaths(previous).includes(paths[0]))
  assert.equal(JSON.parse(fileText(previous, paths[1])).version, '1.0.8')
  const restored = { ...repo, changes: [] }
  assert.ok(!projectPaths(restored).includes('.openidea/.gitignore'))
  assert.match(fileText(restored, '.env.test'), /API_BASE_URL=\/api\/v1/)
  assert.match(fileText(committed, '.env.test'), /API_BASE_URL=\/api\/v2/)
})

test('new folders start with standalone demo files', () => {
  const fresh = makeRepo('D:\\demo\\new-app', '#123456')
  assert.deepEqual(projectPaths(fresh).sort(), ['.gitignore', 'README.md'])
  assert.ok(fileText(fresh, 'README.md').includes('npm ci'))
})
