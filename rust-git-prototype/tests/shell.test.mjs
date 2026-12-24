import test from 'node:test'
import assert from 'node:assert/strict'
import { initialRepos, createCommit, headOf } from '../src/model.ts'
import { fileText } from '../src/projectFiles.ts'
import { completeCommand, runCommand } from '../src/shell.ts'
import { terminalModeFor, updateTerminalPanel } from '../src/terminalPanel.ts'

const [web, agent, rust] = initialRepos()
const run = (command, cwd = '') => runCommand(web, cwd, command)

test('模拟终端按界面语言显示帮助、错误和状态，保留命令、文件内容和提交数据', () => {
  const en = (command) => runCommand(web, '', command, 'en')
  assert.match(run('help').output, /演示终端.*当前仓库/)
  assert.match(en('help').output, /demo terminal.*Current repository/)
  assert.match(run('git push').output, /不支持 git push/)
  assert.match(en('git push').output, /Unsupported demo command: git push/)
  assert.match(run('git status').output, /当前分支：develop[\s\S]*未跟踪文件/)
  assert.match(en('git status').output, /On branch develop[\s\S]*Untracked files/)
  assert.match(run('git log -1').output, /作者：/)
  assert.match(en('git log -1').output, /Author:/)
  for (const command of [
    'git log --oneline',
    'git diff',
    'git status -sb',
    'cat README.md',
    'echo 你好 hello',
  ]) {
    assert.equal(run(command).output, en(command).output)
  }
})

test('切换仓库时只显示当前仓库打开的终端，分别保留最大化和隐藏状态', () => {
  let panels = updateTerminalPanel({}, web.path, 'toggle')
  assert.equal(terminalModeFor(panels, agent.path), 'hidden')

  panels = updateTerminalPanel(panels, web.path, 'toggleMaximize')
  panels = updateTerminalPanel(panels, agent.path, 'toggle')
  assert.equal(terminalModeFor(panels, agent.path), 'docked')
  assert.equal(terminalModeFor(panels, web.path), 'maximized')

  panels = updateTerminalPanel(panels, agent.path, 'hide')
  panels = updateTerminalPanel(panels, web.path, 'restore')
  assert.equal(terminalModeFor(panels, web.path), 'docked')
  assert.equal(terminalModeFor(panels, agent.path), 'hidden')
})

test('隐藏最大化终端后，查看日志不会重新打开它，手动打开时恢复停靠', () => {
  let panels = updateTerminalPanel({}, web.path, 'toggle')
  panels = updateTerminalPanel(panels, web.path, 'toggleMaximize')
  panels = updateTerminalPanel(panels, web.path, 'toggle')
  panels = updateTerminalPanel(panels, web.path, 'restore')
  assert.equal(terminalModeFor(panels, web.path), 'hidden')
  panels = updateTerminalPanel(panels, web.path, 'toggle')
  assert.equal(terminalModeFor(panels, web.path), 'docked')
})

test('directory changes and file reads use the selected project only', () => {
  assert.equal(run('pwd').output, web.path)
  assert.match(run('ls').output, /src\//)
  assert.equal(run('cd SRC\\pages').cwd, 'src/pages')
  assert.equal(run('cd ../services', 'src/pages').cwd, 'src/services')
  assert.equal(run('cd /', 'src').cwd, '')
  assert.equal(run('open ./review.ts', 'src/services').open, 'src/services/review.ts')
  assert.equal(run('type "' + web.path + '\\README.md"').output, fileText(web, 'README.md'))
  for (const repo of [web, agent, rust]) {
    assert.equal(runCommand(repo, '', 'cat README.md').output, fileText(repo, 'README.md'))
  }
  for (const command of ['cd ..', 'cd README.md', 'cat src', 'open C:\\outside.txt', 'cd ../rust-git'])
    assert.equal(run(command).error, true)
})

test('status and diff reflect live changes, separate untracked files and avoid mutation', () => {
  assert.match(run('git status -sb').output, /^## develop\.\.\.origin\/develop\n M /)
  assert.match(run('git status --short').output, /^\?\? src\/components\/SampleList\.tsx$/m)
  assert.match(run('git diff --stat').output, /5 个文件有变更，新增 26 行.*删除 7 行/)
  assert.match(
    runCommand(web, '', 'git diff --stat', 'en').output,
    /5 files changed, 26 insertions\(\+\), 7 deletions\(-\)/,
  )
  const diff = run('git diff -- review.ts', 'src/services').output
  assert.match(diff, /^diff --git a\/src\/services\/review.ts/)
  assert.match(diff, /^\+.*samples/m)
  assert.equal(run('git diff --name-only src/services').output, 'src/services/review.ts')
  const next = createCommit({ ...web, message: 'sample', checked: web.changes.map((c) => c.path) }, false)
  assert.match(runCommand(next, '', 'git status').output, /领先 1 条提交[\s\S]*工作区干净/)
  assert.match(
    runCommand(next, '', 'git status', 'en').output,
    /ahead.*1 commit[\s\S]*working tree clean/,
  )
  assert.equal(runCommand(next, '', 'git diff').output, '')
  assert.equal(web.changes.length, 7)
})

test('git log follows reachable history and resolves HEAD, short IDs, remote branches and tags', () => {
  const history = run('git log --oneline -n 3').output.split('\n')
  assert.equal(history.length, 3)
  assert.ok(history[0].startsWith(headOf(web).hash))
  assert.equal(run('git log --oneline --max-count=2').output, history.slice(0, 2).join('\n'))
  assert.equal(run('git log --oneline -2').output, history.slice(0, 2).join('\n'))
  assert.equal(run('git rev-parse --short HEAD').output, history[0].slice(0, 8))
  assert.equal(run('git rev-parse --abbrev-ref HEAD').output, web.branch)
  assert.equal(run('git rev-parse origin/master').output, web.remotes.master)
  assert.equal(run('git rev-parse 1.0.1').output, web.tags['1.0.1'])
  assert.ok(run('git show ' + headOf(web).hash.slice(0, 6)).output.includes(headOf(web).message))
  assert.ok(run('git log --oneline -1 fix/upload').output.startsWith(web.heads['fix/upload']))
  assert.equal(run('git show unknown').error, true)
})

test('checkout and new branch results are validated requests, not shell execution', () => {
  assert.equal(run('git switch master').checkout, 'master')
  assert.equal(run('git checkout develop_tanjj').checkout, 'origin/develop_tanjj')
  assert.match(run('git branch -a').output, /remotes\/origin\/master/)
  assert.equal(run('git switch -c feature/a').createBranch, 'feature/a')
  assert.equal(run('git checkout -b feat/b').createBranch, 'feat/b')
  for (const command of [
    'git switch',
    'git checkout missing',
    'git switch -c develop',
    'git checkout -b ../oops',
    'git switch -c "bad name"',
    'unknown',
    'git status && git branch',
  ])
    assert.equal(run(command).error, true)
  assert.equal(web.branch, 'develop')
  assert.equal(run('cls').clear, true)
  assert.equal(run('exit').close, true)
})

test('Tab completes full command lines, including nested file and branch paths', () => {
  assert.deepEqual(completeCommand(web, '', 'git sta'), ['git status'])
  assert.deepEqual(completeCommand(web, '', 'git switch mast'), ['git switch master'])
  assert.deepEqual(completeCommand(web, '', 'cd src/ser'), ['cd src/services/'])
  assert.deepEqual(completeCommand(web, 'src/services', 'open rev'), ['open review.ts'])
  assert.deepEqual(completeCommand(web, '', 'cat ../'), [])
})
