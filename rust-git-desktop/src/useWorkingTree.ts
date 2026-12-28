import { useEffect, useRef } from 'react'
import { listen } from '@tauri-apps/api/event'
import { api, native } from './api'
import type { Session, Observation } from './workspace'

// Registration and teardown are ordered even if two workspace selections
// finish close together, or React remounts the hook in development.
let registration = Promise.resolve()
function watch(id?: string, paths?: string[]) {
  const result = registration.then(() => api.watch(id, paths))
  registration = result.catch(() => {})
  return result
}

type Options = {
  id?: string
  projectId?: string
  paths: string[]
  read: () => Session | null
  paused: () => boolean
  update: (session: Session, next: Observation) => Promise<void>
  unavailable: (id: string) => void
}
export function useWorkingTree(options: Options) {
  const latest = useRef(options)
  const resume = useRef<(() => void) | null>(null)
  latest.current = options
  useEffect(() => {
    if (resume.current && !latest.current.paused()) {
      const schedule = resume.current
      resume.current = null
      schedule()
    }
  })
  useEffect(() => {
    const id = options.id
    const projectId = options.projectId ?? id
    if (!native || !id) return
    let disposed = false,
      scanning = false,
      queued = false,
      attempts = 0
    let timer: number | undefined
    let fallback: number | undefined
    function schedule() {
      if (disposed || scanning) {
        queued = true
        return
      }
      clearTimeout(timer)
      timer = window.setTimeout(scan, 550)
    }
    async function scan() {
      if (disposed || !id) return
      const before = latest.current.read()
      if (!before || before.workspace.id !== id || before.pending) return
      if (latest.current.paused()) {
        // Coalesce updates while the user reviews a dialog. Resume after it
        // closes instead of waking up every 550 ms for the life of the dialog.
        resume.current = schedule
        return
      }
      queued = false
      scanning = true
      try {
        const observation = await api.observe(id, before.saved.view.tabs)
        const now = latest.current.read()
        if (disposed || !now || now.workspace.id !== id) return
        if (latest.current.paused() || now.snapshot !== before.snapshot) {
          queued = true
          return
        }
        attempts = 0
        await latest.current.update(now, observation)
      } catch (e) {
        if (disposed || latest.current.read()?.workspace.id !== id) return
        if (++attempts <= 2) queued = true
        else if (['workspace_unavailable', 'workspace_changed', 'not_repository'].includes(String(e)))
          latest.current.unavailable(id)
      } finally {
        scanning = false
        if (queued && !disposed) schedule()
      }
    }
    const unsubscribe = listen<string>('rustgit-change', (e) => {
      if (e.payload === projectId) schedule()
    })
    void Promise.all([unsubscribe, watch(projectId, options.paths)])
      .then(schedule)
      .catch(() => {
        // Network shares and some Linux watch limits prevent native watches.
        if (!disposed) fallback = window.setInterval(schedule, 15000)
      })
    window.addEventListener('focus', schedule)
    return () => {
      disposed = true
      if (resume.current === schedule) resume.current = null
      window.removeEventListener('focus', schedule)
      clearTimeout(timer)
      clearInterval(fallback)
      void unsubscribe.then((fn) => fn()).catch(() => {})
      void watch().catch(() => {})
    }
  }, [options.id, options.projectId, options.paths.join('\0')])
}
