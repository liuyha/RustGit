import { memo, useMemo, useRef, useState } from 'react'
import { useRowWindow } from './useRowWindow'
import { useEventCallback } from './useEventCallback'
import { generationHint, missingProfile, resolveProfile } from './aiSettings'
import { selectedStats } from './preview'
import {
  CheckCheck,
  Undo2,
  Ellipsis,
  ChevronsDownUp,
  ChevronsUpDown,
  RotateCcw,
  PenLine,
  Settings2,
  ChevronDown,
  ChevronRight,
  Files,
  GitCommitHorizontal,
  Layers3,
  ListChecks,
  PanelRightClose,
  RefreshCw,
  Sparkles,
  Square,
  Search,
  SquarePen,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Menu, Option, SearchField, Tool } from './ui'
import { FileIcon } from './FileIcon'
import { useText } from './localeContext'
import { explain } from './errors'
import {
  filename,
  indexOnly,
  parent,
  planMatches,
  togglePaths,
  type Session,
  type Preparation,
  type Change,
} from './workspace'
import type { Workbench } from './useDesktop'
import type { Text } from './locale'

export const modeOptions = (t: Text) =>
  [
    ['normal', t('普通模式', 'Normal'), GitCommitHorizontal],
    ['aggregate', t('聚合模式', 'Aggregate'), Layers3],
    ['batch', t('智能分批模式', 'Smart batches'), ListChecks],
  ] as const

type ChangeActions = {
  toggle: (paths: string[], v: boolean) => void
  open: (path: string) => void
  showPath: boolean
  locked: boolean
}

const ChangeRow = memo(function ChangeRow({
  f,
  index,
  total,
  checked,
  current,
  hunks,
  showPath,
  locked,
  toggle,
  open,
  focus,
}: ChangeActions & {
  f: Change
  index: number
  total: number
  checked: boolean
  current: boolean
  hunks?: number
  focus: (path: string) => void
}) {
  const t = useText()
  const untracked = f.status === '??'
  const staged = indexOnly(f)
  const label = untracked ? '?' : staged ? f.status[0] : f.status.replaceAll('.', '')
  const hint = f.reason
    ? explain(t, f.reason)
    : staged
      ? t('只提交已暂存内容，保留未暂存改动', 'Commit the staged version and keep unstaged changes')
      : untracked
        ? t('未跟踪文件', 'Untracked')
        : f.status[0] !== '.'
          ? t('已暂存', 'Staged')
          : t('未暂存', 'Unstaged')
  return (
    <div
      role="listitem"
      aria-posinset={index + 1}
      aria-setsize={total}
      style={{ top: 'calc(var(--change-height) * ' + index + ')' }}
      onFocus={() => focus(f.path)}
      className="change-row"
      title={(f.original ? f.original + ' → ' : '') + f.path + '\n' + hint}
    >
      <Checkbox
        checked={checked}
        aria-label={t('勾选 ', 'Select ') + f.path}
        disabled={locked || !f.fingerprint}
        onCheckedChange={(v) => toggle([f.path], v === true)}
      />
      <button
        className="file-button"
        aria-current={current ? 'true' : undefined}
        onClick={() => open(f.path)}
        aria-label={
          (f.reason === 'conflict' ? t('解决冲突 ', 'Resolve conflict ') : t('查看差异 ', 'View diff ')) +
          f.path
        }
      >
        <FileIcon path={f.path} />
        <span className={'file-name ' + (untracked || label === 'D' ? 'untracked' : '')}>
          {filename(f.path)}
        </span>
        {staged && <span className="shrink-0 text-xs text-primary">{t('仅暂存', 'Index only')}</span>}
        {hunks !== undefined && (
          <span className="shrink-0 text-xs text-primary">
            {hunks}
            {t(' 块', ' hunks')}
          </span>
        )}
        {showPath && (
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {f.original ? '← ' + f.original : parent(f.path)}
          </span>
        )}
        <span className={'file-status ' + (untracked ? 'untracked' : '')} aria-label={hint}>
          {!untracked && f.status[0] !== '.' && <i className="staged-dot" />}
          {label}
        </span>
      </button>
    </div>
  )
})

