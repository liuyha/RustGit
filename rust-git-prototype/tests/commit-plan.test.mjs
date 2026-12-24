import assert from 'node:assert/strict'
import test from 'node:test'
import { createCommit, headOf, initialRepos } from '../src/model.ts'
import {
  aggregateMessage,
  batchMessage,
  executePlan,
  generatePlan,
  isCurrent,
  mergeBatch,
  modeLabels,
  moveFile,
  newBatch,
  planError,
  planWarnings,
  reorderBatch,
} from '../src/commitPlan.ts'

const component = 'src/components/SampleList.tsx'
const ignored = '.openidea/.gitignore'
const paths = (files) => files.map((file) => file.path)

function withComponent() {
  const [repo] = initialRepos()
  return { ...repo, checked: [...repo.checked, component], message: '保留的手写草稿' }
}

test('聚合多个范围只创建一条记录，正文分条列出已选改动', () => {
  const repo = withComponent()
  const message = aggregateMessage(repo.checked)
  const next = createCommit({ ...repo, message }, false)
  const commit = headOf(next)
  assert.equal(next.history.length, repo.history.length + 1)
  assert.equal(next.outgoing.develop, 1)
  assert.equal(commit.message + '\n\n' + commit.body, message)
  assert.equal(commit.body.split('\n').length, 3)
  assert.match(commit.body, /^- feat\(review-rule\): .*列表/m)
  assert.match(commit.body, /^- chore\(env\): .*测试/m)
  assert.match(commit.body, /^- chore\(deps\): .*antd/m)
  assert.doesNotMatch(message, /gitignore|忽略/)
  assert.deepEqual(paths(commit.files), repo.checked)
  assert.deepEqual(paths(next.changes), [ignored])
})

test('同一功能跨目录时可合成一批，聚合正文仍列出各项改动', () => {
  const repo = withComponent()
  repo.checked = repo.checked.filter((path) => path.startsWith('src/'))
  const plan = generatePlan(repo)
  assert.equal(plan.batches.length, 1)
  assert.deepEqual(plan.batches[0].paths, repo.checked)
  assert.equal(plan.batches[0].message, batchMessage(repo.checked))
  assert.match(plan.batches[0].message, /^feat\(review-rule\): /)
  assert.deepEqual(planWarnings(repo, plan), [])
  assert.equal(aggregateMessage(repo.checked).match(/^- /gm).length, 4)
})

test('关联开关控制同一功能的测试，独立的启动文档仍单独提交', () => {
  const [, agent, rust] = initialRepos()
  agent.checked = paths(agent.changes)
  rust.checked = paths(rust.changes)
  assert.deepEqual(
    generatePlan(agent).batches.map((b) => b.paths),
    [agent.checked],
  )
  const separate = generatePlan(agent, false).batches
  assert.deepEqual(
    separate.map((b) => b.paths),
    [agent.checked.slice(0, 2), ['tests/test_review.py']],
  )
  assert.match(separate[1].message, /^test\(review\)/)
  const batches = generatePlan(rust).batches
  assert.deepEqual(
    batches.map((b) => b.paths),
    [rust.checked.slice(0, 3), ['README.md']],
  )
  assert.match(batches[1].message, /^docs\(/)
})

test('提示未勾选依赖和混合改动，不会自行勾选文件或扩大提交范围', () => {
  const [repo] = initialRepos()
  const initial = [...repo.checked]
  const plan = generatePlan(repo)
  assert.match(planWarnings(repo, plan).join('\n'), /SampleList\.tsx.*未纳入/)
  const mixed = planWarnings(repo, plan, false).join('\n')
  assert.doesNotMatch(mixed, /SampleList/)
  assert.match(mixed, /\.env\.test/)
  assert.match(mixed, /package\.json/)
  assert.deepEqual(repo.checked, initial)
  assert.deepEqual(
    plan.batches.flatMap((b) => b.paths),
    initial,
  )
  assert.deepEqual(paths(executePlan(repo, plan, false).repo.changes), [component, ignored])
})

test('新建批次并移动文件后更新自动说明，调整顺序和勾选会重新判断依赖', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  const split = newBatch([])
  const moved = moveFile([...plan.batches, split], component, split.id)
  assert.deepEqual(moved.at(-1).paths, [component])
  assert.equal(moved.at(-1).message, batchMessage([component]))
  assert.ok(!moved[0].paths.includes(component))
  assert.ok(plan.batches[0].paths.includes(component))
  assert.match(planWarnings(repo, { ...plan, batches: moved }).join('\n'), /SampleList\.tsx.*后续/)
  const ordered = reorderBatch(moved, moved.length - 1, 0)
  assert.equal(ordered[0].id, split.id)
  assert.equal(moved.at(-1).id, split.id)
  assert.doesNotMatch(planWarnings(repo, { ...plan, batches: ordered }).join('\n'), /SampleList/)
  const disabled = [{ ...ordered[0], enabled: false }, ...ordered.slice(1)]
  assert.match(planWarnings(repo, { ...plan, batches: disabled }).join('\n'), /SampleList\.tsx.*未纳入/)
  assert.deepEqual(moveFile(ordered, component, moved[0].id), plan.batches)
})

