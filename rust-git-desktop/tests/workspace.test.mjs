import assert from 'node:assert/strict'
import test from 'node:test'
import { changeRows, defaultLists, groupChanges, moveChanges } from '../src/changeLists.ts'
import { resolveLocale } from '../src/locale.ts'
import { branchRows, branchTree } from '../src/branchTree.ts'
import {
  cloneName,
  closeTab,
  commitDate,
  graphLanes,
  groupedSubject,
  indexOnly,
  manualPlan,
  mergeGroups,
  mergeObservation,
  moveFile,
  pendingMessages,
  planMatches,
  repositoryGroups,
  sessionRepository,
  splitGroup,
  togglePaths,
  validDraftEdit,
  validateGroups,
  WorkspaceSaver,
} from '../src/workspace.ts'
import { rowDestination } from '../src/useRowWindow.ts'

test('大批量拆分保留路径顺序，拒绝重复、缺失的路径和超出 100 批的拆分', () => {
  const paths = Array.from({ length: 1216 }, (_, i) => 'src/' + i)
  const plan = {
    selection: paths.map((path) => ({ path })),
    batches: [{ id: 'group', paths, enabled: true, message: '保留草稿' }],
  }
  const chosen = [paths[1180], paths[30], paths[42]]
  const next = splitGroup(plan, 'group', chosen)
  assert.equal(validateGroups(next), true)
  assert.deepEqual(next.batches[1].paths, chosen)
  assert.deepEqual(
    next.batches[0].paths,
    paths.filter((path) => !chosen.includes(path)),
  )
  assert.equal(next.batches[0].message, '保留草稿')
  assert.equal(splitGroup(plan, 'group', [paths[0], paths[0]]), plan)
  assert.equal(splitGroup(plan, 'group', ['missing']), plan)
  let full = plan
  for (const path of paths.slice(0, 99)) full = splitGroup(full, 'group', [path])
  assert.equal(full.batches.length, 100)
  assert.equal(validateGroups(full), true)
  assert.equal(splitGroup(full, 'group', [paths[99]]), full)
})

test('按 UTF-8 字节数限制普通、修改上次和合并批次草稿，保留原批次', () => {
  const limit = '写'.repeat(21845) + 'a'
  assert.equal(validDraftEdit({ draft: limit }), true)
  assert.equal(validDraftEdit({ draft: limit + 'a' }), false)
  assert.equal(validDraftEdit({ amendDraft: '🌱'.repeat(16384) }), true)
  assert.equal(validDraftEdit({ amendDraft: limit + '🌱' }), false)
  assert.equal(validDraftEdit({ draft: 'a\0b' }), false)
  const plan = {
    batches: [
      { id: 'a', paths: ['a'], message: limit },
      { id: 'b', paths: ['b'], message: 'b' },
    ],
  }
  assert.equal(validDraftEdit({ plan: mergeGroups(plan, 'a', 'b') }), false)
  assert.equal(validDraftEdit({ plan }), true)
})

test('分支按路径逐层分组，同名末段和不同远端各自保留完整引用', () => {
  const refs = [
    'heads/dev',
    'heads/mvp/liuyh/basic',
    'heads/mvp/liuyh/gpt',
    'heads/other/basic',
    'remotes/origin/mvp/liuyh/basic',
    'remotes/fork/mvp/liuyh/basic',
    'tags/release/v1',
  ].map((path) => ({ name: 'refs/' + path, oid: 'a' }))
  refs[1].upstream = 'fork/mvp/liuyh/basic'
  const groups = branchTree(refs)
  assert.deepEqual(
    groups.map((g) => [g.name, g.count]),
    [
      ['heads', 4],
      ['remotes', 2],
    ],
  )
  const [local, remote] = groups
  assert.equal(local.children.get('dev').ref, 'refs/heads/dev')
  const person = local.children.get('mvp').children.get('liuyh')
  assert.equal(person.ref, 'refs/heads/mvp/liuyh/')
  assert.deepEqual([...person.children.keys()], ['basic', 'gpt'])
  assert.equal(person.children.get('basic').ref, 'refs/heads/mvp/liuyh/basic')
  assert.equal(person.children.get('basic').upstream, 'fork/mvp/liuyh/basic')
  assert.equal(person.upstream, undefined)
  assert.equal(local.children.get('other').children.get('basic').ref, 'refs/heads/other/basic')
  for (const name of ['origin', 'fork']) {
    const leaf = remote.children.get(name).children.get('mvp').children.get('liuyh').children.get('basic')
    assert.equal(leaf.ref, 'refs/remotes/' + name + '/mvp/liuyh/basic')
  }
})

