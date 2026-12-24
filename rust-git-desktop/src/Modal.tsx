import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useText } from './localeContext'
import { Button } from '@/components/ui/button'

export function Modal({
  title,
  description,
  children,
  close,
  wide = false,
  locked = false,
  footer,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  close: () => void
  wide?: boolean
  locked?: boolean
  footer?: ReactNode
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked) close()
      }}
    >
      <DialogContent showCloseButton={!locked} className={'desktop-modal ' + (wide ? 'wide' : '')}>
        <header>
          <DialogTitle>{title}</DialogTitle>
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
