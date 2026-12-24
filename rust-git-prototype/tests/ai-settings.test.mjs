import assert from 'node:assert/strict'
import test from 'node:test'
import { initialRepos } from '../src/model.ts'
import { clientInfo, libraryView, promptInfo } from '../src/libraryView.ts'
import { defaultLayout, defaultPreferences } from '../src/settings.ts'
import { changedPages, filterSettingsTree, settingsPages, undoPage } from '../src/settingsTree.ts'
import {
  appliedProfiles,
  copyName,
  defaultAi,
  inheritProfile,
  previewBatchMessage,
  previewInput,
  resolveProfile,
  saveItem,
  setProfile,
  suggestMessage,
} from '../src/aiSettings.ts'

const [repo, other] = initialRepos()
const saved = { ...defaultPreferences, ...defaultLayout(1200) }

test('客户端按连接类型分组，搜索模型或地址只切换详情，不改变正在使用的配置', () => {
  const { aiClients, aiProfiles } = defaultAi
  const original = aiProfiles.global.clientId
  const view = (query, category = '') => libraryView(aiClients, clientInfo, query, category, original)
  assert.deepEqual(
    view('').groups.map(({ name, rows }) => [name, rows.length]),
    [
      ['本地命令行', 2],
      ['HTTP 服务', 1],
    ],
  )
  assert.equal(view(' SONNET ').focused.item.id, 'claude')
  assert.equal(view('localhost').focused.item.id, 'ollama')
  assert.equal(view('', 'HTTP 服务').focused.item.id, 'ollama')
  assert.equal(view('sonnet', 'HTTP 服务').focused, undefined)
  assert.equal(view('').focused.item.id, original)
  assert.equal(aiProfiles.global.clientId, original)
})

test('提示词副本归入自定义，按正文筛选并在最后一份副本移除后回到内置列表', () => {
  const template = saved.aiPrompts[0]
  const copy = { ...template, id: 'copy', name: '自用模板', body: '描述 {{files}} 的改动' }
  const prompts = saveItem(saved.aiPrompts, copy)
  const filtered = libraryView(prompts, promptInfo, '{{files}}', '自定义提示词', template.id)
  assert.equal(filtered.focused.item.id, copy.id)
  assert.equal(filtered.groups.length, 1)
  assert.equal(filtered.groups[0].rows.length, 1)
  const restored = libraryView(saved.aiPrompts, promptInfo, '', filtered.category, copy.id)
  assert.equal(restored.category, '')
  assert.equal(restored.focused.item.id, template.id)
})

test('AI 设置可按服务、模板变量和仓库范围搜索', () => {
  assert.deepEqual(settingsPages(filterSettingsTree('AI')), ['assistant', 'clients', 'prompts'])
  assert.deepEqual(settingsPages(filterSettingsTree('AI Ollama')), ['clients'])
  assert.deepEqual(settingsPages(filterSettingsTree('提示词 变量')), ['prompts'])
  assert.deepEqual(settingsPages(filterSettingsTree('AI 当前仓库')), ['assistant'])
  assert.deepEqual(settingsPages(filterSettingsTree('记住上次提交模式')), ['assistant'])
  assert.deepEqual(settingsPages(filterSettingsTree('聚合模式 提示词')), ['assistant'])
  assert.deepEqual(settingsPages(filterSettingsTree('分批 依赖')), ['assistant'])
  assert.deepEqual(settingsPages(filterSettingsTree('分批 规划')), ['assistant', 'prompts'])
  assert.deepEqual(settingsPages(filterSettingsTree('提交消息提示词')), ['assistant'])
})

