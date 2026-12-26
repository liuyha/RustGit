import test from 'node:test'
import { applyPanelSettings } from '../src/panelSettings.ts'
import assert from 'node:assert/strict'
import { clientIssue, initialClients, providerDefaults } from '../src/aiClients.ts'
import {
  initialPrompts,
  localizedPrompt,
  promptError,
  renderPrompt,
  savedPrompts,
} from '../src/aiPrompts.ts'
import {
  appliedProfiles,
  defaultAi,
  inheritProfile,
  missingProfile,
  previewInput,
  previewBatchMessage,
  resolveProfile,
  setProfile,
} from '../src/aiSettings.ts'
import { batchGroups, checkPlan } from '../src/commitPlan.ts'
import { defaultProxy, proxyIssue, proxySummary } from '../src/proxySettings.ts'
import { defaultLayout, defaultPreferences } from '../src/settings.ts'
import {
  changedPages,
  filterSettingsTree,
  settingsPages,
  settingsPath,
  settingsTree,
  undoPage,
} from '../src/settingsTree.ts'
import { bounds } from '../src/logFilter.ts'
import { resolveLocale } from '../src/locale.ts'
const repo = {
  id: 'A',
  name: 'sample',
  path: '/tmp/sample',
  branch: 'main',
  commitMode: 'batch',
  changes: ['review.py', 'tests/test_review.py', '.env.test', 'package.json', 'unselected'].map(
    (path, i) => ({ path, status: 'M', added: i + 1, removed: i }),
  ),
  checked: ['review.py', 'tests/test_review.py', '.env.test', 'package.json'],
}

test('只跟随首个支持的系统语言，手选英文和中文始终保持', () => {
  for (const [langs, want] of [
    [['en-GB', 'zh'], 'en'],
    [['ja-JP', 'zh_TW', 'en'], 'zh'],
    [['uk', 'en_US'], 'en'],
    [['fr'], 'zh'],
    [[], 'zh'],
  ]) {
    assert.equal(resolveLocale('system', langs), want)
    for (const manual of ['zh', 'en']) assert.equal(resolveLocale(manual, langs), manual)
  }
})

test('中英文搜索语言切换直达外观设置，输出语言单独指向提交助手', () => {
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
  }
})

test('图标按钮名称默认开启，独立于日志引用标签并可在外观页撤销', () => {
  const base = { ...defaultPreferences, ...defaultLayout(1380) }
  assert.equal(base.showIconLabels, true)
  for (const query of ['显示图标按钮名称', '图标文字', 'show icon button labels']) {
    assert.deepEqual(settingsPages(filterSettingsTree(query)), ['appearance'])
  }
  const draft = { ...base, showIconLabels: false }
  assert.deepEqual([...changedPages(base, draft, false)], ['appearance'])
  assert.deepEqual(undoPage({ showIconLabels: false, showLabels: false }, 'appearance'), {
    showLabels: false,
  })
})

test('按父路径和关键词搜索全部 13 页，单页撤销保留其他更改', () => {
  assert.equal(settingsPages(settingsTree).length, 13)
  assert.deepEqual(settingsPages(filterSettingsTree('系统设置 SOCKS5')), ['proxy'])
  assert.deepEqual(
    settingsPath('proxy').map((x) => x.id),
    ['behavior', 'system', 'proxy'],
  )
  const base = { ...defaultPreferences, ...defaultLayout(1380) }
  const draft = { fontSize: 15, proxy: { ...base.proxy, mode: 'system' } }
  assert.equal(base.autoMergeEdits, false)
  assert.deepEqual(settingsPages(filterSettingsTree('自动应用')), ['diff'])
  assert.deepEqual([...changedPages(base, { ...base, autoMergeEdits: true }, false)], ['diff'])
  assert.deepEqual(undoPage({ autoMergeEdits: true, fontSize: 15 }, 'diff'), { fontSize: 15 })
  assert.deepEqual([...changedPages(base, { ...base, ...draft }, false)].sort(), ['font', 'proxy'])
  assert.deepEqual(undoPage(draft, 'proxy'), { fontSize: 15 })
  assert.equal(defaultLayout(970).details, true)
  assert.equal(defaultLayout(969).details, false)
  assert.equal(defaultLayout(599).left, false)
})

test('网络代理校验端口、IPv6、域名边界和排除项', () => {
  const p = {
    ...defaultProxy,
    mode: 'manual',
    protocol: 'SOCKS5',
    host: '::1',
    port: '1080',
    bypass: 'localhost, *.Example.com，127.0.0.1',
  }
  assert.equal(proxyIssue(p), undefined)
  for (const host of ['x.example.com', 'a.b.EXAMPLE.com', 'localhost', '127.0.0.1'])
    assert.match(proxySummary(p, host), /直连/)
  for (const host of ['example.com', 'otherexample.com'])
    assert.match(proxySummary(p, host), /SOCKS5 · \[::1\]:1080/)
  for (const port of ['0', '65536', '-2', '1.5', '1e2'])
    assert.equal(proxyIssue({ ...p, port }).field, 'port')
  for (const host of ['https://localhost', 'user@example.com', '[:::1]', '256.0.0.1'])
    assert.equal(proxyIssue({ ...p, host }).field, 'host')
  assert.equal(proxyIssue({ ...p, bypass: '*.127.0.0.1' }).field, 'bypass')
})

