import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { pendingMessages, type Plan } from './workspace'

export type Generation = { ids: string[]; index: number; cancelling: boolean }
export type GenerationRequest = { batchId?: string; plan?: Plan }

// Only one workspace task can run at a time. Cancellation also covers the
// preparation window before Rust has issued a token for this request.
export function useGeneration() {
  const [generation, setGeneration] = useState<Generation>()
  const [filled, setFilled] = useState<string[]>([])
  const active = useRef<{ cancelled: boolean; token?: string } | null>(null)
  useEffect(() => {
    if (!filled.length) return
    const timer = window.setTimeout(() => setFilled([]), 950)
    return () => window.clearTimeout(timer)
  }, [filled])

  function cancelGeneration() {
    const job = active.current
    if (!job || job.cancelled) return
    job.cancelled = true
    setGeneration((state) => state && { ...state, cancelling: true })
    if (job.token) void api.cancel(job.token)
  }

  async function runGeneration(
    id: string,
    flush: () => Promise<number>,
    english: boolean,
    { batchId, plan, tray }: GenerationRequest & { tray?: boolean },
    updatePlan: (next: Plan) => void,
  ) {
    const ids = plan ? pendingMessages(plan).map((b) => b.id) : batchId ? [batchId] : []
    const job: { cancelled: boolean; token?: string } = { cancelled: false }
    active.current = job
    setGeneration({ ids, index: 0, cancelling: false })
    setFilled([])
    try {
      const revision = await flush()
      if (job.cancelled) throw 'agent_cancelled'
      const { token } = await api.review(id, revision, 'agent', {
        batchId,
        english,
        grouping: plan,
        tray,
      })
      if (job.cancelled) {
        await api.discard(token)
        throw 'agent_cancelled'
      }
      job.token = token
      let received = 0
      const result = await api.generate(id, token, (batch) => {
        if (!plan || active.current !== job || job.cancelled || batch.id !== ids[received]) return
        plan = { ...plan, batches: plan.batches.map((b) => (b.id === batch.id ? batch : b)) }
        updatePlan(plan)
        if (!tray) setFilled((prev) => [...prev, batch.id])
        const index = ++received
        if (index < ids.length) setGeneration((state) => state && { ...state, index })
      })
      if (job.cancelled) throw 'agent_cancelled'
      if (!tray && 'draft' in result) setFilled([batchId ?? 'single'])
      if ('plan' in result) {
        // The command can resolve before the last channel message is delivered.
        const completed = ids.length - pendingMessages(result.plan).length
        if (received < completed) {
          updatePlan(result.plan)
          if (!tray) setFilled((prev) => [...prev, ...ids.slice(received, completed)])
        }
      }
      return result
    } finally {
      active.current = null
      setGeneration(undefined)
    }
  }
  return { generation, filled, cancelGeneration, runGeneration }
}
