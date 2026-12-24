import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, History, X } from 'lucide-react'
import { FileIcon } from './FileIcon'
import { filename, type Repo } from './model'
import { projectPaths } from './projectFiles'
import { Menu, Option } from './ui'
import { useText } from './localeContext'

type EditorState = { active: string; paths: string[] }
const empty: EditorState = { active: '', paths: [] }

export function useEditor(repo: Repo) {
  const [workspaces, setWorkspaces] = useState<Record<string, EditorState>>({})
  const workspace = workspaces[repo.path] || empty
  const files = new Set(projectPaths(repo))
  const paths = workspace.paths.filter((p) => files.has(p))
  const active = paths.includes(workspace.active) ? workspace.active : ''
  function update(state: EditorState) {
    setWorkspaces((all) => ({ ...all, [repo.path]: state }))
  }
  function open(path: string) {
    update({ active: path, paths: path && !paths.includes(path) ? [...paths, path] : paths })
  }
  function close(path: string) {
    const index = paths.indexOf(path)
    const next = paths.filter((p) => p !== path)
    update({ paths: next, active: path === active ? (next[index] ?? next[index - 1] ?? '') : active })
  }
  return { active, paths, open, close, closeAll: () => update(empty), reset: () => setWorkspaces({}) }
}

export function FileTabs({ editor }: { editor: ReturnType<typeof useEditor> }) {
  const t = useText()
  const { active, paths, open, close } = editor
  const current = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, paths.length])
  const label = (path: string) => {
    const name = filename(path)
    if (paths.some((p) => p !== path && filename(p) === name)) return path.split('/').slice(-2).join('/')
    return name
  }

  return (
    <>
      <button className="tab shrink-0" aria-pressed={!active} onClick={() => open('')}>
        <History size={15} />
        {t('日志', 'Log')}
      </button>
      {paths.length > 0 && (
        <div className="editor-tabs flex h-full min-w-0 items-stretch">
          <div
            className="file-strip"
            onWheel={(event) => {
              if (event.deltaY) event.currentTarget.scrollLeft += event.deltaY
            }}
          >
            {paths.map((path) => (
              <div
                className="editor-tab"
                data-selected={active === path}
                key={path}
                onAuxClick={(e) => {
                  if (e.button === 1) close(path)
                }}
                ref={active === path ? current : null}
              >
                <button
                  title={path}
                  aria-pressed={path === active}
                  className="flex min-w-0 items-center gap-1.5 self-stretch"
                  onClick={() => open(path)}
                >
                  <FileIcon path={path} />
                  <span className="truncate">{label(path)}</span>
                </button>
                <button
                  className="tab-close"
                  aria-label={t('关闭 ', 'Close ') + path}
                  onClick={() => close(path)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
          {paths.length > 1 && (
            <Menu
              trigger={
                <button aria-label={t('已打开的文件', 'Open files')} className="tool ml-1 self-center">
                  <ChevronDown size={15} />
                </button>
              }
            >
              {paths.map((path) => (
                <Option key={path} chosen={active === path} onClick={() => open(path)}>
                  {path}
                </Option>
              ))}
              <Option icon={X} onClick={editor.closeAll}>
                {t('关闭所有文件', 'Close All Files')}
              </Option>
            </Menu>
          )}
        </div>
      )}
    </>
  )
}
