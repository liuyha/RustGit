import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { toast } from 'sonner'
import {
  ArrowDown,
  Sparkles,
  Merge,
  ArrowUp,
  ChevronDown,
  GitCommitHorizontal,
  GripVertical,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Modal } from './Modal'
import { FileIcon } from './FileIcon'
import { FileRows, Menu, Option, Tool } from './ui'
import { useText } from './localeContext'
import { api } from './api'
import { DiffView } from './DiffView'
import { explain } from './errors'
import { generationHint, resolveProfile } from './aiSettings'
import type { Workbench } from './useDesktop'
import { checkPlan, batchGroups } from './commitPlan'
import { previewRepo } from './preview'
import {
  type Session,
  indexOnly,
  groupedSubject,
  validateGroups,
  mergeGroups,
  splitGroup,
  manualPlan,
  moveFile,
  pendingMessages,
  planMatches,
  type Grouping,
  type Preparation,
  type Plan,
} from './workspace'

export function BatchDialog({
  session,
  workbench,
  proposal,
  partialError,
  prep,
  update,
  close,
  submit,
  canCommit,
  upstream,
}: {
  session: Session
  workbench: Workbench
  proposal?: Grouping
  partialError?: string | null
  prep: Preparation
  update: (v: Partial<Preparation>) => void
  close: () => void
  submit: (push: boolean) => void
  canCommit: boolean
  upstream: boolean
}) {
  const t = useText()
  const [replacing, setReplacing] = useState(false)
  const plan = prep.plan!
  const { generate, generation, cancelGeneration, filled, busy } = workbench
  const generatingId = generation?.ids[generation.index]
  const changes = useMemo(
    () => new Map(session.snapshot.changes.map((file) => [file.path, file])),
    [session.snapshot.changes],
  )
  const { profile, client, prompt, batchMessagePrompt } = resolveProfile(
    session.catalog.settings,
    session.workspace.id,
    'batch',
    t.locale,
  )
  const [links, setLinks] = useState<[string, string][]>([])
  const [unavailable, setUnavailable] = useState(false)
  const [preview, setPreview] = useState<{ path: string; value?: string }>()
  const [picks, pick] = useState(new Set<string>())
  const [confirmLocal, setConfirmLocal] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const previousTops = useRef(new Map<Element, number>())
  useLayoutEffect(() => {
    const positions = previousTops.current
    if (!positions.size) return
    for (const [card, top] of positions) {
      const delta = top - card.getBoundingClientRect().top
      if (delta) {
        card.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'none' }], {
          duration: 210,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        })
      }
    }
    positions.clear()
  }, [plan.batches])
  const { language } = profile
  const paths = useMemo(() => prep.selection.map((f) => f.path), [prep.selection])
  useEffect(() => {
    if (!profile.checkDependencies) return
    let active = true
    api
      .dependencies(session.workspace.id, paths)
      .then((data) => {
        if (active) setLinks(data)
      })
      .catch(() => {
        if (active) setUnavailable(true)
      })
    return () => {
      active = false
    }
  }, [session.workspace.id, paths, profile.checkDependencies])
  async function diff(path: string) {
    setPreview({ path })
    let value
    try {
      value = await api.patch(session.workspace.id, path)
    } catch (e) {
      value = explain(t, e)
    }
    setPreview((prev) => (prev?.path === path ? { path, value } : prev))
  }
  const { mixed, warnings } = checkPlan(
    plan.batches,
    session.snapshot.changes.map((c) => c.path),
    links,
    profile.checkDependencies,
  )
  const stats = (paths: string[]) => {
    let added = 0
    let removed = 0
    for (const path of paths) {
      const file = changes.get(path)
      added += file?.added ?? 0
      removed += file?.removed ?? 0
    }
    return (
      <span className="ml-2 whitespace-nowrap text-xs">
        <span className="text-green-600">+{added}</span> <span className="text-red-600">−{removed}</span>
      </span>
    )
  }
  const stale = !planMatches(prep)
  const enabled = plan.batches.filter((b) => b.enabled)
  const pending = pendingMessages(plan)
  const ready = !!enabled.length && !pending.length
  const ok = canCommit && !stale && validateGroups(plan) && !!enabled.length
  const hint = generationHint(client, t.locale)
  function reason(batch: Plan['batches'][number]) {
    const index = proposal?.grouping.batches.findIndex((b) => b.id === batch.id) ?? -1
    if (!proposal || index < 0) return
    const paths = proposal.grouping.batches[index].paths
    if (paths.length === batch.paths.length && paths.every((p, i) => batch.paths[i] === p))
      return proposal.reasons[index] || undefined
  }
  function edit(batches: Plan['batches']) {
    update({ plan: { ...plan, batches } })
  }
  function change(index: number, part: Partial<Plan['batches'][number]>) {
    edit(plan.batches.map((b, i) => (i === index ? { ...b, ...part } : b)))
  }
  function shift(index: number, direction: number) {
    if (!direction) return
    if (list.current && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      for (const card of list.current.children)
        previousTops.current.set(card, card.getBoundingClientRect().top)
    }
    const batches = [...plan.batches]
    const [batch] = batches.splice(index, 1)
    batches.splice(index + direction, 0, batch)
    edit(batches)
  }
  return (
    <Modal
      title={t('提交计划', 'Commit plan')}
      description={t(
        '按顺序提交勾选的批次。拖动文件或使用右侧菜单调整分组，取消勾选可暂缓整批。',
        'Checked groups are committed in order. Drag files or use their menus to regroup. Uncheck a group to defer it.',
      )}
      wide
      locked={busy}
      close={close}
      footer={
        generation ? (
          <>
            <span
              role="status"
              className="mr-auto flex items-center gap-2 text-xs text-primary generate-action"
              data-generating="true"
            >
              <Sparkles size={15} />
              {generation.cancelling
                ? t('正在取消…', 'Stopping…')
                : generation.ids.length
                  ? t('正在生成提交消息', 'Generating messages') +
                    ' ' +
                    (generation.index + 1) +
                    '/' +
                    generation.ids.length
                  : t('正在重新分析…', 'Reanalyzing…')}
            </span>
            <Button variant="outline" disabled={generation.cancelling} onClick={cancelGeneration}>
              {t('取消生成', 'Stop generation')}
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto text-xs text-muted-foreground">
              {t('已启用 ', 'Enabled ')}
              {enabled.length}/{plan.batches.length} · {enabled.flatMap((b) => b.paths).length}
              {t(' 个文件', ' files')}
            </span>
            {ready ? (
              <>
                <Button
                  variant="outline"
                  disabled={!ok || !upstream}
                  title={upstream ? undefined : t('尚未配置远端', 'No remote configured')}
                  onClick={() => submit(true)}
                >
                  {t('提交并推送…', 'Commit & push…')}
                </Button>
                <Button disabled={!ok} onClick={() => submit(false)}>
                  {t(
                    '提交 ' + enabled.length + ' 批',
                    enabled.length === 1 ? 'Commit 1 group' : 'Commit ' + enabled.length + ' groups',
                  )}
                </Button>
              </>
            ) : (
              <Button
                className="generate-action"
                data-generating="false"
                title={t('一键生成提交消息', 'Generate all messages') + ' · ' + hint}
                disabled={!ok}
                onClick={() => generate({ plan })}
              >
                <Sparkles />
                <span className="icon-label">{t('一键生成提交消息', 'Generate all messages')}</span>
              </Button>
            )}
          </>
        )
      }
    >
      {preview && (
        <Modal title={t('核对文件差异', 'Review file diff')} wide close={() => setPreview(undefined)}>
          <div style={{ height: 'min(60vh,640px)', display: 'flex' }}>
            {preview.value === undefined ? (
              t('正在读取…', 'Loading…')
            ) : (
              <DiffView
                path={preview.path}
                patch={preview.value}
                split={session.catalog.settings.defaultSplit}
              />
            )}
          </div>
        </Modal>
      )}
      <div className="flex flex-wrap items-center gap-2 mb-3 text-xs" inert={busy}>
        <b>{previewRepo(session).name}</b> · {plan.base.branch} · {prompt.name} /{' '}
        {batchMessagePrompt.name}
        <button
          className="text-primary ml-auto"
          disabled={!prep.selection.length}
          title={hint}
          onClick={() => generate()}
        >
          {t('重新分析…', 'Reanalyze…')}
        </button>
        <button
          className="text-primary"
          disabled={!prep.selection.length}
          onClick={() => {
            if (!confirmLocal) {
              setConfirmLocal(true)
              return
            }
            const groups = batchGroups(previewRepo(session), profile.linkRelated)
            if (groups.length > 100)
              toast.error(
                t(
                  '分组结果超过 100 批，已保留原计划。请减少勾选文件或手动分组。',
                  'More than 100 groups. Your plan is unchanged. Select fewer files or group them manually.',
                ),
              )
            else
              update({
                plan: {
                  base: prep.base,
                  selection: prep.selection,
                  batches: groups.map((paths) => ({
                    id: crypto.randomUUID(),
                    enabled: true,
                    automatic: true,
                    message: groupedSubject(paths, language),
                    paths,
                  })),
                },
              })
            setConfirmLocal(false)
          }}
        >
          {confirmLocal
            ? t('确认替换当前计划', 'Confirm plan replacement')
            : t('按目录与文件类型分组…', 'Group by module and type…')}
        </button>
      </div>
      {!stale && (
        <div className="mb-3 space-y-1 text-xs leading-relaxed">
          {!!mixed.length && (
            <p className="text-muted-foreground">
              {t('整文件提交，请核对配置和依赖改动', 'Review entire configuration and dependency files')}{' '}
              · {mixed.join(', ')}
            </p>
          )}
          {!!warnings.length && (
            <p className="text-amber-600">
              {t(
                '以下依赖可能未选或排在使用方之后，建议检查顺序或合并',
                'Possible missing or later dependencies. Review ordering or merge groups',
              )}{' '}
              · {warnings.join(', ')}
            </p>
          )}
          {unavailable && (
            <p>
              {t('未能分析文件依赖，请手动核对。', 'Dependency analysis unavailable. Check manually.')}
            </p>
          )}
          {!enabled.length ? (
            <p role="alert" className="text-destructive">
              {t('至少启用一个批次。', 'Enable at least one group.')}
            </p>
          ) : partialError && !ready ? (
            <p role="alert" className="text-amber-600" title={explain(t, partialError)}>
              {partialError === 'agent_failed'
                ? t('部分批次生成失败。', 'Some messages could not be generated.')
                : explain(t, partialError)}{' '}
              {t(
                '已保留生成的提交消息，可一键重试剩余批次。',
                'Completed messages were kept. Generate again to retry the remaining groups.',
              )}
            </p>
          ) : null}
        </div>
      )}
      {stale && (
        <div className="notice warn mb-3">
          <span className="flex-1">
            {replacing
              ? t('旧分组及批次消息将被替换。', 'This will replace the old plan and messages.')
              : t(
                  '勾选、内容或分支已变化。原计划仅供参考。',
                  'Selection, content or branch changed. This plan is read-only.',
                )}
          </span>
          <Button
            title={replacing ? t('确认替换', 'Replace plan') : t('重新分组', 'Regroup')}
            variant="outline"
            size="sm"
            disabled={busy || !prep.selection.length}
            onClick={() => {
              if (!replacing) setReplacing(true)
              else {
                update({ plan: manualPlan(prep) })
                setReplacing(false)
              }
            }}
          >
            <RefreshCw />
            <span className="icon-label">
              {replacing ? t('确认替换', 'Replace plan') : t('重新分组', 'Regroup')}
            </span>
          </Button>
        </div>
      )}
      <div className="batch-list" ref={list} inert={busy}>
        {plan.batches.map((batch, i) => (
          <section
            key={batch.id}
            className="batch-card"
            data-enabled={batch.enabled}
            data-generating={batch.id === generatingId}
            onDragOver={(e) => {
              if (!stale) e.preventDefault()
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (stale) return
              const group = e.dataTransfer.getData('application/x-rustgit-batch')
              const index = plan.batches.findIndex((b) => b.id === group)
              if (index >= 0) {
                shift(index, i - index)
                return
              }
              update({
                plan: moveFile(
                  plan,
                  e.dataTransfer.getData('application/x-rustgit-path'),
                  batch.id,
                  language,
                ),
              })
            }}
          >
            <header title={reason(batch)}>
              <span
                draggable={!stale}
                onDragStart={(e) => e.dataTransfer.setData('application/x-rustgit-batch', batch.id)}
                className="cursor-grab pr-1"
              >
                <GripVertical size={15} />
              </span>
              <label className="flex items-center gap-2">
                <Checkbox
                  disabled={stale}
                  checked={batch.enabled}
                  onCheckedChange={(v) => change(i, { enabled: v === true })}
                />
                <GitCommitHorizontal size={16} />
                <b>{t('第 ' + (i + 1) + ' 批', 'Group ' + (i + 1))}</b> · {batch.paths.length}
              </label>
              {stats(batch.paths)}
              <div className="ml-auto flex">
                <Tool
                  icon={Sparkles}
                  label={t('重新生成消息…', 'Regenerate message…')}
                  caption={t('重新生成', 'Redo')}
                  disabled={stale || !canCommit}
                  onClick={() => generate({ batchId: batch.id })}
                />
                <Menu
                  trigger={
                    <Tool
                      icon={Merge}

                      label={t('合并批次 ', 'Merge group ') + (i + 1)}
                      disabled={stale || plan.batches.length === 1}
                      caption={t('合并', 'Merge')}
                    />
                  }
                >
                  {plan.batches.map((b, j) =>
                    j === i ? null : (
                      <Option
                        key={b.id}
                        onClick={() => update({ plan: mergeGroups(plan, batch.id, b.id) })}
                      >
                        {t('合并到第 ' + (j + 1) + ' 批', 'Merge into group ' + (j + 1))}
                      </Option>
                    ),
                  )}
                </Menu>
                <Tool
                  icon={ArrowUp}
                  disabled={stale || i === 0}
                  label={t('向上移动', 'Move up')}
                  caption={t('上移', 'Up')}
                  onClick={() => shift(i, -1)}
                />
                <Tool
                  icon={ArrowDown}
                  disabled={stale || i === plan.batches.length - 1}
                  label={t('向下移动', 'Move down')}
                  caption={t('下移', 'Down')}
                  onClick={() => shift(i, 1)}
                />
              </div>
            </header>
            <div className="batch-content">
              <div>
                <div data-row-viewport className="batch-files">
                  <FileRows items={batch.paths}>
                    {(path, top) => (
                      <div
                        className="batch-file"
                        style={{ top }}
                        key={path}
                        draggable={!stale}
                        onDragStart={(e) => e.dataTransfer.setData('application/x-rustgit-path', path)}
                      >
                        <GripVertical size={14} className="text-muted-foreground" />
                        <FileIcon path={path} />
                        {batch.paths.length > 1 && (
                          <Checkbox
                            disabled={stale}
                            aria-label={t('选择拆分 ', 'Select for split ') + path}
                            checked={picks.has(path)}
                            onCheckedChange={(v) =>
                              pick((prev) => {
                                const next = new Set(prev)
                                if (v) next.add(path)
                                else next.delete(path)
                                return next
                              })
                            }
                          />
                        )}
                        <button
                          className="min-w-0 flex-1 truncate text-left hover:text-primary"
                          dir="rtl"
                          title={path}
                          onClick={() => void diff(path)}
                        >
                          <bdi>{path}</bdi>
                        </button>
                        {indexOnly(changes.get(path)) && (
                          <span className="text-xs text-primary">{t('仅暂存', 'Index only')}</span>
                        )}
                        {stats([path])}
                        <Menu
                          trigger={
                            <Tool
                              icon={ChevronDown}
                              disabled={stale}
                              label={t('移动文件 ', 'Move file ') + path}
                              caption={t('移动', 'Move')}
                            />
                          }
                        >
                          {plan.batches.map((target, j) =>
                            j === i ? null : (
                              <Option
                                key={target.id}
                                onClick={() =>
                                  update({ plan: moveFile(plan, path, target.id, language) })
                                }
                              >
                                {t('移动到第 ' + (j + 1) + ' 批', 'Move to group ' + (j + 1))}
                              </Option>
                            ),
                          )}
                          <Option
                            icon={Plus}
                            disabled={batch.paths.length < 2 || plan.batches.length >= 100}
                            onClick={() => update({ plan: moveFile(plan, path, '', language) })}
                          >
                            {t('拆成新批次', 'Split into new group')}
                          </Option>
                        </Menu>
                      </div>
                    )}
                  </FileRows>
                </div>
                {batch.paths.some((p) => picks.has(p)) && (
                  <button
                    className="text-xs text-primary p-1 disabled:opacity-50"
                    disabled={
                      batch.paths.every((p) => picks.has(p)) || plan.batches.length >= 100 || stale
                    }
                    onClick={() => {
                      update({
                        plan: splitGroup(
                          plan,
                          batch.id,
                          batch.paths.filter((p) => picks.has(p)),
                          language,
                        ),
                      })
                      pick(new Set())
                    }}
                  >
                    {t('拆出选中文件', 'Split selected files')}
                  </button>
                )}
              </div>
              <textarea
                readOnly={stale}
                className="modal-input"
                data-filled={filled.includes(batch.id)}
                value={batch.message}
                onChange={(e) => change(i, { message: e.target.value, automatic: false })}
                placeholder={
                  batch.id === generatingId
                    ? t('正在生成提交消息…', 'Generating message…')
                    : t('填写此批次的提交消息', 'Write a message for this group')
                }
                aria-label={t('批次消息 ', 'Group message ') + (i + 1)}
              />
            </div>
          </section>
        ))}
      </div>
    </Modal>
  )
}