test('移动和合并时保留手写说明，无效操作保持原计划', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  const [feature, env, deps] = plan.batches
  feature.message = '手写功能说明'
  env.message = '手写配置说明'
  const lastFileMoved = moveFile(plan.batches, '.env.test', feature.id)
  assert.equal(lastFileMoved.length, 2)
  assert.equal(lastFileMoved[0].message, '手写功能说明\n\n手写配置说明')
  const moved = moveFile(plan.batches, component, env.id)
  assert.equal(moved[0].message, feature.message)
  assert.equal(moved[1].message, env.message)
  const merged = mergeBatch(moved, env.id, feature.id)
  assert.deepEqual(
    merged.map((b) => b.id),
    [feature.id, deps.id],
  )
  assert.match(merged[0].message, /手写功能说明[\s\S]*手写配置说明/)
  assert.equal(planError(repo, { ...plan, batches: merged }), '')
  assert.deepEqual(moveFile(merged, ignored, deps.id), merged)
  assert.deepEqual(moveFile(merged, component, 'missing'), merged)
  assert.deepEqual(mergeBatch(merged, deps.id, deps.id), merged)
  assert.deepEqual(reorderBatch(merged, 0, -1), merged)
})

test('空选择不生成说明或可执行批次', () => {
  const [repo] = initialRepos()
  repo.checked = []
  const plan = generatePlan(repo)
  assert.equal(aggregateMessage([]), '')
  assert.equal(batchMessage([]), '')
  assert.deepEqual(plan.batches, [])
  assert.ok(planError(repo, plan))
})

test('切换仓库、分支、HEAD、勾选或变更内容后，原计划失效', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  const [first, ...rest] = repo.changes
  assert.ok(isCurrent({ ...repo, message: '其他草稿', checked: [...repo.checked].reverse() }, plan))
  for (const patch of [
    { path: 'other' },
    { branch: 'another', heads: { another: repo.heads.develop } },
    { heads: { ...repo.heads, develop: repo.heads.master } },
    { checked: [...repo.checked, ignored] },
    { changes: [{ ...first, added: first.added + 1 }, ...rest] },
  ]) {
    const changed = { ...repo, ...patch }
    assert.equal(isCurrent(changed, plan), false)
    assert.ok(planError(changed, plan))
  }
  assert.match(planError({ ...repo, amend: true }, plan), /修改上次提交/)
})

test('切换界面语言只更新模式名称和计划提示，保留提交草稿、勾选与批次', () => {
  const [repo] = initialRepos()
  repo.message = 'Keep 本地草稿'
  const plan = generatePlan(repo)
  plan.batches[0].message = '原始的分批说明'
  const before = structuredClone({ repo, plan })
  assert.equal(modeLabels('zh').batch, '智能分批模式')
  assert.equal(modeLabels('en').batch, 'Smart batches')
  assert.match(planWarnings(repo, plan, true, 'zh')[0], /未纳入/)
  const warnings = planWarnings(repo, plan, true, 'en')
  assert.match(warnings[0], /SampleList\.tsx.*missing/)
  assert.match(warnings[1], /\.env\.test and package\.json/)
  assert.doesNotMatch(warnings.join(''), /\p{Script=Han}/u)
  const amending = { ...repo, amend: true }
  const error = planError(amending, plan, 'en')
  assert.match(error, /Amend/)
  assert.equal(executePlan(amending, plan, false, undefined, 'en').error, error)
  assert.equal(isCurrent(repo, plan), true)
  assert.deepEqual({ repo, plan }, before)
})

test('执行前整体验证重复、遗漏、越界、空批次、空说明和全不选，失败时没有写入', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  const [feature, env, deps] = plan.batches
  let calls = 0
  for (const batches of [
    [feature, env, { ...deps, paths: env.paths }],
    [feature, env],
    [feature, env, { ...deps, paths: [ignored] }],
    [...plan.batches, newBatch([])],
    [feature, env, { ...deps, message: ' \n\t' }],
    plan.batches.map((b) => ({ ...b, enabled: false })),
  ]) {
    const result = executePlan(repo, { ...plan, batches }, true, () => calls++)
    assert.ok(result.error)
    assert.equal(result.completed, 0)
    assert.equal(result.repo, repo)
  }
  assert.equal(calls, 0)
})

