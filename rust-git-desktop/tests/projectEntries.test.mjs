import assert from 'node:assert/strict'
import test from 'node:test'
import { getText } from '../src/locale.ts'
import {
  buildProjectTree,
  describeEntry,
  projectAncestors,
  updateProjectPaths,
} from '../src/projectEntries.ts'
import { newTerminal } from '../src/terminalCommands.ts'

const file = (path, options = {}) => ({ path, directory: false, link: false, ignored: false, ...options })
const folder = (path, ignored = false) => file(path, { directory: true, ignored })
const change = (path, status, options = {}) => ({ path, status, fingerprint: 'version', ...options })

test('完整树保留每级目录，合并后仍使用末级真实路径并保留文件状态', () => {
  const path = 'src/main/java/App.java'
  const entries = [folder('src'), folder('src/main'), folder('src/main/java'), file(path)]
  const changes = [change(path, '.M')]
  const full = buildProjectTree('repo', [path], changes, '', entries)
  const src = full.children.get('src')
  assert.equal(src.name, 'src')
  assert.equal(src.children.get('main').children.get('java').path, 'src/main/java')

  const compact = buildProjectTree('repo', [path], changes, '', entries, true)
  assert.equal(compact.name, 'repo')
  const row = compact.children.get('src')
  assert.equal(row.name, 'src/main/java')
  assert.equal(row.path, 'src/main/java')
  assert.deepEqual(row.chain, ['src', 'src/main', 'src/main/java'])
  assert.deepEqual(projectAncestors(path), ['', ...row.chain])
  assert.deepEqual(projectAncestors('README.md'), [''])
  assert.equal(row.children.get('App.java').path, path)
  assert.equal(row.status, 'modified')
})

test('同级文件或分支阻止合并，搜索只命中一个文件时保持相同的目录结构', () => {
  const path = 'packages/api/lib/http/index.ts'
  const entries = [
    folder('packages'),
    folder('packages/api'),
    folder('packages/web'),
    file('packages/api/.env', { ignored: true }),
    folder('packages/api/lib'),
    folder('packages/api/lib/http'),
    file(path),
  ]
  for (const query of ['', 'index.ts']) {
    const root = buildProjectTree('repo', [path], [], query, entries, true)
    const packages = root.children.get('packages')
    assert.equal(packages.name, 'packages')
    const api = packages.children.get('api')
    assert.equal(api.name, 'api')
    assert.equal(api.children.get('lib').name, 'lib/http')
    assert.equal(api.children.get('lib').path, 'packages/api/lib/http')
  }
})

test('合并模式支持空目录，保留链接和仅由 Git 补出的已删除目录的操作边界', () => {
  const entries = [
    folder('cache', true),
    folder('cache/empty', true),
    folder('src'),
    file('src/link', { link: true }),
    folder('docs'),
  ]
  const root = buildProjectTree('repo', [], [change('docs/gone/old.md', '.D')], '', entries, true)
  const cache = root.children.get('cache')
  assert.equal(cache.name, 'cache/empty')
  assert.equal(cache.status, 'ignored')
  assert.equal(cache.children.size, 0)
  assert.equal(root.children.get('src').children.get('link').link, true)
  assert.equal(root.children.get('docs').children.get('gone').missing, true)
})

test('项目树区分 Git 双列状态，冲突优先于删除和其他变更', () => {
  const expected = {
    '.M': 'modified',
    'M.': 'staged',
    MM: 'mixed',
    AM: 'mixed',
    'A.': 'added',
    'R.': 'renamed',
    '.R': 'renamed',
    'C.': 'copied',
    '??': 'untracked',
    '.D': 'deleted',
    'D.': 'deleted',
    UD: 'conflict',
  }
  const changes = Object.keys(expected).map((code) =>
    change(code, code, code === 'UD' ? { reason: 'conflict' } : {}),
  )
  const files = ['unchanged', ...Object.keys(expected).filter((code) => expected[code] !== 'deleted')]
  const root = buildProjectTree(
    '仓库',
    files,
    changes,
    '',
    files.map((path) => file(path)),
  )
  for (const [path, status] of Object.entries(expected))
    assert.equal(root.children.get(path).status, status)
  assert.equal(root.children.get('unchanged').status, undefined)
  assert.equal(root.status, 'conflict')
  const picker = buildProjectTree('仓库', files, changes, '')
  assert.equal(picker.children.has('.D'), false)
  assert.equal(picker.children.get('MM').status, 'mixed')
})

test('未暂存重命名只显示可打开的新文件，悬停可见原路径', () => {
  const root = buildProjectTree(
    'repo',
    ['CLAUDE1.md'],
    [change('CLAUDE1.md', '.R', { original: 'CLAUDE.md' })],
    '',
    [file('CLAUDE1.md')],
  )
  assert.deepEqual([...root.children.keys()], ['CLAUDE1.md'])
  const entry = root.children.get('CLAUDE1.md')
  assert.equal(entry.status, 'renamed')
  assert.equal(entry.unavailable, false)
  assert.match(describeEntry(getText('zh'), entry), /已重命名.*原路径 CLAUDE\.md/)
})