test('配置检查拒绝命令参数、未知适配器、凭据 URL、越界温度和无效密钥变量名', () => {
  const issue = (patch) => clientIssue({ ...initialClients[0], ...patch }, initialClients)?.field
  for (const endpoint of ['codex --help', 'claude -p', '../codex', 'arbitrary', 'codex.cmd', 'a | codex'])
    assert.equal(issue({ endpoint }), 'endpoint')
  for (const endpoint of [
    'codex',
    'claude',
    'D:\\Program Files\\Codex\\codex.exe',
    '/usr/local/bin/claude',
  ])
    assert.equal(issue({ endpoint }), undefined)
  for (const timeout of [0, 601, 1.2, NaN]) assert.equal(issue({ timeout }), 'timeout')
  const web = providerDefaults('openai')
  for (const endpoint of [
    'file:///api',
    'https://user:pass@example.com/',
    'https://example.com/?key=x',
    'https://example.com/#section',
  ])
    assert.equal(issue({ ...web, endpoint }), 'endpoint')
  assert.equal(issue({ ...web, apiKeyEnv: 'SECRET-KEY' }), 'apiKeyEnv')
  assert.equal(issue({ ...providerDefaults('anthropic'), temperature: 1.01 }), 'temperature')
  assert.equal(issue({ ...providerDefaults('ollama'), temperature: 2 }), undefined)
})

test('按工作空间复制完整配置，删除引用待显式应用，恢复继承沿用最新全局值', () => {
  const local = setProfile(defaultAi.aiProfiles, 'A', {
    language: 'English',
    rememberMode: false,
    clientId: 'claude',
  })
  const profiles = setProfile(local, undefined, {
    language: '日本語',
    defaultMode: 'aggregate',
    batchMessagePromptId: 'summary',
  })
  const prefs = { ...defaultAi, aiProfiles: profiles }
  assert.equal(resolveProfile(prefs, 'A').mode, 'normal')
  assert.equal(resolveProfile(prefs, 'A').profile.language, 'English')
  assert.equal(resolveProfile(prefs, 'B').profile.language, '日本語')
  assert.equal(resolveProfile(prefs, 'B').mode, 'aggregate')
  const removed = { ...prefs, aiClients: prefs.aiClients.filter((c) => c.id !== 'claude') }
  assert.ok(missingProfile(removed, 'A'))
  assert.equal(appliedProfiles(removed).overrides.A.clientId, 'codex')
  assert.equal(removed.aiProfiles.overrides.A.clientId, 'claude')
  assert.deepEqual(inheritProfile(profiles, 'A'), { global: profiles.global, overrides: {} })
  assert.equal(defaultAi.aiProfiles.global.language, '简体中文')
})

