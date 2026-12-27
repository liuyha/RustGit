import assert from 'node:assert/strict'
import test from 'node:test'
import { fileLanguage } from '../src/workspace.ts'
import { highlight } from '../src/syntax.ts'
import { documentPath } from '../src/markdown.ts'

test('查看器和文件图标按最后一个扩展名识别 Markdown，忽略大小写', () => {
  for (const path of ['README.md', 'doc/介绍.MD', 'doc/guide.Markdown', 'info.mdown', 'a.mkd'])
    assert.equal(fileLanguage(path), 'markdown')
  assert.equal(fileLanguage('README.md.txt'), 'txt')
  assert.equal(fileLanguage('a.md/src/Example.JAVA'), 'java')
})

test('文件和 Markdown 围栏按语言高亮关键词、函数、字符串、数字及注释，保留源码文本', () => {
  const java = '// greeting\npublic String message() { return "hi" + 42; }'
  const markup = highlight(fileLanguage('src/Example.java'), java).__html
  for (const token of ['keyword', 'title function_', 'string', 'number', 'comment'])
    assert.ok(markup.includes('class="hljs-' + token + '"'))
  assert.equal(markup, highlight('java', java).__html)
  for (const [file, code] of [
    ['index.tsx', 'export const n = 1'],
    ['app.mjs', 'let n = 1'],
    ['settings.gradle.kts', 'val n = 1'],
    ['main.rs', 'fn main() {}'],
    ['main.go', 'package main'],
    ['test.py', 'def run(): pass'],
    ['query.sql', 'SELECT 1'],
    ['App.vue', '<template><b>demo</b></template>'],
    ['.env.test', 'PORT=1420'],
    ['Cargo.toml', 'version = "1"'],
    ['Dockerfile.dev', 'FROM node:22'],
    ['pre-commit', 'echo ready'],
  ]) {
    const html = highlight(fileLanguage(file), code).__html
    assert.match(html, /class="hljs-/, file)
    assert.doesNotMatch(html, /<template>/)
    assert.equal(
      html
        .replace(/<[^>]*>/g, '')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"'),
      code,
    )
  }
})

test('未知语言、纯文本和超出高亮上限的源码沿用纯文本查看器', () => {
  for (const language of ['unknown', 'txt', '', '__proto__'])
    assert.equal(highlight(language, '<div>raw</div>'), undefined)
  assert.equal(highlight('js', 'x'.repeat(200_001)), undefined)
  assert.match(highlight('html', '<script>1</script>').__html, /&lt;/)
})

test('文档引用相对当前文件解析，支持中文、空格和锚点，不读取仓库之外的路径', () => {
  const path = 'docs/readme/README.md'
  assert.equal(documentPath(path, '../示例%20文件.md#标题'), 'docs/示例 文件.md')
  assert.equal(documentPath(path, './images/icon.png?v=2'), 'docs/readme/images/icon.png')
  assert.equal(documentPath(path, '../../src/lib.rs'), 'src/lib.rs')
  assert.equal(documentPath('README.md', 'docs/100%.md'), 'docs/100%.md')
  for (const url of [
    '../../../other.png',
    '../../.git/config',
    '%2e%2e/../../x',
    '//example.com/a',
    'https://example.com/a',
    'file:///etc/passwd',
    'data:image/png;base64,AAA',
  ])
    assert.equal(documentPath(path, url), null, url)
})