test('按调整后的顺序逐批创建父子提交，跳过取消的批次并保留原草稿', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  const [feature, env, deps] = plan.batches
  feature.message = '自定义标题\n\n自定义正文'
  env.enabled = false
  env.message = ''
  repo.plan = { ...plan, batches: reorderBatch(plan.batches, 2, 0) }
  const { repo: next, completed, error } = executePlan(repo, repo.plan, false)
  assert.equal(error, '')
  assert.equal(completed, 2)
  assert.equal(next.history.length, repo.history.length + 2)
  const [last, first] = next.history
  assert.equal(headOf(next), last)
  assert.deepEqual(last.parents, [first.hash])
  assert.deepEqual(first.parents, [headOf(repo).hash])
  assert.equal(first.message, deps.message)
  assert.deepEqual(paths(first.files), deps.paths)
  assert.equal(last.message, '自定义标题')
  assert.equal(last.body, '自定义正文')
  assert.deepEqual(paths(last.files), feature.paths)
  assert.equal(last.files.find((f) => f.path === component).status, 'A')
  assert.deepEqual(paths(next.changes), ['.env.test', ignored])
  assert.deepEqual(next.remotes, repo.remotes)
  assert.equal(next.outgoing.develop, 2)
  assert.equal(next.message, repo.message)
  assert.equal(next.plan, undefined)
})

test('有历史待推记录时只在最后一个启用批次推送一次，远端指向最终 HEAD', () => {
  const repo = withComponent()
  const prior = createCommit({ ...repo, checked: [ignored], message: '先前的本地提交' }, false)
  prior.checked = repo.checked
  const plan = generatePlan(prior)
  plan.batches.at(-1).enabled = false
  const pushes = []
  const { repo: next, completed } = executePlan(prior, plan, true, (current, push) => {
    pushes.push(push)
    return createCommit(current, push)
  })
  assert.equal(prior.outgoing.develop, 1)
  assert.deepEqual(pushes, [false, true])
  assert.equal(completed, 2)
  assert.equal(next.outgoing.develop, 0)
  assert.equal(next.remotes.develop, headOf(next).hash)
  assert.deepEqual(next.history[1].parents, [headOf(prior).hash])
  assert.deepEqual(paths(next.changes), ['package.json'])
})

test('第二批失败后保留已完成记录和剩余草稿，重试只提交未完成的批次', () => {
  const repo = withComponent()
  repo.plan = generatePlan(repo)
  repo.plan.batches[1].message = '手写第二批'
  let attempts = 0
  const partial = executePlan(repo, repo.plan, true, (current, push) => {
    if (++attempts === 2) throw new Error('模拟第二批失败')
    return createCommit(current, push)
  })
  assert.ok(partial.error)
  assert.equal(partial.completed, 1)
  assert.equal(attempts, 2)
  const rest = partial.repo
  assert.equal(rest.outgoing.develop, 1)
  assert.deepEqual(rest.remotes, repo.remotes)
  assert.equal(rest.message, repo.message)
  assert.deepEqual(rest.plan.batches, repo.plan.batches.slice(1))
  assert.deepEqual(rest.checked, ['.env.test', 'package.json'])
  assert.equal(planError(rest, rest.plan), '')
  const retry = executePlan(rest, rest.plan, true)
  assert.equal(retry.error, '')
  assert.equal(retry.completed, 2)
  assert.equal(retry.repo.history.length, repo.history.length + 3)
  assert.equal(retry.repo.history[1].message, '手写第二批')
  assert.deepEqual(retry.repo.history[1].parents, [headOf(rest).hash])
  assert.equal(retry.repo.outgoing.develop, 0)
  assert.equal(retry.repo.remotes.develop, headOf(retry.repo).hash)
  assert.deepEqual(paths(retry.repo.changes), [ignored])
})

test('跳过中间批次时，失败提示沿用审核编号，重试也不提交暂缓文件', () => {
  const repo = withComponent()
  const plan = generatePlan(repo)
  plan.batches[1].enabled = false
  function failDependencies(current, push) {
    if (current.checked.includes('package.json')) throw new Error('模拟依赖批次失败')
    return createCommit(current, push)
  }
  const interrupted = executePlan(repo, plan, false, failDependencies)
  assert.match(interrupted.error, /第 3 批/)
  const failed = executePlan(repo, plan, false, failDependencies, 'en')
  assert.match(failed.error, /Batch 3/)
  assert.deepEqual(failed.repo.plan.batches, interrupted.repo.plan.batches)
  assert.equal(interrupted.completed, 1)
  const retry = executePlan(interrupted.repo, interrupted.repo.plan, false)
  assert.equal(retry.error, '')
  assert.equal(retry.completed, 1)
  assert.deepEqual(paths(retry.repo.changes), ['.env.test', ignored])
})
