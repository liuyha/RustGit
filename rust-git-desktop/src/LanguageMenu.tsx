import { ChevronDown, Languages } from 'lucide-react'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import type { LanguagePreference, Text } from './locale'
import { useText } from './localeContext'
import { Menu, Select } from './ui'

type Props = {
  value: LanguagePreference
  onChange: (language: LanguagePreference) => void
}

function choices(t: Text) {
  return [
    { value: 'system', label: t('跟随系统', 'Follow system'), lang: undefined },
    { value: 'zh', label: '简体中文', lang: 'zh-CN' },
    { value: 'en', label: 'English', lang: 'en' },
  ] as const
}

export function LanguageSelect({ value, onChange }: Props) {
  const t = useText()
  return (
    <Select
      aria-label={t('界面语言', 'Interface language')}
      value={value}
      onChange={(event) => onChange(event.target.value as LanguagePreference)}
    >
      {choices(t).map((option) => (
        <option key={option.value} value={option.value} lang={option.lang}>
          {option.label}
        </option>
      ))}
    </Select>
  )
}

export function LanguageMenu({ value, onChange, disabled }: Props & { disabled?: boolean }) {
  const t = useText()
  const label = t('切换界面语言', 'Switch interface language')
  return (
    <Menu
      trigger={
        <button
          type="button"
          className="top-button language-switch"
          title={label}
          aria-label={label}
          disabled={disabled}
        >
          <Languages size={17} />
          <span className="icon-label">{t('中文', 'EN')}</span>
          <ChevronDown size={13} />
        </button>
      }
    >
      <DropdownMenuRadioGroup value={value} aria-label={t('界面语言', 'Interface language')}>
        {choices(t).map((option) => (
          <DropdownMenuRadioItem
            key={option.value}
            value={option.value}
            lang={option.lang}
            className="text-[length:var(--app-font-size)]"
            onSelect={() => {
              if (option.value !== value) onChange(option.value)
            }}
          >
            {option.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </Menu>
  )
}
