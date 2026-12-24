import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'

export async function verify(app) {
  const { page, home, button, menuItem, waitIdle, modal, snap, git } = app
  const requests = []
  let responseMode = 'ok'
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    requests.push({
      url: req.url,
      auth: req.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
    })
    if (responseMode === 'redirect') return res.writeHead(307, { Location: '/must-not-follow' }).end()
    if (responseMode === 'auth') return res.writeHead(401).end('do not log the response body')
    if (responseMode === 'tooLarge') return res.writeHead(200).end('x'.repeat(1024 * 1024 + 1))
    res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(
        JSON.stringify({ choices: [{ message: { content: '本地测试生成的标题\n\n仅核对这份草稿' } }] }),
      )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const url = 'http://127.0.0.1:' + server.address().port
    const name = '离线测试客户端'
    const draft = page.locator('#commit-message')
    const done = async () => {
      await modal().waitFor({ state: 'hidden' })
      await waitIdle()
    }
    const original = git('rev-parse', 'HEAD')
    await button('取消全选').click()
    await page.locator('[aria-label="勾选 src/review.ts"]').click()
    await draft.fill('不会发送我的私人说明')
    await page.keyboard.press('Control+,')
    await page.locator('.settings-tree [data-id=clients]').click()
    await button('添加客户端').click()
    await page.getByLabel('客户端名称').fill(name)
    await page.getByRole('combobox', { name: '客户端类型' }).selectOption('openai')
    await page.getByLabel('服务地址').fill(url + '/v1')
    await page.getByLabel('模型名称').fill('team-model')
    await page.getByLabel('密钥环境变量名（可选）').fill('RUSTGIT_FIXTURE_KEY')
    await button('检查配置').click()
    await page.getByText('配置格式正确，未测试连接。').waitFor()
    await button('保存').click()
    await button('使用 ' + name).click()
    await button('确定').click()
    await done()
    const preview = async () => {
      await button('生成选项').click()
      await menuItem('预览本次输入…').click()
      await button('核对实际差异…').click()
      await modal().locator('.patch-text').waitFor()
      const notice = await modal().locator('.notice').innerText()
      assert.match(notice, /team-model/)
      assert.match(notice, /RUSTGIT_FIXTURE_KEY/)
      assert.match(notice, /未加密的 HTTP/)
      assert.ok(notice.includes(url + '/v1/chat/completions'))
      assert.doesNotMatch(notice, /rustgit-test-only-placeholder/)
      const text = await modal().locator('.patch-text').textContent()
      assert.match(text, /active\.sort/)
      assert.doesNotMatch(text, /README|config\.json|私人说明|rustgit-test-only-placeholder|src\/new\.ts/)
      return text
    }
    const sent = await preview()
    await snap('service-input')
    await page.keyboard.press('Escape')
    await done()
    assert.equal(requests.length, 0)
    assert.equal(await draft.inputValue(), '不会发送我的私人说明')
    await button('生成提交说明').click()
    await waitIdle()
    assert.equal(await modal().count(), 0)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/v1/chat/completions')
    assert.equal(requests[0].body.model, 'team-model')
    assert.deepEqual(requests[0].body.messages, [{ role: 'user', content: sent }])
    assert.equal(requests[0].auth, 'Bearer rustgit-test-only-placeholder')
    assert.match(await draft.inputValue(), /仅核对这份草稿/)
    await draft.fill('保留本次手动改写')
    for (const mode of ['auth', 'redirect', 'tooLarge']) {
      responseMode = mode
      const n = requests.length
      await button('生成提交说明').click()
      await waitIdle()
      assert.equal(await modal().count(), 0)
      if (mode === 'tooLarge')
        await page
          .getByText(/智能体返回内容过长/)
          .first()
          .waitFor()
      assert.equal(requests.length, n + 1)
      assert.equal(await draft.inputValue(), '保留本次手动改写')
      assert.ok(await button('提交…').isEnabled())
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /rustgit-test-only-placeholder|do not log/,
      )
    }
    assert.equal(git('rev-parse', 'HEAD'), original)
    const stored = readFileSync(join(home, '.rust-git', 'rust-git.sqlite3'))
    for (const val of [
      'rustgit-test-only-placeholder',
      'active.sort',
      'do not log the response body',
      'diff --git a/src/review.ts',
    ])
      assert.ok(!stored.includes(val))
    console.log(
      'Verified exact HTTP payload, credential isolation, local preview, direct draft replacement, size limit and redirect refusal',
    )
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
