import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { toast } from 'sonner'
import { api } from './api'
import { useText } from './localeContext'
import { expandDetails, type renderMarkdown } from './markdown'
import { SourceMenu } from './SourceHistory'
import { copy } from './ui'
import './markdown.css'

type Props = {
  id: string
  doc: NonNullable<ReturnType<typeof renderMarkdown>>
  outline: boolean
  viewport: RefObject<HTMLDivElement | null>
  content: RefObject<HTMLElement | null>
  menu: Omit<ComponentProps<typeof SourceMenu>, 'code' | 'children'>
  onFile: (path: string) => void
}

export function MarkdownPreview({ id, doc, outline, viewport, content, menu, onFile }: Props) {
  const t = useText()
  const { headings, body } = doc
  const [current, setCurrent] = useState(0)
  const nav = useRef<HTMLElement>(null)
  const jumpedTo = useRef<number | undefined>(undefined)
  const base = headings.reduce((level, h) => Math.min(level, h.level), 6)

  useLayoutEffect(() => {
    content.current!.replaceChildren(body)
  }, [body, content])

  useEffect(() => {
    for (const link of body.querySelectorAll<HTMLAnchorElement>('a[data-url]'))
      link.title = t('复制链接', 'Copy link') + ' · ' + link.dataset.url
  }, [body, t])

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue
          observer.unobserve(target)
          const image = target as HTMLImageElement
          api
            .markdownImage(id, image.dataset.image!)
            .then((url) => {
              image.src = url
            })
            .catch(() => image.replaceWith(image.alt || image.dataset.image!))
        }
      },
      { root: viewport.current, rootMargin: '300px' },
    )
    for (const img of body.querySelectorAll('img[data-image]')) observer.observe(img)
    return () => observer.disconnect()
  }, [id, body, viewport])

  useEffect(() => {
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current, outline])

  function jump(index: number) {
    const { node } = headings[index]
    expandDetails(node)
    node.scrollIntoView({ block: 'start' })
    // Several headings near the end can share one scroll position.
    jumpedTo.current = viewport.current!.scrollTop
    setCurrent(index)
  }

  return (
    <>
      {outline && (
        <nav className="markdown-outline" aria-label={t('目录', 'Table of contents')} ref={nav}>
          <h2>{t('目录', 'Contents')}</h2>
          <div>
            {headings.map(({ title, anchor, level }, index) => (
              <button
                key={anchor}
                type="button"
                title={title}
                className="truncate"
                aria-current={index === current ? 'location' : undefined}
                style={{ paddingLeft: 10 + (level - base) * 12 }}
                onClick={() => jump(index)}
              >
                {title}
              </button>
            ))}
          </div>
        </nav>
      )}
      <SourceMenu {...menu} code={content}>
        <div
          ref={viewport}
          tabIndex={0}
          className="markdown-viewport"
          aria-label={t('Markdown 查看', 'Markdown preview')}
          onScroll={(e) => {
            const view = e.currentTarget
            if (!headings.length || view.scrollTop === jumpedTo.current) return
            jumpedTo.current = undefined
            let index = 0
            const bottom =
              view.scrollTop > 0 && view.scrollTop + view.clientHeight >= view.scrollHeight - 1
            for (let i = 1; i < headings.length; i++) {
              const { node } = headings[i]
              if (!node.offsetHeight) continue
              if (!bottom && node.offsetTop > view.scrollTop + 24) break
              index = i
            }
            setCurrent(index)
          }}
          onClick={(e) => {
            const link = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
            if (!link) return
            e.preventDefault()
            const { url, file, anchor } = link.dataset
            if (url) void copy(url, t('链接', 'Link'), t)
            else if (file) onFile(file)
            else if (!anchor) e.currentTarget.scrollTop = 0
            else {
              const index = headings.findIndex((h) => h.anchor === anchor.toLowerCase())
              if (index >= 0) jump(index)
              else toast.info(t('未找到对应标题', 'Heading not found'))
            }
          }}
        >
          <article className="markdown-body syntax" ref={content} />
        </div>
      </SourceMenu>
    </>
  )
}
