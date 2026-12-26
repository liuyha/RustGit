import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Open a merge started outside the app. The same line has two disjoint edits,
// and a separate conflict is below the editor's first visible page.
export async function verify({ page, repo, git, save, button, menuItem, waitIdle, modal, snap }) {
  if (git('status', '--porcelain'))
    git('stash', 'push', '--include-untracked', '-m', 'Before editor test')
  const path = 'src/OrderSummary.java'
  const other = 'src/rates.ts'
  const source = (x, y, rate, tail) =>
    [
      'class OrderSummary {',
      '  int x = ' + x + ', y = ' + y + ';',
      ...Array.from({ length: 160 }, (_, i) => '  // Order ' + i),
      '  double rate = ' + rate + ';',
      '  int scale = 3;',
      '  String currency = "CNY";',
      '  // ' + tail,
      '}',
      '',
    ].join('\n')
  save(path, source(1, 2, '0.05', 'base'))
  save(other, 'export const rates = [1, 2]\n')
  git('add', '.')
  git('commit', '-m', '建立费率基线')
  git('switch', '-c', 'billing')
  save(path, source(1, 4, '0.13', 'base'))
  save(other, 'export const rates = [1, 4]\n')
  git('commit', '-am', '调整第二档')
  git('switch', 'main')
  save(path, source(3, 2, '0.09', 'local'))
  save(other, 'export const rates = [3, 2]\n')
  git('commit', '-am', '调整第一档')
  assert.throws(() => git('merge', '--no-edit', 'billing'))
  const unmerged = git('ls-files', '-u')
  assert.equal(unmerged.split('\n').length, 6)
  const disk = readFileSync(join(repo, path), 'utf8')
  await page.keyboard.press('F5')
  await waitIdle()
  await button('解决冲突…').first().click()
  const dialog = modal()
  await dialog.locator('.resolution-group').first().waitFor()
  await page.keyboard.press('ArrowDown')
  await dialog
    .locator('.resolution-filename button[aria-pressed=true]')
    .filter({ hasText: 'OrderSummary.java' })
    .waitFor()
  await page.keyboard.press('Enter')
  const result = dialog.locator('[data-pane=result]')
  await dialog.getByText('1 个更改, 2 个冲突').waitFor()
  await result.locator('.cm-line').filter({ hasText: 'int x = 1' }).click({ button: 'right' })
  await menuItem('合并行内修改').click()
  await result.locator('.cm-line').filter({ hasText: 'int x = 3, y = 4;' }).waitFor()
  await button('撤销编辑').click()
  await button('折叠未更改行').click()
  await result.locator('.cm-foldPlaceholder').first().waitFor()
  await button('展开未更改行').click()
  await result.locator('.cm-foldPlaceholder').waitFor({ state: 'hidden' })
  await result.locator('.cm-line').filter({ hasText: 'int x = 1' }).click()
  await page.keyboard.press('ControlOrMeta+f')
  await result.locator('input[name=search]').fill('Order 32')
  await page.keyboard.press('Enter')
  await result.locator('.cm-searchMatch').first().waitFor()
  await page.keyboard.press('Escape')
  await result.locator('.cm-search').waitFor({ state: 'hidden' })
  await page.keyboard.press('F7')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.merge-panes .cm-scroller')].filter((el) => el.scrollTop > 1000)
        .length === 3,
  )
  await result.locator('.cm-activeLineGutter').filter({ hasText: '163' }).waitFor()
  const accept = button('接受左侧 2')
  await accept.waitFor()
  const line = dialog
    .locator('[data-pane=ours] .cm-lineNumbers .cm-gutterElement')
    .filter({ hasText: /^163$/ })
  if (await line.isVisible()) {
    const digits = await line.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect().left
    })
    const arrow = await accept.boundingBox()
    assert.ok(arrow.x + arrow.width <= digits, '非悬浮滚动条下的接受按钮不得遮住三位数行号')
  }
  await snap('merge-scrolled')
  await button('转到第 2 行').first().click()
  await result.locator('.cm-activeLineGutter').filter({ hasText: /^2$/ }).waitFor()
  await button('转到第 163 行').first().click()
  await result.locator('.cm-activeLineGutter').filter({ hasText: '163' }).waitFor()
  const rate = result.locator('.cm-line').filter({ hasText: 'double rate = 0.05' })
  await rate.click({ button: 'right' })
  await menuItem('保留双方（先右后左）').click()
  await result.locator('.cm-line').filter({ hasText: '0.13' }).waitFor()
  await result.locator('.cm-line').filter({ hasText: '0.09' }).waitFor()
  await button('撤销编辑').click()
  await rate.click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' // reviewed')
  await rate.click({ button: 'right' })
  await menuItem('保留当前结果并标记已解决').click()
  await dialog.getByText('1 个更改, 1 个冲突').waitFor()
  await page.keyboard.press('Escape')
  await dialog.getByText('1/3').waitFor()
  await button('解决所有简单冲突').click()
  await dialog.getByText('3/3').waitFor()
  await dialog.getByText('1/1').waitFor()
  assert.equal(await dialog.locator('.resolution-filename').count(), 0)
  assert.equal(await dialog.locator('.resolved-file').filter({ hasText: '待暂存' }).count(), 2)
  assert.equal(git('ls-files', '-u'), unmerged)
  assert.equal(readFileSync(join(repo, path), 'utf8'), disk)
  await snap('merge-drafts')
  await button('接受并完成').click()
  await button('确认并暂存 (2)').click()
  await button('核对合并提交').waitFor()
  assert.equal(git('ls-files', '-u'), '')
  assert.equal(git('show', ':' + other), 'export const rates = [3, 4]')
  const expected = source(3, 4, '0.05', 'local').replace('0.05;', '0.05; // reviewed')
  assert.equal(readFileSync(join(repo, path), 'utf8'), expected)
  assert.equal(git('show', ':' + path), expected.trimEnd())
  console.log(
    'Verified keyboard navigation, sync, folding, search, manual drafts and simple conflict resolution',
  )
}
