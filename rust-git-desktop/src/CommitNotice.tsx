import { Info } from 'lucide-react'
import { toast } from 'sonner'
import { useText } from './localeContext'

function CommitNotice({
  heading,
  message,
  edit,
}: {
  heading: [string, string]
  message: string
  edit: () => void
}) {
  const t = useText()
  return (
    <div className="commit-notice">
      <Info aria-hidden size={16} />
      <div className="min-w-0">
        <strong>{t(...heading)}</strong>
        <p className="truncate" title={message}>
          {message}
        </p>
        <button onClick={edit}>{t('编辑提交消息…', 'Edit commit message…')}</button>
      </div>
    </div>
  )
}

export function showCommitNotice(heading: [string, string], message: string, edit: () => void) {
  toast.custom(
    (id) => (
      <CommitNotice
        heading={heading}
        message={message}
        edit={() => {
          toast.dismiss(id)
          edit()
        }}
      />
    ),
    { position: 'bottom-right', duration: 6500 },
  )
}
