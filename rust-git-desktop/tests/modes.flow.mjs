// Run each mode against the same six paths in a new Git working tree.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { fixture } from './delivery.flow.mjs'

export async function verify(app) {
  const { page, home, button, menuItem, modal, waitIdle, snap } = app
  const sample = 'src/pages/review-rule/SampleList.tsx'
  const review = 'src/services/review.ts'
  const command = (mode) => writeFileSync(join(home, 'scenario'), 'delivery-' + mode)
  const done = async () => {
    await modal().waitFor({ state: 'hidden' })
    await waitIdle()
  }
  const apply = async (mode) => {
    const data = fixture(app, 'release-' + mode)
    command(mode)
    await app.open(data.path)
    await page.getByLabel('勾选 ' + sample, { exact: true }).click()
    if (mode !== 'normal') {
      await page.locator('.mode-picker').click()
      await menuItem(mode === 'aggregate' ? '聚合模式' : '智能分批模式').click()
    }
    return data
  }
  const clean = ({ git, initial }, count) => {
    assert.equal(git('rev-list', '--count', initial + '..HEAD'), String(count))
    assert.equal(git('diff', '--name-only', initial, 'HEAD').split('\n').length, 6)
    assert.equal(git('rev-parse', 'origin/develop'), initial)
    assert.equal(git('status', '--porcelain', '-uall'), '?? .openidea/.gitignore')
  }
  const draft = page.locator('#commit-message')
  for (const mode of ['normal', 'aggregate']) {
    const repo = await apply(mode)
    await button('生成提交说明').click()
    await waitIdle()
    assert.equal(await modal().count(), 0)
    assert.ok(await draft.isEditable())
    const original = await draft.inputValue()
    if (mode === 'normal') assert.match(original, /^💥 feat\(review-rule\): .+$/)
    else {
      const [title, blank, ...bullets] = original.split('\n')
      assert.match(title, /^交付审核规则样本列表/)
      assert.equal(blank, '')
      assert.equal(bullets.length, 3)
      assert.match(bullets[0], /^- 💥 feat\(review-rule\): .+$/)
      assert.match(bullets[1], /^- 🏰 chore\(env\): .+$/)
      assert.match(bullets[2], /^- 🏰 chore\(package\): .+$/)
    }
    const edited =
      mode === 'normal'
        ? original + '并更新配置'
        : original.replace('切换测试服务地址并开启试跑', '单独核对测试环境开关')
    assert.notEqual(edited, original)
    assert.equal(
      edited.split('\n').filter((line) => line.startsWith('- ')).length,
      mode === 'normal' ? 0 : 3,
    )
    await draft.fill(edited)
    await draft.press('Control+Enter')
    await button('确认提交').click()
    await done()
    clean(repo, 1)
    assert.equal(repo.git('log', '-1', '--format=%B'), edited)
    assert.equal(await draft.inputValue(), '')
    await page.locator('.status').filter({ hasText: '1 条待推送' }).waitFor()
    if (mode === 'aggregate') {
      await page.locator('.details').filter({ hasText: '单独核对测试环境开关' }).waitFor()
      await snap('aggregate-result')
    }
  }
  console.log(
    'Verified one real commit for six normal files, one with three edited aggregate bullets, and exact preserved Git messages',
  )
  const repo = await apply('plan')
  const showInputs = async () => {
    await button('提交选项').click()
    await menuItem('预览本次输入…').click()
    const preview = page.getByLabel('本批提交消息输入')
    const planning = await page.getByLabel('分批规划输入').innerText()
    assert.match(planning, /6 个文件，新增 46 行，删除 7 行/)
    assert.match(planning, /按实际变更目的/)
    assert.doesNotMatch(planning, /<emoji>/)
    assert.match(await preview.innerText(), /只输出最终的一行提交信息/)
    assert.match(await preview.innerText(), /4 个文件，新增 42 行，删除 4 行/)
    assert.match(await preview.innerText(), /services\/review\.ts/)
    await page.getByLabel('预览批次').selectOption('1')
    assert.match(await preview.innerText(), /\.env\.test/)
    await page.getByLabel('预览批次').selectOption('2')
    assert.match(await preview.innerText(), /package\.json/)
    await modal().locator('footer').getByRole('button', { name: '关闭', exact: true }).click()
    await done()
  }
  await showInputs()
  await button('生成提交计划').click()
  await button('一键生成提交说明').waitFor()
  const first = page.getByLabel('批次说明 1')
  assert.equal(await first.inputValue(), '')
  assert.equal(await button('提交 3 批…').count(), 0)
  await button('移动文件 ' + review).click()
  await menuItem('拆成新批次').click()
  assert.equal(await page.locator('.batch-card').count(), 4)
  command('split')
  await button('重新生成说明…').first().click()
  await waitIdle()
  assert.equal(await first.inputValue(), '💥 feat(review-rule): 在审核规则页面展示样本列表及空状态')
  await page.keyboard.press('Escape')
  await done()
  await showInputs()
  await button('查看计划').click()
  await button('合并批次 2').click()
  await menuItem('合并到第 1 批').click()
  assert.equal(await page.locator('.batch-file').count(), 6)
  const titles = ['实现样本列表', '调整测试环境', '更新依赖']
  for (const [i, title] of titles.entries()) await page.getByLabel('批次说明 ' + (i + 1)).fill(title)
  await button('提交并推送…').click()
  await button('先提交，再核对推送').waitFor()
  const preview = await modal().innerText()
  assert.match(preview, /拟提交\s*·\s*3/)
  assert.match(preview, /origin\/develop/)
  for (const title of titles) assert.ok(preview.includes(title))
  await button('取消').click()
  await done()
  assert.equal(repo.git('rev-parse', 'HEAD'), repo.initial)
  await button('查看计划').click()
  assert.equal(await first.inputValue(), titles[0])
  await button('提交 3 批…').click()
  await button('确认提交').click()
  await done()
  clean(repo, 3)
  assert.equal(repo.git('log', '-3', '--reverse', '--format=%s'), titles.join('\n'))
  for (const [ref, n] of [
    ['HEAD', 1],
    ['HEAD~1', 1],
    ['HEAD~2', 4],
  ]) {
    assert.equal(repo.git('diff', '--name-only', ref + '^', ref).split('\n').length, n)
  }
  await page.locator('.status').filter({ hasText: '3 条待推送' }).waitFor()
  await snap('three-batches')
  console.log(
    'Verified actual vs suggested inputs after splitting out review.ts, manual grouping, cancelling three planned commits, then publishing all three locally',
  )
}
