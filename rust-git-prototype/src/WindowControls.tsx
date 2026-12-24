import { useText } from './localeContext'
import { useEffect, useState } from 'react'
import { Copy, Maximize2, Minimize2, Minus, Square, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Platform } from './platform'
import './window-controls.css'

export type HiddenWindow = 'minimized' | 'closed'

export function WindowControls({
  platform,
  onHide,
}: {
  platform: Platform
  onHide: (state: HiddenWindow) => void
}) {
  const t = useText()
  const mac = platform === 'macos'
  const [mode, setMode] = useState<'normal' | 'fullscreen' | 'expanded'>(
    document.fullscreenElement ? 'fullscreen' : 'normal',
  )
  const zoomed = mode !== 'normal'
  useEffect(() => {
    const update = () => setMode(document.fullscreenElement ? 'fullscreen' : 'normal')
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  async function toggleZoom() {
    if (mode === 'expanded') {
      setMode('normal')
      return
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      if (document.fullscreenElement) {
        toast.error(t('请按 Esc 退出全屏', 'Press Esc to exit full screen'))
      } else {
        setMode('expanded')
        toast(
          t(
            '当前浏览器不支持全屏，已隐藏状态栏以放大工作区',
            'Full screen is unavailable. The status bar is hidden to enlarge the workspace.',
          ),
        )
      }
    }
  }
  function hide(state: HiddenWindow) {
    if (document.fullscreenElement) void toggleZoom()
    onHide(state)
  }
  const zoomLabel =
    mac && mode !== 'expanded'
      ? zoomed
        ? t('退出全屏', 'Exit full screen')
        : t('进入全屏', 'Enter full screen')
      : zoomed
        ? t('还原', 'Restore')
        : t('最大化', 'Maximize')
  const Zoom = mac ? (zoomed ? Minimize2 : Maximize2) : zoomed ? Copy : Square
  const close = (
    <button
      type="button"
      className="window-close"
      aria-label={t('关闭窗口', 'Close window')}
      title={t('关闭窗口', 'Close window')}
      onClick={() => hide('closed')}
    >
      <span>
        <X size={mac ? 10 : 17} />
      </span>
    </button>
  )
  return (
    <div
      className="window-controls"
      role="group"
      aria-label={t('窗口控制', 'Window controls')}
      data-mode={mode}
    >
      {mac && close}
      <button
        type="button"
        className="window-minimize"
        aria-label={t('最小化', 'Minimize')}
        title={t('最小化', 'Minimize')}
        onClick={() => hide('minimized')}
      >
        <span>
          <Minus size={mac ? 11 : 17} />
        </span>
      </button>
      <button
        type="button"
        className="window-zoom"
        aria-label={zoomLabel}
        title={zoomLabel}
        onClick={toggleZoom}
      >
        <span>
          <Zoom size={mac ? 9 : zoomed ? 15 : 13} />
        </span>
      </button>
      {!mac && close}
    </div>
  )
}

// Keep the workspace mounted so restoring a simulated window preserves editor and terminal state.
export function WindowPlaceholder({ state }: { state: HiddenWindow }) {
  const t = useText()
  const minimized = state === 'minimized'
  return (
    <Dialog.Portal>
      <Dialog.Content className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-muted">
        <Dialog.Title className="text-base font-semibold">
          {minimized ? t('窗口已最小化', 'Window minimized') : t('窗口已关闭', 'Window closed')}
        </Dialog.Title>
        <Dialog.Description className="text-muted-foreground">
          {t('原型已保留本次操作和草稿。', 'Your current session and drafts are preserved.')}
        </Dialog.Description>
        <Dialog.Close asChild>
          <Button>
            {minimized ? t('恢复窗口', 'Restore window') : t('重新打开 RustGit', 'Reopen RustGit')}
          </Button>
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  )
}
