import { useLayoutEffect, useRef } from 'react'
import { ChevronDown, FileDiff, History, X } from 'lucide-react'
import { FileIcon } from './FileIcon'
import { filename } from './workspace'

import { Menu, Option, Tool } from './ui'
import { useText } from './localeContext'

type Tab = {
  key: string
  path: string
  active: boolean
  diff?: boolean
  open: () => void
  close: () => void
}

type EditorState = {
  tabs: Tab[]
  log: () => void
  closeAll: () => void
}

export function FileTabs({ editor }: { editor: EditorState }) {
  const t = useText()
  const { tabs } = editor
  const active = tabs.find((tab) => tab.active)?.key
  const current = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, tabs.length])
  const title = (tab: Tab) => (tab.diff ? t('差异 · ', 'Diff · ') : '') + tab.path
  const label = (path: string) => {
    const name = filename(path)
    if (tabs.some((p) => p.path !== path && filename(p.path) === name))
      return path.split('/').slice(-2).join('/')
    return name
  }

  return (
    <>
      <button
        title={t('日志', 'Log')}
        className="tab shrink-0"
        aria-pressed={!active}
        onClick={editor.log}
      >
        <History size={15} />
        <span className="icon-label">{t('日志', 'Log')}</span>
      </button>
      {tabs.length > 0 && (
        <div className="editor-tabs flex h-full min-w-0 items-stretch">
          <div
            className="file-strip"
            onWheel={(event) => {
              if (event.deltaY) event.currentTarget.scrollLeft += event.deltaY
            }}
          >
            {tabs.map((tab) => (
              <div
                className="editor-tab"
                data-selected={tab.active}
                key={tab.key}
                onAuxClick={(e) => {
                  if (e.button === 1) tab.close()
                }}
                ref={tab.active ? current : null}
              >
                <button
                  title={title(tab)}
                  aria-label={tab.diff ? title(tab) : undefined}
                  aria-pressed={tab.active}
                  className="flex min-w-0 items-center gap-1.5 self-stretch"
                  onClick={tab.open}
                >
                  {tab.diff ? (
                    <FileDiff size={15} className="text-primary" />
                  ) : (
                    <FileIcon path={tab.path} />
                  )}
                  <span className="truncate">
                    {tab.diff && t('差异 · ', 'Diff · ')}
                    {label(tab.path)}
                  </span>
                </button>
                <Tool
                  className="tab-close"
                  label={t('关闭 ', 'Close ') + title(tab)}
                  caption={t('关闭', 'Close')}
                  icon={X}
                  onClick={tab.close}
                />
              </div>
            ))}
          </div>
          {tabs.length > 1 && (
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
              {tabs.map((tab) => (
                <Option key={tab.key} chosen={tab.active} onClick={tab.open}>
                  {title(tab)}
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
