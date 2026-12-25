import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Time the work triggered by each input, including React's discrete update and
// layout, without CDP transport or frame-interval noise. Use a real WebView.
async function measureDraft(page, name) {
  const result = await page.locator('#commit-message').evaluate(async (input) => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const elapsed = []
    input.focus()
    for (let i = 0; i < 23; i++) {
      await frame()
      const then = performance.now()
      set.call(input, input.value + 'x')
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }))
      await Promise.resolve()
      input.getBoundingClientRect()
      if (i >= 3) elapsed.push(performance.now() - then)
    }
    elapsed.sort((a, b) => a - b)
    return {
      elements: document.querySelectorAll('*').length,
      median: (elapsed[9] + elapsed[10]) / 2,
      p95: elapsed[18],
      value: input.value.length,
    }
  })
  assert.equal(result.value, 23)
  // Keep timings as diagnostics. The structural assertions below detect
  // unbounded DOM growth without a machine-specific timing cutoff.
  console.log('Draft input (ms)', name, JSON.stringify(result))
  await page.locator('#commit-message').fill('')
}

export async function verify(app) {
  const { git, gitInput, repo, save, waitIdle, button } = app
  await app.stop()
  mkdirSync(join(repo, 'modules'))
  mkdirSync(join(repo, 'updates'))
  for (let i = 0; i < 1500; i++) save('modules/item-' + i + '.ts', 'export const item = ' + i + '\n')
  git('add', 'modules')
  git('commit', '--only', '-m', '添加项目模块', '--', 'modules')
  const tip = git('rev-parse', 'HEAD')
  let data = ''
  for (let i = 1; i <= 600; i++) {
    const label = 'chore(modules): refresh index ' + i
    data +=
      'commit refs/heads/main\ncommitter Performance <local@example.invalid> ' +
      (1750000000 + i) +
      ' +0000\ndata ' +
      label.length +
      '\n' +
      label +
      '\n' +
      (i === 1 ? 'from ' + tip + '\n' : '') +
      '\n'
  }
  gitInput(data + 'done\n', 'fast-import', '--quiet')
  for (let i = 0; i < 150; i++) save('updates/delta-' + i + '.txt', 'change ' + i + '\n')
  save(
    'src/new.ts',
    Array.from({ length: 1400 }, (_, i) => 'export const enabled' + i + ' = true\n').join(''),
  )
  assert.equal(git('rev-list', '--count', 'HEAD'), '616')
  await app.start()
  await waitIdle()
  const { page } = app
  await page.setViewportSize({ width: 1380, height: 880 })
  await page.locator('.entry[aria-selected=true]').filter({ hasText: 'refresh index 600' }).waitFor()
  await page.locator('.change-row').first().waitFor()
  await page.locator('.change-row[aria-setsize="152"]').first().waitFor()
  assert.ok((await page.locator('.change-row').count()) < 80)
  await measureDraft(page, '150 commits, 155 changes')
  for (const count of [300, 450, 600, 616]) {
    await page.getByText(/加载更多/).click()
    await page.waitForFunction(
      (n) => Number(document.querySelector('.entry')?.getAttribute('aria-setsize')) === n,
      count,
    )
  }
  await measureDraft(page, '616 commits, 155 changes')
  const selected = page.locator('.entry[aria-selected=true]')
  // Appending when HEAD is selected must not jump back to the top.
  assert.ok(await page.locator('.log-scroll').evaluate((el) => el.scrollTop > el.clientHeight))
  await button('定位到 HEAD').click()
  await page.waitForFunction(() => document.querySelector('.log-scroll').scrollTop === 0)
  assert.ok((await page.locator('.entry').count()) < 80)
  await selected.press('End')
  await selected.filter({ hasText: '初始化审核工作台' }).waitFor()
  assert.equal(await selected.getAttribute('aria-posinset'), '616')
  await selected.press('PageUp')
  assert.ok(Number(await selected.getAttribute('aria-posinset')) < 615)
  await selected.press('Home')
  await selected.filter({ hasText: 'refresh index 600' }).waitFor()
  await button('项目').click()
  await page.getByRole('treeitem', { name: 'modules', exact: true }).click()
  await page.getByRole('treeitem', { name: 'item-0.ts', exact: true }).waitFor()
  assert.ok((await page.getByRole('treeitem').count()) < 80)
  await measureDraft(page, 'expanded modules')
  const first = page.getByRole('treeitem', { name: 'item-0.ts', exact: true })
  await first.press('End')
  const current = page.locator('[role=treeitem][aria-selected=true]')
  assert.match(await current.innerText(), /README.md/i)
  await current.press('Home')
  await current.filter({ hasText: 'review-web' }).waitFor()
  await first.waitFor()
  await button('查看差异 src/new.ts').click()
  await page.locator('.diff-body').waitFor()
  await measureDraft(page, 'expanded modules and 1400-line diff')
  await page.locator('.diff-line').last().waitFor({ state: 'attached' })
  await app.snap('large-repository')
  assert.equal(git('diff', '--cached', '--name-only'), 'config.json')
}
