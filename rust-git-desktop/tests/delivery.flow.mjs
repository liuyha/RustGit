// Product acceptance §01 and §09. Both paths start from fresh, disposable
// repositories. The CLI fixture accepts only the explicitly enumerated files.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const files = [
  'src/pages/review-rule/index.tsx',
  'src/services/review.ts',
  'src/pages/review-rule/index.less',
  'src/pages/review-rule/SampleList.tsx',
]
const sample = files[3]
export function fixture(app, name) {
  const path = join(app.home, name)
  const remote = join(app.home, name + '.git')
  mkdirSync(path)
  const git = (...args) => app.git('-C', path, ...args)
  const write = (file, content) => {
    const target = join(path, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content + '\n')
  }
  git('init', '--quiet', '--initial-branch=develop')
  git('config', 'user.name', 'RustGit Acceptance')
  git('config', 'user.email', 'local@example.invalid')
  git('config', 'core.autocrlf', 'false')
  write(files[0], 'export const Review = () => null')
  write(files[1], 'export function load() {\n  return [] }')
  write(files[2], '.rule { display: none }')
  write('.env.test', 'SERVER=prior')
  write('package.json', '{"name":"initial",\n"version":"1"}')
  git('add', '.')
  git('commit', '-m', '初始化审核规则')
  git('init', '--bare', '--initial-branch=develop', remote)
  git('remote', 'add', 'origin', remote)
  git('push', '-u', 'origin', 'develop')
  const initial = git('rev-parse', 'HEAD')
  write(
    files[0],
    [
      "import { SampleList } from './SampleList'",
      "import { loadSamples } from '../../services/review'",
      "import './index.less'",
      'export function Review() {',
      '  const rows = loadSamples()',
      '  return <section className="review">',
      '    <h2>样本列表</h2>',
      '    <SampleList samples={rows} />',
      '  </section>',
      '}',
    ].join('\n'),
  )
  write(
    files[1],
    [
      'export type Sample = { id: number; name: string }',
      'export function loadSamples(): Sample[] {',
      "  const name = '审核样本'",
      '  const item = { id: 1, name }',
      '  return [item]',
      '}',
    ].join('\n'),
  )
  write(files[2], '.review {\n  display: grid;\n  gap: 8px;\n  margin: 0;\n  padding: 12px;\n}')
  write(
    sample,
    [
      "import type { Sample } from '../../services/review'",
      'type Props = {',
      '  samples: Sample[]',
      '}',
      'export function SampleList({ samples }: Props) {',
      '  if (!samples.length) {',
      '    return <p>暂无样本</p>',
      '  }',
      '  return (',
      '    <ul>',
      '      {samples.map((row) => (',
      '        <li key={row.id}>',
      '          <span>{row.id}</span>',
      '          <strong>{row.name}</strong>',
      '        </li>',
      '      ))}',
      '    </ul>',
      '  )',
      '}',
      'export default SampleList',
    ].join('\n'),
  )
  write('package.json', '{"name":"review",\n"version":"2"}')
  write('.env.test', 'SERVER=local_test_only\nTRIAL=1')
  write('.openidea/.gitignore', 'unselected_editor_setting')
  return { git, initial, path, remote }
}

