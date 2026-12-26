import assert from 'node:assert/strict'
import test from 'node:test'
import { getText } from '../src/locale.ts'
import { trayMenu } from '../src/trayMenu.ts'

const recent = [
  { id: 'A', root: '/work/R&D', lastBranch: 'outdated' },
  { id: 'B', root: '/old/R&D', lastBranch: 'feature/a&b' },
  { id: 'C', root: 'D:\\projects\\app', lastBranch: null },
  { id: 'D', root: '/work/评审', lastBranch: 'main' },
  { id: 'E', root: '/work/docs', lastBranch: 'main' },
  { id: 'F', root: '/old/docs', lastBranch: 'main' },
]
const toolbar = {
  s: { workspace: recent[0], snapshot: { base: { branch: 'feature/sidebar' }, changes: [{}, {}, {}] } },
  catalog: { unbound: [] },
  unavailable: [],
  dialogOpen: false,
  busy: false,
}
const labels = (items) => items.map((item) => item.text ?? item.item)

test('状态栏只列最近五个仓库，同名显示路径，当前分支和变更数使用实时快照', () => {
  const actions = []
  const { items } = trayMenu(getText('zh'), recent, toolbar, true, (action) => actions.push(action))
  assert.deepEqual(labels(items), [
    '最近的仓库',
    '/work/R&&D（当前）',
    '/old/R&&D',
    'app',
    '评审',
    'docs',
    'Separator',
    '设置…',
    '退出 RustGit',
  ])
  assert.notEqual(items[1].icon, items[2].icon)
  assert.deepEqual(labels(items[1].items), [
    '当前分支 · feature/sidebar',
    '显示主窗口',
    'Separator',
    '浏览项目文件',
    '查看本地变更 (3)',
    '查看提交日志',
    'Separator',
    '在访达中打开',
    '复制仓库路径',
  ])
  items[1].items[1].action()
  items[7].action()
  items[8].action()
  assert.deepEqual(actions, [{ kind: 'open', id: 'A' }, { kind: 'settings' }, { kind: 'quit' }])
})

test('非当前仓库显示上次分支，所有快捷操作绑定被选中的工作树 ID', () => {
  const actions = []
  const { items } = trayMenu(getText('en'), recent, toolbar, false, (action) => actions.push(action))
  assert.deepEqual(labels(items[2].items), [
    'Last Viewed Branch · feature/a&&b',
    'Open Repository',
    'Separator',
    'Browse Project Files',
    'Show Local Changes',
    'Show Commit Log',
    'Separator',
    'Open Repository Folder',
    'Copy Repository Path',
  ])
  assert.equal(items[3].items[0].text, 'Open Repository')
  for (const item of items[2].items) item.action?.()
  assert.deepEqual(
    actions,
    ['open', 'project', 'changes', 'log', 'folder', 'copy'].map((kind) => ({ kind, id: 'B' })),
  )
})

test('仓库不可用时给出重试与重新定位，已失去绑定的记录只允许重新定位', () => {
  const actions = []
  const { items } = trayMenu(
    getText('zh'),
    recent,
    {
      ...toolbar,
      unavailable: ['B', 'C'],
      catalog: { unbound: ['C'] },
    },
    true,
    (action) => actions.push(action),
  )
  assert.deepEqual(labels(items[2].items), ['仓库不可用', '重试打开', '重新定位…', '复制仓库路径'])
  assert.deepEqual(labels(items[3].items), ['仓库不可用', '重新定位…'])
  items[2].items[1].action()
  items[3].items[1].action()
  assert.deepEqual(actions, [
    { kind: 'open', id: 'B' },
    { kind: 'locate', id: 'C' },
  ])
})

test('忙碌和对话框期间禁止切仓与跳转，仍可恢复当前窗口、打开目录和复制路径', () => {
  for (const lock of [{ busy: true }, { dialogOpen: true }]) {
    const { items } = trayMenu(getText('zh'), recent, { ...toolbar, ...lock }, true, () => {})
    const commands = (index) =>
      items[index].items.filter((item) => item.action).map((item) => item.enabled)
    assert.deepEqual(commands(1), [true, false, false, false, true, true])
    assert.deepEqual(commands(2), [false, false, false, false, true, true])
    assert.equal(items[7].enabled, false)
  }
})

test('无仓库时仍可设置和退出，分离的 HEAD 不沿用旧分支名', () => {
  const { items } = trayMenu(getText('en'), [], { ...toolbar, s: null }, false, () => {})
  assert.deepEqual(labels(items), ['No Recent Repositories', 'Separator', 'Settings…', 'Quit RustGit'])
  assert.equal(items[2].enabled, true)
  const detached = { workspace: recent[0], snapshot: { base: { branch: null }, changes: [] } }
  const submenu = trayMenu(getText('zh'), recent, { ...toolbar, s: detached }, true, () => {}).items[1]
  assert.equal(submenu.items[0].text, 'HEAD 已分离')
  assert.equal(submenu.items[4].text, '查看本地变更 (0)')
})
