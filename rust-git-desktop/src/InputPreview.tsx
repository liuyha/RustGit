import { useState } from 'react'
import type { previewInput } from './aiSettings'
import type { Repo } from './preview'
import { useText } from './localeContext'
import { countText, Select } from './ui'

type Props = {
  repo: Repo
  input: ReturnType<typeof previewInput>
}

export function InputPreview({ repo, input }: Props) {
  const t = useText()
  const files = countText(repo.checked.length, t)
  const [index, setIndex] = useState(0)
  const { mode, prompt, text, batchMessagePrompt, batchPreviews } = input
  const batch = batchPreviews[index] ?? batchPreviews[0]
  return (
    <div className="ai-preview-body">
      <div className="ai-context">
        <span title={repo.path}>
          {repo.name} · {repo.branch}
        </span>
        <span>{t(`已选 ${files}`, `${files} selected`)}</span>
      </div>
      <h3>
        {mode === 'batch' ? t('1. 分批规划', '1. Batch planning') : t('提交消息', 'Commit message')} ·{' '}
        {prompt.name}
      </h3>
      <pre
        className="ai-input-preview"
        tabIndex={0}
        aria-label={
          mode === 'batch'
            ? t('分批规划输入', 'Batch planning input')
            : t('提交消息输入', 'Commit message input')
        }
      >
        {text}
      </pre>
      {mode === 'batch' && (
        <>
          <div className="ai-step-heading">
            <h3>
              {t('2. 提交消息', '2. Commit message')} · {batchMessagePrompt.name}
            </h3>
            {batch && (
              <Select
                className="modal-input"
                aria-label={t('预览批次', 'Batch to preview')}
                value={index}
                onChange={(e) => setIndex(Number(e.target.value))}
              >
                {batchPreviews.map((entry, i) => (
                  <option key={i} value={i}>
                    {t(`第 ${i + 1} 批`, `Batch ${i + 1}`)} · {countText(entry.paths.length, t)}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {batch ? (
            <pre
              key={index}
              className="ai-input-preview"
              tabIndex={0}
              aria-label={t('本批提交消息输入', 'Commit message input for this batch')}
            >
              {batch.text}
            </pre>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t('请先勾选文件，再预览每批的输入。', 'Select files to preview the input for each batch.')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