export async function verify(app) {
  const { page, home, button, menuItem, modal, waitIdle, snap } = app
  const choose = async (path) => page.getByLabel('勾选 ' + path, { exact: true }).click()
  const selected = () => page.locator('.change-row [role=checkbox][aria-checked=true]').count()
  const draft = page.locator('#commit-message')
  const card = page.locator('.batch-card')
  const done = async () => {
    await modal().waitFor({ state: 'hidden' })
    await waitIdle()
  }
  const checkOutgoing = async (run, range) => {
    const list = modal().getByRole('listbox', { name: '待推送提交' })
    const rows = list.getByRole('option')
    const log = run('log', '--format=%H%x00%s%x00%an', range).split('\n')
    assert.equal(await rows.count(), log.length)
    for (const [i, line] of log.entries()) {
      const [oid, title, author] = line.split('\0')
      const cells = rows.nth(i).locator(':scope > *')
      const values = await cells.allTextContents()
      assert.deepEqual(values.slice(0, 3), [oid.slice(0, 8), title, author])
      assert.match(values[3], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
      const aligned = await cells.evaluateAll((nodes) => {
        const boxes = nodes.map((node) => node.getBoundingClientRect())
        const mid = boxes[0].top + boxes[0].height / 2
        return boxes.every(
          (box, i) => box.top < mid && mid < box.bottom && (!i || boxes[i - 1].right <= box.left),
        )
      })
      assert.ok(aligned, '提交号、提交说明、用户、日期时间应在同一行从左到右排列')
    }
  }
  const command = (name) => writeFileSync(join(home, 'scenario'), 'delivery-' + name)
  const stats = async (n, added, removed) => {
    assert.equal(await selected(), n)
    const text = await page.locator('.commit-actions').innerText()
    assert.ok(text.includes('+' + added) && text.includes('−' + removed), text)
  }
  const { git, path, initial } = fixture(app, 'iccs-admin-web')
  await app.open(path)
  await page.locator('.change-row').nth(6).waitFor()
  await stats(5, 26, 7)
  assert.ok(
    await page
      .locator('.change-row .file-name')
      .evaluateAll((nodes) => nodes.every((n) => n.scrollWidth <= n.clientWidth)),
    'Prefer the filename over the parent directory in default layout',
  )
  await button('项目').click()
  for (const name of ['src', 'services', 'review.ts'])
    await page.getByRole('treeitem', { name, exact: true }).click()
  await page.locator('.source-text').filter({ hasText: 'loadSamples' }).waitFor()
  await button('查看差异').click()
  await page.locator('.diff-body').filter({ hasText: 'loadSamples' }).waitFor()
  await button('关闭差异').click()
  await page.locator('.source-text').waitFor()
  await stats(5, 26, 7)
  await choose('.env.test')
  await choose('package.json')
  await choose(sample)
  await stats(4, 42, 4)
  command('source')
  await button('生成提交说明').click()
  await waitIdle()
  assert.equal(await modal().count(), 0)
  const title = await draft.inputValue()
  assert.match(title, /样本列表/)
  await snap('delivery')
  await draft.press('Control+Shift+Enter')
  await button('先提交，再核对推送').waitFor()
  assert.match(await modal().innerText(), /origin\/develop/)
  await button('取消').click()
  await done()
  assert.equal(git('rev-parse', 'HEAD'), initial)
  assert.equal(await draft.inputValue(), title)
  await stats(4, 42, 4)
  await button('提交…').click()
  await button('确认提交').click()
  await done()
  const next = git('rev-parse', 'HEAD')
  assert.notEqual(next, initial)
  assert.equal(git('rev-parse', 'origin/develop'), initial)
  assert.equal(git('rev-parse', 'HEAD^'), initial)
  assert.deepEqual(git('diff', '--name-only', initial, next).split('\n').sort(), [...files].sort())
  await page.locator('.status').filter({ hasText: '1 条待推送' }).waitFor()
  await button('推送').click()
  await button('确认推送').waitFor()
  assert.match(await modal().innerText(), /origin\/develop/)
  await checkOutgoing(git, 'origin/develop..HEAD')
  await snap('delivery-push')
  await button('确认推送').click()
  await done()
  assert.equal(git('rev-parse', 'origin/develop'), next)
  assert.equal(
    git('status', '--porcelain', '-uall'),
    ' M .env.test\n M package.json\n?? .openidea/.gitignore',
  )
  await button('终端').click()
  await page.getByLabel('终端输入').fill('git status -sb')
  await page.getByLabel('终端输入').press('Enter')
  const output = page.locator('.terminal-output').last()
  await output.filter({ hasText: '.openidea' }).waitFor()
  assert.match(await output.innerText(), /\.env\.test[\s\S]*package\.json/)
  await page.locator('.status').filter({ hasText: '已同步' }).waitFor()
  await snap('delivery-result')
  console.log(
    'Verified §01 with 5 tracked and 2 untracked files, +26/−7 to +42/−4, exact source-only commit, push and remaining files',
  )

  const batches = fixture(app, 'iccs-batches')
  const head = () => batches.git('rev-parse', 'HEAD')
  const upstream = () => batches.git('-C', batches.remote, 'rev-parse', 'develop')
  await app.open(batches.path)
  await draft.fill('保留独立的单条说明')
  await page.locator('.mode-picker').click()
  await menuItem('智能分批模式').click()
  await button('手动分组').click()
  await modal()
    .getByText(/以下依赖可能/)
    .filter({ hasText: 'SampleList.tsx' })
    .waitFor()
  assert.equal(await page.locator('.batch-file').count(), 5)
  assert.equal(await button('提交 1 批…').count(), 0)
  await page.getByLabel('批次说明 1').fill('保留已有批次')
  await page.keyboard.press('Escape')
  await choose(sample)
  await stats(6, 46, 7)
  for (const bad of ['missing', 'duplicate', 'foreign']) {
    command(bad)
    await button('生成提交计划').click()
    await done()
    await page.getByText('生成的分组无效，保留原计划。', { exact: true }).first().waitFor()
    assert.equal(head(), batches.initial)
    await button('查看计划').click()
    assert.equal(await page.getByLabel('批次说明 1').inputValue(), '保留已有批次')
    assert.equal(await modal().locator('footer button:enabled').count(), 0)
    await page.keyboard.press('Escape')
  }
  command('plan')
  await button('生成提交计划').click()
  await card.nth(2).waitFor()
  const all = button('一键生成提交说明')
  const reviewTitle = '💥 feat(review-rule): 在审核规则页面加载并展示样本列表'
  const envTitle = '🏰 chore(env): 切换测试环境的服务地址并开启试跑'
  const packageTitle = '🏰 chore(package): 将应用更名为 review 并把版本号更新为 2'
  const messages = () => card.locator('textarea').evaluateAll((nodes) => nodes.map((n) => n.value))
  assert.deepEqual(await messages(), ['', '', ''])
  assert.deepEqual(await modal().locator('footer button').allTextContents(), ['一键生成提交说明'])
  assert.equal(await modal().locator('[title*="页面、样式、接口和新组件"]').count(), 1)
  assert.match(await modal().innerText(), /\+42\s*−4/)
  await snap('delivery-groups')
  command('interrupted')
  await all.click()
  await page
    .getByText(/已保留生成的说明/)
    .first()
    .waitFor()
  assert.deepEqual(await messages(), [reviewTitle, '', ''])
  assert.deepEqual(await modal().locator('footer button').allTextContents(), ['一键生成提交说明'])
  await snap('interrupted-messages')
  await page.keyboard.press('Escape')
  await done()
  await button('查看计划').click()
  await card.nth(2).waitFor()
  assert.deepEqual(await messages(), [reviewTitle, '', ''])
  // The CLI accepts only the missing, checked group on each retry.
  const deferLast = card.last().locator('header [role=checkbox]')
  await deferLast.click()
  command('resume-env')
  await all.click()
  await button('提交 2 批…').waitFor()
  assert.deepEqual(await messages(), [reviewTitle, envTitle, ''])
  await deferLast.click()
  command('resume-package')
  await all.click()
  await button('提交 3 批…').waitFor()
  assert.deepEqual(await messages(), [reviewTitle, envTitle, packageTitle])
  assert.equal(head(), batches.initial)
  assert.equal(await card.first().locator('.batch-file').count(), 4)
  assert.equal(await page.locator('.batch-file').count(), 6)
  for (const toggle of await page.locator('.batch-card header [role=checkbox]').all())
    await toggle.click()
  assert.equal(await modal().locator('footer button:enabled').count(), 0)
  await modal().getByText('至少启用一个批次。').waitFor()
  for (const i of [0, 2]) await card.nth(i).locator('header [role=checkbox]').click()
  await page.getByLabel('批次说明 3').fill('更新依赖并保留手改说明')
  await page
    .getByText('生成的分组无效，保留原计划。', { exact: true })
    .first()
    .waitFor({ state: 'hidden' })
  await snap('delivery-batches')
  await button('提交并推送…').click()
  await button('先提交，再核对推送').waitFor()
  assert.ok(!(await modal().innerText()).includes(envTitle))
  const inject = (sql) => {
    const db = new DatabaseSync(join(home, '.rust-git', 'rust-git.sqlite3'))
    try {
      db.exec(sql)
    } finally {
      db.close()
    }
  }
  // Refuse exactly the second batch's operation record. It may not publish
  // before the pending row is durable, and the remote must remain untouched.
  inject(
    "CREATE TRIGGER fail_second BEFORE INSERT ON operation_log WHEN NEW.kind='batch' AND EXISTS(SELECT 1 FROM operation_log WHERE workspace_id=NEW.workspace_id AND kind='batch' AND outcome='succeeded') BEGIN SELECT RAISE(ABORT,'test second batch failure'); END",
  )
  await button('先提交，再核对推送').click()
  await done()
  inject('DROP TRIGGER fail_second')
  const first = head()
  assert.notEqual(first, batches.initial)
  assert.equal(batches.git('rev-parse', 'HEAD^'), batches.initial)
  assert.equal(upstream(), batches.initial)
  await button('查看计划').click()
  assert.equal(await card.count(), 2)
  assert.equal(await page.getByLabel('批次说明 2').inputValue(), '更新依赖并保留手改说明')
  assert.equal(await card.first().locator('header [role=checkbox]').getAttribute('aria-checked'), 'false')
  await button('提交并推送…').click()
  await button('先提交，再核对推送').waitFor()
  assert.match(await modal().innerText(), /已有待推送提交\s*·\s*1/)
  await checkOutgoing(batches.git, 'origin/develop..HEAD')
  await button('先提交，再核对推送').click()
  await button('确认推送').waitFor()
  assert.match(await modal().innerText(), /全部待推送提交\s*·\s*2/)
  await checkOutgoing(batches.git, 'origin/develop..HEAD')
  assert.equal(batches.git('rev-parse', 'HEAD^'), first)
  assert.equal(upstream(), batches.initial)
  await button('确认推送').click()
  await done()
  assert.equal(upstream(), head())
  assert.equal(batches.git('log', '-2', '--format=%s'), '更新依赖并保留手改说明\n' + reviewTitle)
  assert.equal(batches.git('status', '--porcelain', '-uall'), ' M .env.test\n?? .openidea/.gitignore')
  assert.equal(await selected(), 0)
  await page.locator('.mode-picker').click()
  await menuItem('普通模式').click()
  assert.equal(await draft.inputValue(), '保留独立的单条说明')
  console.log(
    'Verified §09 six-file planning, dependency warning, invalid agent groups, deferral, retry after batch two fails, and one final push',
  )

  const publish = fixture(app, 'iccs-publish')
  publish.git('switch', '-c', 'feature/export')
  publish.git('commit', '--allow-empty', '-m', '导出审核结果', '-m', '附带批次说明')
  await app.open(publish.path)
  await button('推送').click()
  await button('确认推送').waitFor()
  assert.match(await modal().innerText(), /完整可达历史/)
  await checkOutgoing(publish.git, 'HEAD')
  const list = modal().getByRole('listbox', { name: '待推送提交' })
  await list.press('Enter')
  await modal().locator('.outgoing-details').filter({ hasText: '附带批次说明' }).waitFor()
  await list.press('End')
  await modal().locator('.outgoing-details').filter({ hasText: '初始化审核规则' }).waitFor()
  await button('确认推送').click()
  await done()
  assert.equal(publish.git('rev-parse', '@{upstream}'), publish.git('rev-parse', 'HEAD'))
}