test('分支搜索按完整路径匹配并保留目录，标签可用于日志筛选但不能切换', () => {
  const refs = [
    { name: 'refs/heads/team/UI/form', oid: 'a' },
    { name: 'refs/heads/team/api/form', oid: 'b' },
    { name: 'refs/tags/team/ui/release', oid: 'c' },
  ]
  const [local, tags] = branchTree(refs, ' Team/Ui ', true)
  assert.equal(local.count, 1)
  assert.deepEqual([...local.children.get('team').children.keys()], ['UI'])
  assert.equal(tags.children.get('team/ui/release').ref, 'refs/tags/team/ui/release')
  assert.deepEqual(branchTree(refs, 'release'), [])
  assert.deepEqual(branchTree(refs, 'refs/heads'), [])
})

test('恢复嵌套仓库时按项目相对路径区分同名目录，移出项目后独立显示', () => {
  const catalog = { projectId: 'parent', workspaces: [{ id: 'parent', root: 'C:\\work' }] }
  const current = (root) => sessionRepository({ workspace: { id: 'child', root }, catalog })
  assert.deepEqual(current('C:\\work\\apps\\api'), { id: 'parent', path: 'apps/api', name: 'apps/api' })
  assert.equal(current('C:\\work\\services\\api').name, 'services/api')
  assert.deepEqual(current('C:\\work2\\apps\\api'), { id: 'child', path: '', name: 'api' })
})

test('嵌套仓库使用各自的本地和远端分支，折叠同名引用互不影响', () => {
  const refs = ['heads/topic', 'remotes/origin/topic', 'tags/topic'].map((name) => ({
    name: 'refs/' + name,
    oid: 'a',
  }))
  const parent = { path: '', root: '/agent-manage', snapshot: { references: refs } }
  const web = {
    workspace: { root: '/agent-manage/iccs-admin-web' },
    snapshot: { references: refs.concat({ name: 'refs/heads/develop', oid: 'b' }) },
    saved: { view: {}, commit: { draft: 'web draft' } },
  }
  const groups = repositoryGroups(web, 'iccs-admin-web', [parent])
  assert.equal(groups[0], parent)
  assert.equal(groups[1].snapshot, web.snapshot)
  assert.ok(!('saved' in groups[1]))
  const rows = (closed = [], term = '') => branchRows([], term, false, new Set(closed), groups)
  assert.deepEqual(
    rows(groups.map((g) => g.root)).map((row) => row.repository),
    groups,
  )
  const expanded = rows()
  assert.equal(new Set(expanded.map((r) => r.key)).size, expanded.length)
  assert.equal(expanded.filter((r) => r.node?.ref === 'refs/remotes/origin/topic').length, 2)
  assert.equal(expanded.filter((r) => r.node?.ref.startsWith('refs/tags/')).length, 0)
  const localKey = expanded.find((row) => row.node?.ref === 'refs/heads/').key
  const remaining = rows([localKey]).filter((r) => r.node?.ref === 'refs/heads/topic')
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].repository, groups[1])
  for (const term of ['DEVELOP', 'iccs']) {
    assert.ok(rows([], term).every((r) => r.repository === groups[1]))
    assert.ok(rows([], term).some((r) => r.node?.name === 'develop'))
  }
  assert.deepEqual(rows([], 'none'), [])
  assert.deepEqual(
    rows([parent.root])
      .filter((r) => r.depth > 0)
      .map((r) => r.repository.root),
    rows([], 'iccs')
      .slice(1)
      .map((r) => r.repository.root),
  )
})

test('推送时间按本地时区显示到秒，追溯注解保留简短日期', () => {
  const timestamp = new Date(2026, 0, 5, 4, 3, 2).getTime() / 1000
  assert.equal(commitDate(timestamp), '2026-01-05 04:03:02')
  assert.equal(commitDate(timestamp, true), '2026/1/5')
})

