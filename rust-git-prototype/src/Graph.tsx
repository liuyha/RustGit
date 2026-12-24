import { useLayoutEffect, useRef } from 'react'
import type { Commit } from './model'

const colors = ['#55ac47', '#4189ed', '#9661d6', '#e6a039', '#28aeaa']
const x = (lane: number) => (lane === 0 ? 16 : lane === 3 ? 47 : 32)

// Each edge starts and ends at the same row center as the corresponding commit.
// Hidden parents are not connected across a search result.
export function Graph({ commits, height, head }: { commits: Commit[]; height: number; head: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const ratio = window.devicePixelRatio || 1
    element.width = 56 * ratio
    element.height = commits.length * height * ratio
    ctx.scale(ratio, ratio)
    const rows = new Map(
      commits.map((commit, index) => [
        commit.hash,
        {
          y: (index + 0.5) * height,
          lane: commit.lane ?? 0,
          commit,
        },
      ]),
    )

    ctx.lineWidth = 1.7
    for (const { commit, y, lane } of rows.values()) {
      for (const hash of commit.parents ?? []) {
        const parent = rows.get(hash)
        if (!parent) continue
        const from = x(lane),
          to = x(parent.lane)
        const direction = Math.sign(parent.y - y)
        const curve = Math.min(height, Math.abs(parent.y - y)) * direction
        const a = lane ? parent.y - curve : y
        const b = a + curve
        ctx.beginPath()
        ctx.strokeStyle = colors[lane || parent.lane]
        ctx.moveTo(from, y)
        ctx.lineTo(from, a)
        ctx.bezierCurveTo(from, a + curve * 0.5, to, b - curve * 0.5, to, b)
        ctx.lineTo(to, parent.y)
        ctx.stroke()
      }
    }
    for (const { commit, lane, y } of rows.values()) {
      const active = commit.hash === head
      ctx.beginPath()
      ctx.arc(x(lane), y, active ? 5.5 : 4.1, 0, Math.PI * 2)
      ctx.fillStyle = active ? '#fff' : colors[lane]
      ctx.fill()
      if (active) {
        ctx.lineWidth = 2
        ctx.strokeStyle = colors[lane]
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x(lane), y, 2.65, 0, Math.PI * 2)
        ctx.fillStyle = colors[lane]
        ctx.fill()
      }
    }
  }, [commits, height, head])
  return (
    <canvas
      ref={canvas}
      className="pointer-events-none absolute left-0 top-0 z-[1] w-[56px]"
      style={{ height: height * commits.length }}
      aria-hidden
    />
  )
}
