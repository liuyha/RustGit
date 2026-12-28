// Launch the locally built Windows debug binary with a private WebView2
// profile. Only this child receives a test home or a debugging port.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join, delimiter, dirname } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

const exe = resolve('src-tauri/target/debug/rust-git-desktop.exe')
assert.ok(existsSync(exe), 'Build a debug desktop app first')
const home = mkdtempSync(join(tmpdir(), 'rustgit-test-'))
const repo = join(home, 'review-web')
const remote = join(home, 'remote.git')
const out = resolve('.test-output')
mkdirSync(out, { recursive: true })
const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: 'NUL',
  GIT_TERMINAL_PROMPT: '0',
}
// Match the desktop app on Git for Windows. The cmd launcher can return 1
// when the actual process never started, indistinguishable from a Git result.
function fixtureGit() {
  if (process.platform !== 'win32') return 'git'
  const bin = process.env.PATH.split(delimiter).find((dir) => dir && existsSync(join(dir, 'git.exe')))
  if (!bin || !existsSync(join(dirname(bin), 'usr/bin/sh.exe'))) return 'git'
  const root = dirname(bin)
  for (const arch of ['ucrt64', 'mingw64', 'mingw32', 'clangarm64']) {
    const native = join(root, arch, 'bin', 'git.exe')
    if (!existsSync(native) || !existsSync(join(root, arch, 'libexec/git-core'))) continue
    const pathKey = Object.keys(gitEnv).find((key) => key.toLowerCase() === 'path')
    gitEnv[pathKey] = [dirname(native), join(root, 'usr/bin'), gitEnv[pathKey]].join(delimiter)
    return native
  }
  return 'git'
}
const executable = fixtureGit()
function git(...args) {
  return gitInput(undefined, ...args)
}
function gitInput(input, ...args) {
  const options = {
    windowsHide: true,
    encoding: 'utf8',
    env: gitEnv,
    input,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return execFileSync(
        executable,
        ['-C', repo, '-c', 'core.hooksPath=/dev/null', ...args],
        options,
      ).trimEnd()
    } catch (e) {
      // Retry only a failed CreateProcess. A child with a PID may already have
      // written to the fixture, even if it eventually exited with an error.
      if (
        process.platform !== 'win32' ||
        attempt >= 2 ||
        e.pid !== 0 ||
        e.status !== null ||
        !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)
      )
        throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 << attempt)
    }
  }
}
function save(file, text) {
  writeFileSync(join(repo, file), text)
}
function example() {
  execFileSync('rustc', ['--edition=2021', 'tests/mock_agent.rs', '-o', join(home, 'mock-agent.exe')], {
    windowsHide: true,
  })
  mkdirSync(join(repo, 'src'), { recursive: true })
  git('init', '--quiet', '-b', 'main')
  git('config', 'user.name', 'RustGit Test')
  git('config', 'user.email', 'local@example.invalid')
  git('config', 'core.autocrlf', 'false')
  save('README.md', '# Review\n')
  save('hunks.txt', Array.from({ length: 40 }, (_, i) => 'line ' + (i + 1) + '\n').join(''))
  save('src/review.ts', 'export function review(items: string[]) {\n  return items\n}\n')
  save('config.json', '{}\n')
  git('add', '.')
  git('commit', '-m', '初始化审核工作台')
  git('tag', 'v0.1')
  const commits = [
    '补充本地启动文档',
    '添加审核列表',
    '处理空结果',
    '按更新时间排序',
    '补充键盘导航',
    '调整搜索框布局',
    '保留列表筛选条件',
    '记录审核操作',
    '改进分页状态提示',
    '优化样本加载',
    '增加来源筛选',
    '处理无效查询',
    '补充接口说明',
  ]
  for (const [i, title] of commits.entries()) {
    if (i === 4) git('switch', '-c', 'feature/search')
    if (i === 8) git('switch', 'main')
    save('src/item-' + i + '.ts', 'export const item = ' + i + '\n')
    git('add', '.')
    git('commit', '-m', title)
  }
  git('merge', '--no-ff', 'feature/search', '-m', '合并搜索与键盘导航')
  git('init', '--bare', '-b', 'main', remote)
  git('remote', 'add', 'origin', remote)
  git('push', '-u', 'origin', 'main')
  save(
    'src/review.ts',
    'export function review(items: string[]) {\n  const active = items.filter(Boolean)\n  return active.sort()\n}\n',
  )
  save('config.json', '{"mode":"local"}\n')
  git('add', 'config.json')
  save('README.md', '# Review\n\n开发环境说明\n')
  save('src/new.ts', 'export const enabled = true\n')
  save('local.txt', 'keep\n')
}
async function freePort() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  probe.close()
  await once(probe, 'close')
  return port
}
let child, page, browser
const errors = []
async function start() {
  const port = await freePort()
  const url = 'http://127.0.0.1:' + port
  child = spawn(exe, [], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      RUSTGIT_TEST_HOME: home,
      RUSTGIT_TEST_PORT: String(port),
      RUSTGIT_FIXTURE_KEY: 'rustgit-test-only-placeholder',
      WEBVIEW2_USER_DATA_FOLDER: join(home, 'webview'),
    },
  })
  child.stderr.on('data', (b) => process.stderr.write(b))
  child.stdout.on('data', (b) => process.stdout.write(b))
  for (let i = 0; i < 180; i++) {
    if (child.exitCode !== null) throw Error('App exited on startup ' + child.exitCode)
    try {
      if ((await fetch(url + '/json/version')).ok) break
    } catch {}
    await delay(150)
  }
  console.log(
    'WebView2 targets',
    (await (await fetch(url + '/json/list')).json()).map((t) => [t.type, t.url]),
  )
  browser = await chromium.connectOverCDP(url, { timeout: 12000 })
  console.log('Connected to local debug app')
  const context = browser.contexts()[0]
  page = context.pages()[0] ?? (await context.waitForEvent('page'))
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.warn(msg.text().slice(0, 240))
  })
  await page.locator('.app').waitFor()
  console.log('Workspace mounted')
  await page.locator('.status .animate-spin').waitFor({ state: 'hidden' })
  assert.ok(existsSync(join(home, '.rust-git', 'rust-git.sqlite3')), 'Expected temporary database')
}
async function stop() {
  const exit = once(child, 'exit')
  await page.keyboard.press('Control+q')
  await Promise.race([
    exit,
    delay(8000, undefined, { ref: false }).then(() => {
      throw Error('App did not exit')
    }),
  ])
  await browser.close()
  child = page = browser = null
}
// Simulate process termination only for this suite's owned debug child.
async function crash() {
  assert.ok(home.startsWith(join(tmpdir(), 'rustgit-test-')) && child?.spawnfile === exe)
  const exit = once(child, 'exit')
  child.kill()
  await exit
  await browser.close()
  child = page = browser = null
}
const snap = async (name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(out, name + '.png'), scale: 'css', animations: 'disabled' })
}
const button = (name) => page.getByRole('button', { name, exact: true })
const waitIdle = () => page.locator('.workspace[aria-busy=false]').waitFor()
const modal = () => page.getByRole('dialog')
async function language(value) {
  if (await page.locator('.welcome').isVisible()) {
    await page.locator('.welcome-actions button:enabled').first().waitFor()
    await page.getByRole('button', { name: /Ctrl\+,/ }).click()
  } else await page.keyboard.press('Control+,')
  await modal().locator('select').first().selectOption(value)
  await modal().locator('.settings-footer button').last().click()
  await modal().waitFor({ state: 'hidden' })
}
async function open(path) {
  await page.keyboard.press('Control+o')
  await page.locator('#repo-path').fill(path)
  await page.locator('button[form="repo-form"]').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
}
const menuItem = (name) => page.getByRole('menuitem', { name, exact: true })
async function verifyLayout() {
  await page.keyboard.press('F10')
  await button('文件').waitFor()
  await page.keyboard.press('Enter')
  await menuItem('新建仓库…').waitFor()
  await page.keyboard.press('ArrowRight')
  await menuItem('打开日志').waitFor()
  await button('帮助').hover()
  await menuItem('快速上手').click()
  await modal().getByText('快速上手', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await modal().waitFor({ state: 'hidden' })
  await page.keyboard.press('F10')
  await page.keyboard.press('Escape')
  await page.locator('.repo-switch').waitFor()
  await page.locator('.changed-file').first().click()
  await page.locator('.diff-body').waitFor()
  await button('关闭差异').click()
  const search = page.locator('#log-search')
  await button('正则表达式').click()
  await search.fill('[')
  await page.getByText('正则表达式无效', { exact: true }).waitFor()
  await button('重置筛选').click()
  await page.waitForFunction(() => document.querySelectorAll('.entry').length === 15)
  await button('路径').click()
  await menuItem('src').click()
  await search.fill('空结果')
  await page.waitForFunction(() => document.querySelectorAll('.entry').length === 1)
  await page.locator('.changed-file').filter({ hasText: 'item-2.ts' }).waitFor()
  await search.press('Escape')
  await button('重置筛选').click()
  await button('切换提交顺序').click()
  await page.locator('.entry[aria-selected=true]').filter({ hasText: '初始化审核工作台' }).waitFor()
  await button('定位到 HEAD').click()
  await page.locator('.entry[aria-selected=true]').filter({ hasText: '合并搜索与键盘导航' }).waitFor()
  await page.locator('.branch-switch').click()
  const branch = menuItem('feature/search')
  assert.equal(await branch.innerText(), 'search')
  const current = menuItem('main')
  assert.equal(await current.getAttribute('aria-current'), 'true')
  const background = (row) => row.evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(await background(current), await background(branch))
  await branch.click()
  const checkout = menuItem('检出…')
  await checkout.waitFor()
  assert.equal(await modal().count(), 0)
  assert.doesNotMatch(await page.locator('.branch-actions').innerText(), /feature\/search/)
  await menuItem('feature').click()
  await branch.waitFor({ state: 'hidden' })
  await checkout.waitFor({ state: 'hidden' })
  const branchSearch = page.getByRole('searchbox', { name: '搜索分支', exact: true })
  await branchSearch.click()
  await branchSearch.fill('feature/sea')
  await branch.waitFor()
  await branchSearch.press('Enter')
  await checkout.click()
  await modal().getByText('feature/search', { exact: true }).waitFor()
  await button('取消').click()
  await modal().waitFor({ state: 'hidden' })
  const filter = page.locator('.sidebar').getByRole('treeitem', { name: 'feature/search', exact: true })
  await filter.click()
  await page.waitForFunction(() => document.querySelectorAll('.entry').length === 9)
  assert.equal(git('branch', '--show-current'), 'main')
  await page.setViewportSize({ width: 1380, height: 880 })
  await button('仓库信息').click()
  const info = page.getByRole('complementary', { name: '仓库信息' })
  await info.getByText('合并搜索与键盘导航', { exact: true }).waitFor()
  const addresses = [realpathSync.native(repo), git('remote', 'get-url', 'origin')]
  const status = page.locator('.status-locations')
  assert.equal(await status.innerText(), addresses[0])
  assert.equal(await status.locator('button').count(), 1)
  await button('仓库地址').locator('.lucide-chevron-up').waitFor()
  assert.deepEqual(await info.locator('.repo-address-value:visible').allTextContents(), addresses)
  await info.getByRole('button', { name: '复制仓库路径' }).waitFor()
  await info.getByRole('button', { name: /复制.*origin.*地址/ }).waitFor()
  await info.getByText('main', { exact: true }).waitFor()
  await info.getByText('origin/main', { exact: true }).waitFor()
  assert.equal(await button('复制完整提交号').innerText(), git('rev-parse', 'HEAD').slice(0, 8))
  assert.deepEqual(await info.locator('.repo-ref-counts dd').allTextContents(), ['2', '1', '1'])
  const workingTree = info.locator('section').filter({ hasText: '工作区' })
  assert.deepEqual(await workingTree.locator('dd').allTextContents(), ['5', '1', '2', '2'])
  await button('查看变更').click()
  await page.locator('#commit-message:focus').waitFor()
  await filter.click()
  await page.waitForFunction(() => document.querySelectorAll('.entry').length === 15)
  await page.setViewportSize({ width: 970, height: 750 })
  await page.locator('.workspace:not(.stacked) .sidebar').waitFor()
  await page.setViewportSize({ width: 969, height: 750 })
  await page.locator('.workspace.stacked').waitFor()
  await page.locator('.details').waitFor({ state: 'hidden' })
  await snap('stacked')
  await button('提交详情').click()
  await page.locator('.changed-file').first().waitFor()
  await page.setViewportSize({ width: 599, height: 720 })
  await page.locator('.sidebar').waitFor({ state: 'hidden' })
  await button('分支与项目侧栏').click()
  await page.locator('.sidebar').waitFor()
  await button('提交面板').click()
  await page.locator('.sidebar').waitFor({ state: 'hidden' })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 550, height: 720 })
  await page.locator('.sidebar').waitFor({ state: 'hidden' })
  await button('提交面板').click()
  await page.locator('.commit-panel').waitFor()
  await snap('drawer')
  await button('隐藏提交面板').click()
  await page.setViewportSize({ width: 1380, height: 880 })
  await page.locator('.sidebar').waitFor()
  console.log('Verified F10, history diff, branch tree, repository info, stacked and drawer layouts')
}
async function verifyAgent() {
  const draft = page.locator('#commit-message')
  const scenario = (name) => writeFileSync(join(home, 'scenario'), name)
  await draft.fill('原手写说明')
  await button('生成选项').click()
  await menuItem('预览本次输入…').click()
  await button('核对实际差异…').click()
  const preview = await modal().locator('.patch-text').innerText()
  assert.match(preview, /active.sort/)
  assert.match(preview, /src\/new.ts/)
  assert.doesNotMatch(preview, /README|config\.json|原手写说明/)
  await snap('agent-input')
  await page.keyboard.press('Escape')
  await modal().waitFor({ state: 'hidden' })
  const generate = button('生成提交消息')
  const iconMotion = () =>
    generate.locator('.lucide-sparkles').evaluate((icon) => getComputedStyle(icon).animationName)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await generate.hover()
  assert.notEqual(await iconMotion(), 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await iconMotion(), 'none')
  await page.emulateMedia({ reducedMotion: null })
  scenario('timeout')
  await generate.click()
  await button('取消生成').waitFor()
  assert.equal(await modal().count(), 0)
  await button('取消生成').click()
  await page.getByText('已取消生成，保留原草稿。').waitFor()
  assert.equal(await draft.inputValue(), '原手写说明')
  await page.keyboard.press('Control+,')
  await page.locator('.settings-tree [data-id="clients"]').click()
  await button('编辑 Codex CLI').click()
  await page.getByLabel('超时时间（秒）').fill('1')
  await button('保存').click()
  await snap('clients')
  await button('确定').click()
  await modal().waitFor({ state: 'hidden' })
  await generate.click()
  try {
    await page.getByText('生成超时，保留原草稿。').waitFor()
  } catch (e) {
    // Include durable-in-session error history when a toast goes missing.
    if ((await button('通知').isVisible()) && !(await modal().isVisible())) await button('通知').click()
    throw e
  }
  assert.equal(await draft.inputValue(), '原手写说明')
  scenario('fail')
  await generate.click()
  await page.getByText('生成失败。请检查客户端登录状态，原草稿已保留。').waitFor()
  assert.equal(await draft.inputValue(), '原手写说明')
  await page.keyboard.press('Control+,')
  await page.locator('.settings-tree [data-id="assistant"]').click()
  await page.locator('.ai-picker select').first().selectOption('claude')
  await snap('assistant')
  await button('确定').click()
  await modal().waitFor({ state: 'hidden' })
  scenario('message')
  await generate.click()
  await waitIdle()
  assert.equal(await modal().count(), 0)
  assert.equal(await draft.inputValue(), '完善样本排序')
  assert.ok(await draft.isEditable())
  console.log(
    'Verified optional preview, cancellation, timeout, failure and direct editable draft generation',
  )
}