test('磁盘目录可以为空，忽略目录在命中深层文件时仍保留颜色，链接不可打开', () => {
  const entries = [
    folder('empty'),
    folder('.cache', true),
    folder('.cache/data', true),
    file('.cache/data/notes.txt', { ignored: true }),
    file('outside', { link: true }),
    file('.env.local', { ignored: true }),
  ]
  const root = buildProjectTree('仓库', ['outside'], [], '', entries)
  assert.equal(root.children.get('empty').children.size, 0)
  assert.equal(root.children.get('outside').unavailable, true)
  assert.equal(root.children.get('.env.local').unavailable, true)
  assert.equal(root.status, undefined)
  const results = buildProjectTree('仓库', [], [], 'notes.txt', entries)
  assert.deepEqual([...results.children.keys()], ['.cache'])
  const cache = results.children.get('.cache')
  const data = cache.children.get('data')
  const notes = data.children.get('notes.txt')
  for (const node of [cache, data, notes]) assert.equal(node.status, 'ignored')
  assert.equal(describeEntry(getText('zh'), notes), '已忽略 · 仅显示名称')
})

test('折叠目录和筛选后的父目录汇总未显示的变更，重命名保留原路径', () => {
  const changes = [
    change('src/lib/file.ts', 'R.', { original: 'src/lib/old.ts' }),
    change('src/api/data.ts', 'UU', { reason: 'conflict' }),
    change('src/lib/new.ts', '??'),
  ]
  const collapsed = buildProjectTree('repo', [], changes, '', [folder('src')])
  assert.equal(collapsed.children.get('src').status, 'conflict')
  const filtered = buildProjectTree('repo', ['src/lib/file.ts'], changes, 'file.ts')
  const src = filtered.children.get('src')
  assert.equal(src.status, 'conflict')
  const lib = src.children.get('lib')
  assert.equal(lib.status, 'modified')
  const renamed = lib.children.get('file.ts')
  assert.equal(renamed.status, 'renamed')
  assert.match(describeEntry(getText('en'), renamed), /Renamed.*From src\/lib\/old.ts/)
})

test('暂存删除后原路径上的新文件只显示一次并保留打开能力', () => {
  const root = buildProjectTree(
    'repo',
    ['file.md'],
    [change('file.md', 'D.'), change('file.md', '??')],
    '',
    [file('file.md')],
  )
  assert.equal(root.children.size, 1)
  assert.equal(root.children.get('file.md').status, 'untracked')
  assert.equal(root.children.get('file.md').unavailable, false)
})

test('区分包含删除记录的现存目录和仅由 Git 补出的路径', () => {
  const changes = [change('src/old.txt', '.D'), change('gone/unused.txt', '.D')]
  const root = buildProjectTree('repo', [], changes, '', [folder('src')])
  const src = root.children.get('src')
  assert.equal(src.status, 'deleted')
  assert.ok(!src.missing)
  assert.equal(src.children.get('old.txt').missing, true)
  assert.equal(root.children.get('gone').missing, true)
  const filtered = buildProjectTree('repo', [], changes, 'old.txt', [folder('src')])
  assert.ok(!filtered.children.get('src').missing)
})

test('重命名更新当前文件、子标签、展开目录和终端，保留同名前缀的相邻目录', () => {
  const view = {
    activeFile: 'src/lib/a.ts',
    tabs: ['src/lib/a.ts', 'src/lib/nested/b.ts', 'src/library/c.ts'],
    expanded: ['', 'src', 'src/lib', 'src/lib/nested', 'src/library'],
  }
  const terminal = newTerminal(newTerminal(undefined, 'src/library'), 'src/lib/nested')
  terminal.tabs[1].input = 'git status'
  const moved = updateProjectPaths(view, terminal, 'src/lib', 'src/新 目录')
  assert.deepEqual(moved.view, {
    activeFile: 'src/新 目录/a.ts',
    tabs: ['src/新 目录/a.ts', 'src/新 目录/nested/b.ts', 'src/library/c.ts'],
    expanded: ['', 'src', 'src/新 目录', 'src/新 目录/nested', 'src/library'],
  })
  assert.equal(moved.terminal.tabs[0], terminal.tabs[0])
  assert.equal(moved.terminal.tabs[1].cwd, 'src/新 目录/nested')
  assert.equal(moved.terminal.tabs[1].input, 'git status')
  const renamed = updateProjectPaths(moved.view, undefined, 'src/新 目录/a.ts', 'src/新 目录/a.js')
  assert.equal(renamed.view.activeFile, 'src/新 目录/a.js')
  assert.equal(renamed.view.tabs[0], renamed.view.activeFile)
})

test('删除文件夹关闭其内部文件，相关终端回到上一级目录', () => {
  const view = {
    activeFile: 'docs/v1/index.md',
    tabs: ['docs/v1/index.md', 'docs/v1/pages/a.md', 'docs/v2/index.md'],
    expanded: ['', 'docs', 'docs/v1', 'docs/v1/pages', 'docs/v2'],
  }
  const terminal = newTerminal(undefined, 'docs/v1/pages')
  const removed = updateProjectPaths(view, terminal, 'docs/v1', null)
  assert.deepEqual(removed.view, {
    activeFile: null,
    tabs: ['docs/v2/index.md'],
    expanded: ['', 'docs', 'docs/v2'],
  })
  assert.equal(removed.terminal.tabs[0].cwd, 'docs')
})
