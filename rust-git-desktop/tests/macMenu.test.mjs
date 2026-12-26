import assert from 'node:assert/strict'
import test from 'node:test'
import { getText } from '../src/locale.ts'
import { macMenu } from '../src/macMenu.ts'

const recent = [
  { id: 'current', root: '/projects/R&D' },
  { id: 'other', root: '/archive/R&D' },
]
const session = {
  workspace: recent[0],
  snapshot: {
    base: { branch: 'main' },
    references: ['refs/heads/main', 'refs/heads/a&b', 'refs/remotes/origin/topic', 'refs/tags/v1'].map(
      (name) => ({ name }),
    ),
  },
  saved: { view: { showLeft: true, showRight: false, terminal: 'hidden' } },
}

function menu(props, language = 'zh') {
  return macMenu(
    getText(language),
    { catalog: { settings: { compact: false } }, ...props },
    recent,
    (run) => run(props),
    () => {},
    () => {},
  ).items
}

function find(items, ...labels) {
  let item
  for (const text of labels) {
    item = items.find((entry) => entry.text === text)
    assert.ok(item, text)
    items = item.items
  }
  return item
}

test('macOS 菜单按界面语言排列，欢迎页保留打开仓库和系统编辑命令', () => {
  const items = menu({ s: null })
  assert.deepEqual(
    items.map((i) => i.text),
    ['RustGit', '文件', '编辑', '视图', 'Git', '窗口', '帮助'],
  )
  assert.equal(find(items, '文件', '打开…').accelerator, 'Cmd+O')
  assert.equal(find(items, '编辑', '粘贴').item, 'Paste')
  assert.equal(find(items, 'Git', '推送…').enabled, false)
  const en = menu({ s: null }, 'en')
  assert.equal(find(en, 'RustGit', 'Settings…').accelerator, 'Cmd+Comma')
  assert.equal(find(en, 'Window').id, '__tauri_window_menu__')
  assert.equal(find(en, 'Help').id, '__tauri_help_menu__')
})

test('最近仓库和分支按原始标识执行操作，菜单保留同名路径和 & 字符', () => {
  const calls = []
  const items = menu({ s: session, select: (id) => calls.push(id), branch: (ref) => calls.push(ref) })
  const local = find(items, 'Git', '切换本地分支').items
  assert.equal(find(local, 'main').checked, true)
  assert.equal(find(local, 'main').enabled, false)
  assert.equal(local.length, 2)
  find(local, 'a&&b').action()
  find(items, 'Git', '检出远端分支', 'origin/topic').action()
  find(items, '文件', '最近的仓库', '/archive/R&&D').action()
  assert.deepEqual(calls, ['refs/heads/a&b', 'refs/remotes/origin/topic', 'other'])
})

test('macOS 菜单跟随面板和源码查找状态，弹窗、后台任务和待核对操作限制相应命令', () => {
  const items = menu({ s: session })
  assert.equal(find(items, '视图', '分支与项目侧栏').checked, true)
  assert.equal(find(items, '视图', '提交面板').checked, false)
  assert.equal(find(items, '视图', '搜索日志').accelerator, 'Cmd+F')
  const file = menu({ s: { ...session, saved: { view: { activeFile: 'index.ts' } } } })
  assert.equal(find(file, '视图', '搜索日志').accelerator, undefined)
  assert.equal(find(items, 'Git', '推送…').enabled, true)
  const pending = menu({ s: { ...session, pending: {} } })
  for (const label of ['抓取…', '拉取…', '推送…'])
    assert.equal(find(pending, 'Git', label).enabled, false)
  for (const state of [{ dialogOpen: true }, { busy: true }]) {
    const blocked = menu({ s: session, ...state })
    assert.equal(find(blocked, '文件', '打开…').enabled, false)
    assert.equal(find(blocked, 'Git', '推送…').enabled, false)
  }
})
