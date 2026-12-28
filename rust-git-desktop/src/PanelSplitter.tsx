import { useRef } from 'react'
import { useText } from './localeContext'
import type { View } from './workspace'

type SplitterProps = {
  side: 'left' | View['rightPanel'] | 'bottom'
  size: number
  limit: number
  resize: (width: number) => void
}

export function PanelSplitter({ side, size, limit, resize }: SplitterProps) {
  const t = useText()
  const left = side === 'left'
  const horizontal = side === 'bottom'
  const min = horizontal ? 120 : left ? 160 : 240
  const coordinate = horizontal ? 'clientY' : 'clientX'
  const direction = left ? 1 : -1
  const drag = useRef<{ id: number; start: number; initial: number } | null>(null)
  const set = (value: number) => resize(Math.max(min, Math.min(limit, Math.round(value))))
  const reset = () => resize(horizontal ? 220 : left ? 248 : 346)
  return (
    <div
      className={horizontal ? 'terminal-handle' : 'splitter'}
      role="separator"
      tabIndex={0}
      aria-label={
        horizontal
          ? t('调节终端高度', 'Resize terminal')
          : left
            ? t('调整分支与项目侧栏宽度', 'Resize branches and project sidebar')
            : side === 'repository'
              ? t('调整仓库信息面板宽度', 'Resize repository info panel')
              : side === 'notifications'
                ? t('调整通知面板宽度', 'Resize notifications panel')
                : t('调整提交面板宽度', 'Resize commit panel')
      }
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      aria-valuemax={limit}
      aria-valuenow={size}
      title={
        horizontal
          ? t(
              '拖动或按上下键调整高度，双击或按回车复位',
              'Drag or use Up/Down to resize. Double-click or press Enter to reset.',
            )
          : t(
              '拖动或按左右键调整宽度，双击或按回车复位',
              'Drag or use Left/Right to resize. Double-click or press Enter to reset.',
            )
      }
      onKeyDown={(event) => {
        const step = event.shiftKey ? 48 : 16
        switch (event.key) {
          case horizontal ? 'ArrowUp' : 'ArrowLeft':
            set(size - direction * step)
            break
          case horizontal ? 'ArrowDown' : 'ArrowRight':
            set(size + direction * step)
            break
          case 'Home':
            set(min)
            break
          case 'End':
            set(limit)
            break
          case 'Enter':
            reset()
            break
          default:
            return
        }
        event.preventDefault()
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, start: event[coordinate], initial: size }
      }}
      onPointerMove={(event) => {
        const active = drag.current
        if (active?.id === event.pointerId)
          set(active.initial + direction * (event[coordinate] - active.start))
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={reset}
    />
  )
}
