import assert from 'node:assert/strict'
import test from 'node:test'
import { alignDiff, parseDiff, selectedDiffStats } from '../src/diff.ts'

test('按真实区块起点标行号，代码中的连续加减号不当作文件头', () => {
  const patch = [
    'diff --git a/a b/a',
    '--- a/a',
    '+++ b/a',
    '@@ -3,2 +3,3 @@ function f() {',
    '   context',
    '---x',
    '+++x',
    '+',
    '@@ -20 +21 @@',
    '-中文',
    '+中文修改',
    '',
  ].join('\r\n')
  const { lines, added, removed, newFile } = parseDiff(patch)
  assert.equal(newFile, false)
  assert.equal(added, 3)
  assert.equal(removed, 2)
  assert.deepEqual(lines.slice(4, 8), [
    { mark: ' ', text: '  context', before: 3, after: 3 },
    { mark: '-', text: '--x', before: 4 },
    { mark: '+', text: '++x', after: 4 },
    { mark: '+', text: '', after: 5 },
  ])
  assert.equal(lines.at(-2).before, 20)
  assert.equal(lines.at(-1).after, 21)
})

test('新文件和删除文件从正确的一侧开始计数', () => {
  const added = parseDiff(
    '--- /dev/null\n+++ b/a\n@@ -0,0 +1 @@\n+第一行\n\\ No newline at end of file\n',
  )
  assert.equal(added.newFile, true)
  assert.deepEqual(added.lines.at(-1), { mark: '+', text: '第一行', after: 1, noNewline: true })
  const removed = parseDiff('--- a/a\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n')
  assert.equal(removed.newFile, false)
  assert.deepEqual(removed.lines.at(-1), { mark: '-', before: 1, text: 'old' })
})

test('对照时不等长的替换补空列，不会跨区块或上下文错位', () => {
  const { lines } = parseDiff(
    '@@ -1,4 +1,2 @@\n-a\n-b\n+c\n context\n-deleted\n@@ -8 +7,2 @@\n+inserted\n tail\n',
  )
  const pairs = alignDiff(lines).map((row) =>
    Array.isArray(row) ? row.map((line) => line?.text) : row.mark,
  )
  assert.deepEqual(pairs, [
    'hunk',
    ['a', 'c'],
    ['b', undefined],
    ['context', 'context'],
    ['deleted', undefined],
    'hunk',
    [undefined, 'inserted'],
    ['tail', 'tail'],
  ])
})

test('无文本变更时保留文件模式和二进制提示，不捏造增删行', () => {
  const headers = ['old mode 100644', 'new mode 100755', 'Binary files a/a and b/a differ']
  const result = parseDiff(headers.join('\n'))
  assert.equal(result.added, 0)
  assert.equal(result.removed, 0)
  assert.deepEqual(
    result.lines.map((line) => line.text),
    headers,
  )
  assert.deepEqual(parseDiff('').lines, [])
})

test('代码块预览只统计选中的片段，忽略文件头与行尾提示', () => {
  const { lines } = parseDiff(
    '--- a/file\n+++ b/file\n@@ -2 +2,2 @@\n-one\n+two\n+++code\n@@ -8,2 +9 @@\n-t\n-u\n+v\n\\ No newline at end of file\n',
  )
  assert.deepEqual(selectedDiffStats(lines, [0]), [2, 1])
  assert.deepEqual(selectedDiffStats(lines, [1]), [1, 2])
  assert.deepEqual(selectedDiffStats(lines, [1, 0]), [3, 3])
  assert.deepEqual(selectedDiffStats(lines, []), [0, 0])
})
