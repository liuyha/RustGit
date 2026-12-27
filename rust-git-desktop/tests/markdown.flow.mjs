import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export async function verify({ page, git, save, button, waitIdle, menuItem, snap }) {
  const source = [
    '# 阅读指南',
    '',
    '![图标](icon.png)',
    '',
    '[查看示例](src/Example.java)',
    '',
    '- [x] 已检查',
    '',
    '| 参数 | 值 |',
    '| --- | --- |',
    '| page | 1 |',
    '',
    '## 代码 **示例**',
    '',
    '~~~java',
    'public int count() { return 42; }',
    '~~~',
    '',
    '~~~sh',
    '# 代码注释',
    '~~~',
    '',
    '<script>window.unsafe = true</script>',
    '<img src="https://example.invalid/pixel" onerror="window.unsafe = true">',
    '',
    ...Array.from({ length: 40 }, (_, i) => '第 ' + i + ' 条记录\n'),
    '## 代码 示例',
    '',
    '[返回标题](#阅读指南)',
    '',
  ].join('\n')
  save('guide.MD', source)
  save('icon.png', readFileSync('src-tauri/icons/icon.png'))
  save('src/Example.java', 'class Example { public int count() { return 42; } }\n')
  save('notes.markdown', '没有标题的文档')
  const status = git('status', '--porcelain')
  const index = git('write-tree')
  await page.keyboard.press('F5')
  await waitIdle()
  await button('项目').click()
  const open = (name) => page.getByRole('treeitem', { name, exact: true }).click()
  await open('guide.MD')
  const preview = page.locator('.markdown-body')
  const outline = page.getByRole('navigation', { name: '目录' })
  const raw = page.locator('.source-text')
  await preview.locator('h1').waitFor()
  assert.equal(await button('查看模式').getAttribute('aria-pressed'), 'true')
  assert.equal(await raw.count(), 0)
  assert.deepEqual(await outline.locator('button').allTextContents(), [
    '阅读指南',
    '代码 示例',
    '代码 示例',
  ])
  assert.equal(await preview.locator('input:disabled:checked').count(), 1)
  assert.equal(await preview.locator('td').count(), 2)
  assert.equal(await preview.locator('pre .hljs-number').innerText(), '42')
  await page.waitForFunction(() => document.querySelector('.markdown-body img')?.naturalWidth > 0)
  assert.equal(await preview.locator('script, [onerror], [src^="https:"]').count(), 0)
  assert.equal(await page.evaluate(() => window.unsafe), undefined)
  await snap('markdown-preview')
  await outline.locator('button').last().click()
  await page.waitForFunction(() => document.querySelector('.markdown-viewport').scrollTop > 0)
  await preview.getByText('返回标题').click()
  await page.waitForFunction(() => document.querySelector('.markdown-viewport').scrollTop < 10)
  await button('隐藏目录').click()
  await outline.waitFor({ state: 'hidden' })
  await button('显示目录').click()
  await outline.waitFor()
  await page.keyboard.press('Control+f')
  const find = page.getByRole('textbox', { name: '在文件中查找' })
  await find.fill('代码 示例')
  await page.getByText('1 / 2', { exact: true }).waitFor()
  await find.press('Enter')
  await page.getByText('2 / 2', { exact: true }).waitFor()
  await find.press('Escape')
  await button('源码 + 查看').click()
  await raw.waitFor()
  assert.equal(await raw.textContent(), source)
  assert.equal(await outline.count(), 0)
  assert.ok(await preview.isVisible())
  assert.ok(await raw.locator('.hljs-section').first().isVisible())
  assert.equal(await raw.locator('.hljs-code .hljs-number').innerText(), '42')
  await snap('markdown-split')
  await page.locator('.source-viewport').click({ button: 'right' })
  await menuItem('使用 Git 追溯注解').click()
  await page.locator('.source-blame').filter({ hasText: '未提交' }).waitFor()
  await button('查看模式').click()
  await preview.getByText('查看示例').click()
  await raw.locator('.hljs-keyword').first().waitFor()
  assert.equal(await raw.locator('.hljs-number').innerText(), '42')
  assert.equal(await preview.count(), 0)
  await open('notes.markdown')
  await preview.getByText('没有标题的文档').waitFor()
  assert.equal(await outline.count(), 0)
  assert.equal(await raw.count(), 0)
  assert.equal(git('write-tree'), index)
  assert.equal(git('status', '--porcelain'), status)
}
