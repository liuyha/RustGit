import test from 'node:test'
import assert from 'node:assert/strict'
import { doubleShift, fileQuery, findFiles, matchScore } from '../src/search.ts'

function tap(detect, time, hold = 40) {
  assert.equal(detect({ type: 'keydown', key: 'Shift', timeStamp: time }), false)
  return detect({ type: 'keyup', key: 'Shift', timeStamp: time + hold })
}

test('连按两次 Shift 只触发一次，慢按、长按、重复按下不触发', () => {
  const detect = doubleShift()
  assert.equal(tap(detect, 0), false)
  assert.equal(tap(detect, 180), true)
  assert.equal(tap(detect, 260), false)
  assert.equal(tap(detect, 800), false)
  assert.equal(tap(detect, 920, 500), false)
  assert.equal(tap(detect, 1480), false)
  detect({ type: 'keydown', key: 'Shift', timeStamp: 1600 })
  detect({ type: 'keydown', key: 'Shift', repeat: true, timeStamp: 1610 })
  assert.equal(detect({ type: 'keyup', key: 'Shift', timeStamp: 1650 }), false)
})

test('Shift 组合键、输入法、失焦和鼠标操作都会中断连按', () => {
  for (const interrupt of [
    undefined,
    { key: 'A' },
    { key: 'ArrowDown' },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { isComposing: true },
  ]) {
    const detect = doubleShift()
    tap(detect, 0)
    detect({ type: 'keydown', key: 'Shift', timeStamp: 100 })
    detect(interrupt && { type: 'keydown', key: 'Shift', timeStamp: 110, ...interrupt })
    assert.equal(detect({ type: 'keyup', key: 'Shift', timeStamp: 130 }), false)
    assert.equal(tap(detect, 200), false)
  }
})

test('文件搜索识别路径、行列和 Windows 分隔符，起始行列至少为 1', () => {
  assert.deepEqual(fileQuery('src\\App.tsx:42:5'), {
    path: 'src/App.tsx',
    position: { line: 42, column: 5 },
  })
  assert.deepEqual(fileQuery('./README.md:9'), { path: 'README.md', position: { line: 9, column: 1 } })
  assert.deepEqual(fileQuery('App.tsx:0:0').position, { line: 1, column: 1 })
  assert.deepEqual(fileQuery('file:name.rs'), { path: 'file:name.rs', position: undefined })
})

test('优先匹配完整文件名和最近访问的同名文件，再匹配路径及有序缩写', () => {
  const files = ['src/menu.ts', 'src/menu.tsx', 'menu.ts/guide.txt', 'test/menu.ts', 'sample.rs']
  assert.deepEqual(
    findFiles(files, ['test/menu.ts'], 'MENU.TS').map((f) => f.path),
    ['test/menu.ts', 'src/menu.ts', 'src/menu.tsx', 'menu.ts/guide.txt'],
  )
  assert.equal(findFiles(files, [], 'src/menu.ts')[0].path, 'src/menu.ts')
  const positions = []
  assert.equal(matchScore('FileBrowser.tsx', 'fb', positions), 3)
  assert.deepEqual(positions, [0, 4])
  assert.equal(matchScore('file_browser.rs', 'fb'), 3)
  assert.equal(matchScore('文件浏览', '文览'), 4)
  assert.equal(matchScore('文件浏览', '览文'), Infinity)
})
