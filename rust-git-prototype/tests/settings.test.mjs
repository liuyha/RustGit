import assert from 'node:assert/strict'
import test from 'node:test'
import {
  defaultLayout,
  defaultPreferences,
  fontStack,
  resolveTheme,
  settingsChanged,
} from '../src/settings.ts'
import {
  changedPages,
  filterSettingsTree,
  selectedPage,
  settingsPages,
  settingsPath,
  settingsTree,
  undoPage,
} from '../src/settingsTree.ts'

test('默认使用 JetBrains Mono 13 px 和 1.2 倍行高，代码与终端跟随全局字号', () => {
  const defaults = defaultPreferences
  assert.equal(defaults.fontFamily, 'JetBrains Mono')
  assert.match(fontStack(defaults.fontFamily), /^"JetBrains Mono",/)
  assert.equal(defaults.fontSize, 13)
  assert.equal(defaults.lineHeight, 1.2)
  assert.equal(defaults.codeSize, 0)
  assert.equal(defaults.terminalSize, 0)
})

test('跟随系统时响应配色变化，显式选择的浅色或深色不受影响', () => {
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
  assert.equal(resolveTheme('light', true), 'light')
  assert.equal(resolveTheme('dark', false), 'dark')
})

test('设置比较按代理字段内容判断，改回原值后不再提示应用', () => {
  const settings = { ...defaultPreferences, ...defaultLayout(1200) }
  const draft = { ...settings, proxy: { ...settings.proxy } }
  assert.equal(settingsChanged(settings, draft), false)
  draft.proxy.mode = 'system'
  assert.equal(settingsChanged(settings, draft), true)
  draft.proxy.mode = 'direct'
  assert.equal(settingsChanged(settings, draft), false)
  assert.equal(settingsChanged(settings, { ...draft, fontSize: 14 }), true)
  assert.equal(settingsChanged(settings, { ...draft, lineHeight: 1.5 }), true)
})

test('空搜索返回完整设置树，按显示顺序列出各分组的设置页', () => {
  assert.equal(filterSettingsTree('  '), settingsTree)
  assert.deepEqual(settingsPages(settingsTree), [
    'appearance',
    'font',
    'proxy',
    'demo',
    'assistant',
    'clients',
    'prompts',
    'editor',
    'diff',
    'repository',
    'commit',
    'log',
    'terminal',
  ])
})

test('设置路径包含祖先与目标节点，支持分组、页面及未知节点', () => {
  assert.deepEqual(
    settingsPath('system').map((node) => node.label),
    ['外观与行为', '系统设置'],
  )
  assert.deepEqual(
    settingsPath('proxy').map((node) => node.label),
    ['外观与行为', '系统设置', '网络代理'],
  )
  assert.deepEqual(settingsPath('missing'), [])
})

test('分组名匹配全部后代，具体页面匹配仅保留其祖先', () => {
  const result = filterSettingsTree('代理设置')
  assert.deepEqual(
    result.map((node) => node.id),
    ['behavior'],
  )
  assert.deepEqual(
    result[0].children.map((node) => node.id),
    ['system'],
  )
  assert.deepEqual(settingsPages(result), ['proxy'])
  assert.deepEqual(settingsPages(filterSettingsTree('系统设置')), ['proxy', 'demo'])
  assert.deepEqual(settingsPages(filterSettingsTree('外观与行为')), [
    'appearance',
    'font',
    'proxy',
    'demo',
  ])
  assert.deepEqual(settingsPages(filterSettingsTree('版本控制')), ['repository', 'commit', 'log'])
})

test('搜索可组合路径与不区分大小写的关键词，每个词须在同一条路径上命中', () => {
  for (const [query, id] of [
    ['外观与行为 > 系统设置 > 网络代理', 'proxy'],
    ['系统设置   socks5', 'proxy'],
    ['行高', 'font'],
    ['jetBRAINS Mono', 'font'],
    ['编辑器 DIFF', 'diff'],
    ['代码 行号', 'editor'],
    ['git 分支 初始', 'repository'],
    ['提交 首行', 'commit'],
    ['版本控制 hAsh', 'log'],
    ['工具 terminal', 'terminal'],
    ['重置演示数据', 'demo'],
    ['深色 theme', 'appearance'],
  ]) {
    assert.deepEqual(settingsPages(filterSettingsTree(query)), [id], query)
  }
  assert.deepEqual(filterSettingsTree('行高 SOCKS5'), [])
})

test('直接搜索页面名称时优先定位同名页面，路径可用箭头分隔', () => {
  const tree = filterSettingsTree('提交')
  assert.ok(settingsPages(tree).includes('appearance'))
  assert.equal(selectedPage(tree, 'appearance', '提交'), 'commit')
  assert.equal(selectedPage([], 'appearance', '无结果'), undefined)
  assert.deepEqual(settingsPages(filterSettingsTree('外观与行为→系统设置→网络代理')), ['proxy'])
})

test('跨页修改分别标记，撤销本页不会改变其他页的草稿', () => {
  const saved = { ...defaultPreferences, ...defaultLayout(1200) }
  const changes = {
    fontSize: 16,
    lineHeight: 1.5,
    proxy: { ...saved.proxy, mode: 'system' },
    showHash: false,
  }
  assert.deepEqual(
    changedPages(saved, { ...saved, ...changes }, false),
    new Set(['font', 'proxy', 'log']),
  )
  const next = undoPage(changes, 'font')
  assert.deepEqual(next, { proxy: changes.proxy, showHash: false })
  assert.deepEqual(changedPages(saved, { ...saved, ...next }, false), new Set(['proxy', 'log']))
  assert.equal(changes.fontSize, 16)
  assert.deepEqual(changedPages(saved, saved, true), new Set(['appearance']))
})
