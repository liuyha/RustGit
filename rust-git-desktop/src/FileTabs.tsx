import { useLayoutEffect, useRef } from 'react'
import { ChevronDown, History, X } from 'lucide-react'
import { FileIcon } from './FileIcon'
import { filename } from './workspace'

import { Menu, Option, Tool } from './ui'
import { useText } from './localeContext'

export type EditorState = {
  active: string
  paths: string[]
  open: (path: string) => void
  close: (path: string) => void
  closeAll: () => void
}

export function FileTabs({ editor }: { editor: EditorState }) {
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
      <button
        title={t('日志', 'Log')}
        className="tab shrink-0"
        aria-pressed={!active}
        onClick={() => open('')}
      >
        <History size={15} />
        <span className="icon-label">{t('日志', 'Log')}</span>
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
                <Tool
                  className="tab-close"
                  label={t('关闭 ', 'Close ') + path}
                  caption={t('关闭', 'Close')}
                  icon={X}
                  onClick={() => close(path)}
                />
              </div>
            ))}
          </div>
          {paths.length > 1 && (
            <Menu
              trigger={
                <Tool
                  icon={ChevronDown}
                  label={t('已打开的文件', 'Open files')}
                  className="ml-1 self-center"
                  caption={t('文件', 'Files')}
                />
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
