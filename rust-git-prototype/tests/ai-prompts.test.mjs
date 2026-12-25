import assert from 'node:assert/strict'
import test from 'node:test'
import {
  initialPrompts,
  localizedPrompt,
  promptError,
  renderPrompt,
  savedPrompts,
} from '../src/aiPrompts.ts'
import { makeRepo } from '../src/model.ts'

const prompt = { id: 'custom', name: '团队规范', body: '请只输出一行提交标题。' }

test('编辑内置提示词时只保存改过的字段，切换语言不改写用户输入或副本', () => {
  const english = initialPrompts.map((item) => localizedPrompt(item, 'en'))
  assert.deepEqual(savedPrompts(initialPrompts, english, 'en'), initialPrompts)
  const edited = [
    { ...english[0], name: 'My rules' },
    { ...english[1], body: 'Use {{language}}' },
    { ...english[2], id: 'copy' },
    prompt,
  ]
  const saved = savedPrompts(initialPrompts, edited, 'en')
  assert.deepEqual(saved[0], { ...initialPrompts[0], name: 'My rules' })
  assert.deepEqual(saved[1], { ...initialPrompts[1], body: 'Use {{language}}' })
  assert.deepEqual(saved.slice(2), edited.slice(2))
  assert.deepEqual(
    saved.map((item) => localizedPrompt(item, 'en')),
    edited,
  )
})

