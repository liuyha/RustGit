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
  s: {
    workspace: recent[0],
    saved: { commit: { hunks: {} } },
    snapshot: { base: { branch: 'feature/sidebar' }, changes: [{}, {}, {}], remotes: [{}] },
  },
  catalog: { unbound: [], pendingOperations: {} },
  unavailable: [],
  dialogOpen: false,
  storageError: false,
  busy: false,
}
const push = {
  base: { branch: 'feature/a&b', oid: 'abc' },
  remote: 'origin',
  target: 'refs/heads/feature/a&b',
  endpoint: '/work/R&D.git',
  commits: [
    { oid: 'abc', title: 'docs & tests' },
    { oid: 'def', title: 'initial' },
  ],
}
const labels = (items) => items.map((item) => item.text ?? item.item)

test('状态栏只列最近五个仓库，同名显示路径，当前分支和变更数使用实时快照', () => {
  const actions = []
  const { items } = trayMenu(getText('zh'), recent, toolbar, true, (action) => actions.push(action))
  assert.deepEqual(labels(items), [
    '显示主窗口',
    'Separator',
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
  assert.notEqual(items[3].icon, items[4].icon)
  assert.deepEqual(labels(items[3].items), [
    '当前分支 · feature/sidebar',
    '显示主窗口',
    'Separator',
    '浏览项目文件',
    '查看本地变更 (3)',
    '查看提交日志',
    'Separator',
    '提交',
    '提交并推送',
    '其他模式',
    'Separator',
    '在访达中打开',
    '复制仓库路径',
  ])
  const modes = items[3].items.find((item) => item.text === '其他模式').items
  assert.deepEqual(labels(modes), ['聚合模式', '智能分批模式'])
  assert.deepEqual(labels(modes[0].items), ['提交', '提交并推送'])
  assert.deepEqual(labels(modes[1].items), ['一键分批提交', '生成提交计划'])
  items[3].items[1].action()
  items[9].action()
  items[10].action()
  assert.deepEqual(actions, [{ kind: 'open', id: 'A' }, { kind: 'settings' }, { kind: 'quit' }])
})

test('非当前仓库显示上次分支，所有快捷操作绑定被选中的工作树 ID', () => {
  const actions = []
  const { items } = trayMenu(getText('en'), recent, toolbar, false, (action) => actions.push(action), {
    B: push,
  })
  assert.deepEqual(labels(items[4].items), [
    'Last Viewed Branch · feature/a&&b',
    'Open Repository',
    'Separator',
    'Browse Project Files',
    'Show Local Changes',
    'Show Commit Log',
    'Separator',
    'Push to origin/feature/a&&b · Includes 2 existing',
    'Commit',
    'Commit and Push',
    'Other Modes',
    'Push Existing Commits Only',
    'Separator',
    'Open Repository Folder',
    'Copy Repository Path',
  ])
  assert.equal(items[5].items[0].text, 'Open Repository')
  const modes = items[4].items.find((item) => item.text === 'Other Modes').items
  assert.deepEqual(labels(modes), ['Aggregate', 'Smart batches'])
  assert.deepEqual(labels(modes[0].items), ['Commit', 'Commit and Push'])
  assert.deepEqual(labels(modes[1].items), ['One-Click Batch Commit', 'Generate Commit Plan'])
  assert.deepEqual(labels(items[4].items[7].items), [
    'feature/a&&b → origin/feature/a&&b',
    '/work/R&&D.git',
    'Commit and Push also includes a new commit from checked changes',
    'abc  docs && tests',
    'def  initial',
  ])
  for (const item of items[4].items) {
    item.action?.()
    for (const mode of item.items ?? []) for (const entry of mode.items ?? []) entry.action()
  }
  assert.deepEqual(actions, [
    ...['open', 'project', 'changes', 'log'].map((kind) => ({ kind, id: 'B' })),
    { kind: 'commit', id: 'B', request: { mode: 'normal' } },
    { kind: 'commit', id: 'B', request: { mode: 'normal', push } },
    { kind: 'commit', id: 'B', request: { mode: 'aggregate' } },
    { kind: 'commit', id: 'B', request: { mode: 'aggregate', push } },
    { kind: 'commit', id: 'B', request: { mode: 'batch' } },
    { kind: 'commit', id: 'B', request: { mode: 'batch', planOnly: true } },
    { kind: 'commit', id: 'B', request: { mode: 'push', push } },
    { kind: 'folder', id: 'B' },
    { kind: 'copy', id: 'B' },
  ])
})

test('仓库不可用时给出重试与重新定位，已失去绑定的记录只允许重新定位', () => {
  const actions = []
  const { items } = trayMenu(
    getText('zh'),
    recent,
    {
      ...toolbar,
      unavailable: ['B', 'C'],
      catalog: { ...toolbar.catalog, unbound: ['C'] },
    },
    true,
    (action) => actions.push(action),
  )
  assert.deepEqual(labels(items[4].items), ['仓库不可用', '重试打开', '重新定位…', '复制仓库路径'])
  assert.deepEqual(labels(items[5].items), ['仓库不可用', '重新定位…'])
  items[4].items[1].action()
  items[5].items[1].action()
  assert.deepEqual(actions, [
    { kind: 'open', id: 'B' },
    { kind: 'locate', id: 'C' },
  ])
})

test('忙碌和对话框期间禁止切仓与跳转，仍可恢复当前窗口、打开目录和复制路径', () => {
  for (const lock of [{ busy: true }, { dialogOpen: true }]) {
    const { items } = trayMenu(getText('zh'), recent, { ...toolbar, ...lock }, true, () => {})
    const commands = (index) =>
      items[index + 2].items.filter((item) => item.action).map((item) => item.enabled)
    assert.deepEqual(commands(1), [true, false, false, false, false, false, true, true])
    assert.deepEqual(commands(2), [false, false, false, false, false, false, true, true])
    for (const repo of items.slice(3, 8)) {
      const other = repo.items.find((item) => item.text === '其他模式')
      assert.equal(other.enabled, false)
      assert.ok(other.items.flatMap((mode) => mode.items).every((item) => !item.enabled))
    }
    assert.equal(items[9].enabled, false)
  }
})

test('无仓库时仍可设置和退出，分离的 HEAD 不沿用旧分支名', () => {
  const { items } = trayMenu(getText('en'), [], { ...toolbar, s: null }, false, () => {})
  assert.deepEqual(labels(items), [
    'Show Main Window',
    'Separator',
    'No Recent Repositories',
    'Separator',
    'Settings…',
    'Quit RustGit',
  ])
  assert.equal(items[4].enabled, true)
  const detached = {
    ...toolbar.s,
    snapshot: { base: { branch: null }, changes: [], remotes: [], blocked: 'detached' },
  }
  const submenu = trayMenu(getText('zh'), recent, { ...toolbar, s: detached }, true, () => {}).items[3]
  assert.equal(submenu.items[0].text, 'HEAD 已分离')
  assert.equal(submenu.items[4].text, '查看本地变更 (0)')
  assert.equal(submenu.items.find((item) => item.text === '提交').enabled, false)
})

test('提交入口按目标仓库的远端、整文件选择和写入状态启用', () => {
  function enabled(props, index = 1) {
    const { items } = trayMenu(getText('zh'), recent, { ...toolbar, ...props }, true, () => {}, {
      A: push,
      B: push,
    })
    const repo = items[index + 2].items
    const modes = repo.find((item) => item.text === '其他模式').items
    return [
      ...repo.filter((item) => ['提交', '提交并推送'].includes(item.text)),
      ...modes.flatMap((mode) => mode.items),
    ].map((item) => item.enabled)
  }
  const { s } = toolbar
  const local = { s: { ...s, snapshot: { ...s.snapshot, remotes: [] } } }
  assert.deepEqual(enabled(local), [true, false, true, false, true, true])
  assert.deepEqual(enabled(local, 2), [true, true, true, true, true, true])
  const hunks = { s: { ...s, saved: { commit: { hunks: { 'src/a.ts': [0] } } } } }
  assert.deepEqual(enabled(hunks), [true, true, true, true, false, false])
  assert.deepEqual(enabled({ storageError: true }), [false, false, false, false, false, true])
  const pending = { catalog: { ...toolbar.catalog, pendingOperations: { B: 'push' } } }
  assert.ok(enabled(pending, 2).every((value) => !value))
  assert.ok(enabled({ s: { ...s, pending: {} } }).every((value) => !value))
})

test('后台任务运行时可显示主窗口和取消生成，退出及重复执行被禁用', () => {
  const actions = []
  const { items } = trayMenu(
    getText('zh'),
    recent,
    { ...toolbar, busy: true, canCancelTray: true, trayStatus: 'R&D · 正在提交…' },
    true,
    (action) => actions.push(action),
  )
  assert.deepEqual(labels(items.slice(0, 3)), ['显示主窗口', 'R&&D · 正在提交…', '取消生成'])
  assert.equal(items.at(-1).enabled, false)
  items[0].action()
  items[2].action()
  assert.deepEqual(actions, [{ kind: 'show' }, { kind: 'cancel' }])
})

test('托盘尚无目标预览时不允许推送，保留本地提交和后台生成计划', () => {
  const { items } = trayMenu(getText('zh'), recent, toolbar, true, () => {})
  const repository = items[3].items
  assert.equal(repository.find((i) => i.text === '提交并推送').enabled, false)
  assert.equal(repository.find((i) => i.text === '提交').enabled, true)
  assert.equal(repository.find((i) => i.text === '其他模式').items[1].items[1].enabled, true)
})

test('明确选择查看计划后才打开生成计划的仓库', () => {
  const actions = []
  const { items } = trayMenu(
    getText('zh'),
    recent,
    { ...toolbar, trayPlanId: 'B', trayStatus: 'R&D · 已生成提交计划' },
    true,
    (action) => actions.push(action),
  )
  items.find((item) => item.text === '查看提交计划…').action()
  assert.deepEqual(actions, [{ kind: 'plan', id: 'B' }])
})

test('首次发布含长历史的分支时可从预览进入完整待推送列表', () => {
  const actions = []
  const commits = Array.from({ length: 1000 }, (_, i) => ({ oid: String(i), title: 'commit ' + i }))
  const { items } = trayMenu(getText('zh'), recent, toolbar, true, (action) => actions.push(action), {
    B: { ...push, commits },
  })
  const range = items
    .find((item) => item.text === '/old/R&&D')
    .items.find((item) => item.text?.startsWith('推送至'))
  assert.ok(range.text.includes('1000'))
  assert.equal(range.items.length, 4)
  range.items.find((item) => item.text === '查看全部 1000 条已有提交…').action()
  assert.deepEqual(actions, [{ kind: 'outgoing', id: 'B' }])
})
