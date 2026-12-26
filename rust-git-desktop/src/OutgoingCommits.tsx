import { useLayoutEffect, useState } from 'react'
import { MessageSquareText, X } from 'lucide-react'
import { useText } from './localeContext'
import { Tool } from './ui'
import { rowDestination, useRowWindow } from './useRowWindow'
import { commitDate, shortId, type Commit } from './workspace'

export function OutgoingCommits({ commits, rowHeight }: { commits: Commit[]; rowHeight: number }) {
  const t = useText()
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const selected = commits[active]
  const { viewport, indices } = useRowWindow(commits.length, rowHeight, active)
  useLayoutEffect(() => {
    const list = viewport.current!
    if (expanded || document.activeElement === list) {
      list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    }
    if (expanded) list.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [active, expanded, viewport])

  return (
    <div className="outgoing">
      <div className="outgoing-row outgoing-heading" aria-hidden>
        <span>{t('提交号', 'Hash')}</span>
        <span>{t('提交说明', 'Commit message')}</span>
        <span>{t('用户', 'User')}</span>
        <span>{t('日期时间', 'Date and time')}</span>
      </div>
      <div
        ref={viewport}
        className="outgoing-list"
        role="listbox"
        tabIndex={0}
        aria-label={t('待推送提交', 'Outgoing commits')}
        aria-activedescendant={'outgoing-' + selected.oid}
        onKeyDown={(event) => {
          const next = rowDestination(
            event.key,
            active,
            commits.length,
            event.currentTarget.clientHeight,
            rowHeight,
          )
          if (next === active) return
          if (next !== undefined) setActive(next)
          else if (event.key === 'Enter' || event.key === ' ') setExpanded(!expanded)
          else return
          event.preventDefault()
        }}
      >
        <div className="relative" style={{ height: commits.length * rowHeight }}>
          {indices.map((index) => {
            const c = commits[index]
            return (
              <div
                key={c.oid}
                id={'outgoing-' + c.oid}
                role="option"
                aria-posinset={index + 1}
                aria-setsize={commits.length}
                aria-selected={active === index}
                className="outgoing-row"
                style={{ top: index * rowHeight, height: rowHeight }}
                onClick={() => {
                  setActive(index)
                  setExpanded(index !== active || !expanded)
                }}
              >
                <code title={c.oid}>{shortId(c.oid)}</code>
                <span className="flex min-w-0 items-center gap-1.5" title={c.title}>
                  <span className="truncate">{c.title}</span>
                  {c.body && <MessageSquareText size={14} aria-label={t('正文', 'Body')} />}
                </span>
                <span className="truncate" title={c.author}>
                  {c.author}
                </span>
                <time>{commitDate(c.timestamp)}</time>
              </div>
            )
          })}
        </div>
      </div>
      {expanded && (
        <section
          key={selected.oid}
          className="outgoing-details"
          aria-label={t('提交详情', 'Commit details')}
        >
          <Tool
            icon={X}
            label={t('关闭详情', 'Close details')}
            caption={t('关闭', 'Close')}
            onClick={() => {
              setExpanded(false)
              viewport.current?.focus()
            }}
          />
          <p className="text-xs text-muted-foreground">
            <code>{selected.oid}</code> · {selected.author} · {commitDate(selected.timestamp)}
          </p>
          <strong>{selected.title}</strong>
          {selected.body && <p className="whitespace-pre-wrap">{selected.body}</p>}
        </section>
      )}
    </div>
  )
}