async function verifyBatchesAndSync() {
  await page.locator('[aria-label="勾选 config.json"]').click()
  await page.locator('[aria-label="勾选 README.md"]').click()
  await page.locator('.mode-picker').click()
  await menuItem('智能分批模式').click()
  await button('手动分组').click()
  await button('移动文件 README.md').click()
  await menuItem('拆成新批次').click()
  await page.getByLabel('批次消息 1').fill('调整本地配置')
  await page.getByLabel('批次消息 2').fill('补充开发文档')
  await snap('batch')
  await page.keyboard.press('Escape')
  await button('查看计划').click()
  await button('提交 2 批').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(git('log', '-2', '--format=%s'), '补充开发文档\n调整本地配置')
  assert.equal(git('status', '--porcelain'), '?? local.txt')
  await button('推送').click()
  await button('确认推送').waitFor()
  assert.match(await modal().innerText(), /全部待推送提交\s*·\s*2/)
  await button('取消').click()
  console.log('Verified regrouping, local batch commits and two outgoing records')
  await page.locator('.repo-switch').click()
  await menuItem('从 Git 服务器克隆…').click()
  await page.locator('#clone-url').fill(remote)
  await page.locator('#repo-path').fill(home)
  await snap('clone')
  await button('克隆并打开').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  const cloned = join(home, 'remote')
  assert.ok(existsSync(join(cloned, '.git')))
  const cloneHead = () => git('-C', cloned, 'rev-parse', 'HEAD')
  assert.equal(cloneHead(), git('rev-parse', 'origin/main'))
  git('push', 'origin', 'main')
  await button('抓取').click()
  await button('确认抓取').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.notEqual(cloneHead(), git('rev-parse', 'HEAD'))
  assert.equal(git('-C', cloned, 'rev-parse', 'origin/main'), git('rev-parse', 'HEAD'))
  await button('拉取').click()
  await snap('pull')
  await button('确认拉取').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(cloneHead(), git('rev-parse', 'HEAD'))
  assert.equal(git('-C', cloned, 'status', '--porcelain'), '')
  console.log('Verified local clone, scoped fetch and fast-forward pull')
}
async function verifyRelocation() {
  const old = join(home, 'remote')
  const moved = join(home, 'remote-moved')
  const lastFetch = await page.locator('.fetch-time').getAttribute('title')
  assert.ok(lastFetch)
  await page.locator('#commit-message').fill('移动工作树测试')
  await stop()
  assert.ok(
    home.startsWith(join(tmpdir(), 'rustgit-test-')) && old.startsWith(home) && moved.startsWith(home),
  )
  renameSync(old, moved)
  await start()
  await waitIdle()
  await page.locator('.repo-switch').filter({ hasText: 'review-web' }).waitFor()
  assert.equal(await page.locator('.fetch-time').count(), 0)
  await page.locator('.repo-switch').click()
  await menuItem('仓库操作 remote').click()
  await menuItem('重新定位…').click()
  await page.locator('#repo-path').fill(moved)
  await button('核对位置').click()
  await button('确认新路径').waitFor()
  await snap('relocate')
  await button('确认新路径').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(await page.locator('#commit-message').inputValue(), '移动工作树测试')
  assert.equal(await page.locator('.fetch-time').getAttribute('title'), lastFetch)
  await button('新建分支').click()
  await modal().locator('input').fill('feature/check')
  await button('创建并切换').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(git('-C', moved, 'branch', '--show-current'), 'feature/check')
  assert.equal(await page.locator('#commit-message').inputValue(), '移动工作树测试')
  console.log(
    'Verified unavailable workspace fallback, path relocation and branch creation with draft recovery',
  )
}
async function verifyLiveUpdates() {
  const moved = join(home, 'remote-moved')
  const file = join(moved, 'watch-me.txt')
  writeFileSync(file, 'first change\n')
  const check = page.locator('[aria-label="勾选 watch-me.txt"]')
  await check.waitFor()
  await check.click()
  await page.locator('[aria-label="勾选 watch-me.txt"][data-state=checked]').waitFor()
  writeFileSync(file, 'other change\n')
  const draft = page.locator('#commit-message')
  await draft.fill('工作树外部变更时正在编辑的草稿')
  await page.locator('[aria-label="勾选 watch-me.txt"][data-state=unchecked]').waitFor()
  assert.equal(await draft.inputValue(), '工作树外部变更时正在编辑的草稿')
  git('-C', moved, 'update-ref', 'refs/remotes/origin/topic/live', 'HEAD')
  const remote = page
    .locator('.sidebar')
    .getByRole('treeitem', { name: 'origin/topic/live', exact: true })
  await remote.press('Enter')
  await button('创建并切换').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(git('-C', moved, 'branch', '--show-current'), 'topic/live')
  assert.equal(git('-C', moved, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/topic/live')
  await check.click()
  git('-C', moved, 'switch', 'main')
  await page.locator('.branch-switch').filter({ hasText: 'main' }).waitFor()
  assert.equal(await check.getAttribute('data-state'), 'unchecked')
  assert.equal(await draft.inputValue(), '工作树外部变更时正在编辑的草稿')
  console.log(
    'Verified live file and ref updates, remote checkout and external branch invalidation without losing edits',
  )
}
async function exercise() {
  example()
  const original = git('rev-parse', 'HEAD')
  await start()
  await language('zh')
  await snap('welcome')
  await page.locator('.window-close').click()
  await page.waitForFunction(
    async () => !(await window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible', { label: 'main' })),
    null,
    { polling: 100 },
  )
  assert.equal(child.exitCode, null)
  await page.evaluate(async () => {
    await window.__TAURI_INTERNALS__.invoke('plugin:window|show', { label: 'main' })
    await window.__TAURI_INTERNALS__.invoke('plugin:window|set_focus', { label: 'main' })
  })
  await open(join(repo, 'src'))
  await page.locator('.changed-file').first().waitFor()
  await snap('workbench')
  assert.equal(await page.locator('.entry').count(), 15)
  await verifyLayout()
  assert.equal(await page.locator('.change-row [role=checkbox][data-state=checked]').count(), 3)
  await page.locator('[aria-label="勾选 config.json"]').click()
  await page.locator('[aria-label="勾选 README.md"]').click()
  await page.locator('[aria-label="勾选 src/new.ts"]').click()
  await button('查看差异 src/review.ts').click()
  await page.locator('.diff-body').waitFor()
  assert.match(await page.locator('.diff-body').innerText(), /active.sort/)
  await button('左右对照').click()
  await snap('diff')
  await button('关闭差异').click()
  await button('项目').click()
  await page.getByRole('treeitem', { name: 'src', exact: true }).click()
  await page.getByRole('treeitem', { name: 'review.ts', exact: true }).click()
  await page.locator('.source-text').waitFor()
  assert.match(await page.locator('.source-text').textContent(), /function review/)
  await page.keyboard.press('Control+f')
  await page.getByRole('textbox', { name: '在文件中查找' }).fill('active')
  await page.getByText('1 / 2', { exact: true }).waitFor()
  await page.keyboard.press('Enter')
  await page.getByText('2 / 2', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await verifyAgent()
  await language('en')
  await button('Terminal').click()
  await page.getByLabel('Terminal input').fill('git status -sb')
  await page.getByLabel('Terminal input').press('Enter')
  await page.locator('.terminal-record').waitFor()
  await snap('source')
  const input = page.getByLabel('Terminal input')
  async function send(command) {
    await input.fill(command)
    await input.press('Enter')
    await page.locator('.terminal-record').filter({ hasText: command }).last().waitFor()
  }
  await send('cd ..')
  await page.getByText('Path not found or outside this repository.').waitFor()
  await send('cd src')
  await input.fill('open rev')
  await button('New terminal').click()
  assert.equal(await input.inputValue(), '')
  await send('git log --oneline -3')
  await page.locator('.terminal-output').filter({ hasText: '合并搜索与键盘导航' }).waitFor()
  await input.fill('unfinished')
  await input.press('ArrowUp')
  assert.equal(await input.inputValue(), 'git log --oneline -3')
  await input.press('ArrowDown')
  assert.equal(await input.inputValue(), 'unfinished')
  await button('Close session 2').click()
  assert.equal(await input.inputValue(), 'open rev')
  await button('Maximize terminal').click()
  await input.press('Tab')
  assert.equal(await input.inputValue(), 'open review.ts')
  await input.press('Enter')
  await page.locator('.source-text').waitFor()
  await button('Maximize terminal').waitFor()
  await send('git switch -c feature/from-terminal')
  assert.equal(await page.locator('#branch-form input').inputValue(), 'feature/from-terminal')
  await button('Cancel').click()
  assert.equal(git('branch', '--show-current'), 'main')
  console.log(
    'Verified log regex recovery, path, order, terminal session inputs, history, completion and branch confirmation',
  )
  await page.keyboard.press('Control+,')
  await modal().locator('.theme-choice button').nth(1).click()
  await button('OK').click()
  await modal().waitFor({ state: 'hidden' })
  await page.locator('html[data-theme="dark"]').waitFor()
  await snap('dark')
  await page.getByLabel('Terminal input').fill('git push')
  await page.getByLabel('Terminal input').press('Enter')
  await page.getByText('Unsupported Git command. Type git help for commands.').waitFor()
  await stop()
  console.log('Verified real history, selection, source, diff and close')
  await start()
  await waitIdle()
  await page.locator('.source-text').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.locator('#commit-message').inputValue(), '完善样本排序')
  assert.equal(await page.locator('.change-row [role=checkbox][data-state=checked]').count(), 2)
  await page.getByText('The previous session has ended.', { exact: false }).waitFor()
  assert.equal(await page.locator('.terminal-record').count(), 0)
  await button('Terminal').click()
  await page.keyboard.press('Control+,')
  await modal().locator('select').first().selectOption('zh')
  await modal().locator('.theme-choice button').first().click()
  await button('OK').click()
  await modal().waitFor({ state: 'hidden' })
  await button('提交并推送…').click()
  await modal().locator('.review-list').waitFor()
  await snap('commit-review')
  await button('取消').click()
  assert.equal(git('rev-parse', 'HEAD'), original)
  await button('提交并推送…').click()
  await button('先提交，再核对推送').click()
  await button('确认推送').waitFor()
  assert.equal(git('log', '-1', '--format=%s'), '完善样本排序')
  assert.equal(git('diff', '--cached', '--name-only'), 'config.json')
  assert.equal(git('diff', '--name-only'), 'README.md')
  await snap('push-review')
  await button('取消').click()
  const committed = git('rev-parse', 'HEAD')
  assert.equal(git('rev-parse', 'origin/main'), original)
  await button('推送').click()
  await button('确认推送').click()
  await modal().waitFor({ state: 'hidden' })
  await waitIdle()
  assert.equal(git('rev-parse', 'origin/main'), committed)
  assert.equal(git('rev-parse', 'HEAD'), committed)
  await page.locator('.entry[aria-selected=true]').filter({ hasText: '完善样本排序' }).waitFor()
  await verifyBatchesAndSync()
  await verifyRelocation()
  await verifyLiveUpdates()
  await stop()
  assert.deepEqual(errors, [])
  console.log(
    'Verified restart, language, drafts, terminal isolation, cancel, commit and push to a local bare repository',
  )
}

try {
  const flow = process.argv[2]
  if (flow) {
    assert.match(flow, /^[a-z][a-z0-9-]*$/)
    const { verify } = await import('./' + flow + '.flow.mjs')
    example()
    await start()
    await language('zh')
    await open(repo)
    await verify({
      get page() {
        return page
      },
      repo,
      home,
      remote,
      git,
      gitInput,
      save,
      button,
      menuItem,
      waitIdle,
      modal,
      snap,
      start,
      stop,
      crash,
      language,
      open,
    })
    await stop()
    assert.deepEqual(errors, [])
  } else await exercise()
} catch (e) {
  console.error(e)
  if (page && !page.isClosed()) {
    await snap('failure').catch(() => {})
    console.error((await page.locator('body').innerText()).slice(-1400), errors)
  }
  throw e
} finally {
  if (browser) await browser.close().catch(() => {})
  if (child && child.exitCode === null) {
    const exit = once(child, 'exit')
    child.kill()
    await exit
  }
  if (home.startsWith(join(tmpdir(), 'rustgit-test-')))
    await rm(home, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
