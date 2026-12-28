import assert from 'node:assert/strict'
import { mkdirSync, renameSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// These files, worktrees and databases all belong to the disposable E2E profile.
export async function verify(app) {
  const { home, repo, save, git, button, menuItem, modal, waitIdle, open, snap } = app
  const dbPath = join(home, '.rust-git', 'rust-git.sqlite3')
  const readDb = (sql) => {
    const db = new DatabaseSync(dbPath, { readOnly: true })
    try {
      return db.prepare(sql).all()
    } finally {
      db.close()
    }
  }
  const tab = (name) => app.page.getByRole('treeitem', { name, exact: true })
  const query = (selector) => app.page.locator(selector)
  const selected = () => query('.change-row [role=checkbox][aria-checked=true]')
  const draft = () => query('#commit-message')
  const input = () => app.page.getByLabel('终端输入')
  const row = (name) => query('.repo').filter({ has: app.page.getByText(name, { exact: true }) })
  const repositories = async () => {
    await query('.repo-switch').click()
    await query('.repo-picker input').waitFor()
  }
  const dismiss = async () => {
    await app.page.keyboard.press('Escape')
    await query('.repo-picker').waitFor({ state: 'hidden' })
  }
  const done = async () => {
    await modal().waitFor({ state: 'hidden' })
    await waitIdle()
  }
  const current = async (name) => {
    await query('.repo-switch').filter({ hasText: name }).waitFor()
    await waitIdle()
  }
  const select = async (name) => {
    await repositories()
    await row(name).click()
    await current(name)
  }
  const restart = async (name, before = () => {}) => {
    await app.stop()
    before()
    await app.start()
    await current(name)
  }
  const mode = async (name) => {
    await query('.mode-picker').click()
    await menuItem(name).click()
  }
  const settings = async (id) => {
    await app.page.keyboard.press('Control+,')
    await query('.settings-tree [data-id="' + id + '"]').click()
  }
  const finish = async () => {
    await button('确定').click()
    await done()
  }
  const branch = join(home, 'linked')
  const primary = '工作树 A 的草稿'
  const linked = '工作树 B 的说明'
  const initial = git('rev-parse', 'HEAD')
  const originalIndex = git('write-tree')
  git('worktree', 'add', '-b', 'feature/linked', branch)
  await draft().fill(primary)
  await button('项目').click()
  await tab('src').click()
  await tab('review.ts').click()
  await query('.source-text').waitFor()
  await open(join(repo.toUpperCase(), 'SRC'))
  await repositories()
  assert.equal(await query('.repo').count(), 1)
  await dismiss()
  assert.equal(await draft().inputValue(), primary)
  await settings('appearance')
  await button('深色').click()
  await finish()
  await open(branch)
  await repositories()
  assert.equal(await row('review-web').locator('.repo-branch').innerText(), 'main')
  assert.match(await row('review-web').locator('.repo-branch').getAttribute('title'), /上次查看/)
  await dismiss()
  assert.equal(await draft().inputValue(), '')
  await draft().fill(linked)
  await mode('聚合模式')
  await button('终端').click()
  await input().fill('cd src')
  await input().press('Enter')
  await query('.terminal-record').waitFor()
  await input().fill('open rev')
  await button('最大化终端').click()
  await select('review-web')
  await repositories()
  assert.equal(await row('linked').locator('.repo-branch').innerText(), 'feature/linked')
  await dismiss()
  await query('.tool-stripe [aria-label="项目"][aria-pressed=true]').waitFor()
  await query('.source-text').waitFor()
  assert.equal(await draft().inputValue(), primary)
  assert.equal(await input().count(), 0)
  assert.match(await query('.mode-picker').innerText(), /普通模式/)
  await select('linked')
  await button('还原终端').waitFor()
  assert.equal(await input().inputValue(), 'open rev')
  await input().press('Tab')
  assert.equal(await input().inputValue(), 'open review.ts')
  await input().press('Enter')
  await query('.source-text').waitFor()
  await button('最大化终端').click()
  await input().fill('not-saved-command')
  await restart('linked', () => {
    const rows = readDb('SELECT view_json, commit_json FROM workspace_state')
    assert.equal(rows.length, 2)
    assert.doesNotMatch(
      JSON.stringify(rows),
      /not-saved-command|active\.sort|open review|function review|cd src/,
    )
    assert.match(JSON.stringify(rows), /maximized/)
    assert.match(JSON.stringify(rows), /src\/review\.ts/)
    assert.equal(readDb('SELECT COUNT(DISTINCT id) AS n FROM workspace')[0].n, 2)
  })
  await app.page.getByText('上次会话已结束。').waitFor()
  assert.equal(await input().count(), 0)
  await button('开始新会话').click()
  assert.equal(await input().inputValue(), '')
  await button('还原终端').click()
  assert.equal(await draft().inputValue(), linked)
  assert.match(await query('.mode-picker').innerText(), /聚合模式/)
  await select('review-web')
  await query('.source-text').waitFor()
  assert.equal(await draft().inputValue(), primary)
  assert.equal(await input().count(), 0)
  assert.equal(await selected().count(), 3)
  console.log(
    'Verified case-insensitive path reuse, linked worktree isolation, terminal session boundaries, editor and draft restoration',
  )
  await mode('智能分批模式')
  await button('手动分组').click()
  await app.page.getByLabel('批次说明 1').fill('保留这条分批说明')
  await app.page.keyboard.press('Escape')
  await done()
  await restart('review-web', () => {
    save(
      'src/review.ts',
      readFileSync(join(repo, 'src', 'review.ts'), 'utf8').replace('active.sort()', 'active.flat()'),
    )
  })
  assert.equal(await selected().count(), 2)
  assert.equal(await query('[aria-label="勾选 src/review.ts"]').getAttribute('aria-checked'), 'false')
  assert.equal(git('write-tree'), originalIndex)
  await button('查看变化…').click()
  assert.match(await modal().innerText(), /src\/review\.ts/)
  assert.match(await modal().innerText(), /内容、模式或暂存状态已变化/)
  await snap('recovery')
  await button('知道了').click()
  await done()
  await app.page.getByText(/内容已变化，请重新核对旧计划/).waitFor()
  await button('查看计划').click()
  assert.equal(await app.page.getByLabel('批次说明 1').inputValue(), '保留这条分批说明')
  await snap('stale')
  await app.page.keyboard.press('Escape')
  await done()
  await mode('普通模式')
  await restart('review-web', () => {
    git('switch', '-c', 'moved-head')
    const src = join(repo, 'src', 'review.ts')
    assert.equal(dirname(src), join(repo, 'src'))
    renameSync(src, join(repo, 'src', 'moved.ts'))
  })
  await query('.branch-switch').filter({ hasText: 'moved-head' }).waitFor()
  await query('.entry').first().waitFor()
  assert.equal(await selected().count(), 0)
  assert.equal(await draft().inputValue(), primary)
  assert.equal(git('write-tree'), originalIndex)
  assert.equal(git('rev-parse', 'HEAD'), initial)
  await snap('changed')
  console.log(
    'Verified content fingerprints with equal line counts, stale plan review, missing active file and external branch change',
  )
  await query('.repo-switch').click()
  await menuItem('新建仓库…').click()
  const fresh = join(home, 'standalone')
  const moved = join(home, 'standalone-moved')
  await app.page.getByLabel('仓库名称').fill('standalone')
  await query('#repo-path').fill(home)
  await app.page.getByLabel('初始分支').fill('trunk')
  await button('创建').click()
  await done()
  await current('standalone')
  assert.equal(git('-C', fresh, 'branch', '--show-current'), 'trunk')
  assert.equal(git('-C', fresh, 'remote'), '')
  assert.equal(git('-C', fresh, 'status', '--porcelain'), '')
  await draft().fill('旧路径草稿')
  const activeId = () => readDb('SELECT active_workspace_id FROM app_state')[0].active_workspace_id
  const originalId = activeId()
  const updateOriginal = (sql) => {
    const db = new DatabaseSync(dbPath)
    try {
      assert.equal(db.prepare(sql).run(originalId).changes, 1)
    } finally {
      db.close()
    }
  }
  await restart('standalone', () => {
    assert.ok(dirname(fresh) === home && dirname(moved) === home)
    renameSync(fresh, moved)
    mkdirSync(fresh)
    git('-C', fresh, 'init', '-b', 'other')
    updateOriginal(`UPDATE workspace SET identity_json='{"root":"1:2","git_dir":"1:3"}' WHERE id=?`)
  })
  await query('.branch-switch').filter({ hasText: 'other' }).waitFor()
  assert.equal(activeId(), originalId)
  assert.equal(await draft().inputValue(), '旧路径草稿')
  await repositories()
  assert.equal(await row('standalone').count(), 1)
  await dismiss()
  // Older versions could leave a detached draft and a new workspace at the same path.
  await restart('review-web', () => updateOriginal('UPDATE workspace SET root_key=NULL WHERE id=?'))
  await open(fresh)
  assert.notEqual(activeId(), originalId)
  assert.equal(await draft().inputValue(), '')
  await repositories()
  assert.equal(await row('standalone').count(), 2)
  await row('standalone').filter({ hasText: '原仓库' }).click()
  await query('#repo-path').fill(moved)
  await button('核对位置').click()
  await button('确认新路径').click()
  await done()
  await current('standalone-moved')
  assert.equal(activeId(), originalId)
  assert.equal(await draft().inputValue(), '旧路径草稿')
  console.log(
    'Verified same-path draft recovery with legacy directory IDs and relocation of a detached workspace',
  )
  await select('review-web')
  for (let i = 0; i < 10; i++) {
    const path = join(home, 'team-' + i)
    git('init', '-b', 'main', path)
    await open(path)
  }
  await restart('team-9')
  await repositories()
  assert.equal(await query('.repo').count(), 14)
  await dismiss()
  const recent = async () => {
    await app.page.keyboard.press('F10')
    await app.page.keyboard.press('Enter')
    await menuItem('新建仓库…').waitFor()
    const names = await app.page
      .getByRole('menu')
      .locator('span.truncate[title]:not(.text-xs)')
      .allInnerTexts()
    await app.page.keyboard.press('Escape')
    await app.page.keyboard.press('Escape')
    return names
  }
  assert.deepEqual(
    await recent(),
    Array.from({ length: 10 }, (_, i) => 'team-' + (9 - i)),
  )
  await select('review-web')
  assert.equal(await selected().count(), 0)
  assert.equal(await draft().inputValue(), primary)
  const latest = await recent()
  assert.equal(latest.length, 10)
  assert.equal(latest[0], 'review-web')
  await settings('records')
  await button('重置工作空间记录…').click()
  await button('重置工作空间记录').click()
  await query('.welcome').waitFor()
  await app.stop()
  assert.equal(readDb('SELECT COUNT(*) AS n FROM workspace')[0].n, 0)
  await app.start()
  await query('.welcome').waitFor()
  await query('html[data-theme=dark]').waitFor()
  assert.equal(git('rev-parse', 'HEAD'), initial)
  assert.equal(git('write-tree'), originalIndex)
  assert.ok(existsSync(join(moved, '.git')))
  await open(repo)
  assert.equal(await draft().inputValue(), '')
  console.log(
    'Verified ten recent entries, all workspaces retained, explicit empty selection and record-only reset with theme retained',
  )
}
