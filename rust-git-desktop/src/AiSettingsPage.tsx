import { useState } from 'react'
import { ChevronRight, Eye, FileText, FolderGit2, Globe, Server, SquareTerminal } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { InputPreview } from './InputPreview'
import { AiLibrary } from './AiLibrary'
import { ClientDetails, PromptDetails } from './AiLibraryDetails'
import { clientInfo, promptInfo } from './libraryView'
import { ClientEditor } from './ClientEditor'
import { PromptEditor } from './PromptEditor'
import { modeLabels, type CommitMode } from './commitPlan'
import { useText } from './localeContext'
import { countText, Select } from './ui'
import { localizedPrompt, savedPrompts } from './aiPrompts'
import {
  appliedProfiles,
  inheritProfile,
  languageName,
  languages,
  previewInput,
  promptFields,
  promptLabels,
  resolveProfile,
  setProfile,
  type AiPreferences,
  type AiProfile,
  type PromptTarget,
} from './aiSettings'
import type { Repo } from './preview'
import './ai-settings.css'

type AiPage = 'assistant' | 'clients' | 'prompts'
const modes = Object.keys(modeLabels()) as CommitMode[]
const targets = Object.keys(promptFields) as PromptTarget[]
type Props = {
  page: AiPage
  agents: string[]
  value: AiPreferences
  edit: (patch: Partial<AiPreferences>) => void
  navigate: (page: AiPage) => void
  repo: Repo
  local: boolean
  setLocal: (local: boolean) => void
  promptMode?: PromptTarget
  setPromptMode: (mode?: PromptTarget) => void
}

