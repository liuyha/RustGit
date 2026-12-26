import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Files, Search, TriangleAlert } from 'lucide-react'
import { api } from './api'
import { DiffView } from './DiffView'
import { FileIcon } from './FileIcon'
import { explain } from './errors'
import { type ComparedFile, type DiffOptions } from './integration'
import { useText } from './localeContext'
import { useEventCallback } from './useEventCallback'
import { rowDestination, useRowWindow } from './useRowWindow'
import { filename, parent } from './workspace'
import { Select, Tool } from './ui'
import { Modal } from './Modal'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { Workbench } from './useDesktop'
import type { Base } from './workspace'

type Props = {
  id: string
  files: ComparedFile[]
  left: string
  right: string
  labels: [string, string]
  split: boolean
  path?: string
  conflicts?: string[]
  resolve?: (path: string) => void
  edit?: { app: Workbench; base: Base; refresh: (path: string) => void }
}

export function DiffBrowser({
  id,
  files,
  left,
  right,
  labels,
  split,
  path,
  conflicts,
  resolve,
  edit,
}: Props) {
  const t = useText()
  const [term, setTerm] = useState('')
  const narrow = useMemo(() => window.matchMedia('(max-width: 700px)'), [])
  const [hidden, setHidden] = useState(narrow.matches)
  useEffect(() => {
    const resize = () => setHidden(narrow.matches)
    narrow.addEventListener('change', resize)
    return () => narrow.removeEventListener('change', resize)
  }, [narrow])
  const [options, setOptions] = useState<DiffOptions>({ whitespace: 'exact', full: false })
  const [index, setIndex] = useState(
    path ? files.findIndex((file) => file.path === path || file.original === path) : 0,
  )
  const [accept, setAccept] = useState<number | 'file'>()
  const filtered = useMemo(() => {
    const search = term.toLowerCase()
    return !search
      ? files
      : files.filter(
          (f) => f.path.toLowerCase().includes(search) || f.original?.toLowerCase().includes(search),
        )
  }, [files, term])
  const selected = Math.min(index, filtered.length - 1)
  const file = filtered[selected]
  const { viewport, indices } = useRowWindow(filtered.length, 46, selected)
  const [loaded, setLoaded] = useState<{
    file: ComparedFile
    patch: string
    options: DiffOptions
    error?: string
  }>()
  const move = useEventCallback((step: number) => {
    if (!filtered.length || accept !== undefined) return
    if (narrow.matches) setHidden(true)
    setIndex((selected + step + filtered.length) % filtered.length)
  })
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      e.preventDefault()
      move(e.key === 'ArrowLeft' ? -1 : 1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [move])
  useEffect(() => {
    viewport.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [selected, viewport, hidden])
  useEffect(() => {
    if (!file || file.status === 'U') return
    let active = true
    const request = left
      ? api.comparePatch(id, {
          left,
          right,
          path: file.path,
          original: file.original,
          untracked: file.status === '??',
          ...options,
        })
      : api.patch(id, file.path, right)
    request
      .then((patch) => {
        if (active) setLoaded({ file, patch, options })
      })
      .catch((error) => {
        if (active) setLoaded({ file, patch: '', options, error: String(error) })
      })
    return () => {
      active = false
    }
  }, [file, id, left, right, options])
  if (!files.length)
    return (
      <div className="empty m-auto">
        {conflicts?.length
          ? t(
              '预览树保留了当前文件，仍需处理列出的冲突。',
              'The preview keeps the current files. The listed conflicts still need resolution.',
            )
          : t('两个版本的文件内容相同', 'No file differences')}
      </div>
    )
  const ready = loaded?.file === file && loaded?.options === options
  const canApply =
    edit &&
    ready &&
    !!loaded?.patch &&
    !options.full &&
    options.whitespace === 'exact' &&
    (file.status === 'M' || file.status === 'D') &&
    file.added !== null &&
    !/\n(old mode |deleted file mode (120000|160000))/.test(loaded.patch)
  return (
    <section className="diff-browser" data-hidden={hidden}>
      <div className="diff-browser-bar">
        <Tool
          icon={Files}
          label={t('显示文件列表', 'Show file list')}
          caption={t('文件', 'Files')}
          aria-pressed={!hidden}
          onClick={() => setHidden(!hidden)}
        />
        <span>
          {selected + 1} / {filtered.length}
        </span>
        <Tool
          icon={ChevronLeft}
          label={t('上一个文件 (Alt+←)', 'Previous file (Alt+←)')}
          caption={t('上一个', 'Previous')}
          disabled={filtered.length < 2}
          onClick={() => move(-1)}
        />
        <Tool
          icon={ChevronRight}
          label={t('下一个文件 (Alt+→)', 'Next file (Alt+→)')}
          caption={t('下一个', 'Next')}
          disabled={filtered.length < 2}
          onClick={() => move(1)}
        />
        <label className="panel-search compare-search">
          <Search size={14} />
          <input
            type="search"
            aria-label={t('筛选文件', 'Filter files')}
            placeholder={t('筛选文件', 'Filter files')}
            value={term}
            onChange={(e) => {
              setTerm(e.target.value)
              setIndex(0)
              setHidden(false)
            }}
            onKeyDown={(e) => {
              if (narrow.matches && e.key === 'Enter') setHidden(true)
            }}
          />
        </label>
      </div>
      <div
        hidden={hidden}
        className="diff-file-rail"
        ref={viewport}
        role="listbox"
        aria-label={t('差异文件', 'Changed files')}
      >
        <div className="relative" style={{ height: 46 * filtered.length }}>
          {indices.map((i) => {
            const f = filtered[i]
            const conflict = f.status === 'U' || conflicts?.includes(f.path)
            return (
              <button
                key={i}
                type="button"
                role="option"
                tabIndex={selected === i ? 0 : -1}
                aria-selected={selected === i}
                style={{ top: i * 46 }}
                aria-label={f.path}
                title={(f.original ? f.original + ' → ' : '') + f.path}
                onClick={() => {
                  setIndex(i)
                  if (narrow.matches) setHidden(true)
                }}
                onKeyDown={(e) => {
                  const next = rowDestination(
                    e.key,
                    i,
                    filtered.length,
                    viewport.current!.clientHeight,
                    46,
                  )
                  if (next === undefined) return
                  e.preventDefault()
                  setIndex(next)
                  requestAnimationFrame(() =>
                    viewport.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus(),
                  )
                }}
              >
                {conflict ? (
                  <TriangleAlert size={15} className="text-amber-600" />
                ) : (
                  <FileIcon path={f.path} />
                )}
                <span className="min-w-0">
                  <b className="block truncate">{filename(f.path)}</b>
                  <small className="block truncate">
                    {f.original ? '← ' + f.original : parent(f.path) || '/'}
                  </small>
                </span>
                <span className="diff-file-stats">
                  <b data-status={f.status[0]}>{conflict ? t('冲突', 'Conflict') : f.status}</b>
                  {f.added !== null && (
                    <small>
                      <span className="text-green-600">+{f.added}</span>{' '}
                      <span className="text-red-600">−{f.removed}</span>
                    </small>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="diff-file-preview">
        {!file ? (
          <div className="empty">
            {index === -1 && path
              ? path + t(' 在两个版本中没有差异', ' has no differences between these versions')
              : t('没有匹配的文件', 'No matching files')}
          </div>
        ) : file.status === 'U' ? (
          <div className="empty">
            <p>
              {t('暂存区中有多个未合并的版本。', 'There are multiple unmerged versions in the index.')}
            </p>
            {resolve && (
              <Button className="mt-3" onClick={() => resolve(file.path)}>
                {t('解决冲突…', 'Resolve conflict…')}
              </Button>
            )}
          </div>
        ) : ready && loaded.error ? (
          <div className="empty" role="alert">
            {explain(t, loaded.error)}
            {options.full && (
              <button
                className="ml-2 text-primary"
                onClick={() => setOptions({ ...options, full: false })}
              >
                {t('折叠未修改行', 'Collapse unchanged lines')}
              </button>
            )}
          </div>
        ) : (
          <DiffView
            path={file.path}
            loading={!ready}
            patch={ready ? loaded.patch : ''}
            split={split}
            labels={labels}
            source={labels.join(' → ')}
            accept={canApply && file.status === 'M' ? setAccept : undefined}
            tools={
              left && (
                <>
                  <Select
                    value={options.whitespace}
                    aria-label={t('忽略空白', 'Ignore whitespace')}
                    onChange={(e) =>
                      setOptions({ ...options, whitespace: e.target.value as DiffOptions['whitespace'] })
                    }
                  >
                    <option value="exact">{t('比较全部', 'Exact')}</option>
                    <option value="end">{t('忽略行尾空白', 'Ignore trailing spaces')}</option>
                    <option value="change">{t('忽略空白数量', 'Ignore changes in whitespace')}</option>
                    <option value="all">{t('忽略全部空白', 'Ignore all whitespace')}</option>
                    <option value="blank">{t('忽略空白和空行', 'Ignore spaces and blank lines')}</option>
                  </Select>
                  <label className="ml-2 flex items-center gap-1">
                    <Checkbox
                      checked={options.full}
                      onCheckedChange={(v) => setOptions({ ...options, full: v === true })}
                    />
                    {t('显示全文', 'Full context')}
                  </label>
                  {canApply && (
                    <button
                      className="ml-auto px-1 font-medium text-primary"
                      onClick={() => setAccept('file')}
                    >
                      {t('采用左侧整文件…', 'Take left file…')}
                    </button>
                  )}
                </>
              )
            }
          />
        )}
      </div>
      {accept !== undefined && edit && loaded && (
        <Modal
          title={t('应用到工作区', 'Apply to working tree')}
          locked={edit.app.busy}
          description={labels[0] + ' → ' + file.path}
          close={() => setAccept(undefined)}
          footer={
            <>
              <Button variant="outline" disabled={edit.app.busy} onClick={() => setAccept(undefined)}>
                {t('取消', 'Cancel')}
              </Button>
              <Button
                disabled={edit.app.busy}
                onClick={() =>
                  edit.app.applyDiff(
                    {
                      base: edit.base,
                      left,
                      path: file.path,
                      expected: loaded.patch,
                      hunk: accept === 'file' ? undefined : accept,
                    },
                    () => edit.refresh(file.path),
                  )
                }
              >
                {t('确认应用', 'Apply changes')}
              </Button>
            </>
          }
        >
          <p className="notice warn">
            {accept === 'file'
              ? t(
                  '使用左侧版本替换整个工作区文件，保留暂存区。',
                  'Replace the entire working file with the left revision. Staging is preserved.',
                )
              : t(
                  '仅将所示代码块恢复为左侧版本，其他改动和暂存区保持不变。',
                  'Take this hunk from the left. Other changes and staging will be preserved.',
                )}
          </p>
          <pre className="patch-text mt-3 select-text">
            {accept === 'file' ? loaded.patch : '@@ ' + loaded.patch.split('\n@@ ')[accept + 1]}
          </pre>
          {edit.app.formError && (
            <p className="text-destructive" role="alert">
              {explain(t, edit.app.formError)}
            </p>
          )}
        </Modal>
      )}
    </section>
  )
}
