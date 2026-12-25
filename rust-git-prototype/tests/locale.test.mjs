import assert from 'node:assert/strict'
import test from 'node:test'
import { getText, readLanguagePreference, resolveLocale, saveLanguagePreference } from '../src/locale.ts'
import { defaultLayout, defaultPreferences } from '../src/settings.ts'
import {
  changedPages,
  filterSettingsTree,
  selectedPage,
  settingsPages,
  settingsPath,
  undoPage,
} from '../src/settingsTree.ts'
import { resolveRepository } from '../src/repositoryActions.ts'
import { defaultProxy, proxyIssue, proxySummary } from '../src/proxySettings.ts'

test('初始界面跟随语言偏好顺序，识别中英文地区和文字变体', () => {
  assert.equal(defaultPreferences.uiLanguage, 'system')
  for (const [preferred, expected] of [
    [['zh-CN', 'en-US'], 'zh'],
    [['zh-Hant-TW'], 'zh'],
    [['EN_gb', 'zh-Hans'], 'en'],
    [['en'], 'en'],
    [['fr', 'en-AU', 'zh'], 'en'],
    [['english', 'ja-JP'], 'zh'],
    [[], 'zh'],
  ])
    assert.equal(resolveLocale('system', preferred), expected)
})

test('手动设置覆盖系统语言，切回跟随系统后使用最新偏好', () => {
  const label = (setting, system) => getText(resolveLocale(setting, system))('提交', 'Commit')
  assert.equal(label('zh', ['en-US']), '提交')
  assert.equal(label('en', ['zh-CN']), 'Commit')
  assert.equal(label('system', ['en-US']), 'Commit')
  assert.equal(label('system', ['zh-CN']), '提交')
})

test('重新打开时恢复语言选项，包括手动选择与系统语言相同的情况', () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  const reopen = (system) => resolveLocale(readLanguagePreference(storage), [system])
  assert.equal(readLanguagePreference(storage), 'system')
  assert.equal(reopen('en-US'), 'en')
  assert.equal(saveLanguagePreference('en', storage), true)
  assert.equal(reopen('zh-CN'), 'en')
  assert.equal(saveLanguagePreference('zh', storage), true)
  assert.equal(reopen('en-US'), 'zh')
  assert.equal(saveLanguagePreference('system', storage), true)
  assert.equal(readLanguagePreference(storage), 'system')
  assert.equal(reopen('en-US'), 'en')
  assert.equal(reopen('zh-CN'), 'zh')
  assert.deepEqual([...values.values()], ['system'])
})

test('本地语言选项损坏或浏览器禁止存储时仍能按系统语言启动', () => {
  for (const value of [null, '', 'zh-CN', 'de', 'constructor']) {
    assert.equal(readLanguagePreference({ getItem: () => value }), 'system')
  }
  const blocked = () => {
    throw new Error('Storage unavailable')
  }
  assert.equal(readLanguagePreference({ getItem: blocked }), 'system')
  assert.equal(saveLanguagePreference('en', { setItem: blocked }), false)
})

test('界面语言只标记外观与布局页，撤销不影响其他页或提交助手输出语言', () => {
  const saved = { ...defaultPreferences, ...defaultLayout(1200) }
  const draft = { ...saved, uiLanguage: 'en' }
  assert.deepEqual(changedPages(saved, draft, false), new Set(['appearance']))
  assert.equal(draft.aiProfiles.global.language, saved.aiProfiles.global.language)
  assert.deepEqual(undoPage({ uiLanguage: 'en', fontSize: 14 }, 'appearance'), { fontSize: 14 })
})

test('两种界面都能用中英文搜索设置，并显示相应的父级路径', () => {
  for (const locale of ['zh', 'en']) {
    for (const query of [
      '界面语言',
      '外观与行为 → 英文',
      '语言切换',
      '切换语言',
      '语言设置',
      '国际化',
      'Interface language',
      'UI language',
      'switch language',
      'change language',
      'language settings',
      'languages',
      'internationalization',
      'i18n',
    ]) {
      assert.deepEqual(settingsPages(filterSettingsTree(query, locale)), ['appearance'], query)
    }
    for (const query of ['输出语言', 'output language']) {
      assert.deepEqual(settingsPages(filterSettingsTree(query, locale)), ['assistant'], query)
    }
    const tree = filterSettingsTree('commit', locale)
    assert.equal(selectedPage(tree, 'appearance', 'commit'), 'commit')
  }
  assert.deepEqual(
    settingsPath('appearance', 'en').map((n) => n.label),
    ['Appearance & Behavior', 'Appearance & Layout'],
  )
})

test('仓库校验和代理预览使用指定的语言，不改变校验结果', () => {
  const invalid = { action: 'open-repo', path: '', directory: 'D:\\demo' }
  assert.match(resolveRepository([], invalid, 'zh').error, /仓库路径/)
  assert.match(resolveRepository([], invalid, 'en').error, /repository path/)
  const proxy = { ...defaultProxy, mode: 'manual', host: 'localhost', port: '0' }
  assert.match(proxyIssue(proxy, 'en').message, /whole number/)
  assert.match(proxySummary(defaultProxy, undefined, 'zh'), /直连/)
  assert.match(proxySummary(defaultProxy, undefined, 'en'), /Direct/)
})
