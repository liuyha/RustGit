import assert from 'node:assert/strict'

export async function verify(app) {
  const { git, save, button, menuItem, snap } = app
  await app.stop()
  const path = 'src/samples.ts'
  const initial = `export type Sample = {
  id: number
  name: string
  archived: boolean
}

export function visibleSamples(samples: Sample[]) {
  return samples.filter((sample) => !sample.archived)
}
`
  const sorted =
    initial +
    `
export function sortByName(samples: Sample[]) {
  return visibleSamples(samples).sort((a, b) =>
    a.name.localeCompare(b.name),
  )
}
`
  function commit(source, author, date, title) {
    save(path, source)
    git('add', '--', path)
    const identity = author + ' <local@example.invalid>'
    git('commit', '--only', '--author', identity, '--date', date.toISOString(), '-m', title, '--', path)
  }
  commit(initial, 'Mori', new Date(2025, 7, 13, 10), '过滤已归档的样本')
  const title = 'feat(样本): 按名称排序'
  commit(sorted, 'Ada', new Date(2025, 9, 26, 13, 20, 45), title)
  const hash = git('rev-parse', 'HEAD').slice(0, 8)
  git('commit', '--only', '-m', '补充开发环境说明', '--', 'README.md')
  const source = sorted.replace('a.name.localeCompare(b.name)', "a.name.localeCompare(b.name, 'zh-CN')")
  save(path, source)
  const status = git('status', '--porcelain')
  await app.start()
  await app.waitIdle()
  const { page } = app
  await page.setViewportSize({ width: 1380, height: 880 })
  if (await button('关闭提示').isVisible()) await button('关闭提示').click()
  const select = (name) => page.getByRole('treeitem', { name, exact: true }).click()
  await button('项目').click()
  await select('src')
  await select('samples.ts')
  const header = page.locator('.source-commit')
  await header.filter({ hasText: title }).waitFor()
  const text = await header.innerText()
  assert.ok(text.includes(hash))
  assert.match(text, /Ada/)
  assert.match(text, /2025-10-26 13:20:45/)

  const blame = page.locator('.source-blame')
  const menu = () => page.locator('.source-viewport').click({ button: 'right' })
  assert.equal(await blame.count(), 0)
  await menu()
  await menuItem('使用 Git 追溯注解').waitFor()
  await snap('file-history-menu')
  await menuItem('使用 Git 追溯注解').click()
  await blame.filter({ hasText: '未提交' }).waitFor()
  const annotations = await blame.innerText()
  assert.match(annotations, /2025\/8\/13/)
  assert.match(annotations, /2025\/10\/26/)
  assert.match(annotations, /Mori[\s\S]*Ada[\s\S]*未提交[\s\S]*Ada/)
  await snap('file-history')
  await page.keyboard.press('Control+,')
  await button('深色').click()
  await page.locator('.settings-tree [data-id="editor"]').click()
  await page.getByRole('switch', { name: '显示行号' }).click()
  await button('确定').click()
  await app.modal().waitFor({ state: 'hidden' })
  await page.locator('.source-numbers').waitFor({ state: 'hidden' })
  await blame.filter({ hasText: '未提交' }).waitFor()
  await page.setViewportSize({ width: 480, height: 640 })
  const viewport = page.locator('.source-viewport')
  await viewport.press('Control+f')
  const find = page.getByRole('textbox', { name: '在文件中查找' })
  await find.fill('sample.archived')
  await page.waitForFunction(() => document.querySelector('.source-viewport').scrollLeft > 0)
  const gutter = await blame.boundingBox()
  assert.equal(gutter.x, (await viewport.boundingBox()).x)
  assert.ok(gutter.width > 80)
  assert.ok(
    Math.abs(
      (await header.locator('time').boundingBox()).y -
        (await header.locator('.copy-hash').boundingBox()).y,
    ) < 2,
  )
  await snap('file-history-narrow')
  // An explicit refresh and a second Find shortcut must retain the search and
  // the relevant source position without tearing down the viewer.
  await page.keyboard.press('F5')
  await app.waitIdle()
  await header.filter({ hasText: title }).waitFor()
  await blame.filter({ hasText: '未提交' }).waitFor()
  assert.equal(await find.inputValue(), 'sample.archived')
  assert.ok(await viewport.evaluate((el) => el.scrollLeft > 0))
  await viewport.press('Control+f')
  assert.ok(
    await find.evaluate(
      (el) =>
        el === document.activeElement && el.selectionStart === 0 && el.selectionEnd === el.value.length,
    ),
  )
  await find.press('Escape')
  await page.setViewportSize({ width: 1380, height: 880 })
  await page.locator('.source-viewport').press('Control+a')
  assert.equal(await page.evaluate(() => window.getSelection().getRangeAt(0).toString()), source)
  await menu()
  await menuItem('隐藏 Git 追溯注解').click()
  await blame.waitFor({ state: 'hidden' })
  await select('new.ts')
  await header.filter({ hasText: '暂无提交记录' }).waitFor()
  assert.doesNotMatch(await header.innerText(), /Ada/)
  await menu()
  await menuItem('使用 Git 追溯注解').click()
  await blame.filter({ hasText: '未提交' }).waitFor()
  assert.doesNotMatch(await blame.innerText(), /Ada|Mori/)
  assert.equal(git('status', '--porcelain'), status)
  console.log('Verified file-specific history, line attribution, source selection and untracked files')
}
