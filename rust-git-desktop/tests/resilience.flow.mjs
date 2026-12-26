import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'

export async function verify(app) {
  const { home, repo, git, button, menuItem, waitIdle, modal, start, stop, crash, snap } = app
  const path = join(home, '.rust-git', 'rust-git.sqlite3')
  const database = (fn) => {
    const db = new DatabaseSync(path)
    try {
      db.exec('PRAGMA busy_timeout=5000')
      return fn(db)
    } finally {
      db.close()
    }
  }
  const exec = (sql) => database((db) => db.exec(sql))
  const rows = (sql) => database((db) => db.prepare(sql).all())
  const query = (selector) => app.page.locator(selector)
  const draft = () => query('#commit-message')
  const done = async () => {
    await modal().waitFor({ state: 'hidden' })
    await waitIdle()
  }
  const head = () => git('rev-parse', 'HEAD')
  const initial = head()
  const durable = '持久草稿'
  await draft().fill(durable)
  await stop()
  const originalVersion = rows('PRAGMA user_version')[0].user_version
  assert.equal(originalVersion, 2)
  // Build an actual v1 fixture using only the isolated test DB. A conflicting
  // index makes the second statement fail after the first ALTER TABLE.
  exec('ALTER TABLE workspace DROP COLUMN last_fetch_ms; PRAGMA user_version=1')
  await start()
  await app.language('zh')
  await button('重试存储…').waitFor()
  assert.equal(rows('PRAGMA user_version')[0].user_version, 1)
  assert.ok(!rows('PRAGMA table_info(workspace)').some((c) => c.name === 'last_fetch_ms'))
  await button('重试存储…').click()
  assert.match(await modal().innerText(), /数据库备份或升级失败/)
  exec('DROP INDEX workspace_push_history')
  await button('重新连接').click()
  await done()
  assert.equal(await draft().inputValue(), durable)
  assert.equal(rows('PRAGMA user_version')[0].user_version, 2)
  const backups = join(home, '.rust-git', 'backups')
  const copies = readdirSync(backups).filter((p) => p.endsWith('.sqlite3'))
  assert.equal(copies.length, 2)
  for (const file of copies) {
    const backup = new DatabaseSync(join(backups, file), { readOnly: true })
    try {
      assert.equal(backup.prepare('PRAGMA user_version').get().user_version, 1)
      assert.equal(
        JSON.parse(backup.prepare('SELECT commit_json FROM workspace_state').get().commit_json).draft,
        durable,
      )
    } finally {
      backup.close()
    }
  }
  await stop()
  console.log('Verified v1 backup, failed migration rollback, retry and draft restoration')
  exec('PRAGMA user_version=222')
  const before = readFileSync(path)
  await start()
  await app.language('zh')
  await app.open(repo)
  await button('重试存储…').waitFor()
  assert.ok(await button('提交…').isDisabled())
  assert.equal(await draft().inputValue(), '')
  await draft().fill('临时草稿不应覆盖原记录')
  await button('重试存储…').click()
  assert.match(await app.page.getByLabel('临时草稿').inputValue(), /临时草稿不应覆盖原记录/)
  await button('重新连接').click()
  await modal().getByRole('alert').filter({ hasText: '原文件已保留' }).waitFor()
  await snap('storage')
  assert.deepEqual(readFileSync(path), before)
  await button('取消').click()
  assert.equal(await draft().inputValue(), '临时草稿不应覆盖原记录')
  exec('PRAGMA user_version=' + originalVersion)
  await button('重试存储…').click()
  await button('重新连接').click()
  await done()
  assert.equal(await draft().inputValue(), durable)
  assert.equal(head(), initial)
  console.log(
    'Verified unsupported store preservation, read-only browsing, failed retry preserving temporary drafts and in-window recovery',
  )
  await query('.mode-picker').click()
  await menuItem('智能分批模式').click()
  await button('手动分组').click()
  for (const path of ['config.json', 'README.md']) {
    await button('移动文件 ' + path).click()
    await menuItem('拆成新批次').click()
  }
  const notes = ['首批只提交一次', '保留这条批注', '暂缓配置文件']
  for (let i = 0; i < notes.length; i++) await app.page.getByLabel('批次说明 ' + (i + 1)).fill(notes[i])
  await query('.batch-card header [role=checkbox]').last().click()
  await button('提交 2 批…').click()
  await button('确认提交').waitFor()
  // Delay only the outcome write in the isolated test DB. Git writes the first tree
  // normally, but SQLite cannot acknowledge it before the process is interrupted.
  exec(
    "CREATE TRIGGER interrupt_result BEFORE UPDATE OF outcome ON operation_log WHEN OLD.kind='batch' BEGIN SELECT RAISE(ABORT,'simulated write failure'); END",
  )
  await button('确认提交').click()
  await done()
  const first = head()
  assert.notEqual(first, initial)
  assert.equal(git('log', '-1', '--format=%s'), notes[0])
  assert.equal(git('diff', '--name-only', initial, 'HEAD'), 'src/review.ts')
  assert.equal(rows("SELECT * FROM operation_log WHERE outcome='pending'").length, 1)
  await crash()
  exec('DROP TRIGGER interrupt_result')
  await start()
  await waitIdle()
  assert.equal(head(), first)
  assert.equal(git('rev-parse', 'origin/main'), initial)
  assert.equal(rows("SELECT * FROM operation_log WHERE outcome='pending'").length, 0)
  assert.equal(
    rows("SELECT result_oid FROM operation_log WHERE outcome='succeeded'")[0].result_oid,
    first,
  )
  await button('查看计划').click()
  assert.equal(await query('.batch-card').count(), 2)
  assert.equal(await app.page.getByLabel('批次说明 1').inputValue(), notes[1])
  assert.equal(await app.page.getByLabel('批次说明 2').inputValue(), notes[2])
  assert.equal(
    await query('.batch-card header [role=checkbox]').last().getAttribute('aria-checked'),
    'false',
  )
  assert.match(await query('.batch-card').last().innerText(), /config\.json/)
  await snap('resume-batch')
  await button('提交 1 批…').click()
  await button('确认提交').click()
  await done()
  const second = head()
  assert.notEqual(second, first)
  assert.equal(git('log', '-2', '--format=%s'), notes.slice(0, 2).reverse().join('\n'))
  assert.equal(git('rev-parse', 'HEAD^^'), initial)
  assert.equal(git('diff', '--cached', '--name-only'), 'config.json')
  assert.equal(await query('.change-row [role=checkbox][aria-checked=true]').count(), 0)
  await query('.mode-picker').click()
  await menuItem('普通模式').click()
  assert.equal(await draft().inputValue(), durable)
  await button('推送').click()
  await button('确认推送').waitFor()
  await crash()
  await start()
  await waitIdle()
  assert.equal(git('rev-parse', 'origin/main'), initial)
  assert.equal(head(), second)
  assert.equal(await modal().count(), 0)
  assert.equal(rows("SELECT * FROM operation_log WHERE kind='push'").length, 0)
  await button('推送').click()
  await button('确认推送').waitFor()
  exec(
    "CREATE TRIGGER hold_push BEFORE UPDATE OF outcome ON operation_log WHEN OLD.kind='push' BEGIN SELECT RAISE(ABORT,'held approval'); END",
  )
  await button('确认推送').click()
  await done()
  assert.equal(git('rev-parse', 'origin/main'), second)
  assert.equal(rows("SELECT id FROM operation_log WHERE outcome='pending' AND kind='push'").length, 1)
  await crash()
  exec('DROP TRIGGER hold_push')
  await start()
  await waitIdle()
  await button('核对…').waitFor()
  assert.ok(await button('推送').isDisabled())
  await app.page.locator('.repo-switch').click()
  await menuItem('仓库操作 review-web').click()
  await menuItem('移除记录…').click()
  await button('移除记录').click()
  await modal().getByRole('alert').filter({ hasText: '请先核对上次操作结果' }).waitFor()
  await button('取消').click()
  assert.equal(await draft().inputValue(), durable)
  await button('核对…').click()
  await button('开始核对').waitFor()
  await snap('verify-remote')
  await button('取消').click()
  await done()
  assert.equal(rows("SELECT id FROM operation_log WHERE outcome='pending' AND kind='push'").length, 1)
  await button('核对…').click()
  await button('开始核对').click()
  await done()
  const results = rows("SELECT outcome FROM operation_log WHERE kind='push'")
  assert.equal(results.length, 1)
  assert.equal(results[0].outcome, 'succeeded')
  assert.equal(git('rev-parse', 'origin/main'), second)
  assert.equal(head(), second)
  console.log(
    'Verified pending push removal blocked, cancellation preserved the pending row, remote reconciliation did not replay a push',
  )
  console.log(
    'Verified forced interruption between Git and SQLite, exact batch resume and no replay after closing a push preview',
  )
}
