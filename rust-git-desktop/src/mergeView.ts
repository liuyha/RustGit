import { LanguageSupport, HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { javaLanguage } from '@codemirror/lang-java'
import { javascript } from '@codemirror/lang-javascript'
import { c, cpp, csharp, kotlin, scala } from '@codemirror/legacy-modes/mode/clike'
import { css, less, sCSS } from '@codemirror/legacy-modes/mode/css'
import { go } from '@codemirror/legacy-modes/mode/go'
import { python } from '@codemirror/legacy-modes/mode/python'
import { rust } from '@codemirror/legacy-modes/mode/rust'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { standardSQL } from '@codemirror/legacy-modes/mode/sql'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { html, xml } from '@codemirror/legacy-modes/mode/xml'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import { styleTags, tags as tag } from '@lezer/highlight'
import { type Range, RangeSet, StateEffect, StateField, type Text } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  gutterLineClass,
  GutterMarker,
  type DecorationSet,
} from '@codemirror/view'
import { diffWordsWithSpace } from 'diff'
import { unresolved, type Block } from './mergeDocument'

const streams = {
  c,
  h: c,
  cpp,
  hpp: cpp,
  cs: csharp,
  kt: kotlin,
  scala,
  css,
  less,
  scss: sCSS,
  go,
  py: python,
  rs: rust,
  sh: shell,
  bash: shell,
  sql: standardSQL,
  toml,
  xml,
  html,
  yaml,
  yml: yaml,
}
const colors = syntaxHighlighting(
  HighlightStyle.define([
    {
      tag: [tag.keyword, tag.modifier, tag.bool, tag.null, tag.standard(tag.typeName)],
      class: 'merge-keyword',
    },
    { tag: [tag.string, tag.character, tag.attributeValue], class: 'merge-string' },
    { tag: [tag.number, tag.float], class: 'merge-number' },
    {
      tag: [
        tag.function(tag.definition(tag.variableName)),
        tag.function(tag.definition(tag.propertyName)),
      ],
      class: 'merge-function',
    },
    { tag: [tag.propertyName, tag.constant(tag.name), tag.attributeName], class: 'merge-property' },
    { tag: [tag.comment, tag.meta], class: 'merge-comment' },
  ]),
)

export function mergeLanguage(path: string) {
  const ext = path.split('.').pop()!.toLowerCase()
  let language: LanguageSupport | StreamLanguage<unknown>
  if (ext === 'java')
    language = new LanguageSupport(
      javaLanguage.configure({
        props: [
          styleTags({
            'MethodDeclaration/Definition': tag.function(tag.definition(tag.variableName)),
            'FieldDeclaration/VariableDeclarator/Definition': tag.propertyName,
          }),
        ],
      }),
    )
  else if (/^([cm]?[jt]sx?|json)$/.test(ext))
    language = javascript({ typescript: ext.includes('ts'), jsx: ext.endsWith('x') })
  else if (Object.hasOwn(streams, ext))
    language = StreamLanguage.define(streams[ext as keyof typeof streams])
  else return []
  return [language, colors]
}

type Shading = { lines: DecorationSet; numbers: RangeSet<GutterMarker> }
export const setShading = StateEffect.define<Shading>()
export const shading = StateField.define<Shading>({
  create: () => ({ lines: Decoration.none, numbers: RangeSet.empty }),
  update(value, tr) {
    return (
      tr.effects.find((e) => e.is(setShading))?.value ??
      (tr.docChanged
        ? { lines: value.lines.map(tr.changes), numbers: value.numbers.map(tr.changes) }
        : value)
    )
  },
  provide: (field) => [
    EditorView.decorations.from(field, (s) => s.lines),
    gutterLineClass.from(field, (s) => s.numbers),
  ],
})

export type Pane = 'ours' | 'result' | 'theirs'

export function extent(b: Block, pane: Pane) {
  if (pane === 'ours') return { from: b.left, to: b.left + b.ours.length }
  if (pane === 'theirs') return { from: b.right, to: b.right + b.theirs.length }
  return { from: b.from, to: b.to }
}

export function tone(b: Block, side: 'ours' | 'theirs') {
  if (b.kind === 'conflict') return 'conflict'
  if (!b.base) return 'insert'
  if (!b[side]) return 'delete'
  return 'modify'
}

class LineColor extends GutterMarker {
  elementClass: string
  constructor(kind: string) {
    super()
    this.elementClass = 'merge-word-' + kind
  }
}
const lineColors = {
  insert: new LineColor('insert'),
  delete: new LineColor('delete'),
  modify: new LineColor('modify'),
  conflict: new LineColor('conflict'),
}

export function shadeChanges(doc: Text, blocks: Block[], pane: Pane, words: boolean) {
  const ranges: Range<Decoration>[] = []
  const numbers: Range<GutterMarker>[] = []
  for (const b of blocks) {
    if (!unresolved(b)) continue
    if (
      (pane === 'ours' && b.oursState !== 'pending') ||
      (pane === 'theirs' && b.theirsState !== 'pending')
    )
      continue
    const { from, to } = extent(b, pane)
    const side = pane === 'result' ? (b.oursState === 'pending' ? 'ours' : 'theirs') : pane
    const kind = tone(b, side)
    const line = Decoration.line({
      class: 'merge-line-' + kind + (from === to ? ' merge-empty-line' : ''),
    })
    const first = doc.lineAt(from).number
    const last = doc.lineAt(Math.max(from, to - 1)).number
    for (let n = first; n <= last; n++) {
      const start = doc.line(n).from
      ranges.push(line.range(start))
      if (from !== to) numbers.push(lineColors[kind].range(start))
    }
    if (!words || !b.base || to === from) continue
    const originals =
      pane === 'result'
        ? [b.oursState === 'pending' && b.ours, b.theirsState === 'pending' && b.theirs]
        : [b.base]
    for (const original of originals) {
      if (!original || to - from + original.length > 4096) continue
      const changes = diffWordsWithSpace(original, doc.sliceString(from, to), { maxEditLength: 128 })
      let offset = from
      for (const c of changes ?? []) {
        if (c.removed) continue
        if (c.added && c.value.length)
          ranges.push(
            Decoration.mark({ class: 'merge-word-' + kind }).range(offset, offset + c.value.length),
          )
        offset += c.value.length
      }
    }
  }
  return { lines: Decoration.set(ranges, true), numbers: RangeSet.of(numbers, true) }
}