export function AiSettingsPage({
  agents,
  page,
  value,
  edit,
  navigate,
  repo,
  local,
  setLocal,
  promptMode,
  setPromptMode,
}: Props) {
  const t = useText()
  const modeNames = modeLabels(t.locale)
  const promptNames = promptLabels(t.locale)
  const { aiProfiles, aiClients } = value
  const aiPrompts = value.aiPrompts.map((prompt) => localizedPrompt(prompt, t.locale))
  const path = local ? repo.id : undefined
  const [previewMode, setPreviewMode] = useState<CommitMode>()
  const [batchIndex, setBatchIndex] = useState(0)
  const { profile, mode, client } = resolveProfile(
    value,
    path,
    promptMode === 'batchMessage' ? 'batch' : promptMode,
    t.locale,
  )
  const target = promptMode ?? mode
  const independent = !!aiProfiles.overrides[repo.id]
  function change(patch: Partial<AiProfile>) {
    edit({ aiProfiles: setProfile(aiProfiles, path, patch) })
  }
  function changeScope(local: boolean) {
    setLocal(local)
    setPromptMode(undefined)
  }
  function picker(target?: PromptTarget) {
    const field = target ? promptFields[target] : 'clientId'
    const list = target ? aiPrompts : aiClients
    const name =
      target === 'batchMessage'
        ? t('提交消息提示词', 'Commit message prompt')
        : target
          ? promptNames[target] + t('提示词', ' prompt')
          : t('LLM 客户端', 'LLM client')
    return (
      <div className="ai-picker" key={field}>
        <label>
          {name}
          <Select
            className="modal-input"
            aria-label={name}
            value={profile[field]}
            onChange={(e) => {
              if (target) setPromptMode(target)
              change({ [field]: e.target.value })
            }}
          >
            {list.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </label>
        <button
          title={t('管理', 'Manage')}
          className="ai-link"
          onClick={() => {
            if (target) setPromptMode(target)
            navigate(target ? 'prompts' : 'clients')
          }}
          aria-label={t(`管理${name}`, `Manage ${name}`)}
        >
          <span className="icon-label">{t('管理', 'Manage')}</span> <ChevronRight size={13} />
        </button>
      </div>
    )
  }
  function option(key: 'rememberMode' | 'linkRelated' | 'checkDependencies', label: string) {
    return (
      <label className="ai-check">
        <Checkbox
          checked={profile[key]}
          onCheckedChange={(checked) => change({ [key]: checked === true })}
        />
        {label}
      </label>
    )
  }
  const modeOptions = modes.map((id) => (
    <option key={id} value={id}>
      {modeNames[id]}
    </option>
  ))
  if (page === 'assistant') {
    return (
      <div className="ai-assistant">
        <div className="ai-scope-row">
          <div
            className="settings-choice ai-scope"
            role="group"
            aria-label={t('配置范围', 'Settings scope')}
          >
            <button
              title={t('全局默认', 'Global defaults')}
              aria-pressed={!local}
              onClick={() => changeScope(false)}
            >
              <Globe size={14} />
              <span className="icon-label">{t('全局默认', 'Global defaults')}</span>
            </button>
            <button
              title={t('当前仓库', 'This repository')}
              disabled={!repo.id}
              aria-pressed={local}
              onClick={() => changeScope(true)}
            >
              <FolderGit2 size={14} />
              <span className="icon-label">{t('当前仓库', 'This repository')}</span>
            </button>
          </div>
          <div className="ai-scope-note">
            <p title={repo.path}>
              {local
                ? repo.name +
                  (independent
                    ? t(' · 独立配置', ' · Custom settings')
                    : t(' · 继承全局，修改后单独保存', ' · Uses global defaults until edited'))
                : t('适用于未单独配置的仓库', 'Applies to repositories without overrides')}
            </p>
            {local && independent && (
              <button
                className="ai-link"
                onClick={() => edit({ aiProfiles: inheritProfile(aiProfiles, repo.id) })}
              >
                {t('恢复继承', 'Use defaults')}
              </button>
            )}
          </div>
          <Button
            title={t('输入预览…', 'Preview input…')}
            variant="outline"
            size="sm"
            className="ai-open-preview"
            onClick={() => setPreviewMode(mode)}
          >
            <Eye size={14} /> <span className="icon-label">{t('输入预览…', 'Preview input…')}</span>
          </Button>
        </div>
        <h3>{t('通用', 'General')}</h3>
        <div className="ai-fields">
          {picker()}
          <div className="ai-picker">
            <label>
              {t('输出语言', 'Output language')}
              <Select
                className="modal-input"
                value={profile.language}
                onChange={(e) => change({ language: e.target.value as AiProfile['language'] })}
              >
                {languages.map((lang) => (
                  <option key={lang} value={lang}>
                    {languageName(lang, t.locale)}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className="ai-picker">
            <label>
              {t('默认提交模式', 'Default commit mode')}
              <Select
                className="modal-input"
                value={profile.defaultMode}
                onChange={(e) => {
                  change({ defaultMode: e.target.value as CommitMode })
                  setPromptMode(undefined)
                }}
              >
                {modeOptions}
              </Select>
            </label>
          </div>
          {option('rememberMode', t('记住上次提交模式', 'Remember the last commit mode'))}
          <p>
            {t(
              '点击生成即将所选差异发送给当前客户端，并回填可编辑的结果。本机客户端也可能使用云端服务。',
              'Generating sends selected diffs to the current client and fills in an editable result. Local clients may use cloud services.',
            )}
          </p>
        </div>
        <h3>{t('单次提交', 'Single commit')}</h3>
        <div className="ai-fields">
          {picker('normal')}
          {picker('aggregate')}
        </div>
        <h3>{t('智能分批', 'Smart batches')}</h3>
        <div className="ai-fields">
          {picker('batch')}
          {picker('batchMessage')}
          {option('linkRelated', t('关联测试与文档', 'Group related tests and documentation'))}
          {option(
            'checkDependencies',
            t('分批前检查依赖关系', 'Check dependencies before grouping files'),
          )}
          <p>
            {t(
              '先按整文件规划批次和顺序，再为已启用且缺少标题的批次一键生成提交消息。',
              'Plan and order whole files first, then generate messages for enabled groups with missing subjects.',
            )}
          </p>
        </div>
        <Dialog open={!!previewMode} onOpenChange={(open) => !open && setPreviewMode(undefined)}>
          <DialogContent className="ai-preview-dialog max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto sm:max-w-[580px]">
            <DialogTitle>{t('输入预览', 'Preview input')}</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {client.name} · {client.model} · {languageName(profile.language, t.locale)}
              {t(
                '。仅预览勾选的改动，不会发送给模型。',
                '. Only selected changes are shown. Nothing is sent to a model.',
              )}
            </DialogDescription>
            <div className="settings-choice" role="group" aria-label={t('输入预览模式', 'Preview mode')}>
              {modes.map((id) => (
                <button key={id} aria-pressed={previewMode === id} onClick={() => setPreviewMode(id)}>
                  {modeNames[id]}
                </button>
              ))}
            </div>
            {previewMode && (
              <InputPreview
                key={previewMode}
                repo={repo}
                input={previewInput(value, repo, path, previewMode, t.locale)}
              />
            )}
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  const current = page === 'clients' ? 'clientId' : promptFields[target]
  const profiles = appliedProfiles(value)
  const used = [profiles.global, ...Object.values(profiles.overrides)].flatMap((p) =>
    page === 'clients' ? [p.clientId] : targets.map((id) => p[promptFields[id]]),
  )
  const common = {
    selected: profile[current],
    used,
    scope: local ? t('当前仓库 · ', 'This repository · ') + repo.name : t('全局默认', 'Global defaults'),
    select: (id: string) => {
      change({ [current]: id })
      navigate('assistant')
    },
    back: () => navigate('assistant'),
  }
  if (page === 'clients') {
    return (
      <AiLibrary
        {...common}
        kind="client"
        items={aiClients}
        onChange={(aiClients) => edit({ aiClients })}
        describe={(client) => clientInfo(client, t.locale)}
        details={(client) => <ClientDetails client={client} agents={agents} />}
        icon={(item) => (item.provider === 'cli' ? SquareTerminal : Server)}
        editor={(client, onSave, onClose) => (
          <ClientEditor client={client} clients={aiClients} onSave={onSave} onClose={onClose} />
        )}
      />
    )
  }
  const batches =
    target === 'batchMessage' ? previewInput(value, repo, path, 'batch', t.locale).batchPreviews : []
  const index = batches[batchIndex] ? batchIndex : 0
  const previewRepo = batches.length ? { ...repo, checked: batches[index].paths } : repo
  return (
    <AiLibrary
      {...common}
      kind="prompt"
      target={
        <div className="ai-apply-mode">
          <label>
            {t('应用到', 'Apply to')}
            <Select
              className="modal-input"
              aria-label={t('提示词适用模式', 'Prompt target')}
              value={target}
              onChange={(e) => setPromptMode(e.target.value as PromptTarget)}
            >
              {targets.map((id) => (
                <option key={id} value={id}>
                  {promptNames[id]}
                </option>
              ))}
            </Select>
          </label>
          {batches.length > 0 && (
            <label>
              {t('预览', 'Preview')}
              <Select
                className="modal-input"
                aria-label={t('预览批次', 'Batch to preview')}
                value={index}
                onChange={(e) => setBatchIndex(Number(e.target.value))}
              >
                {batches.map((b, i) => (
                  <option key={i} value={i}>
                    {t(`第 ${i + 1} 批`, `Batch ${i + 1}`)} · {countText(b.paths.length, t)}
                  </option>
                ))}
              </Select>
            </label>
          )}
        </div>
      }
      items={aiPrompts}
      onChange={(next) => edit({ aiPrompts: savedPrompts(value.aiPrompts, next, t.locale) })}
      describe={(prompt) => promptInfo(prompt, t.locale)}
      details={(prompt) => (
        <PromptDetails prompt={prompt} repo={previewRepo} language={profile.language} />
      )}
      icon={() => FileText}
      editor={(prompt, onSave, onClose) => (
        <PromptEditor
          prompt={prompt}
          prompts={aiPrompts}
          repo={previewRepo}
          language={profile.language}
          onSave={onSave}
          onClose={onClose}
        />
      )}
    />
  )
}
