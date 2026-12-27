import assert from 'node:assert/strict'
import test from 'node:test'
import { alignDiff, parseDiff, selectedDiffStats, highlightPairs, findDiffMatches } from '../src/diff.ts'
import { editedText, joinSides, mergePieces } from '../src/mergeText.ts'
import { EditorState } from '@codemirror/state'
import { history, redo, undo } from '@codemirror/commands'
import {
  applySimpleChanges,
  createMergeDocument,
  decide,
  mergeBlocks,
  replaceResult,
  trackBlocks,
  unresolved,
} from '../src/mergeDocument.ts'

test('超长补丁不保留逐行对象，仍统计后续区块并可搜索完整原文', () => {
  const patch =
    '--- /dev/null\r\n+++ b/new\r\n@@ -0,0 +1,50000 @@\r\n' +
    '+\r\n'.repeat(50000) +
    '\\ No newline at end of file\n@@ -2 +50002 @@\n-old\n+last'
  const result = parseDiff(patch)
  assert.equal(result.newFile, true)
  assert.equal(result.truncated, true)
  assert.deepEqual(result.lines, [])
  assert.equal(result.added, 50001)
  assert.equal(result.removed, 1)
  const plain = { mark: ' ', text: patch }
  assert.equal(findDiffMatches([plain], 'last').get(plain)[1], 'last')
})

test('并排后恰好 5000 行的替换仍可逐行查看', () => {
  const patch = '@@ -1,4999 +1,4999 @@\n' + '-a\n'.repeat(4999) + '+b\n'.repeat(4999)
  const parsed = parseDiff(patch)
  assert.equal(parsed.truncated, false)
  assert.equal(alignDiff(parsed.lines).length, 5000)
})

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

test('中栏以祖先为起点，按需应用单侧和双方相同的改动，冲突保留祖先等待确认', () => {
  const base = 'a\nb\nc\nd\ne\nf\ng\n'
  const ours = 'our a\nb\nboth\nd\nours\nf\ng\n'
  const theirs = 'a\nb\nboth\nd\ntheirs\nf\ntheir g\n'
  const parts = mergePieces(base, ours, theirs)
  assert.deepEqual(
    parts.map((p) => p.kind),
    ['ours', 'same', 'both', 'same', 'conflict', 'same', 'theirs'],
  )
  const initial = createMergeDocument(base, ours, theirs)
  assert.equal(initial.text, base)
  assert.equal(initial.blocks.filter(unresolved).length, 4)
  const applied = applySimpleChanges(initial, false)
  assert.deepEqual(
    applied.blocks.filter(unresolved).map((b) => b.base),
    ['e\n'],
  )
  assert.equal(applied.text, 'our a\nb\nboth\nd\ne\nf\ntheir g\n')
  for (const b of applied.blocks) {
    assert.equal(ours.slice(b.left, b.left + b.ours.length), b.ours)
    assert.equal(theirs.slice(b.right, b.right + b.theirs.length), b.theirs)
    assert.equal(
      applied.text.slice(b.from, b.to),
      b.kind === 'conflict' ? b.base : b.kind === 'theirs' ? b.theirs : b.ours,
    )
  }
})

test('同点新增、删除和修改重叠、文件末尾无换行时不丢失三侧原文', () => {
  for (const [base, ours, theirs] of [
    ['', '左', '右'],
    ['开头\n结尾', '开头\n新增\n结尾', '开头\n另一处\n结尾'],
    ['1\n2\n3\n', '1\n3\n', '1\n改动\n3\n'],
    ['a\r\nb\r\nc\r\n', 'left\r\nc\r\n', 'a\r\nright\r\n'],
    ['😀\nend', '😃\nends', '😄\nend\n'],
    ['1\n2\n3\n4\n', '1\nA\n3\n4\n', '1\n2\nB\n4\n'],
    ['a\nb\nc', 'b\nc', 'a\nb\n'],
    ['', '', ''],
  ]) {
    const parts = mergePieces(base, ours, theirs)
    for (const [key, source] of Object.entries({ base, ours, theirs }))
      assert.equal(parts.map((p) => p[key]).join(''), source)
  }
  assert.equal(mergePieces('', 'add', 'other')[0].kind, 'conflict')
  assert.equal(mergePieces('a\n', '', 'b\n')[0].kind, 'conflict')
  assert.equal(
    applySimpleChanges(createMergeDocument('a\nb\n', 'x\nb\n', 'a\ny\n'), false).text,
    'x\ny\n',
  )
})

