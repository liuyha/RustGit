import { Select } from './ui'
import { useText } from './localeContext'
import { localizedPrompt } from './aiPrompts'
import { native } from './api'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import fontLicense from '@fontsource-variable/jetbrains-mono/LICENSE?raw'
import interLicense from '@fontsource-variable/inter/LICENSE?raw'
import { Checkbox } from '@/components/ui/checkbox'
import { mac } from './platform'
import { Switch } from 'radix-ui'
import { Monitor, Moon, RotateCcw, Settings, Sun } from 'lucide-react'
import { SettingsNavigation, useSettingsNavigation } from './SettingsNavigation'
import { SettingsPreview } from './SettingsPreview'
import { AiSettingsPage } from './AiSettingsPage'
import { appliedProfiles, missingReferences, type PromptTarget } from './aiSettings'
import type { Repo } from './preview'
import { changedPages, undoPage, type SettingsPage } from './settingsTree'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { isValidBranchName, isValidDirectory } from './repositoryActions'
import { ProxyPanel } from './ProxyPanel'
import { proxyError } from './proxySettings'
import {
  defaultLayout,
  defaultPreferences,
  fonts,
  fontStack,
  settingsChanged,
  type SettingsValue,
  type Theme,
} from './settings'
import './settings.css'

type Props = {
  repo: Repo
  defaultDirectory: string
  agents: string[]
  initialPage?: SettingsPage
  value: SettingsValue
  width: number
  onApply: (value: SettingsValue, resetLayout: boolean, close: boolean) => Promise<boolean>
  onLanguage: (language: SettingsValue['uiLanguage'], close: boolean) => Promise<boolean>
  error?: string
  onPreviewTheme: (theme?: Theme) => void
  onClose: () => void
  onResetData: () => void
  syncing: boolean
}

