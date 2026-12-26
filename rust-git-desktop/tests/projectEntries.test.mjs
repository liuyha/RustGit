import assert from 'node:assert/strict'
import test from 'node:test'
import { getText } from '../src/locale.ts'
import { buildProjectTree, describeEntry } from '../src/projectEntries.ts'

const file = (path, options = {}) => ({ path, directory: false, link: false, ignored: false, ...options })
const folder = (path, ignored = false) => file(path, { directory: true, ignored })
const change = (path, status, options = {}) => ({ path, status, fingerprint: 'version', ...options })

test('项目树区分 Git 双列状态，冲突优先于删除和其他变更', () => {
  const expected = {
    '.M': 'modified',
    'M.': 'staged',
    MM: 'mixed',
    AM: 'mixed',
    'A.': 'added',
    'R.': 'renamed',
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