test('可合并的同一行修改只作建议，重叠的修改由用户决定', () => {
  const [piece] = mergePieces('a=1, b=2\n', 'a=3, b=2\n', 'a=1, b=4\n')
  assert.equal(piece.simple, 'a=3, b=4\n')
  const input = createMergeDocument(piece.base, piece.ours, piece.theirs)
  assert.deepEqual(applySimpleChanges(input, false), input)
  assert.equal(applySimpleChanges(input, true).text, piece.simple)
  assert.equal(mergePieces('x=1', 'x=2', 'x=3')[0].simple, undefined)
})

test('编辑时归一化换行，写回时保留 CRLF 及手动调整的末尾换行', () => {
  const input = createMergeDocument('a\r\nb\r\n', 'c\r\nb\r\n', 'a\r\nd')
  assert.equal(input.text, 'a\nb\n')
  assert.equal(editedText(applySimpleChanges(input, false).text, 'a\r\nb\r\n'), 'c\r\nd')
  assert.equal(editedText('a\nb', 'a\r\nc\r\n'), 'a\r\nb')
  assert.equal(joinSides('旧行\n', '新行\n'), '旧行\n新行\n')
  assert.equal(joinSides('新行', '旧行'), '新行\n旧行')
  assert.equal(joinSides('', '新行'), '新行')
})

test('独立接受或忽略两侧，撤销和重做同时恢复正文、取舍状态及后续块的位置', () => {
  const input = createMergeDocument('a\nb\nc', '左侧\nb\n左', '右侧\nb\n右')
  let state = EditorState.create({ doc: input.text, extensions: [history(), trackBlocks(input.blocks)] })
  const view = {
    get state() {
      return state
    },
    dispatch(tr) {
      state = tr.state
    },
  }
  const blocks = () => state.field(mergeBlocks)
  function choose(index, kind, side) {
    state = state.update(decide(state.doc, blocks(), (_, i) => i === index, { kind, side })).state
  }
  choose(0, 'accept', 'theirs')
  assert.equal(blocks().filter(unresolved).length, 2)
  assert.equal(state.doc.toString(), '右侧\nb\nc')
  choose(0, 'ignore', 'ours')
  assert.equal(blocks().filter(unresolved).length, 1)
  assert.ok(undo(view))
  assert.equal(blocks().filter(unresolved).length, 2)
  assert.equal(state.doc.toString(), '右侧\nb\nc')
  assert.ok(redo(view))
  assert.equal(blocks()[0].oursState, 'ignored')
  choose(1, 'take', 'ours')
  assert.equal(state.doc.toString(), '右侧\nb\n左')
  assert.equal(blocks().filter(unresolved).length, 0)
  choose(0, 'reset')
  choose(0, 'accept', 'theirs')
  choose(0, 'accept', 'ours')
  assert.equal(state.doc.toString(), '右侧\n左侧\nb\n左')
  choose(1, 'reverse')
  assert.equal(state.doc.toString(), '右侧\n左侧\nb\n右\n左')
  state = state.update(replaceResult(input, state.doc.length)).state
  assert.equal(state.doc.toString(), input.text)
  assert.ok(undo(view))
  assert.equal(state.doc.toString(), '右侧\n左侧\nb\n右\n左')
  assert.equal(blocks().filter(unresolved).length, 0)
})

test('连续键入后一次撤销会把后续冲突的范围还原到首个按键前，重做后仍可逐块接受', () => {
  const input = createMergeDocument('start\nbase\n', 'start\nleft\n', 'start\nright\n')
  let state = EditorState.create({ doc: input.text, extensions: [history(), trackBlocks(input.blocks)] })
  const view = {
    get state() {
      return state
    },
    dispatch(tr) {
      state = tr.state
    },
  }
  for (let i = 0; i < 4; i++)
    state = state.update({
      changes: { from: i, insert: 'abcd'[i] },
      selection: { anchor: i + 1 },
      userEvent: 'input.type',
    }).state
  const after = state.field(mergeBlocks)
  assert.ok(undo(view))
  assert.equal(state.doc.toString(), input.text)
  assert.deepEqual(state.field(mergeBlocks), input.blocks)
  assert.ok(redo(view))
  assert.deepEqual(state.field(mergeBlocks), after)
  state = state.update(
    decide(state.doc, state.field(mergeBlocks), unresolved, { kind: 'take', side: 'ours' }),
  ).state
  assert.equal(state.doc.toString(), 'abcdstart\nleft\n')
})