test('普通和分批消息使用单行标题，聚合仅在正文逐项使用同一套 Emoji 和类型', () => {
  const format = '<emoji> <type>(<scope>): <subject>'
  const pairs = ['💥 feat', '🐛 fix', '📝 docs', '🌷 style', '🎉 refactor', '🏰 chore', '🔧 ci']
  for (const locale of ['zh', 'en']) {
    const normal = previewInput(defaultAi, repo, 'A', 'normal', locale)
    const aggregate = previewInput(defaultAi, repo, 'A', 'aggregate', locale)
    const batch = previewInput(defaultAi, repo, 'A', 'batch', locale)
    assert.ok(batch.batchPreviews.length)
    for (const { text } of [normal, aggregate, ...batch.batchPreviews]) {
      assert.ok(text.includes(format))
      assert.deepEqual(
        [...text.matchAll(/^\| (\p{Extended_Pictographic}) \| (\w+) \|/gmu)].map(
          ([, emoji, type]) => `${emoji} ${type}`,
        ),
        pairs,
      )
      assert.doesNotMatch(text, /{{|unselected/)
    }
    const single = locale === 'zh' ? /只输出最终的一行提交信息/ : /only the final one-line commit message/
    for (const { text } of [normal, ...batch.batchPreviews]) {
      assert.match(text, single)
      assert.ok(!text.includes('- ' + format))
    }
    assert.equal(aggregate.prompt.id, 'changelog')
    assert.doesNotMatch(aggregate.text, single)
    assert.ok(aggregate.text.includes('- ' + format))
    assert.match(aggregate.text, locale === 'zh' ? /总标题后空一行/ : /one blank line after the title/)
    assert.ok(!batch.text.includes(format))
  }
})

test('智能分批按实际目的规划，各批默认输入与选中同一组文件的普通模式完全一致', () => {
  for (const locale of ['zh', 'en']) {
    const plan = previewInput(defaultAi, repo, 'A', 'batch', locale)
    assert.equal(plan.prompt.id, 'batch')
    assert.match(plan.text, locale === 'zh' ? /按实际变更目的/ : /Group changes by their purpose/)
    assert.match(plan.text, /JSON.*paths.*reason/)
    assert.match(plan.text, locale === 'zh' ? /恰好出现一次/ : /exactly once/)
    assert.doesNotMatch(plan.text, /<emoji>|^M unselected$|{{/m)
    assert.ok(plan.batchPreviews.length > 1)
    for (const { paths, text } of plan.batchPreviews) {
      const normal = previewInput(defaultAi, { ...repo, checked: paths }, 'A', 'normal', locale)
      assert.deepEqual(plan.batchMessagePrompt, normal.prompt)
      assert.equal(text, normal.text)
    }
  }
})

test('只翻译未改的模板字段，单次变量替换保留文件名中的花括号', () => {
  const original = initialPrompts[0]
  const translated = localizedPrompt(original, 'en')
  const [renamed] = savedPrompts([original], [{ ...translated, name: '我们的小组' }], 'en')
  assert.equal(renamed.body, original.body)
  assert.equal(localizedPrompt(renamed, 'en').name, '我们的小组')
  const result = renderPrompt(renamed, repo, '简体中文', 'en')
  assert.match(result, /Simplified Chinese/)
  assert.match(result, /4 files, 10 insertions, 6 deletions/)
  assert.doesNotMatch(result, /unselected/)
  const prompt = { id: 'new', name: 'demo', body: '{{repo}} {{branch}} {{language}} {{stats}}' }
  assert.equal(
    renderPrompt(prompt, { ...repo, name: '{{branch}}', checked: [] }, 'English'),
    '{{branch}} main 英语 0 个文件，新增 0 行，删除 0 行',
  )
  assert.match(promptError({ ...prompt, body: '{{diff}}' }, initialPrompts), /不支持变量/)
  assert.equal(promptError(prompt, initialPrompts), '')
})

test('测试关联只影响建议，手调预览和各批消息模板独立', () => {
  assert.deepEqual(batchGroups(repo, true), [
    ['review.py', 'tests/test_review.py'],
    ['.env.test'],
    ['package.json'],
  ])
  assert.equal(batchGroups(repo, false).length, 4)
  const prefs = {
    ...defaultAi,
    aiProfiles: setProfile(defaultAi.aiProfiles, 'A', { batchMessagePromptId: 'summary' }),
  }
  const input = previewInput(prefs, repo, 'A', 'batch')
  assert.equal(input.prompt.id, 'batch')
  assert.equal(input.batchMessagePrompt.id, 'summary')
  assert.match(input.batchPreviews[0].text, /test_review\.py/)
  const custom = previewBatchMessage(initialPrompts[0], repo, 'English', ['review.py', 'unselected'])
  assert.match(custom, /1 个文件，新增 1 行，删除 0 行/)
  assert.doesNotMatch(custom, /test_review|unselected/)
  const groups = [
    { paths: ['review.py', '.env.test'], enabled: true },
    { paths: ['tests/test_review.py'], enabled: false },
  ]
  assert.deepEqual(checkPlan(groups, repo.checked, [['review.py', 'tests/test_review.py']], true), {
    mixed: ['.env.test'],
    warnings: ['package.json', 'tests/test_review.py'],
  })
  assert.deepEqual(checkPlan(groups, repo.checked, [], false), { mixed: ['.env.test'], warnings: [] })
})

test('日志日期以本地日历计算，昨天不含今天，月末限定到目标月最后一天', () => {
  const now = new Date(2026, 11, 24, 19, 55)
  const day = (m, d) => new Date(2026, m - 1, d).getTime() / 1000
  assert.deepEqual(bounds(-1, now), { since: day(12, 23), until: day(12, 24) })
  assert.deepEqual(bounds(7, now), { since: day(12, 18), until: day(12, 25) })
  assert.equal(bounds(30, now).since, day(11, 25))
  assert.equal(bounds(90, now).since, day(9, 24))
  assert.equal(bounds(90, new Date(2026, 4, 31)).since, day(2, 28))
})

test('应用其他设置不改变桌面默认布局，窄屏抽屉和堆叠详情分开保存', () => {
  const prefs = { ...defaultPreferences, ...defaultLayout(1380) }
  const small = { left: false, right: true, details: false }
  const result = applyPanelSettings(prefs, small, { ...prefs, ...small, fontSize: 16 }, 520, false)
  assert.deepEqual(result.edits, {})
  assert.equal(result.drawer, 'right')
  assert.deepEqual(result.next, { ...prefs, fontSize: 16 })
  const medium = applyPanelSettings(prefs, small, { ...prefs }, 780, false)
  assert.deepEqual(medium.edits, { showLeft: true, stackedDetails: true })
  assert.deepEqual(medium.next, prefs)
  const reset = applyPanelSettings(
    { ...prefs, details: false },
    small,
    { ...prefs, ...defaultLayout(720) },
    720,
    true,
  )
  assert.equal(reset.next.details, true)
})
