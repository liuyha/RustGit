import { Icon, type IconifyIcon } from '@iconify/react'
import { AlignLeft, CircleSlash, Coffee, FileText, Settings } from 'lucide-react'
import react from '@iconify-icons/vscode-icons/file-type-reactts-official'
import ts from '@iconify-icons/vscode-icons/file-type-typescript-official'
import js from '@iconify-icons/vscode-icons/file-type-js-official'
import json from '@iconify-icons/vscode-icons/file-type-json'
import less from '@iconify-icons/vscode-icons/file-type-less'
import css from '@iconify-icons/vscode-icons/file-type-css'
import md from '@iconify-icons/vscode-icons/file-type-markdown'
import python from '@iconify-icons/vscode-icons/file-type-python'
import rust from '@iconify-icons/vscode-icons/file-type-rust'
import vue from '@iconify-icons/vscode-icons/file-type-vue'
import { fileLanguage, filename } from './workspace'

const icons: Record<string, IconifyIcon> = {
  ts,
  js,
  jsx: react,
  tsx: react,
  json,
  less,
  css,
  markdown: md,
  py: python,
  rs: rust,
  vue,
}

export function FileIcon({ path }: { path: string }) {
  const file = filename(path)
  const language = fileLanguage(file)
  if (language === 'java') return <Coffee size={16} color="#e29453" aria-hidden />
  const icon = icons[language]
  if (icon) return <Icon icon={icon} width={17} height={17} aria-hidden />
  const Mark = file.endsWith('ignore')
    ? CircleSlash
    : file.startsWith('.env')
      ? AlignLeft
      : /toml|config|yml/.test(file)
        ? Settings
        : FileText
  return <Mark className="text-muted-foreground mx-px" size={15} aria-hidden />
}
