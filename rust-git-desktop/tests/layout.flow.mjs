import assert from 'node:assert/strict'
import { mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

export async function verify(app) {
  const { page, button, language, snap, waitIdle, modal } = app
  mkdirSync('.test-output/audit', { recursive: true })
  page.setDefaultTimeout(10000)
  const changed = page.locator('.changed-file').first()
  const draft = page.locator('#commit-message')
  const viewport = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(
      ([width, height]) =>
        window.innerWidth === width &&
        window.innerHeight === height &&
        !!document.querySelector('.workspace.stacked') === (width >= 600 && width < 970),
      [width, height],
    )
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
  }
  const inspect = async (name) => {
    const metrics = await page.evaluate(() => {
      const problems = []
      const visible = (e) => !e.closest('[inert]') && e.clientWidth
      for (const el of document.querySelectorAll(
        '.panel-title,.filters,.topbar,.commit-form,.commit-actions,.commit-mode-row,.generation-tools',
      )) {
        if (visible(el) && el.scrollWidth > el.clientWidth + 1)
          problems.push(el.className + ' overflow ' + (el.scrollWidth - el.clientWidth))
      }
      for (const el of document.querySelectorAll(
        '.panel-title button,.filters button,.commit-form button,.topbar button,.commit-form textarea',
      )) {
        if (!visible(el) || el.disabled) continue
        const box = el.getBoundingClientRect()
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        if (!el.contains(hit))
          problems.push('covered ' + (el.ariaLabel ?? el.innerText ?? el.className).trim())
      }
      const log = document.querySelector('.log-scroll')
      const sidebar = document.querySelector('.sidebar-tabs')
      return {
        logHeight: log.clientHeight,
        sidebarOverflow: sidebar ? sidebar.scrollWidth - sidebar.clientWidth : null,
        problems,
      }
    })
    console.log(name, JSON.stringify(metrics))
    await snap('audit/' + name)
    assert.deepEqual(metrics.problems, [], name)
    assert.equal(metrics.sidebarOverflow ?? 0, 0, name + ' sidebar tabs')
    const rowHeight = await page
      .locator('.entry')
      .first()
      .evaluate((el) => el.offsetHeight)
    assert.ok(metrics.logHeight >= 2 * rowHeight, name + ' must retain room for two complete rows')
  }

  await changed.waitFor()
  await viewport(970, 620)
  await inspect('10-small')
  await viewport(600, 500)
  await inspect('11-stacked')
  await button('日志选项').click()
  await page.getByRole('menuitem', { name: '区分大小写' }).waitFor()
  await page.getByRole('menuitem', { name: '正则表达式' }).press('Escape')
  await page.getByRole('menu').waitFor({ state: 'hidden' })
  await button('提交详情').click()
  await changed.waitFor()
  await inspect('12-details')
  await page.keyboard.press('Alt+F12')
  const terminal = page.locator('.terminal-line input')
  await terminal.waitFor()
  await inspect('13-terminal')
  await page.keyboard.press('Alt+F12')
  await viewport(750, 620)
  await changed.waitFor()
  await inspect('14-middle')
  await viewport(480, 500)
  const trigger = button('仓库地址')
  const root = realpathSync.native(app.repo)
  assert.equal(await trigger.innerText(), root)
  await trigger.click()
  const locations = page.getByRole('dialog', { name: '仓库地址' })
  await locations.waitFor()
  assert.deepEqual(await locations.locator('.repo-address-value:visible').allTextContents(), [
    root,
    app.git('remote', 'get-url', 'origin'),
  ])
  assert.equal(await locations.locator('.repo-address-actions button:visible').count(), 4)
  await page.keyboard.press('Escape')
  await locations.waitFor({ state: 'hidden' })
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
  await button('提交面板').click()
  await draft.waitFor()
  await page.locator('main[inert]').waitFor()
  await page.mouse.move(0, 0)
  await inspect('15-drawer')
  await button('筛选变更').click()
  const search = page.getByRole('textbox', { name: '筛选变更' })
  await search.fill('src/')
  await search.press('Escape')
  await search.waitFor({ state: 'hidden' })
  assert.ok(await button('筛选变更').evaluate((b) => b === document.activeElement))
  await page.keyboard.press('Escape')
  await draft.waitFor({ state: 'hidden' })
  assert.ok(await button('提交面板').evaluate((b) => b === document.activeElement))
  const repository = button('仓库信息')
  await repository.click()
  await page.locator('.repository-panel:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.repository-panel').waitFor({ state: 'hidden' })
  assert.ok(await repository.evaluate((b) => b === document.activeElement))
  await page.keyboard.press('Control+k')
  await page.locator('#commit-message:focus').waitFor()
  await page.keyboard.press('Escape')
  await draft.waitFor({ state: 'hidden' })

  await viewport(1380, 880)
  const left = page.getByRole('separator', { name: '调整分支与项目侧栏宽度' })
  const right = page.getByRole('separator', { name: '调整提交面板宽度' })
  for (const [handle, key, original] of [
    [left, 'ArrowRight', 248],
    [right, 'ArrowLeft', 346],
  ]) {
    await handle.press(key)
    assert.equal(await handle.getAttribute('aria-valuenow'), String(original + 16))
    await handle.press('Enter')
    assert.equal(await handle.getAttribute('aria-valuenow'), String(original))
  }
  const check = (path) => page.getByRole('checkbox', { name: '勾选 ' + path, exact: true })
  await button('全部折叠').click()
  await button('筛选变更').click()
  await search.fill('SRC/')
  await page.getByText('匹配 2 项 · 另有 2 项已选').waitFor()
  await button('提交选项').click()
  const rollback = page.getByRole('menuitem', { name: '回滚前请清除筛选' })
  await rollback.waitFor()
  assert.ok(await rollback.isDisabled())
  await page.keyboard.press('Escape')
  await page.getByRole('menu').waitFor({ state: 'hidden' })
  await button('全选匹配项').click()
  assert.equal(await check('src/new.ts').getAttribute('aria-checked'), 'true')
  await button('查看差异 src/review.ts').click()
  await page.locator('.diff-body').waitFor()
  await page.locator('.file-button[aria-current=true]').waitFor()
  await page.mouse.move(0, 0)
  await snap('audit/19-filter')
  await button('取消勾选匹配项').click()
  await search.fill('no-such-file')
  await page.getByText('未找到匹配的变更').waitFor()
  await search.press('Escape')
  for (const path of ['README.md', 'config.json'])
    assert.equal(await check(path).getAttribute('aria-checked'), 'true')
  for (const path of ['src/new.ts', 'src/review.ts'])
    assert.equal(await check(path).getAttribute('aria-checked'), 'false')
  await check('src/review.ts').click()
  await button('关闭差异').click()
  await changed.waitFor()

  await page.keyboard.press('Control+,')
  await modal().locator('[data-id="terminal"]').click()
  await modal().getByRole('combobox', { name: '终端字号' }).selectOption('18')
  await button('确定').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  await page.keyboard.press('Alt+F12')
  await terminal.waitFor()
  assert.equal(await terminal.evaluate((e) => getComputedStyle(e).fontSize), '18px')
  const handle = page.getByRole('separator', { name: '调节终端高度' })
  await handle.press('ArrowUp')
  assert.equal(await handle.getAttribute('aria-valuenow'), '236')
  await handle.press('Enter')
  assert.equal(await handle.getAttribute('aria-valuenow'), '220')
  await page.keyboard.press('Alt+F12')
  await changed.waitFor()
  await language('en')
  await viewport(600, 500)
  await changed.waitFor()
  await inspect('16-english')
  await viewport(970, 620)
  await inspect('17-english')
  await viewport(1120, 650)
  await inspect('18-english')
  await viewport(1380, 880)
  await language('zh')
  await page.keyboard.press('Control+,')
  await modal().locator('[data-id="font"]').click()
  await modal().getByRole('combobox', { name: '全局字号' }).selectOption('16')
  await modal().getByRole('combobox', { name: '行高' }).selectOption('2')
  await button('确定').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  await viewport(600, 500)
  await changed.waitFor()
  await inspect('20-large-type')
  await page.keyboard.press('Alt+F12')
  await terminal.waitFor()
  await inspect('21-large-terminal')
  await page.keyboard.press('Alt+F12')
  await viewport(1380, 880)
  await language('en')
  await viewport(600, 500)
  await changed.waitFor()
  await inspect('22-large-english')
  const folder = 'documentation-for-the-repository-onboarding-workflow'
  mkdirSync(join(app.repo, folder))
  app.save(folder + '/example.ts', 'export const example = true\n')
  await page.keyboard.press('F5')
  await waitIdle()
  await page.locator('[aria-label="Select ' + folder + '/example.ts"]').waitFor()
  await page.keyboard.press('Alt+F12')
  await terminal.fill('cd ' + folder)
  await terminal.press('Enter')
  const prompt = page.locator('.terminal-line .terminal-prompt')
  await prompt.filter({ hasText: folder }).waitFor()
  await terminal.fill('pwd')
  const promptRect = await prompt.boundingBox()
  const inputRect = await terminal.boundingBox()
  await snap('audit/23-long-prompt')
  assert.equal(await terminal.inputValue(), 'pwd')
  assert.ok(Math.abs(promptRect.y - inputRect.y) <= 2, 'The prompt must stay next to the input')
  assert.ok(inputRect.width >= 120, 'The command needs enough room to remain readable')
  assert.ok((await prompt.getAttribute('title'))?.includes(folder))
  await terminal.press('Escape')
  assert.equal(await draft.inputValue(), '')
  assert.equal(app.git('diff', '--cached', '--name-only'), 'config.json')
}
