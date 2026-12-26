import { useText } from './localeContext'
import { Folder, GitCommitHorizontal } from 'lucide-react'
import { FileIcon } from './FileIcon'
import { mac } from './platform'
import { fontStack, type SettingsValue } from './settings'
import './settings-preview.css'

type PreviewProps = {
  page: 'editor' | 'diff' | 'commit' | 'log'
  draft: SettingsValue
}

export function SettingsPreview({ page, draft }: PreviewProps) {
  const t = useText()
  const subject = t('fix: 修复列表分页', 'fix: correct list pagination')
  const code = page === 'editor' || page === 'diff'
  return (
    <>
      <h3>{t('预览', 'Preview')}</h3>
      <div
        className="settings-preview"
        style={{
          fontFamily: mac && !code ? 'var(--font-sans)' : fontStack(draft.fontFamily),
          fontSize: code && draft.codeSize ? draft.codeSize : draft.fontSize,
          lineHeight: draft.lineHeight,
        }}
      >
        {page === 'editor' && (
          <div className="flex">
            {draft.lineNumbers && (
              <div
                className="shrink-0 border-r bg-muted px-2 text-right text-muted-foreground"
                aria-hidden
              >
                1<br />2
              </div>
            )}
            <div className="whitespace-nowrap px-2">
              <span className="text-[#3155b8]">const</span> size ={' '}
              <span className="text-primary">12</span>
              <br />
              loadPage(size)
            </div>
          </div>
        )}
        {page === 'diff' && (
          <div className={draft.defaultSplit ? 'diff-pair' : ''}>
            <div className="diff-line" data-mark="-">
              <span className="diff-sign">-</span>
              <code>n = 8</code>
            </div>
            <div className="diff-line" data-mark="+">
              <span className="diff-sign">+</span>
              <code>n = 12</code>
            </div>
          </div>
        )}
        {page === 'commit' && (
          <>
            <div className="preview-row">
              {draft.showPaths && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Folder size={14} /> src/pages
                </span>
              )}
              <FileIcon path="list.ts" />
              <span className="text-primary">list.ts</span>
            </div>
            <div className="preview-row border-t">
              <span className="flex-1 truncate">{subject}</span>
              <span className="text-xs text-muted-foreground">
                {subject.length} / {draft.subjectLimit}
              </span>
            </div>
          </>
        )}
        {page === 'log' && (
          <>
            <div className="preview-row">
              <GitCommitHorizontal size={16} className="text-green-600" />
              <span className="flex-1 truncate">{subject}</span>
              {draft.showLabels && <span className="ref-mark current">main</span>}
              {draft.showHash && <span className="text-xs text-muted-foreground">c8a4f12e</span>}
            </div>
            <div className="preview-row">
              <GitCommitHorizontal size={16} className="text-green-600" />
              <span className="flex-1 truncate">{t('feat: 新增样本列表', 'feat: add sample list')}</span>
              {draft.showHash && <span className="text-xs text-muted-foreground">a721bd96</span>}
            </div>
          </>
        )}
      </div>
    </>
  )
}
