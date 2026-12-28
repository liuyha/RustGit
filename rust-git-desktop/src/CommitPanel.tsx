import { useMemo, useRef, useState } from 'react'
import { ChangeTree } from './ChangeTree'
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
  Circle,
  CircleCheck,
  GitBranch,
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
import { Menu, Option, RepoIcon, SearchField, Tool } from './ui'
import { useText } from './localeContext'
import { explain } from './errors'
import {
  filename,
  indexOnly,
  planMatches,
  togglePaths,
  type Session,
  type Preparation,
  type RepositoryGroup,
} from './workspace'
import type { Workbench } from './useDesktop'
import type { Text } from './locale'

export const modeOptions = (t: Text) =>
  [
    ['normal', t('普通模式', 'Normal'), GitCommitHorizontal],
    ['aggregate', t('聚合模式', 'Aggregate'), Layers3],
    ['batch', t('智能分批模式', 'Smart batches'), ListChecks],
  ] as const

export function CommitPanel({
  workbench: a,
  s,
  update,
  open,
  source,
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
  open: (path: string, paths?: string[], pinned?: boolean) => void
  source: (path: string) => void
  refresh: () => void
  close: () => void
  review: (type: 'commit' | 'rollback', push?: boolean) => void
  batches: () => void
  locked: boolean
  readOnly: boolean
}) {
  const t = useText()
  const { changes, blocked } = s.snapshot
  const needsRepair = missingProfile(a.settings, s.workspace.id)
  const prep = s.saved.commit
  const { selection, lastMode, plan } = prep
  const multiple = a.groups.length > 1
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [allFolded, foldAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const sections = useMemo(
    () =>
      a.groups.map((repository) => {
        const name = repository.path || filename(repository.root)
        const items =
          term && !(multiple && name.toLowerCase().includes(term))
            ? repository.snapshot.changes.filter(
                (f) => f.path.toLowerCase().includes(term) || f.original?.toLowerCase().includes(term),
              )
            : repository.snapshot.changes
        return { repository, name, items, active: repository.root === s.workspace.root }
      }),
    [a.groups, multiple, s.workspace.root, term],
  )
  const current = sections.find((section) => section.active)!
  const visible = current.items
  const matches = sections.reduce((n, section) => n + section.items.length, 0)
  function activate(repository: RepositoryGroup, after?: (next: Session) => void) {
    a.selectGroup(repository, (next) => {
      if (!next.saved.view.showRight || next.saved.view.rightPanel !== 'commit')
        a.view({ showRight: true, rightPanel: 'commit' })
      after?.(next)
    })
  }
  const draft = a.amend ? (prep.amendDraft ?? '') : prep.draft
  const partial = Object.keys(prep.hunks).length > 0
  const chosen = useMemo(() => new Set(selection.map((f) => f.path)), [selection])
  const selected = useMemo(() => changes.filter((f) => chosen.has(f.path)), [changes, chosen])
  const toggle = useEventCallback((paths: string[], v: boolean) =>
    update({ selection: togglePaths(changes, selection, paths, v) }),
  )
  const mode = modeOptions(t).find((o) => o[0] === lastMode)!
  const ModeIcon = mode[2]
  const titleLength = Array.from(draft.split('\n', 1)[0]).length
  const batch = lastMode === 'batch'
  const generateLabel = batch
    ? t('生成提交计划', 'Suggest batches')
    : t('生成提交消息', 'Generate message')
  const generating = a.generation && !a.modal ? a.generation : undefined
  const autoPlanning = a.autoCommit?.mode === 'batch' && generating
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
  const folded = multiple
    ? sections.every(({ repository }) => collapsed.includes(repository.root))
    : allFolded
  const foldLabel = folded ? t('全部展开', 'Expand all') : t('全部折叠', 'Collapse all')
  const foldIcon = folded ? ChevronsUpDown : ChevronsDownUp
  const toggleFold = () => {
    if (multiple) setCollapsed(folded ? [] : a.groups.map((repo) => repo.root))
    else foldAll(!allFolded)
  }
  const toggleSearch = () => {
    setQuery('')
    setSearch(!search)
    if (search) searchButton.current?.focus({ preventScroll: true })
  }
  const filterChanges = (text: string) => {
    setQuery(text)
    if (text.trim()) {
      foldAll(false)
      setCollapsed([])
    }
    list.current?.scrollTo(0, 0)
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
            icon={foldIcon}
            disabled={!multiple && !changes.length}
            label={foldLabel}
            caption={folded ? t('展开', 'Expand') : t('折叠', 'Fold')}
            onClick={toggleFold}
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
          <Option icon={foldIcon} disabled={!multiple && !changes.length} onClick={toggleFold}>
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
            {t('匹配 ' + matches + ' 项', matches + ' matches')}
            {hiddenSelection > 0 &&
              t(
                ' · 另有 ' + hiddenSelection + ' 项已选',
                ' · ' + hiddenSelection + ' selected outside filter',
              )}
          </p>
        )}
        <div data-row-viewport className="commit-changes min-h-0 flex-1 overflow-auto px-2.5" ref={list}>
          {term && !matches ? (
            <div className="empty">{t('未找到匹配的变更', 'No matching changes')}</div>
          ) : !multiple && !changes.length ? (
            <div className="empty mt-4 flex flex-col items-center gap-3">
              <CheckCheck size={26} className="text-green-600" />
              {t('没有本地变更', 'No local changes')}
            </div>
          ) : (
            sections.map(({ repository, name, items, active }) => {
              if (term && !items.length) return null
              const { root, snapshot } = repository
              const expanded = !multiple || !collapsed.includes(root)
              const Arrow = expanded ? ChevronDown : ChevronRight
              const Choice = active ? CircleCheck : Circle
              return (
                <div
                  key={root}
                  role={multiple ? 'group' : undefined}
                  aria-label={multiple ? name : undefined}
                  className={multiple ? 'commit-repository' : undefined}
                >
                  {multiple && (
                    <div className="commit-repo-header" data-active={active}>
                      <button
                        className="repo-fold"
                        aria-expanded={expanded}
                        aria-label={t('展开或折叠 ', 'Expand or collapse ') + name}
                        onClick={() =>
                          setCollapsed(
                            expanded ? [...collapsed, root] : collapsed.filter((p) => p !== root),
                          )
                        }
                      >
                        <Arrow size={14} />
                      </button>
                      <button
                        className="repo-choice"
                        aria-pressed={active}
                        aria-label={t('选择仓库 ', 'Select repository ') + name}
                        disabled={a.busy}
                        title={
                          root +
                          '\n' +
                          t(
                            '一次只对一个仓库生成提交消息、提交和推送',
                            'Generate, commit and push for one repository at a time',
                          )
                        }
                        onClick={() => {
                          if (!expanded) setCollapsed(collapsed.filter((p) => p !== root))
                          if (!active) activate(repository)
                        }}
                      >
                        <Choice size={15} className={active ? 'text-primary' : 'text-muted-foreground'} />
                        <span className="truncate font-medium">{name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{items.length}</span>
                        <span className="repo-current-branch">
                          <GitBranch size={13} />
                          <span className="truncate">{snapshot.base.branch ?? 'HEAD'}</span>
                        </span>
                      </button>
                    </div>
                  )}
                  {expanded && !!items.length && (
                    <ChangeTree
                      key={String(allFolded) + !!term + active}
                      app={a}
                      s={s}
                      repository={repository}
                      activate={activate}
                      items={items}
                      allFolded={!multiple && allFolded}
                      chosen={chosen}
                      toggle={toggle}
                      open={open}
                      source={source}
                      locked={a.busy || repository.pending}
                      readOnly={readOnly}
                      filtered={!!term}
                    />
                  )}
                  {expanded && !items.length && (
                    <div className="commit-repo-empty text-xs text-muted-foreground">
                      {t('没有本地变更', 'No local changes')}
                    </div>
                  )}
                  {expanded &&
                    items.some(
                      (f) => f.reason && f.reason !== 'conflict' && f.reason !== 'submodule',
                    ) && (
                      <p className="mx-2 mt-2 text-xs leading-relaxed text-muted-foreground">
                        {t(
                          '不可勾选的文件请在 Git 中核对，悬停查看原因。',
                          'Hover over unavailable files for details. Review them in Git.',
                        )}
                      </p>
                    )}
                </div>
              )
            })
          )}
        </div>
      </div>
      <div key={s.workspace.id} className="commit-form shrink-0 border-t">
        {multiple && (
          <Menu
            align="start"
            trigger={
              <button
                className="commit-target"
                disabled={a.busy}
                aria-label={t('当前提交仓库 ', 'Commit repository ') + current.name}
                title={s.workspace.root}
              >
                <RepoIcon name={filename(s.workspace.root)} />
                <span className="truncate font-medium">{current.name}</span>
                <span className="repo-current-branch">
                  <GitBranch size={13} />
                  <span className="truncate">{s.snapshot.base.branch ?? 'HEAD'}</span>
                </span>
                <ChevronDown size={13} />
              </button>
            }
          >
            {sections.map(({ repository, name, active, items }) => (
              <Option
                key={repository.root}
                chosen={active}
                onClick={() =>
                  activate(repository, () => {
                    setCollapsed((roots) => roots.filter((root) => root !== repository.root))
                    if (!items.length) setQuery('')
                    requestAnimationFrame(() =>
                      list.current
                        ?.querySelector('.commit-repo-header[data-active="true"]')
                        ?.scrollIntoView({ block: 'nearest' }),
                    )
                  })
                }
              >
                {name} · {repository.snapshot.base.branch ?? 'HEAD'}
              </Option>
            ))}
          </Menu>
        )}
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
              title={t(
                '修订会改写上次提交并生成新的提交号。',
                'Amending replaces the last commit and changes its ID.',
              )}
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
                  {autoPlanning
                    ? t('一键分批提交', 'One-Click Batch Commit')
                    : plan
                      ? t(
                          '保留了 ' + plan.batches.length + ' 个批次',
                          plan.batches.length + ' batches saved',
                        )
                      : t('按改动目的分组', 'Group related changes')}
                </strong>
                <p>
                  {autoPlanning
                    ? t(
                        '正在生成提交计划。全部提交消息生成后将自动提交到本地。',
                        'Planning batches. RustGit will commit locally once all messages are ready.',
                      )
                    : plan && !planMatches(prep)
                      ? t('内容已变化，请重新核对旧计划。', 'Files changed. Review the old plan.')
                      : t(
                          '调整分组和顺序后，可一键生成各批提交消息。',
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
              aria-label={t('提交消息', 'Commit message')}
              placeholder={t('填写提交消息…', 'Write a commit message…')}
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
                  {generating.cancelling
                    ? t('正在取消…', 'Stopping…')
                    : a.autoCommit
                      ? t('生成消息后自动提交', 'Preparing auto-commit…')
                      : t('正在生成…', 'Generating…')}
                </span>
                <button
                  className="generate cancel-generation"
                  disabled={generating.cancelling}
                  onClick={a.cancelGeneration}
                >
                  {t('取消生成', 'Stop generation')}
                </button>
              </>
            ) : a.autoCommit ? (
              <span role="status" className="generate gap-2">
                <RefreshCw className="animate-spin" size={15} />
                {a.autoCommit.mode !== 'batch' && a.autoCommit.push
                  ? t('正在提交并推送…', 'Committing and pushing…')
                  : t('正在提交到本地…', 'Committing locally…')}
              </span>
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
            {!batch && !generating && !a.autoCommit && (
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
                {a.amend ? t('修订', 'Amend') : t('提交', 'Commit')}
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