test('手改并保存的中栏经过批量处理后仍保留原文，末行追加、部分接受的冲突均不被覆盖', () => {
  const input = createMergeDocument('a\nb\nx=1 y=2', 'abc\nb\nx=3 y=2', 'a\nb\nx=1 y=4')
  const state = EditorState.create({ doc: input.text, extensions: trackBlocks(input.blocks) })
  const edit = state.update({
    changes: [
      { from: 0, to: 1, insert: '手动\n修改' },
      { from: state.doc.length, insert: '!' },
    ],
  }).state
  const saved = { text: edit.doc.toString(), blocks: edit.field(mergeBlocks) }
  assert.equal(saved.text, '手动\n修改\nb\nx=1 y=2!')
  assert.deepEqual(applySimpleChanges(saved, true), saved)
  const partial = state.update(
    decide(state.doc, input.blocks, (_, i) => i === 1, { kind: 'ignore', side: 'ours' }),
  ).state
  const result = applySimpleChanges(
    { text: partial.doc.toString(), blocks: partial.field(mergeBlocks) },
    true,
  )
  assert.equal(result.text, 'abc\nb\nx=1 y=2')
  assert.equal(result.blocks[1].theirsState, 'pending')
})

test('空祖先允许按选择顺序保留双方，修改和删除冲突可保留手改结果或重置', () => {
  const input = createMergeDocument('', '左', '右')
  let s = EditorState.create({ doc: input.text, extensions: trackBlocks(input.blocks) })
  for (const side of ['ours', 'theirs'])
    s = s.update(decide(s.doc, s.field(mergeBlocks), () => true, { kind: 'accept', side })).state
  assert.equal(s.doc.toString(), '左\n右')
  assert.equal(s.field(mergeBlocks)[0].to, 3)
  const del = createMergeDocument('head\nline\nend', 'head\nend', 'head\nmodified\nend')
  s = EditorState.create({ doc: del.text, extensions: trackBlocks(del.blocks) })
  s = s.update({ changes: { from: 5, to: 9, insert: 'manual' } }).state
  s = s.update(decide(s.doc, s.field(mergeBlocks), unresolved, { kind: 'keep' })).state
  assert.equal(s.doc.toString(), 'head\nmanual\nend')
  s = s.update(decide(s.doc, s.field(mergeBlocks), () => true, { kind: 'reset' })).state
  assert.equal(s.doc.toString(), del.text)
  s = s.update(decide(s.doc, s.field(mergeBlocks), unresolved, { kind: 'take', side: 'ours' })).state
  assert.equal(s.doc.toString(), 'head\nend')
})

test('按词和按字符高亮保持原文，中文与代理对不被截断，按行不生成片段', () => {
  const { lines } = parseDiff('@@ -1 +1 @@\n-const label = "确认 😀";\n+const label = "完成 🎉";\n')
  const rows = alignDiff(lines)
  for (const mode of ['chars', 'words']) {
    const data = highlightPairs(rows, mode)
    for (const [line, segments] of data) {
      assert.equal(segments.map((s) => s.text).join(''), line.text)
      assert.ok(segments.some((s) => s.changed))
      assert.ok(segments.every((s) => s.text.isWellFormed()))
    }
    assert.equal(data.size, 2)
  }
  assert.equal(highlightPairs(rows, 'lines').size, 0)
})

test('查找在原文中按字面量匹配，忽略大小写和文件头，并限制大补丁的标记数', () => {
  const { lines } = parseDiff('--- a/file\n+++ b/file\n@@ -1 +1 @@\n-a.$[B]{1}+\\\n+à\n')
  assert.equal(findDiffMatches(lines, 'file').size, 0)
  assert.equal(findDiffMatches(lines, 'a.$[b]{1}+\\').get(lines[3])[1], 'a.$[B]{1}+\\')
  const large = { mark: '+', text: 'x'.repeat(200000) }
  const results = findDiffMatches([large], 'X').get(large)
  assert.equal(results.length, 10001)
  assert.equal(results.join(''), large.text)
})
