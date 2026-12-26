import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getText } from '../src/locale.ts'
import { bounds } from '../src/logFilter.ts'
import { parseCommand, completion, historyInput, record, newTerminal } from '../src/terminalCommands.ts'

const s = {
  workspace: { root: 'D:\\项目\\review-web' },
  project: ['src/services/review.ts', 'src/main.ts', 'a b.txt', 'file1.txt', 'file2', '-n'],
  snapshot: {
    base: { branch: 'main' },
    changes: [
      { path: 'gone/file.ts', status: 'D.' },
      { path: 'next.txt', original: 'prior.txt', status: 'R.' },
    ],
    references: [
      { name: 'refs/heads/main' },
      { name: 'refs/remotes/origin/test' },
      { name: 'refs/tags/v1' },
    ],
  },
}
const cmd = (line, cwd = '') => parseCommand(line, cwd, s, getText('zh'))

test('路径基于会话目录，带空格的路径、中文和仓库根目录均可使用', () => {
  assert.deepEqual(cmd('cd src/services'), { kind: 'cd', path: 'src/services' })
  assert.deepEqual(cmd('cd ..', 'src/services'), { kind: 'cd', path: 'src' })
  assert.equal(cmd('pwd', 'src/services').output, 'D:\\项目\\review-web\\src\\services')
  assert.deepEqual(cmd('cat "../../a b.txt"', 'src/services'), { kind: 'read', path: 'a b.txt' })
  assert.deepEqual(cmd("type 'a b.txt'"), { kind: 'read', path: 'a b.txt' })
  assert.deepEqual(cmd('open review.ts', 'src/services'), {
    kind: 'open',
    path: 'src/services/review.ts',
  })
  assert.equal(cmd('dir src').output, 'services/  main.ts')
  assert.deepEqual(cmd('echo "Hello World"'), { kind: 'text', output: 'Hello World', error: false })
  for (const raw of [
    'cd ..',
    'ls C:/missing',
    'cat .git/config',
    'cat /../config',
    'cd file2',
    'cat "file2',
    'open missing',
    'ls //server/share',
    'cat src',
  ])
    assert.equal(cmd(raw).error, true, raw)
})

test('从项目树新建终端时保留旧标签，空目录和忽略目录只显示可读内容', () => {
  const first = newTerminal()
  first.tabs[0].input = '尚未执行'
  const next = newTerminal(first, 'build/空 目录')
  const tab = next.tabs[1]
  assert.equal(next.active, tab.id)
  assert.equal(next.tabs[0].input, '尚未执行')
  assert.equal(next.tabs[0].cwd, '')
  assert.equal(tab.input, '')
  assert.equal(cmd('pwd', tab.cwd).output, 'D:\\项目\\review-web\\build\\空 目录')
  assert.deepEqual(cmd('ls', tab.cwd), { kind: 'text', output: '', error: false })
  assert.deepEqual(cmd('cd .', tab.cwd), { kind: 'cd', path: tab.cwd })
  assert.deepEqual(cmd('cd ..', tab.cwd), { kind: 'cd', path: 'build' })
  for (const raw of ['ls ../unknown', 'cd /bui', 'cd ../../..', 'cat ignored', 'open ignored'])
    assert.equal(cmd(raw, tab.cwd).error, true, raw)
})

