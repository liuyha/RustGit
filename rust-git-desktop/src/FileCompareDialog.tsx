import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, FolderOpen, RefreshCw, TextCursorInput } from 'lucide-react'
import { createTwoFilesPatch } from 'diff'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { api } from './api'
import { DiffView } from './DiffView'
import { explain } from './errors'
import type { IntegrationDialog } from './integration'
import { useText } from './localeContext'
import { Modal } from './Modal'
import { listRowHeight } from './platform'
import { ProjectTree } from './ProjectTree'
import { SearchField, Tool } from './ui'
import { filename, type Session } from './workspace'

type Props = {
  s: Session
  dialog: Extract<IntegrationDialog, { kind: 'compareFiles' }>
  close: () => void
}
type Pair<T> = [T, T]

export function FileCompareDialog({ s, dialog, close }: Props) {
  const t = useText()
  const { id, root } = s.workspace
  const [paths, setPaths] = useState<Pair<string | undefined>>([dialog.left, dialog.right])
  const [drafts, setDrafts] = useState<Pair<string>>(['', ''])
  const [files, setFiles] = useState<Pair<string>>()
  const [editing, setEditing] = useState(!dialog.left || !dialog.right)
  const [picker, setPicker] = useState<0 | 1>()
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState([''])
  const [error, setError] = useState('')
  const [full, setFull] = useState(false)
  const [ignore, setIgnore] = useState(false)
  useEffect(() => {
    let active = true
    setFiles(undefined)
    setError('')
    const read = (path?: string) => (path ? api.source(id, path) : Promise.resolve(''))
    Promise.all([read(paths[0]), read(paths[1])])
      .then((pair) => {
        if (active) setFiles(pair)
      })
      .catch((e) => {
        if (active) {
          setError(String(e))
          setEditing(true)
        }
      })
    return () => {
      active = false
    }
  }, [paths, id])
  const [left, right] = paths.map((path, i) => (path ? files?.[i] : drafts[i]))
  const labels: Pair<string> = [
    paths[0] ?? t('左侧文本', 'Left text'),
    paths[1] ?? t('右侧文本', 'Right text'),
  ]
  const patch = useMemo(() => {
    if (editing || left === undefined || right === undefined) return
    const diff = createTwoFilesPatch('left', 'right', left, right, undefined, undefined, {
      context: full ? 10000000 : 3,
      ignoreWhitespace: ignore,
      timeout: 250,
      maxEditLength: 4000,
    })
    return diff?.includes('\n@@ ') ? diff : diff === undefined ? undefined : ''
  }, [editing, left, right, full, ignore])
  function choose(index: 0 | 1, path?: string) {
    setPaths(index === 0 ? [path, paths[1]] : [paths[0], path])
    setPicker(undefined)
  }
  const selectFile = (index: 0 | 1) => {
    const label =
      index === 0 ? t('选择左侧文件', 'Choose left file') : t('选择右侧文件', 'Choose right file')
    return (
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <button
          className="revision-picker"
          aria-label={label}
          title={paths[index] ?? label}
          onClick={() => {
            setSearch('')
            setPicker(index)
          }}
        >
          <FolderOpen size={15} />
          <span className="truncate">{paths[index] ?? label}</span>
        </button>
        {paths[index] && (
          <Tool
            icon={TextCursorInput}
            label={
              index === 0
                ? t('左侧改用临时文本', 'Use scratch text on left')
                : t('右侧改用临时文本', 'Use scratch text on right')
            }
            onClick={() => {
              choose(index)
              setEditing(true)
            }}
          />
        )}
      </div>
    )
  }
  const leave = () => (picker === undefined ? close() : setPicker(undefined))
  return (
    <Modal
      className="integration-dialog"
      title={
        picker === undefined
          ? t('比较文件和文本', 'Compare files and text')
          : picker === 0
            ? t('选择左侧文件', 'Choose left file')
            : t('选择右侧文件', 'Choose right file')
      }
      close={leave}
      footer={
        <>
          <span className="mr-auto text-xs text-muted-foreground">
            {t(
              '只读比较，临时文本关闭后清除。',
              'Read-only comparison. Scratch text is cleared on close.',
            )}
          </span>
          <Button variant="outline" onClick={leave}>
            {picker === undefined ? t('关闭', 'Close') : t('返回', 'Back')}
          </Button>
          {picker === undefined && (
            <Button disabled={!files} onClick={() => setEditing(!editing)}>
              {editing ? t('比较', 'Compare') : t('查看原文', 'View inputs')}
            </Button>
          )}
        </>
      }
    >
      {picker !== undefined ? (
        <>
          <SearchField
            placeholder={t('搜索文件', 'Find file')}
            value={search}
            setValue={setSearch}
            onClose={() => setPicker(undefined)}
          />
          <div className="min-h-0 flex-1 py-1">
            <ProjectTree
              rowHeight={listRowHeight(s.catalog.settings)}
              repo={filename(root)}
              location={root}
              files={s.project}
              changes={s.snapshot.changes}
              activeFile={paths[picker] ?? ''}
              query={search}
              expanded={expanded}
              setExpanded={setExpanded}
              onOpen={(path) => choose(picker, path)}
            />
          </div>
        </>
      ) : (
        <>
          <div className="revision-bar">
            {selectFile(0)}
            <Tool
              icon={ArrowLeftRight}
              label={t('交换左右版本', 'Swap revisions')}
              caption={t('交换', 'Swap')}
              onClick={() => {
                setPaths([paths[1], paths[0]])
                setDrafts([drafts[1], drafts[0]])
              }}
            />
            {selectFile(1)}
            <Tool
              icon={RefreshCw}
              disabled={!paths.some(Boolean)}
              label={t('重新读取文件', 'Reload files')}
              onClick={() => setPaths([...paths])}
            />
          </div>
          {error && (
            <div className="notice warn" role="alert">
              {explain(t, error)}
            </div>
          )}
          {editing ? (
            <div className="file-inputs">
              {[left, right].map((text, i) => (
                <textarea
                  key={i}
                  readOnly={!!paths[i]}
                  spellCheck={false}
                  aria-label={labels[i]}
                  placeholder={
                    paths[i]
                      ? t('正在读取…', 'Loading…')
                      : t(
                          '在这里输入或粘贴文本，也可从上方选择项目文件。',
                          'Type or paste text here, or choose a project file above.',
                        )
                  }
                  value={text ?? ''}
                  onChange={(e) =>
                    setDrafts(i === 0 ? [e.target.value, drafts[1]] : [drafts[0], e.target.value])
                  }
                />
              ))}
            </div>
          ) : !files ? (
            <div className="empty">{t('正在读取…', 'Loading…')}</div>
          ) : patch === undefined ? (
            <p className="empty">{explain(t, 'tooLarge')}</p>
          ) : (
            <DiffView
              path={labels.map(filename).join(' → ')}
              patch={patch}
              labels={labels}
              split={s.catalog.settings.defaultSplit}
              tools={
                <>
                  <label className="mx-1 flex items-center gap-1">
                    <Checkbox checked={ignore} onCheckedChange={(v) => setIgnore(v === true)} />
                    {t('忽略行首尾空白', 'Ignore surrounding whitespace')}
                  </label>
                  <label className="flex items-center gap-1">
                    <Checkbox checked={full} onCheckedChange={(v) => setFull(v === true)} />
                    {t('显示全文', 'Full context')}
                  </label>
                </>
              }
            />
          )}
        </>
      )}
    </Modal>
  )
}
