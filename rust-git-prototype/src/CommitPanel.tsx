import { useMemo, useRef, useState } from 'react'
import {
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Ellipsis,
  GitCommitHorizontal,
  ListChecks,
  ListTree,
  PanelRightClose,
  Search,
  Square,
  RefreshCw,
  Settings,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import { useText } from './localeContext'
import { FileIcon } from './FileIcon'
import { directory, filename, headOf, type Change, type Repo } from './model'
import { countText, Menu, Option, SearchField, Tool } from './ui'
import {
  languageName,
  previewInput,
  resolveProfile,
  suggestMessage,
  type AiPreferences,
} from './aiSettings'
import { BatchDialog } from './BatchDialog'
import { InputPreview } from './InputPreview'
import {
  aggregateMessage,
  batchMessage,
  generatePlan,
  isCurrent,
  modeLabels,
  planError,
  planWarnings,
  type CommitMode,
} from './commitPlan'

type CommitProps = {
  repo: Repo
  ai: AiPreferences
  onAiSettings: () => void
  showPaths: boolean
  onShowPaths: (visible: boolean) => void
  subjectLimit: number
  codeSize: number
  defaultSplit: boolean
  update: (patch: Partial<Repo>) => void
  onCommit: (push: boolean, batch?: boolean) => void
  onOpen: (f: Change) => void
  onClose: () => void
  refresh: () => void
}
const signature = '\n\nSigned-off-by: liuyh <liuyh@example.com>'

function ModePicker({
  mode,
  amend,
  select,
}: {
  mode: CommitMode
  amend: boolean
  select: (id: CommitMode) => void
}) {
  const t = useText()
  const labels = modeLabels(t.locale)
  const modes = [
    {
      id: 'normal',
      icon: GitCommitHorizontal,
      detail: t('生成一条简洁说明，提交一次', 'One commit with a short message'),
    },
    {
      id: 'aggregate',
      icon: ListChecks,
      detail: t('生成标题和分条正文，提交一次', 'One commit with a title and a bulleted list'),
    },
    {
      id: 'batch',
      icon: ListTree,
      detail: t('按改动目的分组，审核后依次提交', 'Group files by intent and review each batch'),
    },
  ] as const
  const Icon = modes.find((item) => item.id === mode)!.icon
  return (
    <Menu
      align="start"
      trigger={
        <button
          className="mode-picker"
          aria-label={t('提交模式，', 'Commit mode, ') + labels[mode]}
          title={t('选择提交模式', 'Choose a commit mode')}
        >
          <Icon size={16} />
          {labels[mode]}
          <ChevronDown size={13} />
        </button>
      }
    >
      <span className="menu-heading">{t('提交模式', 'Commit mode')}</span>
      {modes.map((item) => (
        <Option
          key={item.id}
          icon={item.icon}
          disabled={amend && item.id === 'batch'}
          chosen={mode === item.id}
          onClick={() => select(item.id)}
        >
          {labels[item.id]}
          <span className="mt-1 block text-xs whitespace-normal text-muted-foreground">
            {amend && item.id === 'batch'
              ? t('请先取消勾选“修改上次提交”', 'Turn off Amend first')
              : item.detail}
          </span>
        </Option>
      ))}
    </Menu>
  )
}

export function CommitPanel({
  repo,
  ai,
  onAiSettings,
  showPaths,
  onShowPaths,
  subjectLimit,
  codeSize,
  defaultSplit,
  update,
  onCommit,
  onOpen,
  onClose,
  refresh,
}: CommitProps) {
  const t = useText()
  const groups = [t('变更', 'Changes'), t('未跟踪文件', 'Untracked files')]
  const { checked, changes, message, amend, plan } = repo
  const subjectLength = message.split('\n', 1)[0].length
  const [collapse, setCollapse] = useState<number[]>([])
  const [rollback, setRollback] = useState(false)
  const [review, setReview] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const requested = resolveProfile(ai, repo.path, repo.commitMode, t.locale)
  const { profile, client, prompt, batchMessagePrompt, mode } =
    amend && requested.mode === 'batch' ? resolveProfile(ai, repo.path, 'normal', t.locale) : requested
  const batch = mode === 'batch'
  const promptName = batch ? prompt.name + ' → ' + batchMessagePrompt.name : prompt.name
  const inputPreview = review ? previewInput(ai, repo, repo.path, mode, t.locale) : undefined
  const current = plan && isCurrent(repo, plan)
  const [warnEmpty, setWarnEmpty] = useState(false)
  const [signOff, setSignOff] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const searchButton = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const term = query.trim().toLowerCase()
  const visible = useMemo(
    () => (term ? changes.filter((f) => f.path.toLowerCase().includes(term)) : changes),
    [changes, term],
  )
  const chosen = useMemo(() => new Set(checked), [checked])
  const selected = useMemo(() => changes.filter((f) => chosen.has(f.path)), [changes, chosen])
  const matches = visible.filter((f) => chosen.has(f.path)).length
  const hiddenSelection = selected.length - matches
  const rollbackDisabled = !selected.length || hiddenSelection > 0
  const selectLabel = term ? t('全选匹配项', 'Select matches') : t('全选', 'Select all')
  const clearLabel = term ? t('取消勾选匹配项', 'Deselect matches') : t('取消全选', 'Deselect all')
  const folded = groups.every((_, i) => collapse.includes(i))
  const toggleSearch = () => {
    setSearch(!search)
    setQuery('')
    if (search) searchButton.current?.focus({ preventScroll: true })
  }
  const filesSelected = countText(selected.length, t)
  const signOffAdded = t(
    '已添加签署行，请复核后再次提交。',
    'Sign-off added. Review the message and commit again.',
  )
  const batchCount = plan?.batches.length ?? 0
  const checkedCount = plan?.batches.filter((b) => b.enabled).length ?? 0
  const preview =
    mode === 'aggregate' ? aggregateMessage(selected.map((f) => f.path)) : suggestMessage(selected)
  const replacing = batch ? !!plan : !!message.trim()
  const sum = (field: 'added' | 'removed') => selected.reduce((s, c) => s + c[field], 0)

  function check(files: Change[], enable: boolean) {
    const paths = files.map((f) => f.path)
    update({
      checked: enable ? [...new Set([...checked, ...paths])] : checked.filter((p) => !paths.includes(p)),
    })
  }
  function toggle(i: number) {
    setCollapse((c) => (c.includes(i) ? c.filter((k) => k !== i) : [...c, i]))
  }
  function toggleAmend(enabled: boolean) {
    if (batch) return
    const head = headOf(repo)
    update({
      amend: enabled,
      draft: enabled ? message : '',
      message: enabled ? [head.message, head.body].filter(Boolean).join('\n\n') : repo.draft,
    })
    setWarnEmpty(false)
    input.current?.focus()
  }
  function writeDraft() {
    setReview(false)
    if (batch) {
      update({ plan: generatePlan(repo, profile.linkRelated) })
      setPlanOpen(true)
      return
    }
    update({ message: preview })
    setWarnEmpty(false)
    requestAnimationFrame(() => input.current?.focus())
  }
  function generate() {
    if (!selected.length) {
      toast(t('请先勾选要提交的文件。', 'Select files to commit first.'))
      return
    }
    if (profile.review || replacing) setReview(true)
    else writeDraft()
  }
  function submitPlan(push: boolean) {
    if (!plan || planError(repo, plan, t.locale)) return
    if (signOff && plan.batches.some((b) => b.enabled && !b.message.includes('Signed-off-by:'))) {
      const batches = plan.batches.map((b) =>
        b.enabled && !b.message.includes('Signed-off-by:')
          ? { ...b, message: b.message.trim() + signature }
          : b,
      )
      update({ plan: { ...plan, batches } })
      setSignOff(false)
      toast(signOffAdded)
      return
    }
    setPlanOpen(false)
    onCommit(push, true)
  }
  function submit(push: boolean) {
    if (!selected.length && !amend) {
      toast.error(t('请勾选要提交的文件。', 'Select files to commit.'))
      return
    }
    if (!message.trim()) {
      setWarnEmpty(true)
      input.current?.focus()
      return
    }
    if (signOff && !message.includes('Signed-off-by:')) {
      update({ message: message.trim() + signature })
      setSignOff(false)
      toast(signOffAdded)
      return
    }
    onCommit(push)
    setWarnEmpty(false)
  }
  return (
    <aside
      tabIndex={-1}
      aria-label={t('提交面板', 'Commit panel')}
      className="commit-panel flex min-h-0 min-w-0 flex-col border-l"
    >
      <div className="panel-title commit-header border-b">
        <h2 className="flex-1">{t('提交', 'Commit')}</h2>
        <Tool
          ref={searchButton}
          icon={Search}
          label={t('筛选变更', 'Filter changes')}
          aria-pressed={search}
          onClick={toggleSearch}
        />
        <Tool icon={RefreshCw} label={t('刷新变更', 'Refresh changes')} onClick={refresh} />
        <Tool
          icon={CheckCheck}
          label={selectLabel}
          disabled={matches === visible.length}
          onClick={() => check(visible, true)}
        />
        <Tool
          className="clear-changes"
          icon={Square}
          label={clearLabel}
          disabled={!matches}
          onClick={() => check(visible, false)}
        />
        <Tool
          className="extra-action"
          icon={folded ? ChevronsUpDown : ChevronsDownUp}
          label={
            folded
              ? t('展开所有文件组', 'Expand all file groups')
              : t('折叠所有文件组', 'Collapse all file groups')
          }
          onClick={() => setCollapse(folded ? [] : [0, 1])}
        />
        <Tool
          className="extra-action"
          icon={Undo2}
          label={t('回滚所选变更', 'Roll back selected changes')}
          disabled={rollbackDisabled}
          onClick={() => setRollback(true)}
        />
        <Menu
          trigger={
            <button className="tool" aria-label={t('提交选项', 'Commit options')}>
              <Ellipsis size={17} />
            </button>
          }
        >
          <Option
            icon={CheckCheck}
            disabled={matches === visible.length}
            onClick={() => check(visible, true)}
          >
            {selectLabel}
          </Option>
          <Option icon={Square} disabled={!matches} onClick={() => check(visible, false)}>
            {clearLabel}
          </Option>
          <Option icon={ChevronsUpDown} onClick={() => setCollapse([])}>
            {t('展开所有文件组', 'Expand all file groups')}
          </Option>
          <Option icon={ChevronsDownUp} onClick={() => setCollapse([0, 1])}>
            {t('折叠所有文件组', 'Collapse all file groups')}
          </Option>
          <Option icon={Undo2} disabled={rollbackDisabled} onClick={() => setRollback(true)}>
            {hiddenSelection > 0
              ? t('回滚前请清除筛选', 'Clear filter before rollback')
              : t('回滚所选变更…', 'Roll back selected changes…')}
          </Option>
          <DropdownMenuSeparator />
          <Option chosen={showPaths} onClick={() => onShowPaths(!showPaths)}>
            {t('显示文件目录', 'Show directory paths')}
          </Option>
        </Menu>
        <Tool icon={PanelRightClose} label={t('隐藏提交面板', 'Hide commit panel')} onClick={onClose} />
      </div>
      <div className="commit-file-list min-h-0 flex flex-1 flex-col">
        {search && (
          <SearchField
            value={query}
            setValue={(text) => {
              setQuery(text)
              if (text.trim()) setCollapse([])
              if (list.current) list.current.scrollTop = 0
            }}
            onClose={toggleSearch}
            placeholder={t('筛选变更', 'Filter changes')}
          />
        )}
        {term && (
          <p role="status" className="mx-2.5 mb-1.5 text-xs text-muted-foreground">
            {t('匹配 ' + visible.length + ' 项', visible.length + ' matches')}
            {hiddenSelection > 0 &&
              t(
                ' · 另有 ' + hiddenSelection + ' 项已选',
                ' · ' + hiddenSelection + ' selected outside filter',
              )}
          </p>
        )}
        <div ref={list} className="commit-changes min-h-0 flex-1 overflow-auto px-2 pb-2">
          {groups.map((group, i) => {
            const files = visible.filter((c) => (i === 1 ? c.status === '?' : c.status !== '?'))
            if (!files.length) return null
            const n = files.filter((c) => chosen.has(c.path)).length
            const expanded = !collapse.includes(i)
            const Arrow = expanded ? ChevronDown : ChevronRight
            return (
              <section key={i} className="mb-1">
                <div className="group-check">
                  <button
                    aria-label={(expanded ? t('折叠', 'Collapse ') : t('展开', 'Expand ')) + group}
                    onClick={() => toggle(i)}
                  >
                    <Arrow size={14} />
                  </button>
                  <Checkbox
                    aria-label={t('选择', 'Select ') + group}
                    checked={n === files.length ? true : n ? 'indeterminate' : false}
                    onCheckedChange={(on) => check(files, !!on)}
                  />
                  <button
                    className="flex flex-1 flex-wrap items-center gap-x-2"
                    onClick={() => toggle(i)}
                    aria-expanded={expanded}
                  >
                    <span className="font-semibold">{group}</span>
                    <span className="text-xs text-muted-foreground">{countText(files.length, t)}</span>
                  </button>
                </div>
                {expanded &&
                  files.map((file) => {
                    const path = file.path
                    const showDiff = t(`查看 ${path} 的差异`, `Show diff for ${path}`)
                    return (
                      <div key={path} className="change-row">
                        <Checkbox
                          aria-label={t('选择 ', 'Select ') + path}
                          checked={chosen.has(path)}
                          onCheckedChange={(on) => check([file], !!on)}
                        />
                        <button
                          title={showDiff}
                          aria-label={showDiff}
                          className="file-button"
                          onClick={() => onOpen(file)}
                        >
                          <FileIcon path={path} />
                          <span className={'file-name ' + (i ? 'untracked' : '')}>{filename(path)}</span>
                          {showPaths && (
                            <span className="truncate text-xs text-muted-foreground">
                              {directory(path) || repo.name}
                            </span>
                          )}
                          <span className={'file-status ' + (i ? 'untracked' : '')}>{file.status}</span>
                        </button>
                      </div>
                    )
                  })}
              </section>
            )
          })}
          {term && !visible.length ? (
            <div className="empty">{t('未找到匹配的变更', 'No matching changes')}</div>
          ) : (
            !changes.length && (
              <div className="empty flex flex-col items-center gap-2 py-12">
                <CheckCheck size={25} className="text-green-600" />
                {t('没有本地变更', 'No local changes')}
              </div>
            )
          )}
        </div>
      </div>
      <div className="commit-form shrink-0 border-t">
        <div className="commit-mode-row mb-1.5 flex shrink-0 flex-wrap items-center justify-between gap-1">
          <ModePicker
            mode={mode}
            amend={amend}
            select={(commitMode) => {
              update({ commitMode })
              setWarnEmpty(false)
            }}
          />
          <label
            className="flex items-center gap-1.5 text-xs whitespace-nowrap"
            title={
              batch
                ? t('分批提交不支持修改上次提交', 'Smart batches cannot amend the last commit')
                : t('修改上次提交', 'Amend last commit')
            }
          >
            <Checkbox
              aria-label={t('修改上次提交', 'Amend')}
              disabled={batch}
              checked={amend}
              onCheckedChange={(on) => toggleAmend(!!on)}
            />
            <span className="amend-full">{t('修改上次提交', 'Amend')}</span>
            <span className="amend-short">{t('修订', 'Amend')}</span>
          </label>
        </div>
        <div className="commit-totals mb-2 flex shrink-0 items-center gap-2">
          <span className="mr-auto truncate text-xs text-muted-foreground">
            <span className="selected-word">{t('已选 ', '')}</span>
            {filesSelected}
            <span className="selected-word">{t('', ' selected')}</span>
          </span>
          <span className="text-xs text-[#238653]">+{sum('added')}</span>
          <span className="text-xs text-[#c33939]">−{sum('removed')}</span>
        </div>
        <div className={'message-box ' + (warnEmpty && !message.trim() ? 'error' : '')}>
          {batch ? (
            <div className="plan-summary">
              <ListTree size={20} />
              <div className="min-w-0">
                <strong>
                  {current
                    ? t(
                        `提交计划 · ${batchCount} 批`,
                        `Commit plan · ${batchCount} ${batchCount === 1 ? 'batch' : 'batches'}`,
                      )
                    : plan
                      ? t('原提交计划已过期', 'Commit plan out of date')
                      : t('按改动目的分批', 'Group files by intent')}
                </strong>
                <p>
                  {current
                    ? t(
                        `已勾选 ${checkedCount} 批，可继续编辑`,
                        `${checkedCount} selected. You can still edit the plan.`,
                      )
                    : plan
                      ? t(
                          '分支或勾选已变化，请重新分析。',
                          'The branch or selection changed. Analyze again.',
                        )
                      : t(
                          '按文件路径模拟分组，审核后再提交。',
                          'Review batches based on file paths before committing.',
                        )}
                </p>
              </div>
            </div>
          ) : (
            <textarea
              id="message"
              ref={input}
              aria-label={t('提交说明', 'Commit message')}
              spellCheck={false}
              value={message}
              placeholder={
                mode === 'aggregate'
                  ? t('提交标题\n\n- 分条说明改动', 'Commit title\n\n- List each change')
                  : t('提交说明', 'Commit message')
              }
              onChange={(e) => {
                setWarnEmpty(false)
                update({ message: e.target.value })
              }}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  submit(e.shiftKey)
                }
              }}
            />
          )}
          <div className="flex items-center px-1 pb-1">
            {!batch && (
              <Tool
                label={
                  mode === 'aggregate'
                    ? t('生成聚合提交说明', 'Generate aggregate commit message')
                    : t('生成提交说明', 'Generate commit message')
                }
                icon={Sparkles}
                onClick={generate}
                className="text-[#7960b9]"
              />
            )}
            <Menu
              align="start"
              trigger={
                <button
                  className="ai-trigger"
                  aria-label={t('AI 提交选项', 'AI commit options')}
                  title={client.name + ' · ' + promptName}
                >
                  <span className="truncate">{client.name}</span>
                  <ChevronDown size={12} />
                </button>
              }
            >
              <span className="menu-heading block max-w-72 wrap-anywhere">
                {client.name} · {promptName}
              </span>
              <Option icon={Sparkles} onClick={() => setReview(true)}>
                {t('预览本次输入…', 'Preview input…')}
              </Option>
              <Option icon={Settings} onClick={onAiSettings}>
                {t('AI 设置…', 'AI settings…')}
              </Option>
            </Menu>
            {batch ? (
              <span className="ml-auto pr-1 text-xs text-muted-foreground">
                {t('整文件分批', 'Whole files')}
              </span>
            ) : warnEmpty && !message.trim() ? (
              <span role="alert" className="ml-auto pr-1 text-xs text-destructive">
                {t('请输入提交说明', 'Enter a commit message')}
              </span>
            ) : (
              <span
                className={
                  'ml-auto pr-1 text-[11px] ' +
                  (subjectLength > subjectLimit ? 'text-amber-700' : 'text-muted-foreground')
                }
              >
                {subjectLength} / {subjectLimit}
              </span>
            )}
          </div>
        </div>
        <div className="commit-actions mt-2.5 flex items-center gap-2">
          {batch ? (
            <Button
              size="sm"
              id="message"
              className="flex-1"
              disabled={!selected.length}
              onClick={() => (current ? setPlanOpen(true) : generate())}
            >
              {current ? <ListChecks /> : <Sparkles />}
              {current
                ? t('查看提交计划', 'View commit plan')
                : plan
                  ? t('重新分析', 'Analyze again')
                  : t('生成提交计划', 'Generate commit plan')}
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                disabled={!selected.length && !amend}
                title="Ctrl+Enter"
                onClick={() => submit(false)}
              >
                {t('提交', 'Commit')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!selected.length && !amend}
                title="Ctrl+Shift+Enter"
                onClick={() => submit(true)}
              >
                {t('提交并推送…', 'Commit and Push…')}
              </Button>
            </>
          )}
          <Menu
            trigger={
              <button className="tool ml-auto" aria-label={t('提交设置', 'Commit settings')}>
                <Settings size={16} />
              </button>
            }
          >
            <Option chosen={signOff} onClick={() => setSignOff(!signOff)}>
              {t('添加签署行', 'Sign off commit')}
            </Option>
            <Option chosen={amend} disabled={batch} onClick={() => toggleAmend(!amend)}>
              {t('修改上次提交', 'Amend last commit')}
            </Option>
          </Menu>
        </div>
      </div>
      {batch && planOpen && plan && !review && (
        <BatchDialog
          repo={repo}
          plan={plan}
          planningPrompt={prompt}
          messagePrompt={batchMessagePrompt}
          language={profile.language}
          subjectLimit={subjectLimit}
          codeSize={codeSize}
          defaultSplit={defaultSplit}
          warnings={planWarnings(repo, plan, profile.checkDependencies, t.locale)}
          error={planError(repo, plan, t.locale)}
          onChange={(batches) => update({ plan: { ...plan, batches } })}
          onClose={() => setPlanOpen(false)}
          onRegenerate={() => setReview(true)}
          onSubmit={submitPlan}
        />
      )}
      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto sm:max-w-[560px]">
          <DialogTitle>{t('提交助手 · 输入预览', 'Commit assistant · Input preview')}</DialogTitle>
          <DialogDescription className="break-words">
            {client.name} · {client.model} · {languageName(profile.language, t.locale)}
          </DialogDescription>
          {inputPreview && <InputPreview repo={repo} input={inputPreview} />}
          <h3 className="font-semibold">
            {batch ? t('演示提交计划', 'Demo commit plan') : t('演示草稿', 'Demo draft')}
          </h3>
          <p className="break-words whitespace-pre-line">
            {(batch
              ? inputPreview?.batchPreviews.map((b, i) => i + 1 + '. ' + batchMessage(b.paths)).join('\n')
              : preview) || t('请先勾选要提交的文件。', 'Select files to commit first.')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              '按文件路径生成，不会调用模型或发送内容。',
              'This demo uses file paths only. No model is called and no data is sent.',
            )}
            {replacing &&
              (batch
                ? t('将替换已有计划及手动调整。', ' This will replace the plan and your edits.')
                : t('写入后会替换当前草稿。', ' This will replace your current draft.'))}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReview(false)}>
              {t('取消', 'Cancel')}
            </Button>
            <Button disabled={!selected.length} onClick={writeDraft}>
              {batch
                ? plan
                  ? t('替换计划', 'Replace plan')
                  : t('生成提交计划', 'Generate commit plan')
                : replacing
                  ? t('替换草稿', 'Replace draft')
                  : t('写入草稿', 'Use draft')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={rollback} onOpenChange={setRollback}>
        <DialogContent>
          <DialogTitle>{t('回滚变更', 'Roll back changes')}</DialogTitle>
          <DialogDescription>
            {t(
              `要放弃演示工作区中这 ${filesSelected} 的变更吗？`,
              `Discard changes to ${filesSelected} in the demo working tree?`,
            )}
          </DialogDescription>
          <div className="max-h-56 overflow-auto">
            {selected.map((f) => (
              <div className="truncate py-1" key={f.path}>
                {f.path}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRollback(false)}>
              {t('取消', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const prev = { changes, checked }
                update({ changes: changes.filter((f) => !chosen.has(f.path)), checked: [] })
                setRollback(false)
                toast(t('已回滚变更', 'Changes rolled back'), {
                  action: { label: t('撤销', 'Undo'), onClick: () => update(prev) },
                })
              }}
            >
              {t('回滚', 'Roll back')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  )
}
