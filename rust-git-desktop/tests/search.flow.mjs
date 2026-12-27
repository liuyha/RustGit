import assert from 'node:assert/strict'

export async function verify({ page, git, snap }) {
  const head = git('rev-parse', 'HEAD')
  const staged = git('write-tree')
  const status = git('status', '--porcelain')
  const popup = page.locator('.search-everywhere')
  const input = popup.getByRole('combobox', { name: '随处搜索' })
  const results = popup.getByRole('option')
  const selected = popup.locator('[role=option][aria-selected=true] .search-name')
  async function shiftTwice() {
    await page.keyboard.press('Shift')
    await page.keyboard.press('Shift')
  }
  async function search(term) {
    await shiftTwice()
    await input.waitFor()
    assert.ok(await input.evaluate((el) => el === document.activeElement))
    await input.fill(term)
  }

  await page.locator('#commit-message').fill('保留提交草稿')
  await page.keyboard.press('Shift')
  await page.keyboard.press('Shift+ArrowLeft')
  assert.equal(await popup.count(), 0)
  await search('review.ts:2:3')
  await input.press('Escape')
  await page.waitForFunction(() => document.activeElement.id === 'commit-message')
  await search('review.ts:2:3')
  assert.equal(await popup.locator('.search-section').count(), 0)
  assert.equal(await selected.innerText(), 'review.ts')
  assert.ok(await results.first().locator('.search-icon:first-child').isVisible())

  // WebKit can finish composition before dispatching the Enter that confirmed it.
  for (const [isComposing, keyCode] of [
    [true, 13],
    [false, 229],
    [false, 13],
  ]) {
    await input.evaluate(
      (el, [isComposing, keyCode]) => {
        const composition = (type) => el.dispatchEvent(new CompositionEvent(type, { bubbles: true }))
        const enter = { key: 'Enter', bubbles: true, cancelable: true }
        composition('compositionstart')
        if (!isComposing) composition('compositionend')
        el.dispatchEvent(new KeyboardEvent('keydown', { ...enter, isComposing, keyCode }))
        if (isComposing) composition('compositionend')
        el.dispatchEvent(new KeyboardEvent('keyup', enter))
      },
      [isComposing, keyCode],
    )
    assert.ok(await input.isVisible())
    assert.ok(await input.evaluate((el) => el === document.activeElement))
    assert.equal(await input.inputValue(), 'review.ts:2:3')
  }
  await input.press('Enter')
  await page.waitForFunction(() =>
    Array.from(CSS.highlights.get('source-current') ?? [])[0]
      ?.toString()
      .startsWith('const active'),
  )

  await search('review')
  await input.press('Tab')
  await input.press('Tab')
  assert.equal(await popup.locator('[role=tab][aria-selected=true]').innerText(), '文件')
  assert.equal(await input.inputValue(), 'review')
  assert.equal(await selected.innerText(), 'review.ts')
  await input.press('Tab')
  await results.filter({ hasText: 'review.ts:1' }).waitFor()
  await input.press('Enter')
  await page.waitForFunction(
    () => Array.from(CSS.highlights.get('source-current') ?? [])[0]?.toString() === 'review',
  )

  await search('开发环境说明')
  await input.press('Shift+Tab')
  await results.filter({ hasText: 'README.md:3' }).click()
  await page.locator('.markdown-viewport').waitFor()
  await page.waitForFunction(
    () => Array.from(CSS.highlights.get('source-current') ?? [])[0]?.toString() === '开发环境说明',
  )

  await search('feature/search')
  await popup.getByRole('tab', { name: 'Git' }).click()
  await input.press('Enter')
  await page.locator('.entry[aria-selected=true]').filter({ hasText: '记录审核操作' }).waitFor()
  await search('初始化审核工作台')
  await results.filter({ hasText: '初始化审核工作台' }).waitFor()
  await input.press('Enter')
  await page.locator('.entry[aria-selected=true]').filter({ hasText: '初始化审核工作台' }).waitFor()

  await search('push')
  await popup.getByRole('tab', { name: '操作' }).click()
  assert.equal(await selected.innerText(), '推送')
  await snap('search-actions')
  await input.press('Escape')
  await search('commit panel')
  await input.press('Enter')
  await page.waitForFunction(() => document.activeElement.id === 'commit-message')
  assert.equal(await page.locator('#commit-message').inputValue(), '保留提交草稿')
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('write-tree'), staged)
  assert.equal(git('status', '--porcelain'), status)
}