test('提交和项目列表按可见行数翻页，并限制在首尾记录内', () => {
  const move = (key, index) => rowDestination(key, index, 5000, 240, 24)
  assert.equal(move('PageDown', 0), 9)
  assert.equal(move('PageUp', 9), 0)
  assert.equal(move('End', 1), 4999)
  assert.equal(move('ArrowDown', 4999), 4999)
  assert.equal(move('Home', 4999), 0)
  assert.equal(move('ArrowUp', 0), 0)
  assert.equal(move('Enter', 1), undefined)
})

test('克隆目录取自最后一段路径并去掉 .git 后缀', () => {
  assert.equal(cloneName('https://git.example.com/team/RustGit.git/'), 'RustGit')
  assert.equal(cloneName('git@example.invalid:team/新仓库.git'), '新仓库')
  assert.equal(cloneName('D:\\local\\test repo.git'), 'test repo')
  assert.equal(cloneName('https://git.example.com/a.git?token=private'), 'a')
})

test('跟随系统只采用第一个支持的语言，手动选择始终优先', () => {
  assert.equal(resolveLocale('system', ['fr', 'zh-TW', 'en-US']), 'zh')
  assert.equal(resolveLocale('system', ['en-GB', 'zh']), 'en')
  assert.equal(resolveLocale('system', ['de']), 'zh')
  assert.equal(resolveLocale('en', ['zh']), 'en')
})

test('仅选可验证的文件，保留 Git 路径顺序和内容指纹', () => {
  const changes = [
    { path: 'a', fingerprint: 'v1' },
    { path: 'b', fingerprint: null },
    { path: 'c', fingerprint: 'v2' },
  ]
  const selected = togglePaths(changes, [], ['c', 'b', 'a'], true)
  assert.deepEqual(selected, [changes[0], changes[2]])
  assert.deepEqual(togglePaths(changes, selected, ['a'], false), [changes[2]])
})

test('拆分与合并不重复分配，基准变化会令计划失效', () => {
  const prep = {
    base: { branch: 'main', oid: '123' },
    selection: [
      { path: 'a', fingerprint: 'x' },
      { path: 'b', fingerprint: 'y' },
    ],
  }
  const plan = manualPlan(prep)
  const split = moveFile(plan, 'a', '')
  assert.deepEqual(pendingMessages(split), split.batches)
  assert.deepEqual(
    split.batches.map((b) => b.paths),
    [['b'], ['a']],
  )
  const merged = moveFile(split, 'b', split.batches[1].id)
  assert.deepEqual(
    merged.batches.map((b) => b.paths),
    [['a', 'b']],
  )
  assert.equal(moveFile(split, 'c', ''), split)
  assert.equal(planMatches({ ...prep, plan }), true)
  assert.equal(planMatches({ ...prep, plan, base: { ...prep.base, branch: 'other' } }), false)
  assert.equal(
    planMatches({ ...prep, plan, selection: [prep.selection[0], { path: 'b', fingerprint: 'z' }] }),
    false,
  )
})

test('一键生成仅补齐已启用的空标题，暂缓与重新启用按当前顺序生效', () => {
  const batches = [
    { id: 'manual', enabled: true, message: '手写说明' },
    { id: 'missing', enabled: true, message: '  \n正文' },
    { id: 'deferred', enabled: false, message: '' },
    { id: 'generated', enabled: true, message: '生成的标题\n\n- 已完成', automatic: true },
  ]
  const ids = () => pendingMessages({ batches }).map((b) => b.id)
  assert.deepEqual(ids(), ['missing'])
  batches[2].enabled = true
  batches.reverse()
  assert.deepEqual(ids(), ['deferred', 'missing'])
  batches[1].message = '已补齐'
  batches[2].enabled = false
  assert.deepEqual(ids(), [])
})

