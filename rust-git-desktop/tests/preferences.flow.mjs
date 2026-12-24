import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export async function verify(app) {
  const { home, git, button, menuItem, modal, waitIdle, snap, start, stop, language, open } = app
  const q = (selector) => app.page.locator(selector)
  const tree = (id) => q('.settings-tree [data-id="' + id + '"]')
  const draft = () => q('#commit-message')
  const input = () => app.page.getByLabel('终端输入')
  const amend = () => app.page.getByRole('checkbox', { name: '修改上次提交' })
  const database = (fn) => {
    const db = new DatabaseSync(join(home, '.rust-git', 'rust-git.sqlite3'))
    try {
      return fn(db)
    } finally {
      db.close()
    }
  }
  const stored = () =>
    database((db) =>
      JSON.parse(db.prepare('SELECT preferences_json FROM app_state').get().preferences_json),
    )
  const settings = async () => {
    await app.page.keyboard.press('Control+,')
    await modal().waitFor()
  }
  const done = async () => {
    await modal().waitFor({ state: 'hidden' })
    await waitIdle()
  }
  const accept = async () => {
    await button('确定').click()
    await done()
  }
  const restart = async () => {
    await stop()
    await start()
    await waitIdle()
  }
  const environment = async (languages) => {
    // Only the disposable test webview sees the simulated platform languages.
    await app.page.evaluate((languages) => {
      Object.defineProperty(navigator, 'languages', { value: languages, configurable: true })
      window.dispatchEvent(new Event('languagechange'))
    }, languages)
  }
  const expectLanguage = async (lang) => q('html[lang="' + lang + '"]').waitFor()
  const other = join(home, 'other')
  git('init', '-b', 'main', other)
  const message = '普通说明'
  await draft().fill(message)
  await amend().click()
  await waitIdle()
  await draft().fill('手动修订说明')
  await button('提交选项').click()
  await menuItem('添加签署行').click()
  await open(other)
  assert.equal(await amend().getAttribute('aria-checked'), 'false')
  assert.equal(await draft().inputValue(), '')
  await q('.repo').filter({ hasText: 'review-web' }).click()
  await q('.repo-switch').filter({ hasText: 'review-web' }).waitFor()
  await waitIdle()
  assert.equal(await amend().getAttribute('aria-checked'), 'true')
  assert.equal(await draft().inputValue(), '手动修订说明')
  await restart()
  assert.equal(await draft().inputValue(), message)
  assert.equal(await amend().getAttribute('aria-checked'), 'false')
  await button('提交选项').click()
  await menuItem('取回修订草稿').click()
  assert.equal(await draft().inputValue(), '手动修订说明')
  await amend().click()
  assert.equal(await draft().inputValue(), message)
  await button('隐藏提交面板').click()
  await settings()
  const showCommit = app.page.getByRole('switch', { name: '提交面板' })
  assert.equal(await showCommit.getAttribute('aria-checked'), 'false')
  await showCommit.click()
  await accept()
  await draft().waitFor()
  await button('终端').click()
  await input().fill('git log --oneline')
  await settings()
  await button('恢复默认布局').click()
  await accept()
  assert.equal(await input().count(), 0)
  assert.equal(await draft().inputValue(), message)
  await button('终端').click()
  assert.equal(await input().inputValue(), 'git log --oneline')
  await button('隐藏终端').click()
  console.log(
    'Verified amend isolation, explicit retrieval after restart and layout reset preserving live terminal and drafts',
  )
  await app.page.setViewportSize({ width: 830, height: 740 })
  await settings()
  await app.page.getByRole('switch', { name: '提交详情' }).click()
  await accept()
  await q('.details').waitFor()
  await app.page.setViewportSize({ width: 540, height: 710 })
  await button('仓库侧栏').click()
  await settings()
  if (await button('目录').isVisible()) await button('目录').click()
  await tree('font').click()
  await app.page.getByLabel('全局字号').selectOption('14')
  await snap('narrow-settings')
  await accept()
  await q('.sidebar').waitFor()
  await app.page.keyboard.press('Escape')
  await app.page.setViewportSize({ width: 1380, height: 880 })
  await q('.sidebar').waitFor()
  await q('.commit-panel').waitFor()
  assert.equal(stored().left, true)
  assert.equal(stored().right, true)
  assert.equal(stored().fontSize, 14)
  await environment(['fr-FR', 'zh-HK', 'en'])
  await language('system')
  await expectLanguage('zh-CN')
  await environment(['ja-JP', 'en-CA', 'zh-TW'])
  await expectLanguage('en')
  assert.equal(stored().uiLanguage, 'system')
  await language('en')
  await environment(['zh-CN'])
  await expectLanguage('en')
  assert.equal(stored().uiLanguage, 'en')
  await restart()
  await environment(['zh-TW'])
  await expectLanguage('en')
  assert.equal(await draft().inputValue(), message)
  assert.equal(stored().aiProfiles.global.language, '简体中文')
  await language('zh')
  await environment(['en-US'])
  await expectLanguage('zh-CN')
  await settings()
  await button('恢复默认值').click()
  await accept()
  assert.equal(stored().uiLanguage, 'system')
  await expectLanguage('en')
  await language('zh')
  const target = new URL(app.page.url())
  target.searchParams.set('platform', 'macos')
  await app.page.goto(target.toString())
  await waitIdle()
  await q('.topbar[data-platform=macos]').waitFor()
  const x = async (selector) => (await q(selector).boundingBox()).x
  assert.ok((await x('.window-close')) < (await x('.repo-switch')))
  await app.page.keyboard.press('F10')
  assert.equal(await button('文件').count(), 0)
  await snap('mac-preview')
  console.log(
    'Verified drawer and stacked layout preferences, simulated language changes, manual choice across restart, system defaults and macOS chrome preview',
  )
  await stop()
  database((db) => {
    db.exec(
      "UPDATE app_state SET preferences_json=json_set(preferences_json,'$.aiProfiles.global.clientId','gone')",
    )
  })
  await start()
  await waitIdle()
  const missing = app.page.getByRole('button', { name: /客户端或提示词已丢失/ })
  await missing.waitFor()
  assert.ok(await button('生成提交说明').isDisabled())
  assert.equal(await draft().inputValue(), message)
  assert.ok(await button('提交…').isEnabled())
  await missing.click()
  await app.page.getByRole('button', { name: /修复缺失引用/ }).click()
  await accept()
  await missing.waitFor({ state: 'hidden' })
  assert.equal(stored().aiProfiles.global.clientId, 'codex')
  console.log(
    'Verified no silent client substitution, manual commit availability, and explicit reference repair',
  )
}