const fontSizes = [12, 13, 14, 15, 16, 18, 20]
const numberOptions = {
  subjectLimit: [[50, 72, 80, 100, 120], ''],
  codeSize: [fontSizes, ' px'],
  terminalSize: [fontSizes, ' px'],
  fontSize: [[12, 13, 14, 15, 16], ' px'],
  lineHeight: [[1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2], ''],
} as const
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div>
        <div>{label}</div>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function ResetData({ onReset, disabled }: { onReset: () => void; disabled: boolean }) {
  const t = useText()
  const [confirm, setConfirm] = useState(false)
  return (
    <Dialog open={confirm} onOpenChange={setConfirm}>
      <Row
        label={t('工作空间记录', 'Workspace records')}
        hint={t(
          '清空本机仓库列表和草稿，保留磁盘文件。',
          'Clear local workspace records and drafts. Keep files on disk.',
        )}
      >
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => setConfirm(true)}>
          {t('重置工作空间记录…', 'Reset Workspace Records…')}
        </Button>
      </Row>
      <DialogContent className="sm:max-w-[420px]">
        <DialogTitle>{t('重置工作空间记录？', 'Reset workspace records?')}</DialogTitle>
        <DialogDescription>
          {t(
            '将清除全部工作空间记录、独立配置、草稿、操作记录与终端会话。保留磁盘文件、Git 历史和已应用的全局设置。',
            'This clears workspace records, overrides, drafts, operation logs and terminal sessions. Files on disk, Git history and global settings are preserved.',
          )}
        </DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('取消', 'Cancel')}</Button>
          </DialogClose>
          <Button variant="destructive" onClick={onReset}>
            {t('重置工作空间记录', 'Reset Workspace Records')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function SettingsDialog({
  repo,
  initialPage,
  defaultDirectory,
  agents,
  value,
  width,
  onApply,
  onLanguage,
  onPreviewTheme,
  onClose,
  onResetData,
  syncing,
  error,
}: Props) {
  const t = useText()
  // Untouched panel settings follow the current layout as the viewport changes.
  const [changes, setChanges] = useState<Partial<SettingsValue>>({})
  const [resetLayout, setResetLayout] = useState(false)
  const draft = { ...value, ...(resetLayout ? defaultLayout(width) : {}), ...changes }
  const fontLabel = mac ? t('代码与终端字体', 'Code and terminal font') : t('字体系列', 'Font family')
  if (width < 600 && draft.left && draft.right) draft.right = false
  const nav = useSettingsNavigation(initialPage)
  const [local, setLocal] = useState(!!value.aiProfiles.overrides[repo.id])
  const [promptMode, setPromptMode] = useState<PromptTarget | undefined>(
    initialPage === 'assistant' ? repo.commitMode : undefined,
  )
  const [invalid, setInvalid] = useState(false)
  const [applied, setApplied] = useState(false)
  useLayoutEffect(() => {
    onPreviewTheme(draft.theme)
    return () => onPreviewTheme(undefined)
  }, [draft.theme, onPreviewTheme])
  const sampleStyle = {
    fontFamily: fontStack(draft.fontFamily),
    fontSize: draft.fontSize,
    lineHeight: draft.lineHeight,
  }
  const changed = changedPages(value, draft, resetLayout)
  const dirty = changed.size > 0
  const needsRepair = missingReferences(value) && missingReferences(draft)
  const badDirectory = !isValidDirectory(draft.directory)
  const badBranch = !isValidBranchName(draft.initialBranch.trim())
  function edit(patch: Partial<SettingsValue>) {
    setApplied(false)
    setChanges((previous) => ({ ...previous, ...patch }))
  }
  async function apply(close: boolean) {
    if (syncing) return
    if (!dirty) {
      if (close) onClose()
      return
    }
    if (!resetLayout && !settingsChanged(value, { ...draft, uiLanguage: value.uiLanguage })) {
      if (!(await onLanguage(draft.uiLanguage, close))) return
    } else {
      if (badDirectory || badBranch || proxyError(draft.proxy)) {
        setInvalid(true)
        nav.goTo(badDirectory || badBranch ? 'repository' : 'proxy')
        return
      }
      if (needsRepair) {
        nav.goTo('assistant')
        return
      }
      const next = {
        ...draft,
        aiProfiles: appliedProfiles(draft),
        directory: draft.directory.trim(),
        initialBranch: draft.initialBranch.trim(),
      }
      if (!(await onApply(next, resetLayout, close))) return
    }
    setChanges({})
    setResetLayout(false)
    setApplied(true)
  }
  function restore(all: boolean) {
    const { left, right, details, compact, ...preferences } = changes
    setChanges(all ? { ...defaultPreferences, directory: defaultDirectory } : preferences)
    setApplied(false)
    setResetLayout(true)
    if (all) setInvalid(false)
  }
  function toggle(
    key:
      | 'left'
      | 'right'
      | 'details'
      | 'showIconLabels'
      | 'showLabels'
      | 'showHash'
      | 'autoMergeEdits'
      | 'lineNumbers',
    label: string,
    hint?: string,
  ) {
    const change = (checked: boolean) => {
      const patch = { [key]: checked }
      if (width < 600 && checked && (key === 'left' || key === 'right')) {
        patch[key === 'left' ? 'right' : 'left'] = false
      }
      edit(patch)
    }
    if (mac)
      return (
        <label className="settings-check">
          <Checkbox
            checked={draft[key]}
            aria-label={label}
            onCheckedChange={(checked) => change(checked === true)}
          />
          <span>
            {label}
            {hint && <small>{hint}</small>}
          </span>
        </label>
      )
    return (
      <Row label={label} hint={hint}>
        <Switch.Root
          className="settings-switch"
          aria-label={label}
          checked={draft[key]}
          onCheckedChange={change}
        >
          <Switch.Thumb />
        </Switch.Root>
      </Row>
    )
  }
  function choice(
    key: 'compact' | 'defaultSplit',
    label: string,
    options: [string, string],
    hint?: string,
  ) {
    return (
      <Row label={label} hint={hint}>
        <div className="settings-choice" role="group" aria-label={label}>
          {options.map((text, i) => (
            <button key={text} aria-pressed={draft[key] === !!i} onClick={() => edit({ [key]: !!i })}>
              {text}
            </button>
          ))}
        </div>
      </Row>
    )
  }
  function numberChoice(key: keyof typeof numberOptions, label: string, hint?: string) {
    const [values, unit] = numberOptions[key]
    return (
      <Row label={label} hint={hint}>
        <Select
          aria-label={label}
          value={draft[key]}
          onChange={(e) => edit({ [key]: Number(e.target.value) })}
        >
          {(key === 'codeSize' || key === 'terminalSize') && (
            <option value={0}>
              {t(`跟随全局（${draft.fontSize} px）`, `Global (${draft.fontSize} px)`)}
            </option>
          )}
          {values.map((n) => (
            <option key={n} value={n}>
              {n}
              {key === 'subjectLimit' ? t(' 字符', ' characters') : unit}
            </option>
          ))}
        </Select>
      </Row>
    )
  }

  function undo(page: SettingsPage) {
    setChanges((current) => undoPage(current, page))
    if (page === 'appearance') setResetLayout(false)
    setApplied(false)
  }

  function aiPage(page: 'assistant' | 'clients' | 'prompts') {
    return (
      <>
        {page === 'assistant' && needsRepair && (
          <div className="notice warn mb-3" role="alert">
            <p>
              {t(
                '部分配置引用的客户端或提示词已丢失。可以重新选择，或将全部失效引用改为库中首项。应用前不会发送数据。',
                'Some clients or prompts are missing. Choose replacements or replace all missing references with the first available entries. This does not send any data.',
              )}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => edit({ aiProfiles: appliedProfiles(draft) })}
            >
              {t('修复缺失引用', 'Repair missing references')} · {draft.aiClients[0]?.name} /{' '}
              {draft.aiPrompts[0] && localizedPrompt(draft.aiPrompts[0], t.locale).name}
            </Button>
          </div>
        )}
        <AiSettingsPage
          agents={agents}
          page={page}
          repo={repo}
          value={draft}
          edit={edit}
          navigate={nav.goTo}
          local={local}
          setLocal={setLocal}
          promptMode={promptMode}
          setPromptMode={setPromptMode}
        />
      </>
    )
  }

  const themes = [
    ['light', t('浅色', 'Light'), Sun],
    ['dark', t('深色', 'Dark'), Moon],
    ['system', t('跟随系统', 'System'), Monitor],
  ] as const

  const pages: Record<SettingsPage, ReactNode> = {
    assistant: aiPage('assistant'),
    clients: aiPage('clients'),
    prompts: aiPage('prompts'),
    appearance: (
      <>
        <Row
          label={t('界面语言', 'Interface language')}
          hint={t(
            '下次打开沿用此选项。只有选择「跟随系统」才会自动切换。',
            'Your choice is remembered. Only Follow system switches languages automatically.',
          )}
        >
          <Select
            aria-label={t('界面语言', 'Interface language')}
            value={draft.uiLanguage}
            onChange={(event) => edit({ uiLanguage: event.target.value as SettingsValue['uiLanguage'] })}
          >
            <option value="system">{t('跟随系统', 'Follow system')}</option>
            <option value="zh" lang="zh-CN">
              简体中文
            </option>
            <option value="en" lang="en">
              English
            </option>
          </Select>
        </Row>
        <Row label={t('主题', 'Theme')}>
          <div className="settings-choice theme-choice" role="group" aria-label={t('主题', 'Theme')}>
            {themes.map(([id, label, Icon]) => (
              <button
                key={id}
                title={label}
                aria-pressed={draft.theme === id}
                onClick={() => edit({ theme: id })}
              >
                <Icon size={14} />
                <span className="icon-label">{label}</span>
              </button>
            ))}
          </div>
        </Row>
        {choice(
          'compact',
          t('界面密度', 'Density'),
          [t('标准', 'Default'), t('紧凑', 'Compact')],
          t('调整工具栏高度和列表行距。', 'Adjust toolbar height and list spacing.'),
        )}
        {toggle(
          'showIconLabels',
          t('显示图标按钮名称', 'Show icon button labels'),
          t('关闭后，将鼠标移到图标上仍可查看名称。', 'When off, hover over an icon to see its name.'),
        )}
        <h3>{t('工作区面板', 'Workspace panels')}</h3>
        {toggle(
          'left',
          t('分支与项目侧栏', 'Branches and project sidebar'),
          t(
            '浏览分支和项目文件。点击顶部仓库名切换仓库。',
            'Browse branches and files. Click the repository name at the top to switch.',
          ),
        )}
        {toggle(
          'right',
          t('右侧面板', 'Right panel'),
          t('显示提交、仓库信息或通知面板。', 'Show the Commit, Repository info or Notifications panel.'),
        )}
        {toggle(
          'details',
          t('提交详情', 'Commit details'),
          t('在日志下方显示，开启后会收起终端。', 'Show details below the log and hide the terminal.'),
        )}
        <button
          title={t('恢复默认布局', 'Restore default layout')}
          className="restore-layout"
          onClick={() => restore(false)}
        >
          <RotateCcw size={14} />
          <span className="icon-label">{t('恢复默认布局', 'Restore default layout')}</span>
        </button>
      </>
    ),
    font: (
      <>
        <Row label={fontLabel}>
          <Select
            aria-label={fontLabel}
            value={draft.fontFamily}
            onChange={(event) => edit({ fontFamily: event.target.value as SettingsValue['fontFamily'] })}
          >
            {Object.keys(fonts).map((name) => (
              <option key={name} value={name}>
                {name === '系统等宽字体'
                  ? t(name, 'System monospace')
                  : name === '系统界面字体'
                    ? t(name, 'System UI')
                    : name}
              </option>
            ))}
          </Select>
        </Row>
        {numberChoice(
          'fontSize',
          t('全局字号', 'Global font size'),
          t('代码和终端可单独设置字号。', 'Code and terminal font sizes can be set separately.'),
        )}
        {numberChoice(
          'lineHeight',
          t('行高', 'Line height'),
          t('按字号的倍数计算。', 'A multiple of the font size.'),
        )}
        <h3>{t('字体预览', 'Font preview')}</h3>
        <div className="settings-sample font-preview" style={sampleStyle}>
          <div>
            <span>main</span> · {t('3 个文件有变更', '3 files changed')}
          </div>
          <div>{t('feat: 优化仓库切换体验', 'feat: improve repository switching')}</div>
          <div>0O 1Il 0123456789 → 0a8c42f</div>
        </div>
        <p>
          {mac
            ? t(
                '界面使用 Inter 和系统中文字体。代码与终端默认使用内置的 JetBrains Mono。',
                'The interface uses Inter and system fonts. Code and the terminal default to the bundled JetBrains Mono.',
              )
            : t(
                '已内置 JetBrains Mono。其他字体需本机支持，缺少的字符由系统字体补齐。',
                'JetBrains Mono is bundled. Other fonts must be available locally. Missing characters use system fonts.',
              )}
        </p>
        <details className="font-license">
          <summary>{t('JetBrains Mono 字体许可', 'JetBrains Mono license')}</summary>
          <pre>{fontLicense}</pre>
        </details>
        {mac && (
          <details className="font-license">
            <summary>{t('Inter 界面字体许可', 'Inter UI font license')}</summary>
            <pre>{interLicense}</pre>
          </details>
        )}
      </>
    ),
    proxy: <ProxyPanel value={draft.proxy} onChange={(proxy) => edit({ proxy })} invalid={invalid} />,
    records: <ResetData onReset={onResetData} disabled={syncing} />,
    repository: (
      <>
        <label className="settings-field">
          {t('默认仓库目录', 'Default repository directory')}
          <input
            className="modal-input"
            spellCheck={false}
            value={draft.directory}
            aria-invalid={invalid && badDirectory}
            onChange={(e) => edit({ directory: e.target.value })}
          />
        </label>
        {invalid && badDirectory ? (
          <p role="alert">
            {t(
              '请输入绝对路径，例如 D:\\Projects 或 /Users/me/Projects。',
              'Enter an absolute path such as D:\\Projects or /Users/me/Projects.',
            )}
          </p>
        ) : (
          <p>
            {t(
              '用于新建、克隆仓库，以及按名称打开仓库。',
              'Used when creating, cloning, or opening a repository by name.',
            )}
          </p>
        )}
        <label className="settings-field">
          {t('初始分支', 'Initial branch')}
          <input
            className="modal-input"
            spellCheck={false}
            value={draft.initialBranch}
            aria-invalid={invalid && badBranch}
            onChange={(e) => edit({ initialBranch: e.target.value })}
          />
        </label>
        {invalid && badBranch ? (
          <p role="alert">{t('请输入有效的 Git 分支名。', 'Enter a valid Git branch name.')}</p>
        ) : (
          <p>
            {t(
              '仅影响新建仓库，克隆时沿用源仓库的分支。',
              'Applies to new repositories. Clones use the branch from their source.',
            )}
          </p>
        )}
      </>
    ),
    log: (
      <>
        {toggle(
          'showLabels',
          t('显示分支和标签', 'Show branches and tags'),
          t('在提交记录旁标明对应的引用。', 'Display references next to commits.'),
        )}
        {toggle(
          'showHash',
          t('显示提交哈希', 'Show commit hashes'),
          t('在日志列表中显示哈希列。', 'Include a hash column in the log.'),
        )}
        <SettingsPreview page="log" draft={draft} />
      </>
    ),
    commit: (
      <>
        {numberChoice(
          'subjectLimit',
          t('提交消息首行长度', 'Commit subject length'),
          t('超过时用颜色提醒，仍可提交。', 'Highlight longer subjects without blocking commits.'),
        )}
        <SettingsPreview page="commit" draft={draft} />
      </>
    ),
    editor: (
      <>
        {numberChoice(
          'codeSize',
          t('代码字号', 'Code font size'),
          t('用于项目文件和差异视图。', 'Used in project files and diffs.'),
        )}
        {toggle(
          'lineNumbers',
          t('显示行号', 'Show line numbers'),
          t('在项目文件左侧显示行号。', 'Show line numbers to the left of project files.'),
        )}
        <SettingsPreview page="editor" draft={draft} />
      </>
    ),
    diff: (
      <>
        {choice('defaultSplit', t('默认差异视图', 'Default diff view'), [
          t('统一', 'Unified'),
          t('左右对照', 'Side by side'),
        ])}
        {toggle(
          'autoMergeEdits',
          t('自动应用不冲突的更改', 'Automatically apply non-conflicting changes'),
          t(
            '打开新的冲突文件时将这些更改填入中栏，保留已有的手动编辑。',
            'Fill the result when opening a new conflict. Saved edits are preserved.',
          ),
        )}
        <SettingsPreview page="diff" draft={draft} />
      </>
    ),
    terminal: (
      <>
        {numberChoice(
          'terminalSize',
          t('终端字号', 'Terminal font size'),
          t('应用于命令输入和输出。', 'Applies to command input and output.'),
        )}
        <h3>{t('预览', 'Preview')}</h3>
        <div
          className="settings-sample"
          style={{ ...sampleStyle, fontSize: draft.terminalSize || draft.fontSize }}
          aria-label={t('终端预览', 'Terminal preview')}
        >
          <span>~/project &gt;</span> git status -sb
        </div>
      </>
    ),
  }
  return (
    <DialogContent
      className="settings-dialog gap-0 overflow-hidden p-0 sm:max-w-[984px]"
      onEscapeKeyDown={nav.escape}
    >
      <DialogTitle className="flex items-center gap-2 border-b px-5 text-[15px]">
        <Settings size={17} className="text-muted-foreground" />
        {t('设置', 'Settings')}
      </DialogTitle>
      <DialogDescription className="sr-only">
        {t('更改 RustGit 设置', 'Edit RustGit settings')}
      </DialogDescription>
      <SettingsNavigation nav={nav} changed={changed} onUndo={undo} narrow={width <= 680}>
        {nav.page && pages[nav.page]}
      </SettingsNavigation>
      <div className="settings-footer">
        <Button size="sm" variant="ghost" onClick={() => restore(true)}>
          {t('恢复默认值', 'Restore defaults')}
        </Button>
        <span role="status" className="text-xs text-muted-foreground">
          {error ||
            (dirty
              ? t('更改尚未应用', 'Unapplied changes')
              : applied
                ? t('已应用', 'Applied')
                : native
                  ? t('设置保存在此电脑', 'Preferences are stored on this computer')
                  : t('预览仅保存界面语言', 'Preview saves only the interface language'))}
        </span>
        <div className="ml-auto flex gap-2">
          <DialogClose asChild>
            <Button size="sm" variant="outline">
              {t('取消', 'Cancel')}
            </Button>
          </DialogClose>
          <Button size="sm" variant="outline" disabled={!dirty || syncing} onClick={() => apply(false)}>
            {t('应用', 'Apply')}
          </Button>
          <Button size="sm" disabled={syncing} onClick={() => apply(true)}>
            {t('确定', 'OK')}
          </Button>
        </div>
      </div>
    </DialogContent>
  )
}