test('连续保存串行递增 revision，失败重试时保留最新草稿', async () => {
  const writes = []
  let next
  const queue = new WorkspaceSaver(
    8,
    async ({ revision, commit }) => {
      writes.push([revision, commit.draft])
      if (writes.length === 1)
        await new Promise((resolve) => {
          next = resolve
        })
      if (writes.length === 2) throw Error('disk')
      return revision + 1
    },
    assert.fail,
  )
  const edit = (draft) => queue.edit({ view: {}, commit: { draft } })
  edit('a')
  const flush = queue.flush()
  edit('ab')
  edit('abc')
  next()
  await assert.rejects(flush, /disk/)
  edit('new')
  assert.deepEqual(await Promise.all([queue.flush(), queue.flush()]), [10, 10])
  assert.deepEqual(writes, [
    [8, 'a'],
    [9, 'abc'],
    [9, 'new'],
  ])
})

test('关闭标签优先回到右边，最后回到日志', () => {
  let v = { tabs: ['a', 'b', 'c'], activeFile: 'b' }
  v = closeTab(v, 'b')
  assert.equal(v.activeFile, 'c')
  v = closeTab(v, 'c')
  assert.equal(v.activeFile, 'a')
  v = closeTab(v, 'a')
  assert.equal(v.activeFile, null)
})

test('合并后的两个父提交占用不同的图谱列', () => {
  const rows = graphLanes([
    { oid: 'a', parents: ['b', 'c'] },
    { oid: 'b', parents: ['d'] },
    { oid: 'c', parents: ['d'] },
    { oid: 'd', parents: [] },
  ])
  assert.deepEqual(
    rows.map((r) => r.lane),
    [0, 0, 1, 0],
  )
})

test('筛选后的不连续提交复用空列，已排队的父提交保留原列', () => {
  const rows = graphLanes([
    { oid: 'a', parents: ['left', 'right', 'later'] },
    { oid: 'left', parents: [] },
    { oid: 'right', parents: ['later', 'side'] },
    { oid: 'other', parents: ['missing'] },
    { oid: 'side', parents: ['later'] },
    { oid: 'later', parents: [] },
  ])
  assert.deepEqual(
    rows.map((r) => r.lane),
    [0, 0, 1, 1, 0, 2],
  )
})

test('文件监听只清除失效勾选和已删除标签，保留最新草稿、分组与可用的代码块', () => {
  const base = { branch: 'main', oid: '123' }
  const changes = [
    { path: 'a', fingerprint: '1' },
    { path: 'b', fingerprint: '2' },
  ]
  const commit = {
    base,
    draft: 'typing',
    amendDraft: 'amending',
    selection: changes,
    hunks: { a: [1], b: [2] },
  }
  commit.plan = manualPlan(commit)
  const session = {
    snapshot: { base, changes },
    project: ['a', 'b', 'c'],
    saved: { view: { tabs: ['a', 'c'], activeFile: 'c' }, commit },
  }
  assert.equal(
    mergeObservation(session, { snapshot: session.snapshot, project: session.project, invalidTabs: [] }),
    session,
  )
  const next = mergeObservation(session, {
    snapshot: { base, changes: [changes[0], { path: 'b', fingerprint: 'new' }] },
    project: ['a', 'b'],
    invalidTabs: ['c'],
  })
  assert.deepEqual(next.saved.commit.hunks, { a: [1] })
  assert.deepEqual(next.saved.commit.selection, [changes[0]])
  assert.equal(next.saved.commit.draft, 'typing')
  assert.equal(next.saved.commit.plan, commit.plan)
  assert.deepEqual(next.saved.view.tabs, ['a'])
  assert.equal(next.saved.view.activeFile, null)
  assert.deepEqual(next.recovery.changed, ['b'])
  assert.equal(next.recovery.stalePlan, true)
  const moved = mergeObservation(next, {
    snapshot: { base: { ...base, branch: 'other' }, changes },
    project: next.project,
    invalidTabs: [],
  })
  assert.deepEqual(moved.saved.commit.selection, [])
  assert.equal(moved.saved.commit.amendDraft, 'amending')
  assert.equal(moved.recovery.previous.branch, 'main')
})

test('区分仅暂存文件，自动分组说明遵循助手输出语言', () => {
  for (const status of ['MM', 'AM']) assert.ok(indexOnly({ status, fingerprint: 'ok' }))
  for (const status of ['M.', '.M', '??', 'MD', 'RM'])
    assert.ok(!indexOnly({ status, fingerprint: 'ok' }))
  assert.ok(!indexOnly({ status: 'MM', fingerprint: null }))
  const files = ['src/a.ts', 'b.rs', 'tests/test.rs']
  assert.equal(groupedSubject(files, '日本語'), 'a.ts、b.rs を更新 +1')
  assert.equal(groupedSubject(files, 'English'), 'Update a.ts, b.rs +1')
  assert.equal(groupedSubject(files, '简体中文'), '更新 a.ts、b.rs +1')
})