test('终端只产生已知查询和待确认分支操作，不透传任意参数', () => {
  for (const raw of [
    'git add .',
    'git push',
    'git commit -m foo',
    'git log -1000',
    'git log --all main',
    'git status | dir',
    'git diff --output=other',
    'cmd /c git push',
    'git diff ../../',
    'git switch missing',
    'git show --help',
    'git log --format=%s',
  ])
    assert.equal(cmd(raw).error, true, raw)
  assert.deepEqual(cmd('git diff --stat services', 'src').query, {
    kind: 'diff',
    format: 'stat',
    path: 'src/services',
    cached: false,
  })
  assert.equal(cmd('git diff -- -n').query.path, '-n')
  assert.deepEqual(cmd('git status -sb').query, { kind: 'status', short: true, branch: true })
  assert.deepEqual(cmd('git switch -c feature/new'), {
    kind: 'switch',
    create: true,
    name: 'feature/new',
  })
  assert.deepEqual(cmd('git checkout main'), { kind: 'switch', create: false, name: 'main' })
  assert.deepEqual(cmd('git log --oneline -3 main').query, {
    kind: 'log',
    oneline: true,
    all: false,
    reference: 'main',
    limit: 3,
  })
  for (const raw of [
    'git log --all -n 3',
    'git branch -a',
    'git branch -r',
    'git rev-parse HEAD',
    'git tag',
    'git remote',
    'git show HEAD',
    'git diff --name-only',
  ])
    assert.equal(cmd(raw).kind, 'git', raw)
})

test('差异可按已删除文件和重命名前路径筛选，源码阅读不列出消失的文件', () => {
  assert.equal(cmd('git diff --cached gone/file.ts').query.path, 'gone/file.ts')
  assert.equal(cmd('git diff --stat gone').query.path, 'gone')
  assert.equal(cmd('git diff --cached prior.txt').query.path, 'prior.txt')
  assert.equal(cmd('cat prior.txt').error, true)
  assert.equal(cmd('cd gone').error, true)
  assert.equal(cmd('git diff missing').error, true)
  assert.deepEqual(
    completion('git diff --cached pri', '', s).map((m) => m.input),
    ['git diff --cached prior.txt'],
  )
  assert.deepEqual(completion('open pri', '', s), [])
})

test('Tab 补全命令、路径和引用，多项时返回候选', () => {
  const complete = (input, cwd = '') => completion(input, cwd, s).map((m) => m.input)
  assert.deepEqual(complete('git sw'), ['git switch'])
  assert.deepEqual(complete('git switch or'), ['git switch origin/test'])
  assert.deepEqual(complete('open rev', 'src/services'), ['open review.ts'])
  assert.deepEqual(complete('open f'), ['open file1.txt', 'open file2'])
  assert.deepEqual(complete('cd src/s'), ['cd src/services/'])
  assert.deepEqual(complete('cat a'), ['cat "a b.txt"'])
  assert.deepEqual(complete('git log v'), ['git log v1'])
})

test('输出和历史各自限长，连续重复去重，向下找回原输入；新会话互不影响', () => {
  const first = newTerminal(),
    next = newTerminal(first)
  assert.notEqual(first.active, next.active)
  assert.equal(first.tabs.length, 1)
  let tab = first.tabs[0]
  for (let i = 0; i <= 250; i++)
    tab = { ...tab, ...record(tab, { input: 'echo ' + i, output: String(i), prompt: 'repo >' }) }
  tab = { ...tab, ...record(tab, tab.entries.at(-1)), input: '尚未执行' }
  assert.equal(tab.entries.length, 100)
  assert.equal(tab.history.length, 200)
  assert.equal(tab.history[0], 'echo 51')
  tab = { ...tab, ...historyInput(tab, 1) }
  assert.equal(tab.input, 'echo 250')
  assert.equal(historyInput(tab, -1).input, '尚未执行')
  assert.equal(next.tabs[1].input, '')
})

test('日志日期以本地日历计算，昨天和近三个月在月末也能正确截断', () => {
  const now = new Date(2026, 11, 24, 19, 44)
  const seconds = (m, d) => new Date(2026, m - 1, d).getTime() / 1000
  assert.deepEqual(bounds(-1, now), { since: seconds(12, 23), until: seconds(12, 24) })
  assert.equal(bounds(7, now).since, seconds(12, 18))
  assert.equal(bounds(30, now).since, seconds(11, 25))
  assert.equal(bounds(90, now).since, seconds(9, 24))
  assert.equal(bounds(90, new Date(2026, 4, 31)).since, seconds(2, 28))
})
