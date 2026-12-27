import DOMPurify from 'dompurify'
import GithubSlugger from 'github-slugger'
import { marked } from 'marked'
import { parent } from './workspace.ts'
import { highlight } from './syntax.ts'
import { resolvePath } from './terminalCommands.ts'

// Markdown destinations can contain encoded spaces and non-ASCII filenames.
function decode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function documentPath(path: string, destination: string) {
  if (/^[a-z][\w+.-]*:/i.test(destination)) return null
  return resolvePath(parent(path), decode(destination.split(/[?#]/, 1)[0]))
}

export function expandDetails(element: HTMLElement | null) {
  for (let node = element; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true
  }
}

export function renderMarkdown(path: string, source: string) {
  // Parse in an inert template. Only the sanitized, non-navigating DOM enters the webview.
  const template = document.createElement('template')
  template.innerHTML = marked.parse(source, { async: false, gfm: true })
  const fragment = DOMPurify.sanitize(template.content, {
    RETURN_DOM_FRAGMENT: true,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_TAGS: (
      'h1 h2 h3 h4 h5 h6 p br hr strong b em i s del ins u mark sub sup kbd pre code blockquote ' +
      'ol ul li dl dt dd input table thead tbody tfoot tr th td a img picture div span details summary'
    ).split(' '),
    ALLOWED_ATTR: ['title', 'align', 'start', 'colspan', 'rowspan', 'alt', 'checked'],
    ADD_ATTR: (attr, tag) =>
      (tag === 'a' && attr === 'href') ||
      (tag === 'img' && ['src', 'width', 'height'].includes(attr)) ||
      (tag === 'code' && attr === 'class') ||
      (tag === 'input' && attr === 'type'),
  })

  if (!fragment) return null

  for (const input of fragment.querySelectorAll('input')) {
    if (input.type === 'checkbox') input.disabled = true
    else input.remove()
  }
  for (const code of fragment.querySelectorAll('code[class]')) {
    const language = code.className.match(/\blanguage-([^\s]+)/)?.[1]
    code.removeAttribute('class')
    if (!language || code.parentElement?.tagName !== 'PRE') continue
    const markup = highlight(language, code.textContent ?? '')
    if (markup) code.innerHTML = markup.__html
  }
  for (const img of fragment.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    img.removeAttribute('src')
    const file = src && documentPath(path, src)
    if (file) img.dataset.image = file
    else img.replaceWith(img.alt)
  }
  for (const link of fragment.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = link.getAttribute('href')!
    link.removeAttribute('href')
    if (/^https?:\/\//i.test(href)) link.dataset.url = href
    else {
      const file = href.startsWith('#') ? path : documentPath(path, href)
      if (!file) continue
      if (file === path) link.dataset.anchor = decode(href.split('#')[1] ?? '')
      else link.dataset.file = file
    }
    link.setAttribute('href', '#')
    link.title ||= href
  }

  const body = document.createElement('div')
  body.append(fragment)
  const slugs = new GithubSlugger()
  const headings = Array.from(body.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'), (node) => {
    const title = node.textContent.trim().replace(/\s+/g, ' ')
    const anchor = slugs.slug(title)
    node.id = 'md-' + anchor
    return { title, anchor, level: Number(node.tagName[1]), node }
  }).filter(({ title }) => title)
  return { body, headings }
}