test('提交面板合并连续目录，在分叉处显示相对路径，根文件直接列出', () => {
  const files = [
    'app/src/main/agent/contract/agent/Client.java',
    'app/src/main/framework/file/service/FileService.java',
    'README.md',
  ].map((path) => ({ path, status: '.M' }))
  const rows = changeRows(files, new Set())
  assert.deepEqual(
    rows.map((row) => [row.depth, row.label ?? row.file.path]),
    [
      [0, 'app/src/main'],
      [1, 'agent/contract/agent'],
      [2, files[0].path],
      [1, 'framework/file/service'],
      [2, files[1].path],
      [0, 'README.md'],
    ],
  )
  assert.equal(rows[1].path, 'app/src/main/agent/contract/agent')
  const folded = changeRows(files, new Set(['app/src/main']))
  assert.deepEqual(folded[0].files, files.slice(0, 2))
  assert.deepEqual(folded.slice(1), [rows.at(-1)])
})

test('提交面板目录操作仅包含当前列表匹配的文件，折叠不改变目录范围与文件位置', () => {
  const files = ['src/api/a.ts', 'src/api/b.ts', 'src/c.ts', 'src-old/a.ts', 'README.md'].map((path) => ({
    path,
    status: '.M',
  }))
  const rows = changeRows(files, new Set(['src/api']))
  assert.deepEqual(
    rows.map((row) => row.path),
    ['src', 'src/api', 'src/c.ts', 'src-old', 'src-old/a.ts', 'README.md'],
  )
  assert.deepEqual(rows[0].files, files.slice(0, 3))
  assert.deepEqual(rows[1].files, files.slice(0, 2))
  assert.equal(rows[2].position, 3)
  assert.equal(rows[2].depth, 1)
  const matches = files.filter((f) => f.path.endsWith('a.ts'))
  const filtered = changeRows(matches, new Set())
  assert.equal(filtered[0].label, 'src/api')
  assert.deepEqual(filtered[0].files, [files[0]])
  assert.equal(filtered[2].label, 'src-old')
})

test('更改列表移动不产生重复路径，移回默认列表恢复未跟踪分组，冲突独立显示', () => {
  const files = [
    { path: 'a', status: '.M' },
    { path: 'b', status: '??' },
    { path: 'c', status: 'UU', reason: 'conflict' },
  ]
  const lists = [...defaultLists, { name: '功能', paths: ['a', 'c'] }, { name: '文档', paths: ['b'] }]
  const moved = moveChanges(lists, ['a', 'b'], 2)
  assert.deepEqual(moved[1].paths, ['c'])
  assert.deepEqual(moved[2].paths, ['a', 'b'])
  assert.deepEqual(lists[1].paths, ['a', 'c'])
  const next = groupChanges(files, moveChanges(moved, ['b'], 0))
  assert.deepEqual(next.groups, [[], [], [files[0]]])
  assert.deepEqual(next.conflicts, [files[2]])
  assert.deepEqual(next.untracked, [files[1]])
})

test('工作树刷新后移除已完成的列表成员，保留后续编辑、其他列表和草稿', () => {
  const base = { branch: 'main', oid: '12' }
  const current = { path: 'a', fingerprint: 'x' }
  const commit = { base, selection: [current], hunks: {}, draft: '草稿' }
  const next = mergeObservation(
    {
      snapshot: { base, changes: [current, { path: 'b' }] },
      project: ['a', 'b'],
      saved: {
        view: { tabs: [], changeLists: [...defaultLists, { name: '测试', paths: ['a', 'b'] }] },
        commit,
      },
    },
    { snapshot: { base, changes: [current] }, project: ['a', 'b'], invalidTabs: [] },
  )
  assert.deepEqual(next.saved.view.changeLists, [...defaultLists, { name: '测试', paths: ['a'] }])
  assert.equal(next.saved.commit, commit)
})
