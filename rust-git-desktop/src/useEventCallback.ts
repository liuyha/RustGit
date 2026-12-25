import { useCallback, useLayoutEffect, useRef } from 'react'

// Stable identity for event handlers passed to memoized lists. Always call the
// latest committed handler, even when a menu outlives a draft or view update.
export function useEventCallback<Args extends unknown[], Result>(handler: (...args: Args) => Result) {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  }, [handler])
  return useCallback((...args: Args) => latest.current(...args), [])
}
