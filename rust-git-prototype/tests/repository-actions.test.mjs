import test from 'node:test'
import assert from 'node:assert/strict'
import { basePath, headOf, initialRepos } from '../src/model.ts'
import { projectPaths } from '../src/projectFiles.ts'
import {
  cloneName,
  isValidBranchName,
  isValidDirectory,
  resolveRepository,
} from '../src/repositoryActions.ts'

test('新建仓库沿用指定的父目录和初始分支，不预设远端', () => {
  const { repo } = resolveRepository([], {
    action: 'new-repo',
    directory: '/Users/me/Developer/',
    name: 'demo',
    branch: 'release/v2',
  })
  assert.equal(repo.path, '/Users/me/Developer/demo')
  assert.equal(repo.branch, 'release/v2')
  assert.deepEqual(repo.heads, { 'release/v2': headOf(repo).hash })
  assert.deepEqual(repo.remotes, {})
  assert.deepEqual(repo.changes, [])
  assert.deepEqual(repo.checked, [])
})

test('新建同名仓库不会继承内置项目的文件、历史或工作区', () => {
  const repos = initialRepos()
  for (const sample of repos) {
    const { repo } = resolveRepository(repos, {
      action: 'new-repo',
      directory: 'D:\\Projects',
      name: sample.name,
      branch: 'trunk',
    })
    assert.equal(repo.history.length, 1)
    assert.equal(headOf(repo).message, 'Initial commit')
    assert.deepEqual(Object.keys(repo.heads), ['trunk'])
    assert.deepEqual(repo.changes, [])
    assert.deepEqual(repo.checked, [])
    assert.deepEqual(projectPaths(repo).sort(), ['.gitignore', 'README.md'])
    assert.ok(projectPaths(sample).length > 2)
  }
})

test('打开支持短名称补全目录，已打开的仓库保留原分支与草稿', () => {
  const repos = initialRepos()
  const open = (path) => resolveRepository(repos, { action: 'open-repo', directory: basePath, path })
  repos[0].message = '草稿'
  assert.equal(open('iccs-admin-web').repo, repos[0])
  assert.equal(open('d:/documents/chatgpt/ICCS-ADMIN-WEB').repo, repos[0])
  assert.equal(open('d:/documents/chatgpt/ICCS-ADMIN-WEB/').repo, repos[0])
  assert.equal(open(repos[0].path + '\\').repo, repos[0])
  assert.equal(open('demo').repo.path, basePath + 'demo')
  assert.equal(open('/demo').repo.path, '/demo')
  for (const path of ['', basePath, 'D:\\', '/demo/../other', 'invalid?name']) {
    assert.ok(open(path).error, path)
  }
})

test('克隆可从常见 Git 地址提取名称，保留自定义目录名且工作区干净', () => {
  const address = 'https://git.example.com/team/project.git'
  assert.equal(cloneName(address), 'project')
  assert.equal(cloneName('git@git.example.com:team/demo.git'), 'demo')
  assert.equal(cloneName('ssh://git@git.example.com:2200/team/demo/'), 'demo')
  const { repo } = resolveRepository([], {
    action: 'clone',
    directory: 'D:/Projects',
    name: 'local',
    address,
  })
  assert.equal(repo.path, 'D:\\Projects\\local')
  assert.equal(repo.remotes[repo.branch], headOf(repo).hash)
  assert.deepEqual(repo.changes, [])
  assert.deepEqual(repo.checked, [])
})

test('拒绝无效克隆地址和重复目标目录', () => {
  const repos = initialRepos()
  const clone = { action: 'clone', directory: basePath, name: 'demo' }
  for (const address of [
    'demo',
    'file:///tmp/a',
    'https://git.example.com',
    'https://user@example.com/a',
    'https://example.com/repo?token=1',
  ]) {
    assert.ok(resolveRepository(repos, { ...clone, address }).error, address)
  }
  const target = { directory: 'D:/Documents/ChatGPT', name: 'RUST-GIT' }
  assert.ok(resolveRepository(repos, { ...target, action: 'new-repo', branch: 'main' }).error)
  assert.ok(
    resolveRepository(repos, { ...target, action: 'clone', address: 'https://git.example.com/demo.git' })
      .error,
  )
})

test('设置和创建仓库使用相同的目录及初始分支校验', () => {
  for (const dir of [basePath, '/', '/Users/me/开发', 'D:/', '\\\\server\\share']) {
    assert.ok(isValidDirectory(dir), dir)
  }
  for (const dir of ['', '../src', 'C:', '/tmp/../test', 'C:\\bad?name']) {
    assert.equal(isValidDirectory(dir), false, dir)
  }
  for (const branch of [
    '',
    'HEAD',
    'origin/x',
    'a/.b',
    'x.lock/a',
    'a b',
    'a..b',
    'a@{b',
    'a\\b',
    '__proto__',
  ]) {
    assert.equal(isValidBranchName(branch), false, branch)
  }
})