test('英文提示词编辑器使用英文空状态和变量错误', () => {
  const repo = { ...makeRepo('demo', '#000'), checked: [] }
  const template = { ...prompt, body: '{{files}}' }
  assert.equal(renderPrompt(template, repo, 'English', 'en'), '(No files selected)')
  for (const item of initialPrompts) {
    const result = renderPrompt(item, repo, '简体中文', 'en')
    assert.match(result, /Simplified Chinese/)
    assert.doesNotMatch(result, /\p{Script=Han}|\{\{/u)
  }
  assert.equal(
    promptError({ ...prompt, body: '{{unknown}}' }, [], 'en'),
    'Unsupported variable {{unknown}}',
  )
})

test('四份示例提示词可直接编辑并预览', () => {
  const repo = makeRepo('rust-git', '#000')
  assert.equal(initialPrompts.length, 4)
  assert.equal(new Set(initialPrompts.map((item) => item.id)).size, 4)
  assert.equal(initialPrompts[0].name, '约定式提交')
  for (const item of initialPrompts) {
    assert.equal(promptError({ ...item, body: item.body + '\n不要加句号。' }, initialPrompts), '')
    const result = renderPrompt(item, repo, '简体中文')
    assert.match(result, /简体中文/)
    assert.match(result, /src\/App\.tsx/)
    assert.doesNotMatch(result, /{{|README\.md/)
  }
})

test('约定式提交预览包含所选变更、标题规范和自检要求，输出语言可单独设置', () => {
  const template = initialPrompts.find((item) => item.id === 'conventional')
  const repo = makeRepo('demo', '#000', 'DM', 'feature/list')
  const text = renderPrompt(template, repo, '简体中文')
  assert.match(text, /仓库：demo\n分支：feature\/list/)
  assert.match(text, /实际 Git Diff/)
  assert.match(text, /<emoji> <type>\(<scope>\): <subject>/)
  assert.match(text, /不得将 refactor 作为默认类型/)
  assert.match(text, /使用简体中文/)
  assert.match(text, /15～40 个汉字/)
  assert.match(text, /输出前自检/)
  assert.match(text, /只输出最终的一行提交信息/)
  assert.match(renderPrompt(template, repo, '日本語', 'en'), /Write in Japanese/)
})

test('聚合模板示例使用无前缀总标题、空行和各不重复的约定式正文', () => {
  const template = initialPrompts.find((item) => item.id === 'changelog')
  const repo = makeRepo('demo', '#000', 'DM', 'feature/list')
  for (const locale of ['zh', 'en']) {
    const text = renderPrompt(template, repo, '简体中文', locale)
    assert.ok(text.includes('- <emoji> <type>(<scope>): <subject>'))
    assert.match(text, /feature\/list/)
    const example = text.split(locale === 'zh' ? '## 格式示例\n\n' : '## Example format\n\n')[1]
    const [title, body] = example.split('\n\n')
    assert.match(title, /^[^\n]+Maven.+IDE.+$/)
    assert.doesNotMatch(title, /\p{Extended_Pictographic}|^[-\w]+\(|^-/u)
    const lines = body.split('\n')
    assert.deepEqual(
      lines.map((line) => line.match(/^- 🏰 chore\(([a-z-]+)\): .+$/u)?.[1]),
      ['maven', 'ui-deps', 'openidea'],
    )
  }
})

test('智能分批按实际目的规划整文件归属、依赖顺序和混合改动复核，单独生成消息', () => {
  const prompt = initialPrompts.find((item) => item.id === 'batch')
  assert.match(prompt.body, /按实际变更目的/)
  assert.match(prompt.body, /只有一个目的时只安排一批/)
  assert.match(prompt.body, /恰好出现一次/)
  assert.match(prompt.body, /一个文件涉及多个目的.*人工复核/)
  assert.match(prompt.body, /先后顺序/)
  assert.match(prompt.body, /JSON.*paths.*reason.*分组理由/)
  assert.match(prompt.body, /不生成提交消息/)
  assert.doesNotMatch(prompt.body, /<emoji>|为每批写/)
})

test('名称忽略首尾空格和大小写排重，编辑原提示词时可保留原名', () => {
  const saved = { ...prompt, name: 'Fix' }
  assert.equal(promptError({ ...saved, name: ' fix ' }, [saved]), '')
  assert.match(promptError({ ...saved, id: 'new', name: ' FIX ' }, [saved]), /同名/)
})

test('名称和内容均不能为空，支持没有变量的纯文本', () => {
  assert.match(promptError({ ...prompt, name: '  ' }, []), /名称/)
  assert.match(promptError({ ...prompt, body: '\n\t' }, []), /内容/)
  assert.equal(promptError(prompt, []), '')
  assert.equal(renderPrompt(prompt, makeRepo('demo', '#000'), '英语'), prompt.body)
})

test('预览只使用当前分支下勾选的文件和统计，忽略失效或重复的勾选记录', () => {
  const repo = makeRepo('D:\\work\\demo', '#000', 'DM', 'feature/list')
  repo.changes = [
    { path: 'src/list.ts', status: 'M', added: 4, removed: 2 },
    { path: 'private.txt', status: 'D', added: 0, removed: 100 },
    { path: 'tests/list.ts', status: '?', added: 5, removed: 0 },
  ]
  repo.checked = ['src/list.ts', 'tests/list.ts', 'missing.txt', 'tests/list.ts']
  const body = '{{repo}} / {{ branch }} / {{language}}\n{{files}}\n{{stats}}'
  assert.equal(
    renderPrompt({ ...prompt, body }, repo, '英语'),
    'demo / feature/list / 英语\nM src/list.ts\n? tests/list.ts\n2 个文件，新增 9 行，删除 2 行',
  )
})

test('没有勾选时显示空选择和零统计，不回退到全部文件', () => {
  const repo = makeRepo('rust-git', '#000')
  repo.checked = []
  assert.equal(
    renderPrompt({ ...prompt, body: '{{files}}\n{{stats}}' }, repo, '中文'),
    '（未勾选文件）\n0 个文件，新增 0 行，删除 0 行',
  )
})

test('重复变量全部替换，路径中的变量和特殊字符保留原文', () => {
  const repo = makeRepo('demo', '#000')
  const path = 'src/{{branch}}/$&.ts'
  repo.changes = [{ path, status: 'A', added: 1, removed: 0 }]
  repo.checked = [path]
  assert.equal(
    renderPrompt({ ...prompt, body: '{{files}} | {{files}}' }, repo, '中文'),
    `A ${path} | A ${path}`,
  )
})

test('未知变量会提示更正，预览保留原文', () => {
  for (const body of ['{{unknown}}', '{{constructor}}', '{{__proto__}}']) {
    assert.match(promptError({ ...prompt, body }, []), /不支持变量/)
    assert.equal(renderPrompt({ ...prompt, body }, makeRepo('demo', '#000'), '中文'), body)
  }
})