test('默认使用普通模式，可切换预览各模式的独立提示词且只显示已勾选文件', () => {
  const { profile, mode } = resolveProfile(defaultAi, repo.path)
  assert.equal(mode, 'normal')
  assert.equal(profile.rememberMode, true)
  assert.equal(profile.linkRelated, true)
  assert.equal(profile.checkDependencies, true)
  for (const [target, prompt] of [
    ['normal', 'conventional'],
    ['aggregate', 'changelog'],
    ['batch', 'batch'],
  ]) {
    const preview = previewInput(defaultAi, repo, repo.path, target)
    assert.equal(preview.mode, target)
    assert.equal(preview.prompt.id, prompt)
    assert.match(preview.text, /src\/services\/review.ts/)
    assert.doesNotMatch(preview.text, /SampleList|gitignore/)
    assert.deepEqual(preview.profile, profile)
    if (target !== 'batch') assert.deepEqual(preview.batchPreviews, [])
  }
})

test('规划预览使用全部勾选文件，消息预览只包含各自批次的路径和统计', () => {
  const preview = previewInput(defaultAi, repo, repo.path, 'batch')
  assert.equal(preview.prompt.id, 'batch')
  assert.equal(preview.batchMessagePrompt.id, 'conventional')
  assert.match(preview.text, /5 个文件，新增 26 行，删除 7 行/)
  assert.deepEqual(
    preview.batchPreviews.flatMap((b) => b.paths),
    repo.checked,
  )
  const [feature, env, deps] = preview.batchPreviews
  assert.match(feature.text, /3 个文件，新增 22 行，删除 4 行/)
  assert.match(env.text, /1 个文件，新增 2 行，删除 1 行/)
  assert.match(deps.text, /1 个文件，新增 2 行，删除 2 行/)
  for (const { paths, text } of preview.batchPreviews) {
    for (const file of repo.changes) assert.equal(text.includes(file.path), paths.includes(file.path))
  }
  const none = previewInput(defaultAi, { ...repo, checked: [] }, repo.path, 'batch')
  assert.deepEqual(none.batchPreviews, [])
  assert.match(none.text, /未勾选文件/)
})

test('调整后的批次只能预览已勾选的文件，重复、失效和越界路径不参与统计', () => {
  const prompt = { id: 'scope', name: '批次范围', body: '{{language}}\n{{files}}\n{{stats}}' }
  const paths = ['package.json', 'package.json', 'src/components/SampleList.tsx', 'unknown.ts']
  assert.equal(
    previewBatchMessage(prompt, repo, 'English', paths),
    '英语\nM package.json\n1 个文件，新增 2 行，删除 2 行',
  )
})

test('关闭测试关联后，提交消息预览拆分为两个文件范围', () => {
  const project = { ...other, checked: other.changes.map((file) => file.path) }
  const linked = previewInput(defaultAi, project, project.path, 'batch')
  assert.equal(linked.batchPreviews.length, 1)
  const aiProfiles = setProfile(defaultAi.aiProfiles, project.path, { linkRelated: false })
  const unlinked = previewInput({ ...defaultAi, aiProfiles }, project, project.path, 'batch')
  assert.equal(unlinked.batchPreviews.length, 2)
  assert.doesNotMatch(unlinked.batchPreviews[0].text, /test_review/)
  assert.deepEqual(unlinked.batchPreviews[1].paths, ['tests/test_review.py'])
  assert.equal(linked.text, unlinked.text)
})

test('分批消息与普通消息使用独立提示词，仓库覆盖和恢复继承不会改动分批规划', () => {
  const global = setProfile(defaultAi.aiProfiles, undefined, { batchMessagePromptId: 'summary' })
  const aiProfiles = setProfile(global, repo.path, { batchMessagePromptId: 'changelog' })
  const options = { ...defaultAi, aiProfiles }
  const preview = previewInput(options, repo, repo.path, 'batch')
  assert.equal(preview.prompt.id, 'batch')
  assert.equal(preview.batchMessagePrompt.id, 'changelog')
  assert.match(preview.batchPreviews[0].text, /短横线/)
  assert.equal(resolveProfile(options, repo.path, 'normal').prompt.id, 'conventional')
  assert.equal(resolveProfile(options, other.path).batchMessagePrompt.id, 'summary')
  const restored = { ...options, aiProfiles: inheritProfile(aiProfiles, repo.path) }
  const inherited = previewInput(restored, repo, repo.path, 'batch')
  assert.equal(inherited.text, preview.text)
  assert.match(inherited.batchPreviews[0].text, /只输出一行/)
})

