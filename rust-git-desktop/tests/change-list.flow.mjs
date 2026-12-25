import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export async function verify(app) {
  await app.stop()
  const { repo, save, git, button, waitIdle } = app
  mkdirSync(join(repo, 'pending'))
  for (let i = 0; i < 1000; i++) save('pending/mod-' + i + '.ts', 'export const version=' + i + '\n')
  await app.start()
  await waitIdle()
  const { page } = app
  await page.setViewportSize({ width: 1380, height: 880 })
  await page.locator('[aria-label="勾选 src/review.ts"]').waitFor()
  // The first two clicks warm up the handlers. Only the DOM size and selection
  // are assertions. Record timings for comparisons on the same machine.
  const elapsed = await page.evaluate(async () => {
    const box = document.querySelector('[aria-label="勾选 src/review.ts"]')
    const data = []
    const start = box.ariaChecked
    for (let i = 0; i < 12; i++) {
      await new Promise((done) => requestAnimationFrame(done))
      const then = performance.now()
      box.click()
      await Promise.resolve()
      box.getBoundingClientRect()
      if (i > 1) data.push(Math.round((performance.now() - then) * 10) / 10)
    }
    return {
      start,
      final: box.ariaChecked,
      population: document.querySelectorAll('.change-row').length,
      total: document.querySelectorAll('*').length,
      data,
    }
  })
  console.log('selection', JSON.stringify(elapsed))
  assert.equal(elapsed.start, 'true')
  assert.equal(elapsed.start, elapsed.final)
  assert.ok(elapsed.population < 90)
  const scroller = page.locator('.commit-changes')
  const rows = page.getByRole('list', { name: '未跟踪文件', exact: true })
  assert.equal(await rows.getByRole('listitem').first().getAttribute('aria-setsize'), '1002')
  const middle = rows.locator('[aria-posinset="502"]')
  assert.equal(await middle.count(), 0)
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight / 2
  })
  await middle.waitFor()
  const selected = middle.getByRole('checkbox')
  await selected.click()
  const target = (await selected.getAttribute('aria-label')).slice('勾选 '.length)
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const last = rows.locator('[aria-posinset="1002"]')
  await last.getByRole('button').press('Shift+Tab')
  assert.ok(await last.getByRole('checkbox').evaluate((e) => e === document.activeElement))
  await scroller.evaluate((el) => {
    el.scrollTop = 0
  })
  await page.locator('.group-check button[aria-label="变更"]').click()
  await page.locator('.group-check button[aria-label="变更"]').click()
  const search = page.getByRole('textbox', { name: '筛选变更' })
  await button('筛选变更').click()
  await search.fill(target)
  const check = page.getByRole('checkbox', { name: '勾选 ' + target, exact: true })
  assert.equal(await check.getAttribute('aria-checked'), 'true')
  await check.click()
  await search.fill('')
  console.log(
    'filter',
    await search.evaluate(async (input) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      const data = []
      for (const value of [
        'm',
        'mo',
        'mod',
        'mod-',
        'mod-1',
        'mod-19',
        'mod-198',
        'mod-19',
        'mod-1',
        'mod-',
        '',
      ]) {
        await new Promise((done) => requestAnimationFrame(done))
        const start = performance.now()
        set.call(input, value)
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }))
        await Promise.resolve()
        input.getBoundingClientRect()
        data.push([
          value,
          document.querySelectorAll('.change-row').length,
          Math.round((performance.now() - start) * 10) / 10,
        ])
      }
      return JSON.stringify(data)
    }),
  )
  await search.fill('PENDING/')
  await page.getByText('匹配 1000 项 · 另有 3 项已选').waitFor()
  await button('全选匹配项').click()
  await page.locator('.commit-mode-row').filter({ hasText: '1003/1005' }).waitFor()
  assert.ok(await button('回滚所选变更').isDisabled())
  await search.fill('mod-198')
  await page.getByText('匹配 1 项 · 另有 1002 项已选').waitFor()
  const selectedFile = page.getByRole('checkbox', { name: '勾选 pending/mod-198.ts', exact: true })
  assert.equal(await selectedFile.getAttribute('aria-checked'), 'true')
  await button('取消勾选匹配项').click()
  assert.equal(await selectedFile.getAttribute('aria-checked'), 'false')
  await search.fill('PENDING/')
  await button('取消勾选匹配项').click()
  await page.locator('.commit-mode-row').filter({ hasText: '3/1005' }).waitFor()
  await search.press('Escape')
  assert.ok(await button('回滚所选变更').isEnabled())
  assert.equal(git('diff', '--cached', '--name-only'), 'config.json')
}
