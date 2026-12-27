import { type ComponentProps, type ReactNode } from 'react'
import { Check, ChevronDown, Search, X, type LucideIcon } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { toast, type ExternalToast } from 'sonner'
import type { Text } from './locale'
import { useText } from './localeContext'
import { mac } from './platform'
import { useRowWindow } from './useRowWindow'

export function FileRows<T>({
  items,
  selected = -1,
  children,
}: {
  items: T[]
  selected?: number
  children: (item: T, top: number, index: number) => ReactNode
}) {
  const { viewport, indices } = useRowWindow(items.length, 'group', selected)
  const rowHeight = 29
  return (
    <div className="relative" ref={viewport} style={{ height: items.length * rowHeight }}>
      {indices.map((i) => children(items[i], i * rowHeight, i))}
    </div>
  )
}

export function Select(props: ComponentProps<'select'>) {
  if (!mac) return <select {...props} />
  return (
    <span className="select-control">
      <select {...props} />
      <ChevronDown aria-hidden size={15} />
    </span>
  )
}

export function RepoIcon({ name }: { name: string }) {
  const short = name
    .split(/[-_ .]/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
  const colors = ['#4f7ecc', '#597d70', '#8666ba', '#a36d41', '#287997']
  return (
    <span
      className="repo-icon"
      aria-hidden
      style={{ background: colors[name.charCodeAt(0) % colors.length] }}
    >
      {(short.length > 1 ? short : name.slice(0, 2)).toUpperCase()}
    </span>
  )
}

export function Tool({
  icon: Icon,
  label,
  caption = label,
  className,
  children,
  ...props
}: ComponentProps<'button'> & { icon: LucideIcon; label: string; caption?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className={cn('tool', className)} aria-label={label} {...props}>
          <Icon size={16} />
          <span className="icon-label" aria-hidden>
            {caption}
          </span>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent sideOffset={4} className="px-2 py-1">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

export function Menu({
  trigger,
  onOpenChange,
  active,
  children,
  align = 'end',
}: {
  trigger: ReactNode
  onOpenChange?: (open: boolean) => void
  active?: boolean
  children: ReactNode
  align?: 'start' | 'end'
}) {
  return (
    <DropdownMenu open={active} modal={active === undefined} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        onCloseAutoFocus={active === undefined ? undefined : (e) => e.preventDefault()}
        collisionPadding={8}
        className="min-w-40 max-w-[85vw]"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Option({
  chosen,
  children,
  icon: Icon,
  onClick,
  disabled = false,
}: {
  chosen?: boolean
  children: ReactNode
  icon?: LucideIcon
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={onClick}
      className="text-[length:var(--app-font-size)]"
    >
      {Icon && <Icon />}
      <span className="flex-1 truncate">{children}</span>
      {chosen && <Check className="text-primary" />}
    </DropdownMenuItem>
  )
}

export function SearchField({
  value,
  setValue,
  onClose,
  placeholder,
}: {
  value: string
  setValue: (v: string) => void
  onClose: () => void
  placeholder: string
}) {
  const t = useText()
  return (
    <div className="panel-search my-1 mx-2 flex shrink-0 items-center gap-1.5 pl-2 text-muted-foreground">
      <Search size={14} />
      <input
        autoFocus
        className="min-w-0 flex-1 text-foreground outline-none"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}
      />
      <Tool
        label={t('关闭搜索', 'Close search')}
        caption={t('关闭', 'Close')}
        icon={X}
        onClick={onClose}
      />
    </div>
  )
}

export async function copy(text: string, label: string, t: Text, position?: ExternalToast['position']) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(t('已复制' + label, label + ' copied'), { position })
  } catch {
    toast.error(t('无法复制到剪贴板', 'Could not copy to clipboard'), { position })
  }
}

export function countText(n: number, t: Text) {
  return t(n + ' 个文件', n + (n === 1 ? ' file' : ' files'))
}
