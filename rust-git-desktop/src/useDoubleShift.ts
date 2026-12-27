import { useEffect } from 'react'
import { doubleShift } from './search'
import { useEventCallback } from './useEventCallback'

export function useDoubleShift(enabled: boolean, action: () => void) {
  const run = useEventCallback(action)
  useEffect(() => {
    if (!enabled) return
    const detect = doubleShift()
    const reset = () => detect()
    const key = (event: KeyboardEvent) => {
      if (detect(event) && !document.querySelector('[role="menu"]')) run()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', key, true)
    window.addEventListener('blur', reset)
    window.addEventListener('pointerdown', reset, true)
    window.addEventListener('compositionstart', reset, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', key, true)
      window.removeEventListener('blur', reset)
      window.removeEventListener('pointerdown', reset, true)
      window.removeEventListener('compositionstart', reset, true)
    }
  }, [enabled, run])
}