test('删除消息提示词后只修复使用该模板的引用，保留独立分批规划模板', () => {
  const global = setProfile(defaultAi.aiProfiles, undefined, { batchMessagePromptId: 'summary' })
  const aiProfiles = setProfile(global, repo.path, { batchMessagePromptId: 'changelog' })
  const options = {
    ...defaultAi,
    aiProfiles,
    aiPrompts: defaultAi.aiPrompts.filter((p) => p.id !== 'summary'),
  }
  const applied = appliedProfiles(options)
  assert.equal(applied.global.batchMessagePromptId, 'conventional')
  assert.equal(applied.global.batchPromptId, 'batch')
  assert.equal(applied.overrides[repo.path].batchMessagePromptId, 'changelog')
  assert.equal(resolveProfile(options, other.path).batchMessagePrompt.id, 'conventional')
  assert.equal(aiProfiles.global.batchMessagePromptId, 'summary')
})

test('仓库可覆盖默认模式、提示词和分批选项，切换预览不改写设置', () => {
  const aiProfiles = setProfile(defaultAi.aiProfiles, repo.path, {
    defaultMode: 'batch',
    rememberMode: false,
    batchPromptId: 'summary',
    linkRelated: false,
    checkDependencies: false,
  })
  const options = { ...defaultAi, aiProfiles }
  const preview = previewInput(options, repo, repo.path)
  assert.equal(preview.mode, 'batch')
  assert.equal(preview.prompt.id, 'summary')
  assert.equal(preview.profile.rememberMode, false)
  assert.equal(preview.profile.linkRelated, false)
  assert.equal(preview.profile.checkDependencies, false)
  assert.equal(resolveProfile(options, repo.path, 'aggregate').prompt.id, 'changelog')
  assert.equal(resolveProfile(options, other.path).mode, 'normal')
  assert.equal(resolveProfile(options, other.path, 'batch').prompt.id, 'batch')
  assert.deepEqual(appliedProfiles(options), aiProfiles)
  assert.deepEqual(changedPages(saved, { ...saved, aiProfiles }, false), new Set(['assistant']))
  assert.deepEqual(undoPage({ aiProfiles }, 'assistant'), {})
})

test('删除聚合或分批模板时修正所有引用，保留其他模式的选择', () => {
  const options = {
    ...defaultAi,
    aiPrompts: defaultAi.aiPrompts.filter((p) => p.id !== 'batch' && p.id !== 'changelog'),
    aiProfiles: setProfile(defaultAi.aiProfiles, repo.path, { batchPromptId: 'summary' }),
  }
  const { global, overrides } = appliedProfiles(options)
  assert.equal(global.batchPromptId, 'conventional')
  assert.equal(global.aggregatePromptId, 'conventional')
  assert.equal(overrides[repo.path].batchPromptId, 'summary')
  assert.equal(overrides[repo.path].aggregatePromptId, 'conventional')
  assert.equal(previewInput(options, repo, repo.path, 'aggregate').prompt.id, 'conventional')
  assert.equal(defaultAi.aiProfiles.global.aggregatePromptId, 'changelog')
})