const ChangeGroup = memo(function ChangeGroup({
  title,
  allFolded,
  activePath,
  partial,
  items,
  chosen,
  toggle,
  open,
  showPath,
  locked,
}: ChangeActions & {
  title: string
  allFolded: boolean
  activePath?: string
  partial: Record<string, number[]>
  items: Change[]
  chosen: Set<string>
}) {
  const t = useText()
  const [fold, setFold] = useState(allFolded)
  const [focused, setFocused] = useState('')
  const selected = useMemo(() => items.findIndex((f) => f.path === focused), [items, focused])
  const { viewport, indices } = useRowWindow(fold ? 0 : items.length, 'group', selected)
  const paths = useMemo(() => items.filter((f) => f.fingerprint).map((f) => f.path), [items])
  const count = useMemo(() => paths.filter((p) => chosen.has(p)).length, [paths, chosen])
  if (!items.length) return null
  const state = !count ? false : count === paths.length ? true : 'indeterminate'
  return (
    <section className="mb-3">
      <div className="group-check">
        <Checkbox
          aria-label={t('勾选', 'Select ') + title}
          disabled={locked || !paths.length}
          checked={state}
          onCheckedChange={(v) => toggle(paths, v === true)}
        />
        <button
          className="group-toggle flex flex-1 items-center gap-2 text-left font-medium"
          aria-expanded={!fold}
          aria-label={title}
          title={fold ? t('展开', 'Expand') : t('折叠', 'Collapse')}
          onClick={() => setFold(!fold)}
        >
          {fold ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          {title}
          <span className="text-xs text-muted-foreground">{items.length}</span>
        </button>
      </div>
      {!fold && (
        <div
          className="change-rows"
          role="list"
          aria-label={title}
          ref={viewport}
          style={{ height: 'calc(var(--change-height) * ' + items.length + ')' }}
        >
          {indices.map((index) => {
            const f = items[index]
            return (
              <ChangeRow
                key={f.path}
                f={f}
                index={index}
                total={items.length}
                checked={chosen.has(f.path)}
                current={activePath === f.path}
                hunks={Object.hasOwn(partial, f.path) ? partial[f.path].length : undefined}
                showPath={showPath}
                locked={locked}
                toggle={toggle}
                open={open}
                focus={setFocused}
              />
            )
          })}
        </div>
      )}
    </section>
  )
})

export function CommitPanel({
  workbench: a,
  s,
  update,
  open,
  refresh,
  close,
  review,
  batches,
  locked,
  readOnly,
}: {
  workbench: Workbench
  s: Session
  update: (part: Partial<Preparation>) => void
  open: (p: string) => void
  refresh: () => void
  close: () => void
  review: (type: 'commit' | 'rollback', push?: boolean) => void
  batches: () => void
  locked: boolean
  readOnly: boolean
}) {
  const t = useText()
  const showPath = s.catalog.settings.showPaths
  const setShowPath = (showPaths: boolean) => void a.apply({ ...a.settings, showPaths }, false, false)
  const { changes, blocked } = s.snapshot
  const needsRepair = missingProfile(a.settings, s.workspace.id)
  const prep = s.saved.commit
  const { selection, lastMode, plan } = prep
  const [allFolded, foldAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const visible = useMemo(
    () =>
      term
        ? changes.filter(
            (f) => f.path.toLowerCase().includes(term) || f.original?.toLowerCase().includes(term),
          )
        : changes,
    [changes, term],
  )
  const conflicts = useMemo(() => visible.filter((f) => f.reason === 'conflict'), [visible])
  const tracked = useMemo(
    () => visible.filter((f) => f.status !== '??' && f.reason !== 'conflict'),
    [visible],
  )
  const untracked = useMemo(() => visible.filter((f) => f.status === '??'), [visible])
  const draft = a.amend ? (prep.amendDraft ?? '') : prep.draft
  const partial = Object.keys(prep.hunks).length > 0
  const chosen = useMemo(() => new Set(selection.map((f) => f.path)), [selection])
  const selected = useMemo(() => changes.filter((f) => chosen.has(f.path)), [changes, chosen])
  const toggle = useEventCallback((paths: string[], v: boolean) =>
    update({ selection: togglePaths(changes, selection, paths, v) }),
  )
  const openChange = useEventCallback((path: string) =>
    conflicts.some((f) => f.path === path) ? a.show({ kind: 'conflicts', path }) : open(path),
  )
  const mode = modeOptions(t).find((o) => o[0] === lastMode)!
  const ModeIcon = mode[2]
  const titleLength = Array.from(draft.split('\n', 1)[0]).length
  const batch = lastMode === 'batch'
  const generateLabel = batch
    ? t('生成提交计划', 'Suggest batches')
    : t('生成提交说明', 'Generate message')
  const generating = a.generation && !a.modal ? a.generation : undefined
  const hint = generationHint(resolveProfile(a.settings, s.workspace.id).client, t.locale)
  const disabled = locked || !!blocked || readOnly || (!chosen.size && !a.amend)
  const totals = useMemo(
    () =>
      selected.reduce(
        (acc, c) => {
          const [added, removed] = selectedStats(s, c)
          return [acc[0] + added, acc[1] + removed]
        },
        [0, 0],
      ),
    [selected, prep.hunks, s.hunkStats],
  )
  const selectedVisible = useMemo(
    () => visible.filter((f) => chosen.has(f.path)).length,
    [visible, chosen],
  )
  const selectAll = () =>
    toggle(
      visible.map((f) => f.path),
      true,
    )
  const clearSelection = () =>
    term
      ? toggle(
          visible.map((f) => f.path),
          false,
        )
      : update({ selection: [] })
  const selectLabel = term ? t('全选匹配项', 'Select matches') : t('全选', 'Select all')
  const clearLabel = term ? t('取消勾选匹配项', 'Deselect matches') : t('取消全选', 'Clear selection')
  const canSelect = visible.some((f) => f.fingerprint && !chosen.has(f.path))
  const hiddenSelection = chosen.size - selectedVisible
  const rollbackHint =
    hiddenSelection > 0
      ? t(
          '清除筛选后可核对全部已选项再回滚',
          'Clear the filter to review all selected changes before rollback',
        )
      : undefined
  const rollbackDisabled =
    hiddenSelection > 0 ||
    readOnly ||
    locked ||
    !!blocked ||
    !chosen.size ||
    partial ||
    selected.some(indexOnly)
  const foldLabel = allFolded ? t('全部展开', 'Expand all') : t('全部折叠', 'Collapse all')
  const foldIcon = allFolded ? ChevronsUpDown : ChevronsDownUp
  const toggleSearch = () => {
    setQuery('')
    setSearch(!search)
    if (search) searchButton.current?.focus({ preventScroll: true })
  }
  const filterChanges = (text: string) => {
    setQuery(text)
    if (text.trim()) foldAll(false)
    if (list.current) list.current.scrollTop = 0
  }
  const selectionTools = {
    chosen,
    toggle,
    open: openChange,
    showPath,
    locked,
    allFolded,
    partial: prep.hunks,
    activePath: a.target?.oid ? undefined : a.target?.path,
  }
  return (
    <aside
      tabIndex={-1}
      aria-label={t('提交面板', 'Commit panel')}
      className="right-panel commit-panel flex min-h-0 min-w-0 flex-col border-l"
      data-generating={!!generating}
    >
      <div className="panel-title commit-header border-b">
        <h2 className="flex-1">{t('提交', 'Commit')}</h2>
        <div className="change-tools flex items-center">
          <Tool
            ref={searchButton}
            icon={Search}
            label={t('筛选变更', 'Filter changes')}
            caption={t('筛选', 'Filter')}
            aria-pressed={search}
            onClick={toggleSearch}
          />
          <Tool
            className="reload-changes"
            icon={RefreshCw}
            label={t('刷新变更', 'Refresh changes')}
            caption={t('刷新', 'Reload')}
            onClick={refresh}
            disabled={locked}
          />
          <Tool
            className="select-changes"
            icon={CheckCheck}
            label={selectLabel}
            caption={t('全选', 'All')}
            disabled={locked || !canSelect}
            onClick={selectAll}
          />
          <Tool
            className="clear-changes"
            icon={Square}
            label={clearLabel}
            caption={t('清空', 'None')}
            disabled={locked || !selectedVisible}
            onClick={clearSelection}
          />
          <div className="separator" />
          <Tool
            className="extra-action"
            icon={Files}
            aria-pressed={showPath}
            label={t('显示文件目录', 'Show directories')}
            caption={t('目录', 'Paths')}
            onClick={() => setShowPath(!showPath)}
          />
          <Tool
            className="extra-action"
            icon={foldIcon}
            disabled={!changes.length}
            label={foldLabel}
            caption={allFolded ? t('展开', 'Expand') : t('折叠', 'Fold')}
            onClick={() => foldAll(!allFolded)}
          />
          <Tool
            className="extra-action"
            icon={Undo2}
            label={t('回滚所选变更', 'Roll back selected changes')}
            caption={t('回滚', 'Undo')}
            title={rollbackHint}
            disabled={rollbackDisabled}
            onClick={() => review('rollback')}
          />
        </div>
        <Menu
          trigger={
            <Tool
              icon={Ellipsis}
              disabled={locked}
              label={t('提交选项', 'Commit options')}
              caption={t('更多', 'More')}
            />
          }
        >
          <Option icon={RefreshCw} disabled={locked} onClick={refresh}>
            {t('刷新变更', 'Refresh changes')}
          </Option>
          <Option icon={CheckCheck} disabled={!canSelect} onClick={selectAll}>
            {selectLabel}
          </Option>
          <Option icon={Square} disabled={!selectedVisible} onClick={clearSelection}>
            {clearLabel}
          </Option>
          <Option icon={foldIcon} disabled={!changes.length} onClick={() => foldAll(!allFolded)}>
            {foldLabel}
          </Option>
          <Option icon={Undo2} disabled={rollbackDisabled} onClick={() => review('rollback')}>
            {hiddenSelection > 0
              ? t('回滚前请清除筛选', 'Clear filter before rollback')
              : t('回滚所选变更…', 'Roll back selected changes…')}
          </Option>
          <Option
            icon={RotateCcw}
            chosen={a.amend}
            disabled={batch || !s.snapshot.base.oid}
            onClick={() => a.toggleAmend()}
          >
            {t('修改上次提交', 'Amend last commit')}
          </Option>
          {prep.amendDraft !== null && !a.amend && (
            <Option disabled={batch || !s.snapshot.base.oid} onClick={() => a.toggleAmend(true)}>
              {t('取回修订草稿', 'Recover amend draft')}
            </Option>
          )}
          <Option icon={PenLine} chosen={a.signoff} onClick={() => a.setSignoff(!a.signoff)}>
            {t('添加签署行', 'Add sign-off')}
          </Option>
          <Option icon={Files} chosen={showPath} onClick={() => setShowPath(!showPath)}>
            {t('显示文件目录', 'Show directories')}
          </Option>
          <Option icon={Sparkles} onClick={() => a.show({ kind: 'input' })}>
            {t('预览本次输入…', 'Preview current input…')}
          </Option>
          <Option icon={Settings2} onClick={() => a.show({ kind: 'settings', page: 'assistant' })}>
            {t('AI 设置…', 'AI settings…')}
          </Option>
        </Menu>
        <Tool
          icon={PanelRightClose}
          disabled={!!generating}
          label={t('隐藏提交面板', 'Hide commit panel')}
          caption={t('隐藏', 'Hide')}
          onClick={close}
        />
      </div>
      <div className="commit-file-list min-h-0 flex flex-1 flex-col">
        {search && (
          <SearchField
            value={query}
            setValue={filterChanges}
            onClose={toggleSearch}
            placeholder={t('筛选变更', 'Filter changes')}
          />
        )}
        {term && (
          <p className="change-results" role="status" title={rollbackHint}>
            {t('匹配 ' + visible.length + ' 项', visible.length + ' matches')}
            {hiddenSelection > 0 &&
              t(
                ' · 另有 ' + hiddenSelection + ' 项已选',
                ' · ' + hiddenSelection + ' selected outside filter',
              )}
          </p>
        )}
        <div data-row-viewport className="commit-changes min-h-0 flex-1 overflow-auto px-2.5" ref={list}>
          {term && !visible.length ? (
            <div className="empty">{t('未找到匹配的变更', 'No matching changes')}</div>
          ) : !changes.length ? (
            <div className="empty mt-4 flex flex-col items-center gap-3">
              <CheckCheck size={26} className="text-green-600" />
              {t('没有本地变更', 'No local changes')}
            </div>
          ) : (
            <>
              <ChangeGroup
                key={'conflicts' + String(allFolded) + !!term}
                {...selectionTools}
                title={t('合并冲突', 'Merge conflicts')}
                items={conflicts}
              />
              <ChangeGroup
                key={'tracked' + String(allFolded) + !!term}
                {...selectionTools}
                title={t('变更', 'Changes')}
                items={tracked}
              />
              <ChangeGroup
                key={String(allFolded) + !!term}
                {...selectionTools}
                title={t('未跟踪文件', 'Untracked files')}
                items={untracked}
              />
              {visible.some((f) => f.reason && f.reason !== 'conflict') && (
                <p className="mx-2 mt-2 text-xs leading-relaxed text-muted-foreground">
                  {t(
                    '不可勾选的文件请在 Git 中核对，悬停查看原因。',
                    'Hover over unavailable files for details. Review them in Git.',
                  )}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <div className="commit-form shrink-0 border-t">
        {needsRepair && (
          <button
            className="mb-2 text-left text-xs text-primary underline"
            onClick={() => a.show({ kind: 'settings', page: 'assistant' })}
          >
            {t(
              '客户端或提示词已丢失，请重新选择。可继续手写提交。',
              'Missing client or prompt. Review settings or write a message manually.',
            )}
          </button>
        )}
        {s.snapshot.merge || changes.some((f) => f.reason === 'conflict') ? (
          <button
            className="mb-2 font-medium text-primary"
            disabled={locked}
            onClick={() => a.show({ kind: 'conflicts' })}
          >
            {changes.some((f) => f.reason === 'conflict')
              ? t('解决冲突…', 'Resolve conflicts…')
              : t('继续或中止合并…', 'Continue or abort merge…')}
          </button>
        ) : (
          blocked && (
            <div className="mb-2 text-xs leading-relaxed text-amber-700">{explain(t, blocked)}</div>
          )
        )}
        <div className="commit-mode-row mb-2 flex items-center gap-2">
          <Menu
            align="start"
            trigger={
              <button className="mode-picker" title={mode[1]} disabled={locked}>
                <ModeIcon size={15} />
                <span className="icon-label">{mode[1]}</span>
                <ChevronDown size={13} />
              </button>
            }
          >
            {modeOptions(t).map(([key, label, Icon]) => (
              <Option
                key={key}
                icon={Icon}
                chosen={lastMode === key}
                disabled={key === 'batch' && (a.amend || partial)}
                onClick={() => update({ lastMode: key })}
              >
                {label}
              </Option>
            ))}
          </Menu>
          {a.signoff && (
            <PenLine size={13} className="text-primary" aria-label={t('添加签署行', 'Sign-off')} />
          )}
          {!batch && (
            <label
              className="inline-flex cursor-pointer items-center gap-1 text-xs"
              title={t('修改上次提交', 'Amend last commit')}
            >
              <Checkbox
                aria-label={t('修改上次提交', 'Amend last commit')}
                checked={a.amend}
                disabled={locked || !s.snapshot.base.oid}
                onCheckedChange={() => a.toggleAmend()}
              />
              {t('修订', 'Amend')}
            </label>
          )}
          <span className="ml-auto truncate text-xs text-muted-foreground">
            <span className="selected-word">{t('已选 ', 'Selected ')}</span>
            {chosen.size}/{changes.length}
          </span>
        </div>
        <div className="message-box">
          {batch ? (
            <div className="plan-summary">
              <ListChecks size={23} />
              <div>
                <strong>
                  {plan
                    ? t(
                        '保留了 ' + plan.batches.length + ' 个批次',
                        plan.batches.length + ' batches saved',
                      )
                    : t('按改动目的分组', 'Group related changes')}
                </strong>
                <p>
                  {plan && !planMatches(prep)
                    ? t('内容已变化，请重新核对旧计划。', 'Files changed. Review the old plan.')
                    : t(
                        '调整分组和顺序后，可一键生成各批提交说明。',
                        'Arrange the groups, then generate their messages together.',
                      )}
                </p>
              </div>
            </div>
          ) : (
            <textarea
              id="commit-message"
              data-filled={a.filled.includes('single')}
              value={draft}
              disabled={locked}
              spellCheck={false}
              aria-label={t('提交说明', 'Commit message')}
              placeholder={t('填写提交说明…', 'Write a commit message…')}
              onChange={(e) =>
                update(a.amend ? { amendDraft: e.target.value } : { draft: e.target.value })
              }
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !disabled) {
                  e.preventDefault()
                  if (!e.nativeEvent.isComposing) review('commit', e.shiftKey)
                }
              }}
            />
          )}
          <div className="generation-tools flex items-center gap-2 px-2 pb-1.5 text-xs text-muted-foreground">
            {generating ? (
              <>
                <span role="status" className="generate generate-action" data-generating="true">
                  <Sparkles size={15} />
                  {generating.cancelling ? t('正在取消…', 'Stopping…') : t('正在生成…', 'Generating…')}
                </span>
                <button
                  className="generate cancel-generation"
                  disabled={generating.cancelling}
                  onClick={a.cancelGeneration}
                >
                  {t('取消生成', 'Stop generation')}
                </button>
              </>
            ) : (
              <>
                <button
                  className="generate generate-action"
                  data-generating="false"
                  disabled={locked || needsRepair || !chosen.size}
                  onClick={() => a.generate()}
                  aria-label={generateLabel}
                  title={
                    generateLabel +
                    ' · ' +
                    (chosen.size ? hint : t('请先勾选变更', 'Select changes first'))
                  }
                >
                  <Sparkles size={15} />
                  <span className="icon-label">{generateLabel}</span>
                </button>
                <Menu
                  trigger={
                    <Tool
                      icon={ChevronDown}

                      disabled={locked}
                      label={t('生成选项', 'Generation options')}
                      caption={t('选项', 'Options')}
                    />
                  }
                >
                  <Option onClick={() => a.show({ kind: 'input' })}>
                    {t('预览本次输入…', 'Preview current input…')}
                  </Option>
                  <Option onClick={() => a.show({ kind: 'settings', page: 'assistant' })}>
                    {t('AI 设置…', 'AI settings…')}
                  </Option>
                </Menu>
              </>
            )}
            <span className="ml-auto" />
            {!batch && !generating && (
              <span className={titleLength > s.catalog.settings.subjectLimit ? 'text-amber-700' : ''}>
                {titleLength}/{s.catalog.settings.subjectLimit}
              </span>
            )}
          </div>
        </div>
        <div className="commit-actions mt-3 flex items-center gap-2">
          {batch ? (
            <Button
              title={plan ? t('查看计划', 'View plan') : t('手动分组', 'Group files')}
              id="edit-plan"
              variant="default"
              disabled={locked || (!plan && !chosen.size)}
              onClick={batches}
            >
              <SquarePen />
              <span className="icon-label">
                {plan ? t('查看计划', 'View plan') : t('手动分组', 'Group files')}
              </span>
            </Button>
          ) : (
            <>
              <Button disabled={disabled} onClick={() => review('commit')}>
                {a.amend ? t('修订…', 'Amend…') : t('提交…', 'Commit…')}
              </Button>
              <Button
                variant="outline"
                title={s.snapshot.remotes.length ? undefined : t('尚未配置远端', 'No remote configured')}
                disabled={disabled || !s.snapshot.remotes.length}
                onClick={() => review('commit', true)}
              >
                {t('提交并推送…', 'Commit & Push…')}
              </Button>
            </>
          )}
          <div
            className="ml-auto flex items-center gap-1 text-xs"
            title={partial ? t('仅统计已选代码块', 'Only selected hunks counted') : undefined}
          >
            {partial && <span className="text-primary">◐</span>}
            <span className="text-green-600">+{totals[0]}</span>
            <span className="text-red-600">−{totals[1]}</span>
          </div>
        </div>
      </div>
    </aside>
  )
}
