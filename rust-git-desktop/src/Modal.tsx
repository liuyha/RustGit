import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useText } from './localeContext'
import { Button } from '@/components/ui/button'

export function Modal({
  title,
  description,
  children,
  close,
  onEscapeKeyDown,
  wide = false,
  className = '',
  locked = false,
  footer,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  close: () => void
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  wide?: boolean
  className?: string
  locked?: boolean
  footer?: ReactNode
}) {
  const draggable = className.includes('conflict-editor') || undefined
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked) close()
      }}
    >
      <DialogContent
        showCloseButton={!locked}
        onEscapeKeyDown={onEscapeKeyDown}
        className={'desktop-modal ' + (wide ? 'wide ' : '') + className}
        onOpenAutoFocus={(event) => {
          const modal = event.target as HTMLElement
          if (modal.classList.contains('integration-dialog')) {
            event.preventDefault()
            const focus = modal.querySelector<HTMLElement>('[data-pane=result] .cm-content') ?? modal
            focus.focus()
          }
        }}
      >
        <header data-tauri-drag-region={draggable}>
          <DialogTitle title={title} data-tauri-drag-region={draggable}>
            {title}
          </DialogTitle>
          <DialogDescription asChild>
            <div
              className={description ? 'mt-2 text-xs leading-relaxed text-muted-foreground' : 'sr-only'}
            >
              {description || title}
            </div>
          </DialogDescription>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </DialogContent>
    </Dialog>
  )
}

export function Confirm({
  title,
  description,
  action,
  close,
  submit,
  danger = false,
  children,
}: {
  title: string
  description?: ReactNode
  action: string
  close: () => void
  submit: () => void
  danger?: boolean
  children: ReactNode
}) {
  const t = useText()
  return (
    <Modal
      title={title}
      description={description}
      close={close}
      footer={
        <>
          <Button autoFocus variant="outline" onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button variant={danger ? 'destructive' : 'default'} onClick={submit}>
            {action}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