test('独立配置按仓库路径隔离，恢复继承会使用最新全局选择', () => {
  let aiProfiles = setProfile(defaultAi.aiProfiles, repo.path, { language: 'English', review: true })
  aiProfiles = setProfile(aiProfiles, undefined, { clientId: 'ollama', promptId: 'summary' })
  const options = { ...defaultAi, aiProfiles }
  const own = previewInput(options, repo, repo.path)
  assert.equal(own.profile.review, true)
  assert.equal(own.client.id, 'codex')
  assert.equal(own.profile.language, 'English')
  assert.match(own.text, /英语/)
  assert.equal(resolveProfile(options, other.path).client.id, 'ollama')
  assert.equal(resolveProfile(options, '/other/' + repo.name).prompt.id, 'summary')
  const restored = inheritProfile(aiProfiles, repo.path)
  assert.deepEqual(
    resolveProfile({ ...options, aiProfiles: restored }, repo.path).profile,
    aiProfiles.global,
  )
})

test('切换界面语言时，规划和消息预览使用对应模板与统计，输出语言和勾选范围不变', () => {
  const chinese = previewInput(defaultAi, repo, repo.path, 'batch', 'zh')
  const english = previewInput(defaultAi, repo, repo.path, 'batch', 'en')
  assert.equal(english.prompt.name, 'Smart batch planning')
  assert.equal(english.batchMessagePrompt.name, 'Conventional commits')
  assert.equal(english.profile.language, chinese.profile.language)
  assert.match(english.text, /Simplified Chinese/)
  assert.match(english.text, /5 files, 26 insertions, 7 deletions/)
  assert.match(english.batchPreviews[1].text, /1 file, 2 insertions, 1 deletion/)
  assert.deepEqual(
    english.batchPreviews.map((batch) => batch.paths),
    chinese.batchPreviews.map((batch) => batch.paths),
  )
  for (const { text } of [english, ...english.batchPreviews]) {
    assert.doesNotMatch(text, /\p{Script=Han}|\{\{/u)
  }
})

test('删除引用中的客户端和提示词，预览与应用时都回退到列表第一项', () => {
  const prefs = {
    aiClients: defaultAi.aiClients.slice(1),
    aiPrompts: defaultAi.aiPrompts.slice(1),
    aiProfiles: setProfile(defaultAi.aiProfiles, repo.path, { review: true }),
  }
  const resolved = appliedProfiles(prefs)
  assert.equal(resolved.global.clientId, prefs.aiClients[0].id)
  assert.equal(resolved.global.promptId, prefs.aiPrompts[0].id)
  assert.deepEqual(resolveProfile(prefs, repo.path).profile, resolved.overrides[repo.path])
  assert.equal(resolved.overrides[repo.path].review, true)
  assert.equal(defaultAi.aiProfiles.global.clientId, 'codex')
})

test('复制后名称唯一，编辑保留 ID 和顺序，逐页撤销不会清空其他配置', () => {
  const template = saved.aiPrompts[0]
  const copy = { ...template, id: 'copy', name: copyName(saved.aiPrompts, template.name) }
  const list = saveItem(saved.aiPrompts, copy)
  assert.notEqual(copyName(list, template.name), copy.name)
  const aiPrompts = saveItem(list, { ...copy, body: 'changed' })
  assert.equal(aiPrompts.length, saved.aiPrompts.length + 1)
  assert.equal(aiPrompts.at(-1).body, 'changed')
  const aiClients = saved.aiClients.slice(1)
  const patch = { aiClients, aiPrompts }
  assert.deepEqual(changedPages(saved, { ...saved, ...patch }, false), new Set(['clients', 'prompts']))
  assert.deepEqual(undoPage(patch, 'clients'), { aiPrompts })
})

test('生成草稿保留按文件路径推断的原规则，与模型配置无关', () => {
  assert.equal(suggestMessage([]), '')
  assert.equal(
    suggestMessage([{ path: 'test/SampleList.tsx' }]),
    'feat(review-rule): 完善样本列表展示与删除交互',
  )
  assert.equal(
    suggestMessage([{ path: 'a/1.ts' }, { path: 'b/2.ts' }, { path: 'c/3.ts' }]),
    'chore: 更新 1.ts、2.ts 等文件',
  )
  assert.equal(suggestMessage([{ path: 'src/a.ts' }]), 'chore: 更新 a.ts')
})
