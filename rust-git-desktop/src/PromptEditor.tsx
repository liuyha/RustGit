import { useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { promptError, promptVariables, renderPrompt, type AiPrompt } from './aiPrompts'
import type { Repo } from './preview'
import { useText } from './localeContext'
import './prompt-editor.css'

type Props = {
  prompt?: AiPrompt
  prompts: AiPrompt[]
  repo: Repo
  language: string
  onSave: (prompt: AiPrompt) => void
  onClose: () => void
}

export function PromptEditor({ prompt, prompts, repo, language, onSave, onClose }: Props) {
  const t = useText()
  const [draft, setDraft] = useState<AiPrompt>(
    () => prompt ?? { id: crypto.randomUUID(), name: '', body: '' },
  )
  const [preview, setPreview] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  const error = promptError(draft, prompts, t.locale)

  function insert(token: string) {
    const field = editor.current!
    field.setRangeText(token, field.selectionStart, field.selectionEnd, 'end')
    setDraft({ ...draft, body: field.value })
    field.focus()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="prompt-editor max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-2 overflow-y-auto p-4 sm:max-w-[568px] sm:p-5">
        <DialogTitle className="flex items-center gap-2 text-[15px]">
          <FileText size={17} className="text-muted-foreground" />
          {!prompt
            ? t('新建提示词', 'New prompt')
            : prompts.some((item) => item.id === prompt.id)
              ? t('编辑提示词', 'Edit prompt')
              : t('复制提示词', 'Copy prompt')}
        </DialogTitle>
        <DialogDescription className="text-[13px]">
          {t(
            '为分批规划或生成提交说明编写指令。预览只替换变量，不会调用模型。',
            'Write instructions for planning batches or generating commit messages. Preview replaces variables without calling a model.',
          )}
        </DialogDescription>
        <form
          className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (error) {
              setAttempted(true)
              setPreview(false)
              return
            }
            onSave({ ...draft, name: draft.name.trim() })
          }}
        >
          <label className="grid gap-1.5">
            {t('提示词名称', 'Prompt name')}
            <input
              className="modal-input"
              placeholder={t('例如 团队提交规范', 'e.g. Team commit guidelines')}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center justify-between">
              <span>{t('提示词内容', 'Prompt')}</span>
              <div className="settings-choice" role="group" aria-label={t('显示模式', 'View mode')}>
                <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
                  {t('编辑', 'Edit')}
                </button>
                <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
                  {t('预览', 'Preview')}
                </button>
              </div>
            </div>
            <textarea
              ref={editor}
              className="modal-input prompt-body"
              hidden={preview}
              spellCheck={false}
              aria-label={t('提示词内容', 'Prompt')}
              placeholder={t(
                '描述提交说明的语言、格式和重点，可在下方插入变量。',
                'Describe the language, format and focus of the commit message. Insert variables below.',
              )}
              value={draft.body}
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            />
            {preview ? (
              <>
                <pre
                  className="modal-input prompt-body"
                  tabIndex={0}
                  aria-label={t('提示词预览', 'Prompt preview')}
                >
                  {draft.body.trim()
                    ? renderPrompt(draft, repo, language, t.locale)
                    : t('请先输入提示词内容', 'Enter a prompt to preview it.')}
                </pre>
                <div className="flex min-h-6 items-center text-xs text-muted-foreground">
                  {t(
                    '文件和统计只包含当前仓库中已勾选的变更。',
                    'Files and statistics include only selected changes in this repository.',
                  )}
                </div>
              </>
            ) : (
              <div className="prompt-variables">
                {t('插入变量', 'Insert variable')}
                {Object.entries(promptVariables(t.locale)).map(([key, label]) => (
                  <button key={key} type="button" title={label} onClick={() => insert(`{{${key}}}`)}>
                    {`{{${key}}}`}
                  </button>
                ))}
              </div>
            )}
          </div>
          {attempted && error && (
            <p className="break-all text-destructive" role="alert">
              {error}
            </p>
          )}
          <DialogFooter className="mt-1 flex-row justify-end">
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                {t('取消', 'Cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" className="min-w-18" size="sm">
              {t('保存', 'Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
