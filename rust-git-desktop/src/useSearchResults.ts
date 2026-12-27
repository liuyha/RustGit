import { useLayoutEffect, useState } from 'react'
import { api, type ProjectHit } from './api'
import type { Commit } from './workspace'

export type SearchTab = 'all' | 'classes' | 'files' | 'symbols' | 'actions' | 'git' | 'text'

export function useSearchResults(
  id: string | undefined,
  tab: SearchTab,
  query: string,
  { matchCase, wholeWord, regex }: { matchCase: boolean; wholeWord: boolean; regex: boolean },
) {
  const [project, setProject] = useState<{ hits: ProjectHit[]; more?: boolean; error?: string }>()
  const [history, setHistory] = useState<{ commits: Commit[]; more?: boolean; error?: string }>()
  const mode =
    query && (tab === 'all' || tab === 'classes' || tab === 'symbols' || tab === 'text') ? tab : null
  const git = tab === 'git' || (tab === 'all' && !!query)

  // Clear old hits before Enter can select them. Let either source finish first.
  useLayoutEffect(() => {
    setProject(undefined)
    setHistory(undefined)
    if (!id || (!mode && !git)) return
    let active = true
    const pending = new Set<() => Promise<void>>()
    function request<T>(
      load: Promise<T>,
      cancel: () => Promise<void>,
      publish: (data: T) => void,
      fail: (error: string) => void,
    ) {
      pending.add(cancel)
      void load
        .then(
          (result) => {
            if (active) publish(result)
          },
          (error) => {
            if (active) fail(String(error))
          },
        )
        .finally(() => pending.delete(cancel))
    }
    const timer = setTimeout(
      () => {
        if (mode) {
          const text = mode === 'text'
          request(
            api.searchProject(id, query, mode, text && matchCase, text && wholeWord, text && regex),
            api.cancelProjectSearch,
            setProject,
            (error) => setProject({ hits: [], error }),
          )
        }
        if (git)
          request(api.searchCommits(id, query), api.cancelCommitSearch, setHistory, (error) =>
            setHistory({ commits: [], error }),
          )
      },
      query ? 200 : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
      for (const cancel of pending) void cancel()
    }
  }, [id, mode, git, query, matchCase, wholeWord, regex])

  return {
    hits: project?.hits ?? [],
    commits: history?.commits ?? [],
    loading: !!id && ((!!mode && !project) || (git && !history)),
    more: project?.more || history?.more,
    error: project?.error || history?.error,
  }
}
