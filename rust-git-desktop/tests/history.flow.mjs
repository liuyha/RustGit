import assert from 'node:assert/strict'

export async function verify(app) {
  const { git, gitInput, button, menuItem, modal, waitIdle, snap } = app
  const tip = git('rev-parse', 'HEAD')
  await app.stop()
  // Fast-import a generated descendant branch. No checkout, fetch or new files.
  let data = ''
  for (let i = 1; i <= 324; i++) {
    const subject = 'delta-' + String(i).padStart(3, '0')
    const author = i % 3 === 0 ? 'Ada' : 'Mori'
    data +=
      'commit refs/heads/long-history\ncommitter ' +
      author +
      ' <local@example.invalid> ' +
      (1700000000 + i) +
      ' +0000\ndata ' +
      subject.length +
      '\n' +
      subject +
      '\n' +
      (i === 1 ? 'from ' + tip + '\n' : '') +
      '\n'
  }
  gitInput(data + 'done\n', 'fast-import', '--quiet')
  assert.equal(git('rev-list', '--count', 'HEAD..long-history'), '324')
  await app.start()
  await waitIdle()
  const { page } = app
  const current = page.locator('.entry[aria-selected=true]')
  const rows = page.locator('.entry')
  const search = page.locator('#log-search')
  const expectCount = (n) =>
    page.waitForFunction((n) => document.querySelectorAll('.entry').length === n, n)
  const atHead = () => current.filter({ hasText: '合并搜索与键盘导航' }).waitFor()
  await atHead()
  await expectCount(39)
  await snap('deep-history')
  await page.getByText(/还有 300 条更新的记录/).click()
  await expectCount(189)
  await page.getByText(/还有 150 条更新的记录/).click()
  await expectCount(339)
  assert.match(await current.innerText(), /delta-324/)
  assert.equal(
    new Set(await rows.evaluateAll((elements) => elements.map((e) => e.title.split('\n').at(-1)))).size,
    339,
  )
  await button('定位到 HEAD').click()
  await atHead()
  await search.fill('delta-')
  await expectCount(150)
  await page.getByText(/加载更多/).click()
  await expectCount(300)
  await page.getByText(/加载更多/).click()
  await expectCount(324)
  await button('作者').click()
  await menuItem('Ada').click()
  await expectCount(108)
  await button('切换提交顺序').click()
  await current.filter({ hasText: 'delta-003' }).waitFor()
  await button('定位到 HEAD').click()
  await atHead()
  await expectCount(39)
  assert.equal(git('rev-parse', 'HEAD'), tip)
  await page.locator('.local-leaf').filter({ hasText: 'long-history' }).click()
  await current.filter({ hasText: 'delta-324' }).waitFor()
  await current.press('ArrowDown')
  await current.filter({ hasText: 'delta-323' }).waitFor()
  await current.press('Enter')
  await button('从此处新建分支').click()
  await modal().locator('input').fill('from-history')
  await button('创建并切换').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'long-history^'))
  assert.equal(git('branch', '--show-current'), 'from-history')
  assert.equal(git('diff', '--cached', '--name-only'), 'config.json')
  console.log(
    'Verified a HEAD beyond 300 commits, pagination in both directions, full-history filters, keyboard navigation and branching at a selected commit',
  )
}
